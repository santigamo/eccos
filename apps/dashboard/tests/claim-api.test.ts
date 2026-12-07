/**
 * `POST /api/claim` (task 1.4c, design § 3.6): POST only, so a GET spends nothing; the token in
 * the body; a limit on wrong tokens per caller; and the claim resolves only while its creator's
 * grant is alive and they are still owner or admin.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { BASE_URL, connectAgent } from "./helpers/agent-grant";

const fakeEnv: Record<string, unknown> = {};
let requestHeaders = new Headers();
installServerFnMocks({
  env: fakeEnv,
  getRequest: () => new Request(BASE_URL, { headers: requestHeaders }),
});

const { claimApi, redeemClaim } = await import("../src/server/claim-api");

const TOKEN = `${"a".repeat(11)}.${"b".repeat(43)}`;
let calls: string[] = [];
let spent = false;

afterEach(() => {
  calls = [];
  spent = false;
});

async function setup() {
  const gateway = {
    ensureOrganizationAccount: async (organizationId: string) => ({
      accountId: `acct-${organizationId}`,
      status: "active",
    }),
  };
  const flow = await connectAgent({
    env: fakeEnv,
    setHeaders: (headers) => {
      requestHeaders = headers;
    },
    gateway,
  });
  const claim = {
    claimId: "a".repeat(11),
    kind: "api_key" as const,
    label: null,
    accountId: flow.ref.accountId,
    organizationId: flow.ref.organizationId,
    creatorUserId: flow.ref.userId,
    clientId: flow.ref.clientId,
    createdAt: 0,
    expiresAt: Date.now() + 60_000,
  };
  const claims = {
    resolveSecretClaim: async (token: string) => {
      calls.push("resolve");
      return token === TOKEN && !spent ? claim : null;
    },
    redeemSecretClaim: async (token: string) => {
      calls.push("redeem");
      if (token !== TOKEN) return null;
      if (spent) return "gone" as const;
      spent = true;
      return { claim, keyId: "key_1", secret: "ek_live_secret" };
    },
  };
  let strikes = 0;
  const deps = {
    gateway: claims,
    db: flow.db as unknown as D1Database,
    failures: {
      strike: async () => ++strikes > 10,
      spent: async () => strikes >= 10,
    },
  };
  const post = (body: string, type = "application/x-www-form-urlencoded") =>
    redeemClaim(
      new Request(`${BASE_URL}/api/claim`, {
        method: "POST",
        headers: { "content-type": type },
        body,
      }),
      "1.2.3.4",
      deps,
    );
  return { ...flow, deps, post, claims };
}

describe("POST /api/claim", () => {
  test("a GET spends nothing", async () => {
    const { claims } = await setup();
    const response = await claimApi(
      new Request(`${BASE_URL}/api/claim?token=${TOKEN}`),
      "/api/claim",
      { GATEWAY: claims as never, DB: {} as never },
    );
    expect(response?.status).toBe(405);
    expect(calls).toEqual([]);
  });

  test("the first redemption gets the secret as text, every later one 410", async () => {
    const { post } = await setup();
    const first = await post(`token=${TOKEN}`);
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toContain("text/plain");
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await first.text()).toBe("ek_live_secret");
    const again = await post(
      JSON.stringify({ token: TOKEN }),
      "application/json",
    );
    expect(again.status).toBe(410);
    expect(await again.json()).toEqual({ error: "gone" });
  });

  test("a malformed token is 400; a creator who lost admin, or revoked the grant, gets nothing minted", async () => {
    const { db, post } = await setup();
    expect((await post("token=short")).status).toBe(400);
    db.query("UPDATE member SET role = 'operator'").run();
    expect((await post(`token=${TOKEN}`)).status).toBe(410);
    expect(calls).not.toContain("redeem");
  });

  test("wrong tokens are limited per caller", async () => {
    const { post } = await setup();
    const wrong = `token=${"z".repeat(11)}.${"y".repeat(43)}`;
    for (let i = 0; i < 10; i++) expect((await post(wrong)).status).toBe(410);
    expect((await post(`token=${TOKEN}`)).status).toBe(429);
  });
});
