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
const { revokeGrant } = await import("../src/server/agent-grants");

const TOKEN = `${"a".repeat(11)}.${"b".repeat(43)}`;
let calls: string[] = [];
let spent = false;
let refusal: "cancelled" | "write_failed" | null = null;
let link: { accountId?: string; status: string } = { status: "active" };

afterEach(() => {
  calls = [];
  spent = false;
  refusal = null;
  link = { status: "active" };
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
      if (token !== TOKEN) return null;
      return refusal ?? (spent ? ("gone" as const) : claim);
    },
    getOrganizationAccountLink: async (organizationId: string) => ({
      accountId: link.accountId ?? `acct-${organizationId}`,
      status: link.status,
    }),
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
  return { ...flow, deps, post, claims, strikes: () => strikes };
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

  test("a malformed token is 400; a creator who lost admin gets nothing minted", async () => {
    const { db, post } = await setup();
    expect((await post("token=short")).status).toBe(400);
    db.query("UPDATE member SET role = 'operator'").run();
    expect((await post(`token=${TOKEN}`)).status).toBe(410);
    expect(calls).not.toContain("redeem");
  });

  test("a revoked grant gets nothing minted", async () => {
    const { deps, ref, post } = await setup();
    await revokeGrant(deps.db, ref);
    expect((await post(`token=${TOKEN}`)).status).toBe(410);
    expect(calls).not.toContain("redeem");
  });

  test("a workspace whose account link is not active, or points at another account, gets nothing minted", async () => {
    const { post } = await setup();
    link = { status: "pending" };
    expect((await post(`token=${TOKEN}`)).status).toBe(410);
    link = { status: "active", accountId: "acct-other" };
    expect((await post(`token=${TOKEN}`)).status).toBe(410);
    expect(calls).not.toContain("redeem");
  });

  test("a cancelled or failed claim says so, without a strike and without spending anything", async () => {
    const { post, strikes } = await setup();
    refusal = "cancelled";
    const cancelled = await post(`token=${TOKEN}`);
    expect(cancelled.status).toBe(409);
    expect(await cancelled.json()).toEqual({ error: "cancelled" });
    refusal = "write_failed";
    const failed = await post(`token=${TOKEN}`);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ error: "write_failed" });
    expect(strikes()).toBe(0);
    expect(calls).not.toContain("redeem");
  });

  test("a body over 1 KiB is refused before anything is read from it", async () => {
    const { post } = await setup();
    expect((await post(`token=${TOKEN}&pad=${"x".repeat(1024)}`)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  test("wrong tokens are limited per caller", async () => {
    const { post } = await setup();
    const wrong = `token=${"z".repeat(11)}.${"y".repeat(43)}`;
    for (let i = 0; i < 10; i++) expect((await post(wrong)).status).toBe(410);
    expect((await post(`token=${TOKEN}`)).status).toBe(429);
  });
});
