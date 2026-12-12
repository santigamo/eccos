/**
 * ConsoleRPC (task 1.5, design § 2.2): a real access token from the console's authorization
 * server, verified in process, and every grant, membership, role and account refusal re-derived
 * on the call. Then elevation and billing, which re-check the same grant.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { BASE_URL, connectAgent } from "./helpers/agent-grant";

const fakeEnv: Record<string, unknown> = {};
let requestHeaders = new Headers();
installServerFnMocks({
  env: fakeEnv,
  getRequest: () =>
    new Request(`${BASE_URL}/oauth/workspace`, { headers: requestHeaders }),
});

const rpc = await import("../src/server/console-rpc");
const { approveElevationRequest, readGrant, revokeGrant } = await import(
  "../src/server/agent-grants"
);

let linkStatus: "active" | "pending" = "active";
const stored: Record<string, { customerId: string | null }> = {};
const gateway = {
  ensureOrganizationAccount: async (organizationId: string) => ({
    accountId: `acct-${organizationId}`,
    status: "active",
  }),
  getOrganizationAccountLink: async (organizationId: string) => ({
    accountId: `acct-${organizationId}`,
    status: linkStatus,
  }),
  getAccountBilling: async (accountId: string) => ({
    billingStatus: "setup",
    subscriptionId: null,
    explicitStatus: false,
    customerId: stored[accountId]?.customerId ?? null,
  }),
  listAccountResources: async () => ({
    account: { canAddNumber: false },
    wabas: [],
    keys: [],
  }),
};

afterEach(() => {
  linkStatus = "active";
  requestHeaders = new Headers();
});

async function connectedAgent(scope?: string) {
  const flow = await connectAgent({
    env: fakeEnv,
    setHeaders: (headers) => {
      requestHeaders = headers;
    },
    gateway,
    scope,
  });
  const deps = {
    db: flow.db as unknown as D1Database,
    gateway: gateway as never,
    jwks: async () => (await flow.auth.api.getJwks()) as never,
    origin: BASE_URL,
    resource: flow.resource,
    billing: null as never,
  };
  return { ...flow, d1: deps.db, deps };
}

describe("authorize", () => {
  test("a live grant yields the actor: live role, actions = role ∩ scopes, the account from the link", async () => {
    const { deps, token, ref, resource } = await connectedAgent();
    expect(await rpc.authorize(deps, resource, token)).toEqual({
      ok: true,
      actor: {
        ...ref,
        role: "owner",
        actions: ["view", "send", "administer"],
        elevatedUntil: null,
      },
      audience: resource,
      expiresAt: expect.any(Number),
      scope: ["eccos:view", "eccos:send", "eccos:administer", "offline_access"],
    });
  });

  test("another resource, a tampered token and a refresh token are invalid_token", async () => {
    const { deps, token, refresh, resource } = await connectedAgent();
    expect(
      await rpc.authorize(deps, "http://localhost:9999/mcp", token),
    ).toEqual({ ok: false, code: "invalid_token" });
    const [head, body] = token.split(".");
    expect(await rpc.authorize(deps, resource, `${head}.${body}.AAAA`)).toEqual(
      { ok: false, code: "invalid_token" },
    );
    expect(await rpc.authorize(deps, resource, refresh)).toEqual({
      ok: false,
      code: "invalid_token",
    });
  });

  test("a revoked grant is refused on the next call, and its refresh token no longer refreshes", async () => {
    const { auth, d1, deps, token, refresh, ref, resource } =
      await connectedAgent();
    await revokeGrant(d1, ref);
    expect(await rpc.authorize(deps, resource, token)).toEqual({
      ok: false,
      code: "revoked",
    });
    const refreshed = await auth.handler(
      new Request(`${BASE_URL}/api/auth/oauth2/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: refresh,
          client_id: ref.clientId,
          resource,
        }),
      }),
    );
    expect(refreshed.status).toBe(400);
  });

  test("a removed member, a demoted one and an inactive account link are re-read on the call", async () => {
    const { db, deps, token, resource } = await connectedAgent();
    db.query("UPDATE member SET role = 'viewer'").run();
    const demoted = await rpc.authorize(deps, resource, token);
    expect(demoted.ok && demoted.actor.actions).toEqual(["view"]);
    linkStatus = "pending";
    expect(await rpc.authorize(deps, resource, token)).toEqual({
      ok: false,
      code: "no_account",
    });
    db.query("DELETE FROM member").run();
    expect(await rpc.authorize(deps, resource, token)).toEqual({
      ok: false,
      code: "not_a_member",
    });
  });
});

describe("requestElevation", () => {
  test("one pending request per grant; once approved, authorize reports it until it lapses", async () => {
    const { d1, deps, token, ref, resource } = await connectedAgent();
    const first = await rpc.requestElevation(deps, ref, "connect_link_create");
    const second = await rpc.requestElevation(deps, ref, "api_key_create");
    if (!first.ok || !second.ok) throw new Error("refused");
    expect(second.request.requestId).toBe(first.request.requestId);
    expect(first.request.url).toBe(
      `${BASE_URL}/agents/approve?request=${first.request.requestId}`,
    );

    const until = await approveElevationRequest(d1, first.request.requestId);
    expect(until).toBeGreaterThan(Date.now());
    expect(
      await approveElevationRequest(d1, first.request.requestId),
    ).toBeNull();
    const elevated = await rpc.authorize(deps, resource, token);
    expect(elevated.ok && elevated.actor.elevatedUntil).toBe(until!);
    expect((await readGrant(d1, ref, until! + 1)).elevatedUntil).toBeNull();
  });

  test("an approved elevation stops counting once its user is below admin", async () => {
    const { db, d1, deps, token, ref, resource } = await connectedAgent();
    const opened = await rpc.requestElevation(deps, ref, "api_key_create");
    if (!opened.ok) throw new Error("refused");
    await approveElevationRequest(d1, opened.request.requestId);
    db.query("UPDATE member SET role = 'operator'").run();
    const demoted = await rpc.authorize(deps, resource, token);
    expect(demoted.ok && demoted.actor.elevatedUntil).toBeNull();
  });

  test("a role below admin is forbidden, and an actor naming another account is refused", async () => {
    const { db, deps, ref } = await connectedAgent();
    expect(
      await rpc.requestElevation(
        deps,
        { ...ref, accountId: "acct-other" },
        "api_key_create",
      ),
    ).toEqual({ ok: false, code: "no_account" });
    db.query("UPDATE member SET role = 'operator'").run();
    expect(await rpc.requestElevation(deps, ref, "api_key_create")).toEqual({
      ok: false,
      code: "forbidden",
    });
  });
});

describe("billing", () => {
  test("off is billing_disabled; below admin is forbidden", async () => {
    const { db, deps, ref } = await connectedAgent();
    expect(await rpc.getBilling(deps, ref)).toEqual({
      ok: false,
      code: "billing_disabled",
    });
    db.query("UPDATE member SET role = 'viewer'").run();
    expect(await rpc.getBilling(deps, ref)).toEqual({
      ok: false,
      code: "forbidden",
    });
  });

  test("the state, and the portal only for a workspace that has a billing account", async () => {
    const { deps, ref } = await connectedAgent();
    const billing = {
      creem: {
        portalUrl: async (id: string) => `https://creem.test/portal/${id}`,
      },
      gateway,
    } as never;
    const result = await rpc.getBilling({ ...deps, billing }, ref);
    expect(result.ok && result.billing.canAddNumber).toBe(false);
    expect(await rpc.openBillingPortal({ ...deps, billing }, ref)).toEqual({
      ok: false,
      code: "no_billing_account",
    });
    stored[ref.accountId] = { customerId: "cust_1" };
    expect(await rpc.openBillingPortal({ ...deps, billing }, ref)).toEqual({
      ok: true,
      kind: "portal",
      url: "https://creem.test/portal/cust_1",
    });
  });
});
