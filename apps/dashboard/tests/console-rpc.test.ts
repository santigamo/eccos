/**
 * ConsoleRPC (task 1.5, design § 2.2): a real access token from the console's authorization
 * server, verified in process, and every grant, membership, role and account refusal re-derived
 * on the call. Then elevation and billing, which re-check the same grant.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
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
const { approveElevationRequest, openElevationRequest, readGrant, revokeGrant } = await import(
  "../src/server/agent-grants"
);
const { deleteUnusedOAuthClients } = await import("../src/auth/oauth-client-cleanup");

let linkStatus: "active" | "pending" = "active";
const stored: Record<string, { customerId: string | null; subscriptionId?: string }> = {};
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
    subscriptionId: stored[accountId]?.subscriptionId ?? null,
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
  test("on the shipped migrations with foreign keys on, as D1 runs them", async () => {
    const { db } = await connectedAgent();
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(db.query(`SELECT name FROM sqlite_master WHERE name = 'agentElevation_pending_idx'`).get()).toEqual({ name: "agentElevation_pending_idx" });
  });

  test("a live grant yields the actor: live role, actions = role ∩ scopes, the account from the link", async () => {
    const { deps, token, ref, resource } = await connectedAgent();
    expect(await rpc.authorize(deps, resource, token)).toEqual({
      ok: true,
      actor: {
        ...ref,
        role: "owner",
        actions: ["view", "send", "administer"],
        workspaceName: "Shop",
        elevatedUntil: null,
        timeZone: null,
      },
      audience: resource,
      expiresAt: expect.any(Number),
      scope: ["eccos:view", "eccos:send", "eccos:administer", "offline_access"],
    });
  });

  test("the actor carries the zone the user's browser reported, and none the runtime does not know", async () => {
    const { db, deps, token, ref, resource } = await connectedAgent();
    db.query(`UPDATE "user" SET "timeZone" = 'Europe/Madrid' WHERE "id" = ?`).run(ref.userId);
    const zoned = await rpc.authorize(deps, resource, token);
    expect(zoned.ok && zoned.actor.timeZone).toBe("Europe/Madrid");
    db.query(`UPDATE "user" SET "timeZone" = 'Mars/Olympus' WHERE "id" = ?`).run(ref.userId);
    const unknown = await rpc.authorize(deps, resource, token);
    expect(unknown.ok && unknown.actor.timeZone).toBeNull();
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

describe("authorize: the consent is the source of truth", () => {
  test("Better Auth stores the consent's scopes as a JSON array, which caps an older token's", async () => {
    const { db, deps, token, resource } = await connectedAgent();
    const row = db.query(`SELECT "scopes" FROM "oauthConsent"`).get() as { scopes: string };
    expect(JSON.parse(row.scopes)).toEqual(["eccos:view", "eccos:send", "eccos:administer", "offline_access"]);
    // A re-consent that unticked send and administer rewrites the scopes and keeps createdAt.
    db.query(`UPDATE "oauthConsent" SET "scopes" = '["eccos:view","offline_access"]'`).run();
    const narrowed = await rpc.authorize(deps, resource, token);
    expect(narrowed.ok && narrowed.actor.actions).toEqual(["view"]);
    expect(narrowed.ok && narrowed.scope).toEqual(["eccos:view", "offline_access"]);
  });

  test("a consent whose scopes cannot be read fails closed", async () => {
    const { db, deps, token, resource } = await connectedAgent();
    db.query(`UPDATE "oauthConsent" SET "scopes" = 'eccos:view eccos:send'`).run();
    expect(await rpc.authorize(deps, resource, token)).toEqual({ ok: false, code: "revoked" });
  });

  test("a token from before a revoke is refused after the agent reconnects", async () => {
    const { db, d1, deps, token, ref, resource } = await connectedAgent();
    await revokeGrant(d1, ref);
    db.query(
      `INSERT INTO "oauthConsent" ("id", "clientId", "userId", "referenceId", "scopes", "createdAt", "updatedAt") VALUES ('again', ?, ?, ?, '["eccos:view"]', ?, ?)`,
    ).run(ref.clientId, ref.userId, ref.organizationId, new Date(Date.now() + 2000).toISOString(), new Date().toISOString());
    expect(await rpc.authorize(deps, resource, token)).toEqual({ ok: false, code: "revoked" });
  });
});

const refreshWith = (auth: { handler(r: Request): Promise<Response> }, refresh: string, clientId: string, resource: string) =>
  auth.handler(
    new Request(`${BASE_URL}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, resource }),
    }),
  );

describe("revokeGrant", () => {
  test("a rotated refresh token replayed inside the reuse window yields nothing once the grant is revoked", async () => {
    const { auth, d1, refresh, ref, resource } = await connectedAgent();
    const rotated = await refreshWith(auth, refresh, ref.clientId, resource);
    expect(rotated.status).toBe(200);
    const next = ((await rotated.json()) as { refresh_token: string }).refresh_token;
    // Inside the window, Better Auth replays the rotation's answer.
    expect((await refreshWith(auth, refresh, ref.clientId, resource)).status).toBe(200);
    await revokeGrant(d1, ref);
    expect((await refreshWith(auth, refresh, ref.clientId, resource)).status).toBe(400);
    expect((await refreshWith(auth, next, ref.clientId, resource)).status).toBe(400);
  });

  test("revoking the agent in one workspace leaves its grant in another refreshing", async () => {
    const { auth, d1, refresh, ref, resource, grantIn } = await connectedAgent();
    const other = await grantIn("Other shop");
    await revokeGrant(d1, ref);
    const replayed = await refreshWith(auth, refresh, ref.clientId, resource);
    expect([replayed.status, ((await replayed.json()) as { error?: string }).error]).toEqual([400, "invalid_grant"]);
    expect((await refreshWith(auth, other.refresh, ref.clientId, resource)).status).toBe(200);
  });

  test("the grant's unexchanged authorization codes go with it", async () => {
    const { db, d1, ref } = await connectedAgent();
    const code = JSON.stringify({ type: "authorization_code", query: { client_id: ref.clientId }, userId: ref.userId, referenceId: ref.organizationId });
    db.query(`INSERT INTO "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt") VALUES ('code-1', 'c', ?, ?, ?, ?)`).run(
      code,
      new Date(Date.now() + 60_000).toISOString(),
      new Date().toISOString(),
      new Date().toISOString(),
    );
    await revokeGrant(d1, ref);
    expect(db.query(`SELECT 1 FROM "verification" WHERE "id" = 'code-1'`).get()).toBeNull();
  });
});

describe("refresh token reuse ends the reused grant, in its workspace only (eccos-e0h.6)", () => {
  /** Rotates the grant's refresh token, then ends the reuse window, so presenting the old one again is reuse. */
  async function rotatedPastWindow(flow: Awaited<ReturnType<typeof connectedAgent>>) {
    const rotated = await refreshWith(flow.auth, flow.refresh, flow.ref.clientId, flow.resource);
    expect(rotated.status).toBe(200);
    flow.db.query(`UPDATE "oauthRefreshToken" SET "rotationReplayExpiresAt" = NULL WHERE "revoked" IS NOT NULL`).run();
    return ((await rotated.json()) as { refresh_token: string }).refresh_token;
  }

  const revokeWith = (auth: { handler(r: Request): Promise<Response> }, token: string, clientId: string) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth/oauth2/revoke`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token, token_type_hint: "refresh_token", client_id: clientId }),
      }),
    );

  test("in one workspace, a reused refresh token ends the grant: the latest one is refused too", async () => {
    const flow = await connectedAgent();
    const latest = await rotatedPastWindow(flow);
    const reused = await refreshWith(flow.auth, flow.refresh, flow.ref.clientId, flow.resource);
    expect([reused.status, ((await reused.json()) as { error?: string }).error]).toEqual([400, "invalid_grant"]);
    expect((await refreshWith(flow.auth, latest, flow.ref.clientId, flow.resource)).status).toBe(400);
    expect(flow.db.query(`SELECT COUNT(*) AS n FROM "oauthRefreshToken"`).get()).toEqual({ n: 0 });
  });

  test("a reuse in one workspace leaves the same client's grant in another refreshing", async () => {
    const flow = await connectedAgent();
    const other = await flow.grantIn("Other shop");
    const latest = await rotatedPastWindow(flow);
    expect((await refreshWith(flow.auth, flow.refresh, flow.ref.clientId, flow.resource)).status).toBe(400);
    expect((await refreshWith(flow.auth, latest, flow.ref.clientId, flow.resource)).status).toBe(400);
    expect((await refreshWith(flow.auth, other.refresh, flow.ref.clientId, flow.resource)).status).toBe(200);
  });

  test("revoking an already rotated refresh token ends its own workspace's grant only", async () => {
    const flow = await connectedAgent();
    const other = await flow.grantIn("Other shop");
    const latest = await rotatedPastWindow(flow);
    expect((await revokeWith(flow.auth, flow.refresh, flow.ref.clientId)).status).toBe(400);
    expect((await refreshWith(flow.auth, latest, flow.ref.clientId, flow.resource)).status).toBe(400);
    expect((await refreshWith(flow.auth, other.refresh, flow.ref.clientId, flow.resource)).status).toBe(200);
  });
});

describe("authorize: what is not an access token", () => {
  async function forger() {
    const { publicKey, privateKey } = await generateKeyPair("EdDSA", { extractable: true });
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "EdDSA" };
    const deps = { db: {} as D1Database, gateway: gateway as never, jwks: async () => ({ keys: [jwk] }) as never, origin: BASE_URL, resource: "http://localhost:8788/mcp", billing: null };
    const sign = (claims: Record<string, unknown>, { typ = "at+jwt", iss = BASE_URL, exp = "10m" }: { typ?: string; iss?: string; exp?: string | number } = {}) =>
      new SignJWT({ "https://eccos.chat/workspace": "org-1", ...claims })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1", typ })
        .setIssuer(iss)
        .setAudience(deps.resource)
        .setIssuedAt()
        .setExpirationTime(exp)
        .sign(privateKey);
    return { deps, sign };
  }
  const invalid = { ok: false, code: "invalid_token" };

  test("expired, a session-typed JWT, another issuer, and a missing or empty azp or sub", async () => {
    const { deps, sign } = await forger();
    const claims = { sub: "user-1", azp: "client-1" };
    expect(await rpc.authorize(deps, deps.resource, await sign(claims, { exp: Math.floor(Date.now() / 1000) - 60 }))).toEqual(invalid);
    expect(await rpc.authorize(deps, deps.resource, await sign(claims, { typ: "JWT" }))).toEqual(invalid);
    expect(await rpc.authorize(deps, deps.resource, await sign(claims, { iss: "https://elsewhere.test" }))).toEqual(invalid);
    expect(await rpc.authorize(deps, deps.resource, await sign({ sub: "user-1" }))).toEqual(invalid);
    expect(await rpc.authorize(deps, deps.resource, await sign({ sub: "user-1", azp: "" }))).toEqual(invalid);
    expect(await rpc.authorize(deps, deps.resource, await sign({ sub: "", azp: "client-1" }))).toEqual(invalid);
  });

  test("keys that cannot be read throw, so the caller answers 5xx, not invalid_token", async () => {
    const { deps, sign } = await forger();
    const token = await sign({ sub: "user-1", azp: "client-1" });
    const down = { ...deps, jwks: async () => Promise.reject(new Error("D1 unavailable")) };
    await expect(rpc.authorize(down, deps.resource, token)).rejects.toThrow("D1 unavailable");
  });
});

const KEY_CALL: [tool: string, args: string] = ["api_key_create", '{"label":"production"}'];

/** The approval request a call opened, or the one it found pending. */
async function opened(deps: Parameters<typeof rpc.requestElevation>[0], ref: Parameters<typeof rpc.requestElevation>[1], call: [string, string]) {
  const result = await rpc.requestElevation(deps, ref, ...call);
  if (!result.ok || !result.request) throw new Error("no request");
  return result.request;
}

describe("requestElevation", () => {
  test("one pending request per call; once approved for 24 hours, authorize reports it until it lapses", async () => {
    const { d1, deps, token, ref, resource } = await connectedAgent();
    const first = await opened(deps, ref, KEY_CALL);
    expect((await opened(deps, ref, KEY_CALL)).requestId).toBe(first.requestId);
    expect((await opened(deps, ref, ["api_key_create", '{"label":"other"}'])).requestId).not.toBe(first.requestId);
    expect(first.url).toBe(`${BASE_URL}/agents/approve?request=${first.requestId}`);

    const until = await approveElevationRequest(d1, first.requestId, false);
    expect(until).toBeGreaterThan(Date.now());
    expect(await approveElevationRequest(d1, first.requestId, false)).toBeNull();
    expect(await approveElevationRequest(d1, first.requestId, true)).toBeNull();
    const elevated = await rpc.authorize(deps, resource, token);
    expect(elevated.ok && elevated.actor.elevatedUntil).toBe(until!);
    expect((await readGrant(d1, ref, until! + 1)).elevatedUntil).toBeNull();
  });

  test("parallel requests store one pending row; an expired one is replaced", async () => {
    const { db, d1, deps, ref } = await connectedAgent();
    const [a, b] = await Promise.all([opened(deps, ref, KEY_CALL), opened(deps, ref, KEY_CALL)]);
    expect(b.requestId).toBe(a.requestId);
    expect(db.query(`SELECT count(*) AS n FROM "agentElevation"`).get()).toEqual({ n: 1 });

    const later = await openElevationRequest(d1, ref, ...KEY_CALL, a.expiresAt + 1);
    expect(later.created).toBe(true);
    expect(later.requestId).not.toBe(a.requestId);
    expect(db.query(`SELECT count(*) AS n FROM "agentElevation"`).get()).toEqual({ n: 1 });
  });

  test("the hourly cleanup drops expired requests, lapsed elevations and rows of a grant that is gone", async () => {
    const { db, d1, ref } = await connectedAgent();
    const now = Date.now();
    const pending = await openElevationRequest(d1, ref, ...KEY_CALL, now);
    await approveElevationRequest(d1, pending.requestId, false, now);
    const fresh = await openElevationRequest(d1, ref, ...KEY_CALL, now);
    const rows = () => (db.query(`SELECT "id" FROM "agentElevation" ORDER BY "id"`).all() as { id: string }[]).map((r) => r.id).sort();
    await deleteUnusedOAuthClients(d1, now);
    expect(rows()).toEqual([pending.requestId, fresh.requestId].sort());
    await deleteUnusedOAuthClients(d1, fresh.expiresAt);
    expect(rows()).toEqual([pending.requestId]);
    await deleteUnusedOAuthClients(d1, now + 25 * 3600_000);
    expect(rows()).toEqual([]);

    await openElevationRequest(d1, ref, ...KEY_CALL, now);
    db.query(`DELETE FROM "oauthConsent"`).run();
    await deleteUnusedOAuthClients(d1, now);
    expect(rows()).toEqual([]);
  });

  test("an approval for one call runs that call once, with those arguments, and elevates nothing", async () => {
    const { db, d1, deps, token, ref, resource } = await connectedAgent();
    const { requestId } = await opened(deps, ref, KEY_CALL);
    const until = await approveElevationRequest(d1, requestId, true);
    expect(until! - Date.now()).toBeLessThanOrEqual(10 * 60_000);
    const live = await rpc.authorize(deps, resource, token);
    expect(live.ok && live.actor.elevatedUntil).toBeNull();

    expect((await opened(deps, ref, ["api_key_create", '{"label":"other"}'])).requestId).not.toBe(requestId);
    expect((await opened(deps, ref, ["api_key_revoke", KEY_CALL[1]])).requestId).not.toBe(requestId);
    const spent = await Promise.all([rpc.requestElevation(deps, ref, ...KEY_CALL), rpc.requestElevation(deps, ref, ...KEY_CALL)]);
    expect(spent.filter((result) => result.ok && result.request === null)).toHaveLength(1);
    expect((await opened(deps, ref, KEY_CALL)).requestId).not.toBe(requestId);

    const lapsed = await opened(deps, ref, KEY_CALL);
    await approveElevationRequest(d1, lapsed.requestId, true, Date.now() - 11 * 60_000);
    expect((await opened(deps, ref, KEY_CALL)).requestId).not.toBe(lapsed.requestId);
    await deleteUnusedOAuthClients(d1);
    expect(db.query(`SELECT 1 FROM "agentElevation" WHERE "id" = ?`).get(lapsed.requestId)).toBeNull();
  });

  test("an approval for one call is not spent once its user is below admin", async () => {
    const { db, d1, deps, ref } = await connectedAgent();
    await approveElevationRequest(d1, (await opened(deps, ref, KEY_CALL)).requestId, true);
    db.query("UPDATE member SET role = 'operator'").run();
    expect(await rpc.requestElevation(deps, ref, ...KEY_CALL)).toEqual({ ok: false, code: "forbidden" });
  });

  test("arguments too long to show can only be approved with the rest", async () => {
    const { d1, deps, ref } = await connectedAgent();
    const long = await opened(deps, ref, ["connect_session_create", JSON.stringify({ returnUrl: "x".repeat(2000) })]);
    expect(await approveElevationRequest(d1, long.requestId, true)).toBeNull();
    expect(await approveElevationRequest(d1, long.requestId, false)).not.toBeNull();
  });

  test("an approved elevation stops counting once its user is below admin", async () => {
    const { db, d1, deps, token, ref, resource } = await connectedAgent();
    await approveElevationRequest(d1, (await opened(deps, ref, KEY_CALL)).requestId, false);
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

  test("checkout for a workspace without a live subscription, the portal for one with", async () => {
    const { deps, ref } = await connectedAgent();
    const creem = {
      checkoutUrl: async (input: { accountId: string; successUrl: string }) => `https://creem.test/checkout/${input.accountId}`,
      portalUrl: async (id: string) => `https://creem.test/portal/${id}`,
      subscription: async () => ({ status: "active" }),
    };
    const billing = { creem, gateway } as never;
    expect(await rpc.startCheckout({ ...deps, billing }, ref)).toEqual({
      ok: true,
      kind: "checkout",
      url: `https://creem.test/checkout/${ref.accountId}`,
    });
    stored[ref.accountId] = { customerId: "cust_2", subscriptionId: "sub_2" };
    expect(await rpc.startCheckout({ ...deps, billing }, ref)).toEqual({ ok: true, kind: "portal", url: "https://creem.test/portal/cust_2" });
  });
});
