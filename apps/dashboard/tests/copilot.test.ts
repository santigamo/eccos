/**
 * The support copilot's host token: minted for a signed-in session behind a quota, verified only
 * by the console, and every membership, account and step-up fact re-read on each use.
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { decodeJwt, decodeProtectedHeader, SignJWT } from "jose";
import { BASE_URL, connectAgent } from "./helpers/agent-grant";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { enrollTotp } from "./helpers/step-up";

const fakeEnv: Record<string, unknown> = {};
let requestHeaders = new Headers();
installServerFnMocks({ env: fakeEnv, getRequest: () => new Request(`${BASE_URL}/`, { headers: requestHeaders }) });

const { mintCopilotToken } = await import("../src/server/copilot-token");
const { authorizeCopilot } = await import("../src/server/copilot-authorize");
const { attemptLimiter } = await import("../src/server/attempt-limit");
const { getCopilotWidget, identifyHash } = await import("../src/server/copilot-widget");

const RESOURCE = "http://localhost:8788/copilot-mcp";
const key = { secret: new TextEncoder().encode("copilot-test-secret-0123456789abcdef"), issuer: BASE_URL, resource: RESOURCE };
const MINUTE = 60_000;

let linkStatus: "active" | "pending" = "active";
let billingStatus = "setup";
const gateway = {
  ensureOrganizationAccount: async (organizationId: string) => ({ accountId: `acct-${organizationId}`, status: "active" }),
  getOrganizationAccountLink: async (organizationId: string) => ({ accountId: `acct-${organizationId}`, status: linkStatus }),
  getAccountBilling: async () => ({ billingStatus, explicitStatus: true, customerId: null, subscriptionId: null }),
};

let flow: Awaited<ReturnType<typeof connectAgent>>;
let now = Date.now();

beforeEach(async () => {
  now = Date.now();
  flow = await connectAgent({
    env: fakeEnv,
    setHeaders: (headers) => {
      requestHeaders = headers;
    },
    gateway,
  });
});

afterEach(() => {
  linkStatus = "active";
  billingStatus = "setup";
});

const d1 = () => flow.db as unknown as D1Database;
const mintDeps = (mints = 100) => ({
  auth: flow.auth,
  db: d1(),
  gateway: gateway as never,
  key,
  trustedOrigins: [BASE_URL],
  quota: { setup: 2, paid: 3 },
  mints: attemptLimiter(d1(), "copilot-token", mints, 10 * MINUTE, () => now),
  now: () => now,
});
const authDeps = (overrides = {}) => ({ db: d1(), gateway: gateway as never, key, now: () => now, ...overrides });

function mint(sent: Record<string, string> = { cookie: flow.cookie, origin: BASE_URL }, method = "POST", deps = mintDeps()) {
  const headers = { "x-eccos-workspace": flow.ref.organizationId, ...sent };
  return mintCopilotToken(new Request(`${BASE_URL}/api/copilot/token`, { method, headers }), deps);
}

async function minted(): Promise<string> {
  const response = await mint();
  expect(response.status).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

const sessionId = () => (flow.db.query("SELECT id FROM session").get() as { id: string }).id;

describe("POST /api/copilot/token", () => {
  test("mints a copilot+jwt for the session's workspace that only the copilot resource accepts", async () => {
    const response = await mint();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const { token, expiresAt } = (await response.json()) as { token: string; expiresAt: number };
    expect(decodeProtectedHeader(token)).toEqual({ alg: "HS256", typ: "copilot+jwt" });
    const claims = decodeJwt(token);
    expect(claims).toMatchObject({ sub: flow.ref.userId, org: flow.ref.organizationId, sid: sessionId(), aud: RESOURCE, iss: BASE_URL, exp: expiresAt });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(20 * 60);
    expect(typeof claims.jti).toBe("string");

    expect(await authorizeCopilot(authDeps(), RESOURCE, token)).toEqual({
      ok: true,
      actor: {
        userId: flow.ref.userId,
        organizationId: flow.ref.organizationId,
        accountId: flow.ref.accountId,
        role: "owner",
        sessionId: sessionId(),
        stepUpUntil: expect.any(Number),
        timeZone: null,
      },
      expiresAt,
    });
  });

  test("a page that shows another workspace, or says none, gets no token and spends no session", async () => {
    for (const shown of ["org-other-tab", ""]) {
      const response = await mint({ cookie: flow.cookie, origin: BASE_URL, "x-eccos-workspace": shown });
      expect([response.status, await response.json()]).toEqual([403, { error: "workspace-changed" }]);
    }
    expect(flow.db.query(`SELECT COUNT(*) AS n FROM "copilotSession"`).get()).toEqual({ n: 0 });
  });

  test("the actor carries the user's stored zone, and drops one the runtime does not know", async () => {
    const token = await minted();
    const zone = async () => {
      const result = await authorizeCopilot(authDeps(), RESOURCE, token);
      return result.ok ? result.actor.timeZone : "refused";
    };
    flow.db.query(`UPDATE "user" SET "timeZone" = 'Europe/Madrid'`).run();
    expect(await zone()).toBe("Europe/Madrid");
    flow.db.query(`UPDATE "user" SET "timeZone" = '+02:00'`).run();
    expect(await zone()).toBeNull();
  });

  const sessions = () => flow.db.query(`SELECT COUNT(*) AS n FROM "copilotSession"`).get();

  test("counts the mints of one console session within 25 minutes once: panel, picture-in-picture, reconnects", async () => {
    for (let i = 0; i < 5; i++) {
      await minted();
      now += 4 * MINUTE;
    }
    expect(sessions()).toEqual({ n: 1 });
    // The window is fixed from the first mint: reconnects do not stretch it.
    now += 6 * MINUTE;
    await minted();
    expect(sessions()).toEqual({ n: 2 });
  });

  test("counts session starts against the account's quota: setup, then paid, over a 30-day window", async () => {
    await minted();
    now += 26 * MINUTE;
    await minted();
    now += 26 * MINUTE;
    const over = await mint();
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "quota_exceeded" });

    billingStatus = "active";
    await minted();
    now += 26 * MINUTE;
    expect((await mint()).status).toBe(429);

    now += 30 * 24 * 60 * MINUTE + 1;
    billingStatus = "setup";
    await minted();
    expect(sessions()).toEqual({ n: 1 });
  });

  test("limits mint requests per user, quota aside", async () => {
    const deps = mintDeps(1);
    expect((await mint(undefined, "POST", deps)).status).toBe(200);
    const limited = await mint(undefined, "POST", deps);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "too_many" });
  });

  test("refuses another origin, no session, an inactive account link and anything but POST", async () => {
    expect((await mint({ cookie: flow.cookie })).status).toBe(403);
    expect((await mint({ cookie: flow.cookie, origin: "https://evil.example" })).status).toBe(403);
    expect((await mint({ origin: BASE_URL })).status).toBe(401);
    expect((await mint({ cookie: flow.cookie, origin: BASE_URL }, "GET")).status).toBe(405);
    linkStatus = "pending";
    const unlinked = await mint();
    expect(unlinked.status).toBe(403);
    expect(await unlinked.json()).toEqual({ error: "no_account" });
    expect(flow.db.query(`SELECT COUNT(*) AS n FROM "copilotSession"`).get()).toEqual({ n: 0 });
  });
});

describe("getCopilotWidget", () => {
  test("with the copilot on, the signed-in user gets the widget signed for their id; no session gets null", async () => {
    const on = {
      COPILOT_ENABLED: "true",
      COPILOT_TOKEN_SECRET: "copilot-test-secret-0123456789abcdef",
      AVISSO_ORIGIN: "https://widget.avisso.test",
      AVISSO_WEBSITE_TOKEN: "wt_test",
      AVISSO_HMAC_SECRET: "avisso-test-hmac-secret",
    };
    Object.assign(fakeEnv, on);
    try {
      const userId = flow.ref.userId;
      expect(await getCopilotWidget()).toEqual({
        scriptUrl: "https://widget.avisso.test/widget.js",
        websiteToken: "wt_test",
        identify: { id: userId, hash: await identifyHash("avisso-test-hmac-secret", userId) },
      });
      requestHeaders = new Headers();
      expect(await getCopilotWidget()).toBeNull();
    } finally {
      for (const name of Object.keys(on)) delete fakeEnv[name];
    }
  });
});

describe("authorizeCopilot", () => {
  const sign = (
    claims: Record<string, unknown>,
    { typ = "copilot+jwt", secret = key.secret, aud = RESOURCE, iat = Math.floor(now / 1000) as number | null } = {},
  ) => {
    const jwt = new SignJWT({ org: flow.ref.organizationId, sid: sessionId(), ...claims })
      .setProtectedHeader({ alg: "HS256", typ })
      .setSubject(flow.ref.userId)
      .setIssuer(BASE_URL)
      .setAudience(aud)
      .setExpirationTime(Math.floor(now / 1000) + 20 * 60)
      .setJti(crypto.randomUUID());
    return (iat === null ? jwt : jwt.setIssuedAt(iat)).sign(secret);
  };

  test("refuses another typ, audience or signature, an expired token, and every token while the copilot is off", async () => {
    const token = await minted();
    const invalid = { ok: false, code: "invalid_token" };
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { typ: "at+jwt" }))).toEqual(invalid);
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { aud: "http://localhost:8788/mcp" }))).toEqual(invalid);
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { secret: new TextEncoder().encode("another-secret-0123456789abcdefgh") }))).toEqual(invalid);
    expect(await authorizeCopilot(authDeps(), "http://localhost:8788/mcp", token)).toEqual(invalid);
    expect(await authorizeCopilot(authDeps({ now: () => now + 21 * MINUTE }), RESOURCE, token)).toEqual(invalid);
    expect(await authorizeCopilot(authDeps({ key: null }), RESOURCE, token)).toEqual(invalid);
  });

  test("refuses a token without iat, or issued longer ago than the TTL though its exp is still ahead", async () => {
    const invalid = { ok: false, code: "invalid_token" };
    expect((await authorizeCopilot(authDeps(), RESOURCE, await sign({}))).ok).toBe(true);
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { iat: null }))).toEqual(invalid);
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { iat: Math.floor(now / 1000) - 21 * 60 }))).toEqual(invalid);
  });

  test("takes a fresh token whose iat is a second or two ahead of this clock, never a minute", async () => {
    expect((await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { iat: Math.floor(now / 1000) + 2 }))).ok).toBe(true);
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({}, { iat: Math.floor(now / 1000) + 60 }))).toEqual({ ok: false, code: "invalid_token" });
  });

  test("re-reads the session, the membership and the account link on every call", async () => {
    const token = await minted();
    expect(await authorizeCopilot(authDeps(), RESOURCE, await sign({ org: "org-elsewhere" }))).toEqual({ ok: false, code: "not_a_member" });
    linkStatus = "pending";
    expect(await authorizeCopilot(authDeps(), RESOURCE, token)).toEqual({ ok: false, code: "no_account" });
    linkStatus = "active";
    flow.db.query("UPDATE member SET role = 'viewer'").run();
    const demoted = await authorizeCopilot(authDeps(), RESOURCE, token);
    expect(demoted.ok && demoted.actor.role).toBe("viewer");
    flow.db.query("DELETE FROM member").run();
    expect(await authorizeCopilot(authDeps(), RESOURCE, token)).toEqual({ ok: false, code: "not_a_member" });
    flow.db.query("DELETE FROM session").run();
    expect(await authorizeCopilot(authDeps(), RESOURCE, token)).toEqual({ ok: false, code: "invalid_token" });
  });

  test("reads the session's step-up: always fresh without TOTP; with it, fresh when proved and null when stale", async () => {
    const token = await minted();
    const stepUp = async () => {
      const result = await authorizeCopilot(authDeps(), RESOURCE, token);
      return result.ok ? result.actor.stepUpUntil : "refused";
    };
    expect(await stepUp()).toBeGreaterThan(now + 14 * MINUTE);
    enrollTotp(flow.db, "owner@corp.test");
    expect(await stepUp()).toBeGreaterThan(now + 14 * MINUTE);
    flow.db.query(`UPDATE session SET "stepUpAt" = ?`).run(new Date(now - 16 * MINUTE).toISOString());
    expect(await stepUp()).toBeNull();
  });
});
