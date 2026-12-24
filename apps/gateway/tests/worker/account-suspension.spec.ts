import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * The operator's policy suspension (`account-suspension.ts`): sends and bulk answer 403
 * `account_suspended`, forwarding is held, nothing can be connected, and billing never lifts it.
 */

const PLATFORM = "https://platform.example";
const RETURN_URL = `${PLATFORM}/whatsapp/done`;
const GUEST = "34600000001";
const template = { name: "promo", language: { code: "es" } };

let apiKey = "";
let forwarded: string[];
let graph: string[];

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const suspend = (reason: string | null) => rpc().setAccountSuspension(TEST_ACCOUNT_ID, reason);

function call(method: string, path: string, body?: unknown): Promise<Response> {
  return exports.default.fetch(`https://gateway.example${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const sendOne = () => call("POST", `/v1/wabas/${TEST_WABA_ID}/messages`, { to: GUEST, type: "template", template });
const createSession = () => call("POST", "/v1/connect-sessions", { reference: "cli_1", returnUrl: RETURN_URL });

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await holdAlarms();
  await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, true);
  await rpc().setPlatformReturnOrigin(TEST_ACCOUNT_ID, PLATFORM);
  forwarded = [];
  graph = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://account.example/hook") {
      forwarded.push(String(init?.body));
      return new Response("ok");
    }
    graph.push(url);
    if (url.includes("/message_templates")) return Response.json({ data: [{ name: "promo", language: "es", status: "APPROVED", id: "1" }] });
    if (url.endsWith("/messages")) return Response.json({ contacts: [{ wa_id: GUEST }], messages: [{ id: "wamid.1" }] });
    return Response.json({ access_token: "business-token", success: true, data: [] });
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("a suspended account", () => {
  it("answers 403 account_suspended to sends, broadcasts and scheduled sends, over HTTP and from the console", async () => {
    expect(await suspend("policy_violation")).toEqual({ reason: "policy_violation", at: expect.any(Number) });

    const refused = { ok: false, error: "this account is suspended, so it cannot send messages", code: "account_suspended" };
    for (const res of [
      await sendOne(),
      await call("POST", `/v1/wabas/${TEST_WABA_ID}/broadcasts`, { template, recipients: [{ to: GUEST }] }),
      await call("PUT", `/v1/wabas/${TEST_WABA_ID}/scheduled/k1`, { to: GUEST, template, sendAt: Date.now() + 3600_000 }),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual(refused);
    }
    const text = await rpc().sendText({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: GUEST, text: "hola" }, TEST_ACCOUNT_ID);
    expect(text).toEqual({ ok: false, code: "account_suspended", detail: null });
    const file = { format: "image" as const, mimeType: "image/png", bytes: new ArrayBuffer(4) };
    const upload = await rpc().uploadHeaderMedia({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", ...file }, TEST_ACCOUNT_ID);
    expect(upload).toEqual({ ok: false, code: "account_suspended", detail: null });
    expect(graph.filter((url) => url.endsWith("/media"))).toEqual([]);
    expect(graph.filter((url) => url.endsWith("/messages"))).toEqual([]);
  });

  it("stays suspended through any billing update, and sends again once the operator lifts it", async () => {
    await suspend("meta_request");
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active", customerId: "cus_1" });
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" });
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active" });

    expect((await sendOne()).status).toBe(403);
    expect(await cp((i) => i.accountSuspension(TEST_ACCOUNT_ID))).toMatchObject({ reason: "meta_request" });

    expect(await suspend(null)).toBeNull();
    expect((await sendOne()).status).toBe(200);
  });

  it("with a billing pause too: lifting either leaves the other in force, with its own code", async () => {
    const billing = (billingStatus: "active" | "paused") => getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
    await billing("paused");
    await suspend("policy_violation");

    await suspend(null);
    const paused = await sendOne();
    expect(paused.status).toBe(402);
    expect(await paused.json()).toMatchObject({ code: "subscription_required" });
    expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "subscription_required" });

    await suspend("policy_violation");
    await billing("active");
    const suspended = await sendOne();
    expect(suspended.status).toBe(403);
    expect(await suspended.json()).toMatchObject({ code: "account_suspended" });
    expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "account_suspended" });
    expect(graph.filter((url) => url.endsWith("/messages"))).toEqual([]);
  });

  it("refuses a reason that is not a snake_case code", async () => {
    await expect(suspend("Breaks the rules!")).rejects.toThrow(/invalid reason/);
    expect(await cp((i) => i.accountSuspension(TEST_ACCOUNT_ID))).toBeNull();
  });

  it("holds forwarding, keeps a running broadcast waiting, and reports itself in health", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    const created = await call("POST", `/v1/wabas/${TEST_WABA_ID}/broadcasts`, { template, recipients: [{ to: GUEST }] });
    const { broadcast } = (await created.json()) as { broadcast: { id: string } };
    await suspend("policy_violation");

    await gatewayStub().ingest([
      { type: "message", from: GUEST, messageId: "wamid.IN", at: Date.now(), phoneNumberId: "PNID1", messageType: "text", text: "hola" },
    ]);
    await data((i) => i.sql.exec("UPDATE broadcasts SET next_send_at = 0"));
    await runAlarm();

    expect(forwarded).toEqual([]);
    expect(await data((i) => i.sql.exec("SELECT status FROM deliveries").toArray())).toEqual([{ status: "held" }]);
    expect(await data((i) => i.sql.exec("SELECT status FROM broadcasts WHERE id = ?", broadcast.id).one().status)).toBe("running");
    expect(graph.filter((url) => url.endsWith("/messages"))).toEqual([]);
    expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "account_suspended" });
    const health = await call("GET", `/v1/wabas/${TEST_WABA_ID}/health`);
    expect(await health.json()).toMatchObject({ health: "unhealthy", reason: "account_suspended", held: 1 });
  });

  it("connects nothing: no new session, no pre-minted link, no callback, no registration", async () => {
    const minted = (await (await createSession()).json()) as { url: string; sessionId: string };
    const opened = (await (await createSession()).json()) as { url: string; sessionId: string };
    const handoff = await exports.default.fetch(opened.url, { redirect: "manual" });
    const cookie = handoff.headers.getSetCookie().join("; ");
    const state = new URL(opened.url).searchParams.get("state");
    await suspend("policy_violation");

    const session = await createSession();
    expect(session.status).toBe(403);
    expect(await session.json()).toEqual({ ok: false, error: "account_suspended" });

    const link = await exports.default.fetch(minted.url, { redirect: "manual" });
    expect(link.status).toBe(303);
    expect(Object.fromEntries(new URL(link.headers.get("location") ?? "").searchParams)).toEqual({
      session: minted.sessionId,
      connectError: "failed",
    });

    graph = [];
    const back = await exports.default.fetch(`https://gateway.example/connect?code=meta-code&state=${state}`, {
      headers: { cookie },
      redirect: "manual",
    });
    expect(back.status).toBe(303);
    expect(new URL(back.headers.get("location") ?? "").searchParams.get("connectError")).toBe("failed");
    expect(graph).toEqual([]);

    await expect(
      cp((i) =>
        i.beginWabaProvisioningBatch([
          {
            accountId: TEST_ACCOUNT_ID,
            wabaId: "WABA_NEW",
            metaAccessToken: "token",
            callbackUrl: "https://gateway.example/webhooks/meta",
            phones: [{ phoneNumberId: "PN_NEW", displayPhoneNumber: "+34600000009" }],
          },
        ]),
      ),
    ).rejects.toThrow("account suspended by the operator");
    expect(await cp((i) => i.getWabaById("WABA_NEW"))).toBeNull();
  });

  it("refuses every connect path before Meta's exchange: no state minted, no Graph call", async () => {
    const minted = (await (await call("POST", "/connect/start")).json()) as { state: string };
    const fromConsole = await rpc().startConnectForAccountId(TEST_ACCOUNT_ID);
    await suspend("policy_violation");
    graph = [];
    const states = () => cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM connect_states").one().n);
    const before = await states();

    const start = await call("POST", "/connect/start");
    expect(start.status).toBe(403);
    expect(await start.json()).toEqual({ ok: false, error: "account_suspended" });

    const page = await call("GET", "/connect");
    expect(page.status).toBe(400);
    expect(await page.text()).toContain("account suspended");

    const exchange = await call("POST", "/connect/exchange", { code: "meta-code", state: minted.state });
    expect(exchange.status).toBe(403);
    expect(await exchange.json()).toEqual({ ok: false, error: "account_suspended" });

    expect(await rpc().exchangeConnectCodeForAccountId(TEST_ACCOUNT_ID, "meta-code", fromConsole.state)).toEqual({
      ok: false,
      error: "account suspended by the operator",
      code: "failed",
    });
    expect(await states()).toBe(before);
    expect(graph).toEqual([]);
  });
});
