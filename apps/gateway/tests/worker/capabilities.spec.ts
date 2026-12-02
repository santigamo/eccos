import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { syncUnavailableMarker } from "../../src/coexistence";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosControlPlane } from "../../src/control-plane";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, setSendState, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const PHONE = "PNID1";
const GUEST = "34600000001";
const HOUR = 3600_000;
let API_KEY = "";

beforeEach(async () => {
  API_KEY = (await bootstrapAccount()).apiKey;
  await holdAlarms();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const gw = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);

const waba = () => cp((i) => i.getWabaById(TEST_WABA_ID)!);
const send = async () => (await waba()).capabilities.send;

/** Events in, then the alarm that reports them to the control plane. */
async function ingest(...events: WhatsAppCallbackEvent[]) {
  await gw((i) => i.ingest(events));
  await runAlarm();
}

/** A send Eccos made, as every send path logs it. */
const sent = (wamid: string) =>
  gw((i) => i.logOutbound(wamid, GUEST, JSON.stringify({ to: GUEST, type: "text", text: { body: "hi" } }), "sent", null, "api", PHONE));

const status = (type: "sent" | "delivered" | "read", wamid: string, at = Date.now()): WhatsAppCallbackEvent => ({
  type,
  transportMessageId: wamid,
  at,
  phoneNumberId: PHONE,
});
const failed = (wamid: string, errorCode: string, at = Date.now()): WhatsAppCallbackEvent => ({
  type: "failed",
  transportMessageId: wamid,
  at,
  errorCode,
  phoneNumberId: PHONE,
});

/** Meta answers every template lookup APPROVED and every send with the next answer, or a wamid. */
function mockMeta(answers: { status: number; body: unknown }[] = []) {
  let n = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/message_templates")) {
      return Response.json({ data: [{ name: "promo", language: "es", status: "APPROVED", id: "1", components: [] }] });
    }
    if (!url.endsWith("/messages")) return new Response("ok");
    const answer = answers.shift();
    if (answer) return Response.json(answer.body, { status: answer.status });
    n++;
    return Response.json({ contacts: [{ wa_id: GUEST }], messages: [{ id: `wamid.M${n}` }] });
  });
}
const metaSends = (spy: ReturnType<typeof mockMeta>) => spy.mock.calls.filter(([input]) => String(input).endsWith("/messages")).length;

const api = (method: string, path: string, body?: unknown) =>
  exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}${path}`, {
    method,
    headers: { authorization: `Bearer ${API_KEY}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const template = { name: "promo", language: { code: "es" } };

describe("a number's capabilities", () => {
  it("starts unverified, and a new connection resets what the old one proved", async () => {
    await cp((i) => {
      i.sql.exec(
        "UPDATE wabas SET receive_verified_at = 1, send_state = 'blocked', send_block_code = '10', send_changed_at = 2, send_suspect = 1",
      );
    });
    expect((await waba()).readiness).toBe("send_blocked");
    await cp((i) =>
      i.registerWaba({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, metaAccessToken: "new-token", provisioningStatus: "active", phones: [{ phoneNumberId: PHONE }] }),
    );
    const after = await waba();
    expect(after.readiness).toBe("send_unverified");
    expect(after.capabilities).toEqual({
      receive: { status: "unverified", verifiedAt: null },
      send: { status: "unverified", changedAt: null, blockCode: null, suspect: false },
      import: "not_applicable",
    });
  });

  it("evidence noted before a reconnect is not reported for the new connection", async () => {
    await setSendState("unverified");
    await sent("wamid.OLD");
    await gw((i) => {
      i.saveConfig({ CONNECTED_AT: "1" });
      i.ingest([status("delivered", "wamid.OLD"), { type: "reply", from: GUEST, messageId: "wamid.IN", text: "hola", at: 1000 }]);
      i.saveConfig({ CONNECTED_AT: "2" });
    });
    await runAlarm();
    expect((await waba()).capabilities).toMatchObject({ receive: { status: "unverified" }, send: { status: "unverified" } });
  });

  it("a reply proves receiving, once", async () => {
    await setSendState("unverified");
    await ingest({ type: "reply", from: GUEST, messageId: "wamid.IN1", text: "hola", at: 1000 });
    const first = (await waba()).capabilities.receive;
    expect(first.status).toBe("verified");
    await ingest({ type: "reply", from: GUEST, messageId: "wamid.IN2", text: "again", at: 2000 });
    expect((await waba()).capabilities.receive).toEqual(first);
    expect(await send()).toMatchObject({ status: "unverified" });
  });

  it("an echo from the Business app proves receiving", async () => {
    await ingest({ type: "echo", to: GUEST, messageId: "wamid.ECHO", text: "from the app", at: 1000 });
    expect((await waba()).capabilities.receive.status).toBe("verified");
  });

  it("only Meta delivering an own send verifies sending: never the 200, nor a `sent` status", async () => {
    await setSendState("unverified");
    mockMeta();
    expect((await api("POST", "/messages", { to: GUEST, type: "text", text: { body: "hi" } })).headers.get("x-eccos-send-state")).toBe(
      "unverified",
    );
    await ingest(status("sent", "wamid.M1"));
    expect(await send()).toMatchObject({ status: "unverified" });
    // A delivered status of a message Eccos did not send proves nothing.
    await ingest(status("delivered", "wamid.FOREIGN"));
    expect(await send()).toMatchObject({ status: "unverified" });

    await ingest(status("delivered", "wamid.M1", 5000));
    expect(await send()).toEqual({ status: "verified", changedAt: 5000, blockCode: null, suspect: false });
    expect((await waba()).readiness).toBe("ready");
  });

  it("a `failed` status with code 10 after `sent` blocks sending, and a later delivery heals it", async () => {
    await sent("wamid.A");
    await ingest(status("sent", "wamid.A", 1000), failed("wamid.A", "10", 2000));
    expect(await send()).toEqual({ status: "blocked", changedAt: 2000, blockCode: "10", suspect: false });

    // An older delivery does not undo the newer refusal.
    await sent("wamid.B");
    await ingest(status("delivered", "wamid.B", 1500));
    expect(await send()).toMatchObject({ status: "blocked" });

    await ingest(status("delivered", "wamid.B", 3000));
    expect(await send()).toEqual({ status: "verified", changedAt: 3000, blockCode: null, suspect: false });
  });

  it("recipient, window, template and rate errors leave it alone", async () => {
    await sent("wamid.A");
    for (const code of ["131047", "131026", "131049", "132000", "130429"]) await ingest(failed("wamid.A", code));
    expect(await send()).toMatchObject({ status: "verified", blockCode: null });
    mockMeta([{ status: 400, body: { error: { code: 131026, message: "undeliverable" } } }]);
    const res = await api("POST", "/messages", { to: GUEST, type: "text", text: { body: "hi" } });
    expect(res.headers.get("x-eccos-send-state")).toBe("verified");
    await runAlarm();
    expect(await send()).toMatchObject({ status: "verified" });
  });

  it("a send Meta refuses with 131042 blocks it at once, single sends still go out", async () => {
    const meta = mockMeta([{ status: 400, body: { error: { code: 131042, message: "payment" } } }]);
    const refused = await api("POST", "/messages", { to: GUEST, type: "text", text: { body: "hi" } });
    expect(refused.status).toBe(502);
    expect(refused.headers.get("x-eccos-send-state")).toBe("blocked");
    await runAlarm();
    expect(await send()).toMatchObject({ status: "blocked", blockCode: "131042" });

    const again = await api("POST", "/messages", { to: GUEST, type: "text", text: { body: "hi" } });
    expect(again.status).toBe(200);
    expect(again.headers.get("x-eccos-send-state")).toBe("blocked");
    expect(await again.json()).toMatchObject({ sendState: "blocked" });
    expect(metaSends(meta)).toBe(2);
  });

  it("a coexistence sync refused with #10 marks a newly active number suspect", async () => {
    const wabaId = "WABA_SUSPECT";
    await cp(async (i) => {
      await i.beginWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId,
        metaAccessToken: "token",
        callbackUrl: "https://gateway.test/webhooks/meta",
        phones: [{ phoneNumberId: "PN_SUSPECT" }],
        onboardingType: "coexistence",
      });
      const claim = (await i.claimWabaProvisioning(TEST_ACCOUNT_ID, wabaId))!;
      await i.completeWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId,
        revision: claim.revision,
        attempt: claim.attempt,
        success: true,
        coexistence: {
          contactsRequestId: syncUnavailableMarker("not_permitted", "Meta #10: no permission"),
          historyRequestId: "req-history",
          verifiedOnboardingType: "coexistence",
          error: null,
        },
      });
      expect(i.getWabaById(wabaId)?.capabilities).toMatchObject({
        send: { status: "unverified", suspect: true },
        import: "partial",
      });
    });
  });
});

describe("the operator's backfill", () => {
  it("reads each WABA's history and writes only the evidence it is given", async () => {
    await setSendState("unverified");
    await gw((i) => {
      i.ingest([{ type: "reply", from: GUEST, messageId: "wamid.IN", text: "hola", at: 1000 }]);
      i.logOutbound("wamid.OLD", GUEST, JSON.stringify({ to: GUEST, type: "text", text: { body: "x" } }), "sent", null, "api", PHONE);
      i.ingest([status("delivered", "wamid.OLD")]);
      i.logOutbound(null, GUEST, "{}", "failed", JSON.stringify({ error: { code: 131047 } }), "api", PHONE);
    });
    const [row] = await rpc().reviewWabaCapabilities();
    expect(row).toMatchObject({ wabaId: TEST_WABA_ID, status: "active", coexistenceRefused: false });
    expect(row!.facts).toMatchObject({ receivedAt: 1000, block: null, pendingScheduled: 0, runningBroadcasts: 0 });
    expect(row!.facts!.deliveredAt).toBeGreaterThan(0);

    const known = await rpc().applyWabaCapabilities(TEST_WABA_ID, { receivedAt: 1000, send: { state: "blocked", at: 50, blockCode: "10" } }, false);
    expect(known).toEqual({ receive: true, send: "blocked", blockCode: "10" });
  });
});

describe("bulk sending needs a verified number", () => {
  const broadcastBody = { template, recipients: [{ to: GUEST }] };

  it("refuses to start a broadcast or schedule a send with 409", async () => {
    mockMeta();
    await setSendState("unverified");
    const broadcast = await api("POST", "/broadcasts", broadcastBody);
    expect(broadcast.status).toBe(409);
    expect(broadcast.headers.get("x-eccos-send-state")).toBe("unverified");
    expect(await broadcast.json()).toEqual({ ok: false, error: "send_not_verified", sendState: "unverified" });

    await setSendState("blocked", "10");
    const scheduled = await api("PUT", "/scheduled/appt-1", { to: GUEST, template, sendAt: Date.now() + HOUR });
    expect(scheduled.status).toBe(409);
    expect(await scheduled.json()).toEqual({ ok: false, error: "send_blocked", sendState: "blocked" });
    expect(await gw((i) => i.sql.exec("SELECT COUNT(*) AS n FROM scheduled_sends").one().n)).toBe(0);
  });

  it("the console's schedule and broadcast are refused the same way", async () => {
    mockMeta();
    await setSendState("unverified");
    const scheduled = await rpc().scheduleSend(
      { wabaId: TEST_WABA_ID, phoneNumberId: PHONE, to: GUEST, templateName: "promo", languageCode: "es", key: "k1", sendAt: Date.now() + HOUR, expiresAt: Date.now() + 2 * HOUR },
      TEST_ACCOUNT_ID,
    );
    expect(scheduled).toEqual({ ok: false, code: "send_not_verified", detail: null });
    await setSendState("blocked", "131042");
    const broadcast = await rpc().createBroadcast(
      { wabaId: TEST_WABA_ID, phoneNumberId: PHONE, templateName: "promo", languageCode: "es", columns: [], recipients: [{ to: GUEST, values: [] }], idempotencyKey: "b1" },
      TEST_ACCOUNT_ID,
    );
    expect(broadcast).toEqual({ ok: false, code: "send_blocked", detail: null });
  });

  it("holds a due scheduled send while sending is not verified, and sends it once Meta delivers", async () => {
    const meta = mockMeta();
    expect((await api("PUT", "/scheduled/appt-1", { to: GUEST, template, sendAt: Date.now() + HOUR })).status).toBe(201);
    await setSendState("unverified");
    await gw((i) => {
      i.sql.exec("UPDATE scheduled_sends SET next_attempt_at = 0, send_at = 0");
      i.sql.exec("DELETE FROM ops_state WHERE key = 'scheduled_next_tick_at'");
    });
    await runAlarm();
    expect(metaSends(meta)).toBe(0);
    const held = (await (await api("GET", "/scheduled/appt-1")).json()) as { scheduled: Record<string, unknown> };
    expect(held.scheduled).toMatchObject({ status: "pending", attempts: 0, heldReason: "send_not_verified" });

    // An earlier single send gets delivered: the same alarm that reports it sends the held one.
    await sent("wamid.EARLIER");
    await gw((i) => {
      i.sql.exec("DELETE FROM ops_state WHERE key = 'scheduled_next_tick_at'");
      i.ingest([status("delivered", "wamid.EARLIER")]);
    });
    await runAlarm();
    expect(await send()).toMatchObject({ status: "verified" });
    expect(metaSends(meta)).toBe(1);
    const after = (await (await api("GET", "/scheduled/appt-1")).json()) as { scheduled: Record<string, unknown> };
    expect(after.scheduled).toMatchObject({ status: "sent", heldReason: null });
  });

  it("a held send moved to later loses its hold and is not sent early when the number is verified", async () => {
    const meta = mockMeta();
    await api("PUT", "/scheduled/appt-1", { to: GUEST, template, sendAt: Date.now() + HOUR });
    await gw((i) => i.sql.exec("UPDATE scheduled_sends SET held_reason = 'send_not_verified'"));
    const later = Date.now() + 2 * HOUR;
    await api("PUT", "/scheduled/appt-1", { to: GUEST, template, sendAt: later });
    expect(await gw((i) => i.sql.exec("SELECT held_reason FROM scheduled_sends").one().held_reason)).toBeNull();

    await gw((i) => i.sql.exec("UPDATE scheduled_sends SET held_reason = 'send_not_verified'"));
    await setSendState("unverified");
    await sent("wamid.EARLIER");
    await ingest(status("delivered", "wamid.EARLIER"));
    expect(await send()).toMatchObject({ status: "verified" });
    expect(await gw((i) => i.sql.exec("SELECT next_attempt_at FROM scheduled_sends").one().next_attempt_at)).toBe(later);
    expect(metaSends(meta)).toBe(0);
  });

  it("a broadcast retried with its key gets the broadcast back, even once the number is blocked", async () => {
    mockMeta();
    const body = { template, recipients: [{ to: GUEST }] };
    const create = () =>
      exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/broadcasts`, {
        method: "POST",
        headers: { authorization: `Bearer ${API_KEY}`, "content-type": "application/json", "idempotency-key": "bc-1" },
        body: JSON.stringify(body),
      });
    expect((await create()).status).toBe(202);
    await setSendState("blocked", "10");
    expect((await create()).status).toBe(202);
  });

  it("halts a running broadcast once sending is blocked, with the code", async () => {
    const meta = mockMeta();
    const res = await api("POST", "/broadcasts", { template, recipients: [{ to: "34600000001" }, { to: "34600000002" }] });
    const { id } = ((await res.json()) as { broadcast: { id: string } }).broadcast;
    await setSendState("blocked", "131042");
    await gw((i) => i.sql.exec("UPDATE broadcasts SET next_send_at = 0"));
    await runAlarm();
    const halted = (await (await api("GET", `/broadcasts/${id}`)).json()) as { broadcast: Record<string, unknown> };
    expect(halted.broadcast).toMatchObject({ status: "halted", haltReason: expect.stringContaining("131042") });
    expect(metaSends(meta)).toBe(0);
  });

  it("a running broadcast waits while sending is only unverified", async () => {
    const meta = mockMeta();
    const res = await api("POST", "/broadcasts", { template, recipients: [{ to: "34600000001" }] });
    const { id } = ((await res.json()) as { broadcast: { id: string } }).broadcast;
    await setSendState("unverified");
    await gw((i) => i.sql.exec("UPDATE broadcasts SET next_send_at = 0"));
    await runAlarm();
    const waiting = (await (await api("GET", `/broadcasts/${id}`)).json()) as { broadcast: Record<string, unknown> };
    expect(waiting.broadcast).toMatchObject({ status: "running" });
    expect(metaSends(meta)).toBe(0);
  });
});
