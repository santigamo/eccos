/**
 * ConsoleRPC (task 1.5, design § 2.2): a real access token from the console's authorization
 * server, verified in process, and every grant, membership, role and account refusal re-derived
 * on the call. Then elevation and billing, which re-check the same grant.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { d1Of, withD1Statements } from "./helpers/d1-statements";

const BASE_URL = "http://localhost:3000";
const REDIRECT_URI = "https://agent.example.com/callback";
const PASSWORD = "correct-horse-battery";

const fakeEnv: Record<string, unknown> = {};
let requestHeaders = new Headers();
installServerFnMocks({ env: fakeEnv, getRequest: () => new Request(`${BASE_URL}/oauth/workspace`, { headers: requestHeaders }) });

const { createOrganization } = await import("../src/organizations");
const { createAuth } = await import("../src/auth/auth");
const { authConfigFromEnv } = await import("../src/auth/config");
const rpc = await import("../src/server/console-rpc");
const { approveElevationRequest, readGrant, revokeGrant } = await import("../src/server/agent-grants");

let linkStatus: "active" | "pending" = "active";
const stored: Record<string, { customerId: string | null }> = {};
const gateway = {
  ensureOrganizationAccount: async (organizationId: string) => ({ accountId: `acct-${organizationId}`, status: "active" }),
  getOrganizationAccountLink: async (organizationId: string) => ({ accountId: `acct-${organizationId}`, status: linkStatus }),
  getAccountBilling: async (accountId: string) => ({ billingStatus: "setup", subscriptionId: null, explicitStatus: false, ...stored[accountId], customerId: stored[accountId]?.customerId ?? null }),
  listAccountResources: async () => ({ account: { canAddNumber: false }, wabas: [], keys: [] }),
};

afterEach(() => {
  linkStatus = "active";
  requestHeaders = new Headers();
});

const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((c) => c.split(";")[0]!).filter((c) => !c.endsWith("=")).join("; ");

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** A person signs up, names a workspace and grants `scope` to an agent; the agent's access token. */
// `resourceSeedScope: "process"` seeds a resource once per process, so each database gets its own.
let resources = 0;
let RESOURCE = "";

async function connectedAgent(scope = "eccos:view eccos:send eccos:administer offline_access") {
  RESOURCE = `http://localhost:8788/mcp/rpc-${++resources}`;
  for (const key of Object.keys(fakeEnv)) delete fakeEnv[key];
  const sqlite = withD1Statements(new Database(":memory:"));
  Object.assign(fakeEnv, { BETTER_AUTH_URL: BASE_URL, BETTER_AUTH_SECRET: "test-secret-32-chars-minimum-length!!", MCP_RESOURCE: RESOURCE, DB: sqlite, GATEWAY: gateway });
  const auth = createAuth(authConfigFromEnv(fakeEnv as never));
  await (await getMigrations(auth.options)).runMigrations();
  sqlite.exec(readFileSync(new URL("../migrations/0009_agent_elevation.sql", import.meta.url), "utf8"));
  const post = (path: string, body: unknown, cookie?: string) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      }),
    );
  const query = (url: string) => new URL(url, BASE_URL).search.slice(1);

  const registered = await post("/oauth2/register", {
    client_name: "Agent",
    redirect_uris: [REDIRECT_URI],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  });
  const clientId = ((await registered.json()) as { client_id: string }).client_id;
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const authorize = await auth.handler(
    new Request(
      `${BASE_URL}/api/auth/oauth2/authorize?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT_URI, scope, resource: RESOURCE, state: "s", code_challenge: challenge, code_challenge_method: "S256" })}`,
    ),
  );
  await post("/sign-up/email", { email: "owner@corp.test", password: PASSWORD, name: "Owner" });
  sqlite.query('UPDATE user SET "emailVerified" = 1').run();
  const signIn = await post("/sign-in/email", { email: "owner@corp.test", password: PASSWORD, oauth_query: query(authorize.headers.get("location")!) });
  const cookie = cookiesOf(signIn);
  const workspaceStep = ((await signIn.json()) as { url: string }).url;
  requestHeaders = new Headers({ cookie, origin: BASE_URL });
  const created = await createOrganization({ data: { name: "Shop" } });
  if (!created.ok) throw new Error("workspace not created");
  const continued = (await (await post("/oauth2/continue", { postLogin: true, oauth_query: query(workspaceStep) }, cookie)).json()) as { url: string };
  const consented = (await (await post("/oauth2/consent", { accept: true, oauth_query: query(continued.url) }, cookie)).json()) as { url: string };
  const token = await auth.handler(
    new Request(`${BASE_URL}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: new URL(consented.url).searchParams.get("code")!, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT_URI, resource: RESOURCE }),
    }),
  );
  const { access_token, refresh_token } = (await token.json()) as { access_token: string; refresh_token: string };
  const db = d1Of(sqlite);
  const deps = {
    db,
    gateway: gateway as never,
    jwks: async () => (await auth.api.getJwks()) as never,
    origin: BASE_URL,
    resource: RESOURCE,
    billing: null as never,
  };
  const organizationId = created.data.organizationId;
  const userId = (sqlite.query("SELECT id FROM user").get() as { id: string }).id;
  const ref = { userId, clientId, organizationId, accountId: `acct-${organizationId}` };
  return { auth, sqlite, db, deps, token: access_token, refresh: refresh_token, ref, clientId };
}

describe("authorize", () => {
  test("a live grant yields the actor: live role, actions = role ∩ scopes, the account from the link", async () => {
    const { deps, token, ref } = await connectedAgent();
    const result = await rpc.authorize(deps, RESOURCE, token);
    expect(result).toEqual({
      ok: true,
      actor: { ...ref, role: "owner", actions: ["view", "send", "administer"], elevatedUntil: null },
      audience: RESOURCE,
      expiresAt: expect.any(Number),
      scope: ["eccos:view", "eccos:send", "eccos:administer", "offline_access"],
    });
  });

  test("another resource, a tampered token and a refresh token are invalid_token", async () => {
    const { deps, token, refresh } = await connectedAgent();
    expect(await rpc.authorize(deps, "http://localhost:9999/mcp", token)).toEqual({ ok: false, code: "invalid_token" });
    const [head, body] = token.split(".");
    expect(await rpc.authorize(deps, RESOURCE, `${head}.${body}.AAAA`)).toEqual({ ok: false, code: "invalid_token" });
    expect(await rpc.authorize(deps, RESOURCE, refresh)).toEqual({ ok: false, code: "invalid_token" });
  });

  test("a revoked grant is refused on the next call, and its refresh token no longer refreshes", async () => {
    const { auth, db, deps, token, refresh, ref, clientId } = await connectedAgent();
    await revokeGrant(db, ref);
    expect(await rpc.authorize(deps, RESOURCE, token)).toEqual({ ok: false, code: "revoked" });
    const refreshed = await auth.handler(
      new Request(`${BASE_URL}/api/auth/oauth2/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, resource: RESOURCE }),
      }),
    );
    expect(refreshed.status).toBe(400);
  });

  test("a removed member, a demoted one and an inactive account link are re-read on the call", async () => {
    const { sqlite, deps, token } = await connectedAgent();
    sqlite.query("UPDATE member SET role = 'viewer'").run();
    const demoted = await rpc.authorize(deps, RESOURCE, token);
    expect(demoted.ok && demoted.actor.actions).toEqual(["view"]);
    linkStatus = "pending";
    expect(await rpc.authorize(deps, RESOURCE, token)).toEqual({ ok: false, code: "no_account" });
    sqlite.query("DELETE FROM member").run();
    expect(await rpc.authorize(deps, RESOURCE, token)).toEqual({ ok: false, code: "not_a_member" });
  });
});

describe("requestElevation", () => {
  test("one pending request per grant; once approved, authorize reports it until it lapses", async () => {
    const { db, deps, token, ref } = await connectedAgent();
    const first = await rpc.requestElevation(deps, ref, "connect_link_create");
    const second = await rpc.requestElevation(deps, ref, "api_key_create");
    if (!first.ok || !second.ok) throw new Error("refused");
    expect(second.request.requestId).toBe(first.request.requestId);
    expect(first.request.url).toBe(`${BASE_URL}/agents/approve?request=${first.request.requestId}`);

    const until = await approveElevationRequest(db, first.request.requestId);
    expect(until).toBeGreaterThan(Date.now());
    expect(await approveElevationRequest(db, first.request.requestId)).toBeNull();
    const elevated = await rpc.authorize(deps, RESOURCE, token);
    expect(elevated.ok && elevated.actor.elevatedUntil).toBe(until!);
    expect((await readGrant(db, ref, until! + 1)).elevatedUntil).toBeNull();
  });

  test("a role below admin is forbidden, and an actor naming another account is refused", async () => {
    const { sqlite, deps, ref } = await connectedAgent();
    expect(await rpc.requestElevation(deps, { ...ref, accountId: "acct-other" }, "api_key_create")).toEqual({ ok: false, code: "no_account" });
    sqlite.query("UPDATE member SET role = 'operator'").run();
    expect(await rpc.requestElevation(deps, ref, "api_key_create")).toEqual({ ok: false, code: "forbidden" });
  });
});

describe("billing", () => {
  test("off is billing_disabled; below admin is forbidden", async () => {
    const { sqlite, deps, ref } = await connectedAgent();
    expect(await rpc.getBilling(deps, ref)).toEqual({ ok: false, code: "billing_disabled" });
    sqlite.query("UPDATE member SET role = 'viewer'").run();
    expect(await rpc.getBilling(deps, ref)).toEqual({ ok: false, code: "forbidden" });
  });

  test("the state, and the portal only for a workspace that has a billing account", async () => {
    const { deps, ref } = await connectedAgent();
    const billing = { creem: { portalUrl: async (id: string) => `https://creem.test/portal/${id}` }, gateway } as never;
    const result = await rpc.getBilling({ ...deps, billing }, ref);
    expect(result.ok && result.billing.canAddNumber).toBe(false);
    expect(await rpc.openBillingPortal({ ...deps, billing }, ref)).toEqual({ ok: false, code: "no_billing_account" });
    stored[ref.accountId] = { customerId: "cust_1" };
    expect(await rpc.openBillingPortal({ ...deps, billing }, ref)).toEqual({ ok: true, kind: "portal", url: "https://creem.test/portal/cust_1" });
  });
});
