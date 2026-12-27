import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addPlatformPermission, type EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { GatewayRPC } from "../../src/rpc";
import worker from "../../src/worker";
import { setNotices } from "./helpers";

/**
 * `POST /v1/connect-sessions`: a platform's customer connects through a one-time link and lands
 * back on the platform with `?session=`. The operator enables the platform; the platform sets its
 * return origin in the console. The return URL is only followed on that origin, and only while it
 * still is.
 */

const ACCOUNT = "acc-platform";
const PLATFORM = "https://platform.example";
const RETURN_URL = `${PLATFORM}/whatsapp/done?step=2`;
const WABA = "WABA_SESSION";

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);

let apiKey = "";

function mockGraph(wabas = [{ wabaId: WABA, phones: [{ id: "PN_SESSION", display_phone_number: "+34 600 000 401" }] }]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/oauth/access_token")) return Response.json({ access_token: "business-token" });
    if (url.includes("/debug_token")) {
      return Response.json({
        data: { granular_scopes: [{ scope: "whatsapp_business_management", target_ids: wabas.map((w) => w.wabaId) }] },
      });
    }
    const waba = wabas.find((candidate) => url.includes(`/${candidate.wabaId}/phone_numbers`));
    if (waba) return Response.json({ data: waba.phones });
    return Response.json({ success: true, data: [] });
  });
}

function createSession(body: unknown, key = apiKey): Promise<Response> {
  return exports.default.fetch("https://gateway.example/v1/connect-sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Creates a session and opens its link, as the customer's browser does: the cookie it gets back. */
async function openSession(reference = "cli_42") {
  const res = await createSession({ reference, returnUrl: RETURN_URL });
  expect(res.status).toBe(201);
  const session = (await res.json()) as { url: string; sessionId: string; expiresAt: number };
  const handoff = await exports.default.fetch(session.url, { redirect: "manual" });
  expect(handoff.status).toBe(302);
  const state = new URL(session.url).searchParams.get("state") ?? "";
  return { ...session, state, cookie: handoff.headers.getSetCookie().join("; ") };
}

function callback(query: string, cookie: string): Promise<Response> {
  return exports.default.fetch(`https://gateway.example/connect?${query}`, { headers: { cookie }, redirect: "manual" });
}

beforeEach(async () => {
  apiKey = (await cp((i) => i.createAccount({ accountId: ACCOUNT }))).apiKey;
  await rpc().setPlatformEnabled(ACCOUNT, true);
  await rpc().setPlatformReturnOrigin(ACCOUNT, PLATFORM);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("POST /v1/connect-sessions", () => {
  it("creates a one-time link for 2 hours whose public session id is not its OAuth state", async () => {
    const before = Date.now();
    const res = await createSession({ reference: "cli_42", returnUrl: RETURN_URL });

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { ok: true; url: string; sessionId: string; expiresAt: number };
    expect(body.sessionId).toMatch(/^cs_[0-9a-f]{32}$/);
    const state = new URL(body.url).searchParams.get("state");
    expect(new URL(body.url).origin + new URL(body.url).pathname).toBe("https://gateway.example/connect");
    expect(state).toBeTruthy();
    expect(body.url).not.toContain(body.sessionId);
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 2 * 3600_000);
    expect(body.expiresAt).toBeLessThanOrEqual(Date.now() + 2 * 3600_000);
    expect(await cp((i) => i.getConnectState(state ?? ""))).toMatchObject({
      accountId: ACCOUNT,
      returnTo: RETURN_URL,
      session: { id: body.sessionId, reference: "cli_42" },
    });
  });

  it.each([
    ["with notices off", false],
    ["with notices on", true],
  ])("is refused to an account without the platform permission, even with a return origin, %s", async (_name, notices) => {
    await rpc().setPlatformEnabled(ACCOUNT, false);
    await setNotices(notices, ACCOUNT);
    expect((await rpc().getAccountWebhook(ACCOUNT)).notices).toBe(notices);

    const res = await createSession({ reference: "cli_42", returnUrl: RETURN_URL });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "platform_not_enabled" });
  });

  it("answers 400 return_origin_not_set to a platform that has not set its return origin", async () => {
    await rpc().setPlatformReturnOrigin(ACCOUNT, null);

    const res = await createSession({ reference: "cli_42", returnUrl: RETURN_URL });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "return_origin_not_set" });
  });

  it("refuses a returnUrl off the exact return origin", async () => {
    for (const returnUrl of [
      "https://evil.example/whatsapp/done",
      "http://platform.example/whatsapp/done",
      "https://app.platform.example/whatsapp/done",
      "https://platform.example:8443/whatsapp/done",
      "https://user:pass@platform.example/whatsapp/done",
      "//platform.example/whatsapp/done",
      "javascript:alert(1)",
      42,
    ]) {
      const res = await createSession({ reference: "cli_42", returnUrl });
      expect(res.status, String(returnUrl)).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "return_url_not_allowed" });
    }
  });

  it("refuses a missing or invalid reference, and an unauthenticated caller", async () => {
    expect((await createSession({ returnUrl: RETURN_URL })).status).toBe(400);
    expect((await createSession({ reference: "", returnUrl: RETURN_URL })).status).toBe(400);
    expect((await createSession({ reference: "a".repeat(129), returnUrl: RETURN_URL })).status).toBe(400);
    expect((await createSession({ reference: "cli_42", returnUrl: RETURN_URL }, "ek_wrong")).status).toBe(401);
  });
});

describe("GatewayRPC.startConnectSession", () => {
  it("applies the same rules on the gateway's public origin, for the MCP server", async () => {
    const session = await rpc().startConnectSession(ACCOUNT, { reference: "cli_42", returnUrl: RETURN_URL });
    expect(session).toMatchObject({ ok: true, url: expect.stringMatching(/^https:\/\/gateway\.example\/connect\?state=/), sessionId: expect.stringMatching(/^cs_/) });

    expect(await rpc().startConnectSession(ACCOUNT, { reference: " ", returnUrl: RETURN_URL })).toEqual({ ok: false, code: "invalid_reference" });
    expect(await rpc().startConnectSession(ACCOUNT, { reference: "cli_42", returnUrl: "https://elsewhere.example/" })).toEqual({
      ok: false,
      code: "return_url_not_allowed",
    });
    await rpc().setPlatformReturnOrigin(ACCOUNT, null);
    expect(await rpc().startConnectSession(ACCOUNT, { reference: "cli_42", returnUrl: RETURN_URL })).toEqual({
      ok: false,
      code: "return_origin_not_set",
    });
    await rpc().setPlatformEnabled(ACCOUNT, false);
    expect(await rpc().startConnectSession(ACCOUNT, { reference: "cli_42", returnUrl: RETURN_URL })).toEqual({
      ok: false,
      code: "platform_not_enabled",
    });
  });

  it("answers connect_unconfigured, not an error, when the gateway has no public origin", async () => {
    const unconfigured = new GatewayRPC(createExecutionContext(), { ...env, GATEWAY_PUBLIC_URL: "" });
    expect(await unconfigured.startConnectSession(ACCOUNT, { reference: "cli_42", returnUrl: RETURN_URL })).toMatchObject({
      ok: false,
      code: "connect_unconfigured",
    });
  });
});

describe("the platform permission", () => {
  it("is enabled and disabled by the operator, keeping the first date and the platform's return origin", async () => {
    const enabledAt = await cp((i) => i.sql.exec("SELECT platform_enabled_at FROM accounts WHERE account_id = ?", ACCOUNT).one().platform_enabled_at);
    expect(await rpc().setPlatformEnabled(ACCOUNT, true)).toBe(enabledAt);
    expect(await rpc().getPlatform(ACCOUNT)).toEqual({ returnOrigin: PLATFORM });

    expect(await rpc().setPlatformEnabled(ACCOUNT, false)).toBeNull();
    expect(await rpc().getPlatform(ACCOUNT)).toBeNull();
    await expect(rpc().setPlatformReturnOrigin(ACCOUNT, PLATFORM)).rejects.toThrow("platform_not_enabled");

    expect(await rpc().setPlatformEnabled(ACCOUNT, true)).toEqual(expect.any(Number));
    expect(await rpc().getPlatform(ACCOUNT)).toEqual({ returnOrigin: PLATFORM });
  });

  it("is what an account with a return origin had before the split", async () => {
    await cp((i) => {
      i.sql.exec("ALTER TABLE accounts DROP COLUMN platform_enabled_at");
      i.sql.exec("INSERT INTO accounts (account_id, name, created_at) VALUES ('acc-plain', 'Plain', 0)");
      addPlatformPermission(i.sql);
    });
    expect(await rpc().getPlatform(ACCOUNT)).toEqual({ returnOrigin: PLATFORM });
    expect(await rpc().getPlatform("acc-plain")).toBeNull();
  });
});

describe("the return origin", () => {
  it("is one https origin with no path or credentials, set and cleared from the console", async () => {
    for (const origin of [
      "http://platform.example",
      "https://platform.example/path",
      "platform.example",
      "https://platform.example/",
      "https://user:pass@platform.example",
    ]) {
      await expect(rpc().setPlatformReturnOrigin(ACCOUNT, origin), origin).rejects.toThrow(/invalid origin/);
    }
    expect(await rpc().setPlatformReturnOrigin(ACCOUNT, " https://other.example:8443 ")).toBe("https://other.example:8443");
    expect(await rpc().getPlatform(ACCOUNT)).toEqual({ returnOrigin: "https://other.example:8443" });
    expect(await rpc().setPlatformReturnOrigin(ACCOUNT, null)).toBeNull();
    expect(await rpc().getPlatform(ACCOUNT)).toEqual({ returnOrigin: null });
  });
});

describe("the connect session's way back", () => {
  it("returns to returnUrl with the session, never the state, and files the WABA under its reference", async () => {
    mockGraph();
    const { state, sessionId, cookie } = await openSession();

    const res = await callback(`code=oauth-code&state=${state}`, cookie);

    expect(res.status).toBe(303);
    const location = res.headers.get("location") ?? "";
    expect(location).toBe(`${RETURN_URL}&session=${sessionId}`);
    expect(location).not.toContain(state);
    const listed = await exports.default.fetch("https://gateway.example/v1/wabas?reference=cli_42", {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    expect(await listed.json()).toEqual({
      ok: true,
      wabas: [
        {
          wabaId: WABA,
          reference: "cli_42",
          status: "active",
          sessionId,
          phones: [{ phoneNumberId: "PN_SESSION", displayPhoneNumber: "+34 600 000 401" }],
        },
      ],
    });
  });

  it("is single-use: a replayed callback goes back with connectError=state", async () => {
    mockGraph();
    const { state, sessionId, cookie } = await openSession();
    expect((await callback(`code=oauth-code&state=${state}`, cookie)).status).toBe(303);

    const replay = await callback(`code=oauth-code&state=${state}`, cookie);

    expect(replay.headers.get("location")).toBe(`${RETURN_URL}&session=${sessionId}&connectError=state`);
    // The link itself, reopened with no state cookie left.
    const reopened = await callback(`state=${state}`, "");
    expect(reopened.headers.get("location")).toBe(`${RETURN_URL}&session=${sessionId}&connectError=state`);
  });

  it("carries a failure code, and Meta's denial, back to the platform", async () => {
    mockGraph([]);
    const failed = await openSession();
    expect((await callback(`code=oauth-code&state=${failed.state}`, failed.cookie)).headers.get("location")).toBe(
      `${RETURN_URL}&session=${failed.sessionId}&connectError=no_waba`,
    );

    const denied = await openSession();
    const res = await callback(`error=access_denied&state=${denied.state}`, denied.cookie);
    expect(res.headers.get("location")).toBe(`${RETURN_URL}&session=${denied.sessionId}&connectError=denied`);
  });

  it("never redirects on a tampered state cookie", async () => {
    mockGraph();
    await openSession();

    for (const cookie of ["eccos_connect_state=forged", "eccos_connect_return=https%3A%2F%2Fevil.example%2F"]) {
      const res = await callback("error=access_denied", cookie);
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
    }
    const res = await callback("code=oauth-code&state=forged", "eccos_connect_state=forged");
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
  });

  it("stops returning once the origin changed or was cleared, or the platform disabled, since the session was created", async () => {
    mockGraph();
    const moved = await openSession();
    await rpc().setPlatformReturnOrigin(ACCOUNT, "https://elsewhere.example");
    const res = await callback(`error=access_denied&state=${moved.state}`, moved.cookie);
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();

    await rpc().setPlatformReturnOrigin(ACCOUNT, PLATFORM);
    const cleared = await openSession();
    await rpc().setPlatformReturnOrigin(ACCOUNT, null);
    expect((await callback(`error=access_denied&state=${cleared.state}`, cleared.cookie)).headers.get("location")).toBeNull();

    await rpc().setPlatformReturnOrigin(ACCOUNT, PLATFORM);
    const disabled = await openSession();
    await rpc().setPlatformEnabled(ACCOUNT, false);
    const done = await callback(`code=oauth-code&state=${disabled.state}`, disabled.cookie);
    expect(done.headers.get("location")).toBeNull();
    expect(await done.text()).toContain(WABA);
  });

  it("stops returning once the session expired", async () => {
    const { state, expiresAt, cookie } = await openSession();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(expiresAt + 1);

    const res = await callback(`error=access_denied&state=${state}`, cookie);

    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
  });
});

describe("with a console: the SDK page, the only path that runs coexistence", () => {
  const CONSOLE = "https://console.example";
  const withConsole = { ...env, CONSOLE_PUBLIC_URL: CONSOLE };
  const open = (url: string) => worker.fetch(new Request(url, { redirect: "manual" }), withConsole, createExecutionContext());
  const sessionRpc = () => new GatewayRPC(createExecutionContext(), withConsole);

  async function session(reference = "cli_42") {
    const created = (await (await createSession({ reference, returnUrl: RETURN_URL })).json()) as { url: string; sessionId: string };
    return { ...created, state: new URL(created.url).searchParams.get("state") ?? "" };
  }

  beforeEach(async () => {
    await cp((i) =>
      i.sql.exec(
        "INSERT INTO organization_accounts (organization_id, account_id, status, created_at) VALUES ('org_platform', ?, 'active', 0)",
        ACCOUNT,
      ),
    );
  });

  it("sends the session's link to the console's connect page, with the state in the fragment and no cookie", async () => {
    const { url, state } = await session();

    const res = await open(url);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${CONSOLE}/connect#session=${state}`);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("still hands a session to Meta's dialog without a console, and a console's own state always", async () => {
    const { url } = await session();
    const res = await exports.default.fetch(url, { redirect: "manual" });
    expect(res.headers.get("location")).toMatch(/^https:\/\/www\.facebook\.com\/v[\d.]+\/dialog\/oauth\?/);

    const started = await sessionRpc().startConnectForAccountId(ACCOUNT, "https://console.example/numbers");
    const own = await open(started.url);
    expect(own.headers.get("location")).toMatch(/^https:\/\/www\.facebook\.com\//);
  });

  it("keeps Meta's dialog for an account with no active organization, and resolves nothing for it or a suspended one", async () => {
    const { url, state } = await session();
    await cp((i) => i.sql.exec("UPDATE organization_accounts SET status = 'removed' WHERE account_id = ?", ACCOUNT));
    expect((await open(url)).headers.get("location")).toMatch(/^https:\/\/www\.facebook\.com\/v[\d.]+\/dialog\/oauth\?/);
    expect(await sessionRpc().resolveConnectSession(state)).toBeNull();

    await cp((i) => i.sql.exec("UPDATE organization_accounts SET status = 'active' WHERE account_id = ?", ACCOUNT));
    expect(await sessionRpc().resolveConnectSession(state)).not.toBeNull();
    await cp((i) => i.setAccountSuspension(ACCOUNT, "abuse"));
    expect(await sessionRpc().resolveConnectSession(state)).toBeNull();
  });

  it("resolves only a live session's state, with the way back for a customer who gives up", async () => {
    const { state, sessionId } = await session();

    expect(await sessionRpc().resolveConnectSession(state)).toEqual({
      accountId: ACCOUNT,
      organizationId: "org_platform",
      canAddNumber: true,
      back: `${RETURN_URL}&session=${sessionId}&connectError=denied`,
    });
    const own = await sessionRpc().startConnectForAccountId(ACCOUNT);
    expect(await sessionRpc().resolveConnectSession(own.state)).toBeNull();
    expect(await sessionRpc().resolveConnectSession("unknown-state")).toBeNull();
  });

  it("exchanges an SDK code with no redirect_uri, files the WABA under the reference and goes back once", async () => {
    mockGraph();
    const { state, sessionId } = await session();

    const done = await sessionRpc().exchangeConnectSessionCode(state, "sdk-code");

    expect(done).toMatchObject({
      result: { ok: true, waba_id: WABA, display_phone_number: "+34 600 000 401" },
      back: `${RETURN_URL}&session=${sessionId}`,
    });
    const tokenCall = vi.mocked(fetch).mock.calls.map(([input]) => String(input)).find((url) => url.includes("/oauth/access_token"));
    expect(tokenCall).toBeDefined();
    expect(new URL(tokenCall ?? "").searchParams.has("redirect_uri")).toBe(false);
    expect(await cp((i) => i.sql.exec("SELECT reference, session_id FROM wabas WHERE waba_id = ?", WABA).one())).toMatchObject({
      reference: "cli_42",
      session_id: sessionId,
    });

    expect(await sessionRpc().exchangeConnectSessionCode(state, "sdk-code")).toEqual({
      result: { ok: false, error: "invalid or expired OAuth state", code: "state" },
      back: `${RETURN_URL}&session=${sessionId}&connectError=state`,
    });
    expect(await sessionRpc().resolveConnectSession(state)).toBeNull();
  });

  it("carries a failure back, never another account's organizations, and never spends a console's state", async () => {
    mockGraph([]);
    const failed = await session();
    expect(await sessionRpc().exchangeConnectSessionCode(failed.state, "sdk-code")).toMatchObject({
      result: { ok: false, code: "no_waba" },
      back: `${RETURN_URL}&session=${failed.sessionId}&connectError=no_waba`,
    });

    const own = await sessionRpc().startConnectForAccountId(ACCOUNT);
    expect(await sessionRpc().exchangeConnectSessionCode(own.state, "sdk-code")).toBeNull();
    expect(await cp((i) => i.getConnectState(own.state))).not.toBeNull();
  });
});
