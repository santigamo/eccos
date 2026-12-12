import { env, exports } from "cloudflare:workers";
import { runInDurableObject, reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosGateway } from "../../src/gateway";
import { sha256Hex } from "../../src/encoding";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, SUBSCRIBER_SECRET, SUBSCRIBER_URL, TEST_WABA_ID } from "./helpers";

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

let forwardedBodies: string[] = [];
let forwardedKeys: (string | null)[] = [];
let subscriberStatus = 200;

beforeEach(async () => {
  forwardedBodies = [];
  forwardedKeys = [];
  subscriberStatus = 200;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) !== SUBSCRIBER_URL) return new Response("not found", { status: 404 });
    const body = String(init?.body);
    const headers = new Headers(init?.headers);
    expect(headers.get("x-eccos-signature")).toBe(await signPayload(body, SUBSCRIBER_SECRET));
    forwardedBodies.push(body);
    forwardedKeys.push(headers.get("x-idempotency-key"));
    return new Response("ok", { status: subscriberStatus });
  });
  await bootstrapAccount();
  await holdAlarms();
  await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL, SUBSCRIBER_SECRET: SUBSCRIBER_SECRET });
});

async function postMetaWebhook(value: Record<string, unknown>) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: TEST_WABA_ID, changes: [{ field: "messages", value: { metadata: { phone_number_id: "PNID1" }, ...value } }] }],
  });
  const response = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  expect(response.status).toBe(200);
}

/** Drains the delivery queue and returns every event the subscriber received, signature-checked. */
async function forwardedEvents(): Promise<Record<string, unknown>[]> {
  await runAlarm();
  return forwardedBodies.flatMap((body) => JSON.parse(body).events);
}

describe("forwarded event contract", () => {
  it("stores, stamps and forwards a callback of 150 new events as one delivery", async () => {
    await postMetaWebhook({
      contacts: [{ wa_id: "34600000000", profile: { name: "Ana" } }],
      messages: Array.from({ length: 150 }, (_, i) => ({
        from: "34600000000",
        id: `wamid.BULK${i}`,
        timestamp: "1700000000",
        type: "text",
        text: { body: `m${i}` },
      })),
    });
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.sql.exec("SELECT COUNT(*) AS n FROM inbound_events WHERE delivery_id IS NOT NULL").one().n).toBe(150);
      expect(instance.sql.exec("SELECT COUNT(DISTINCT delivery_id) AS n FROM inbound_events").one().n).toBe(1);
      expect(instance.sql.exec("SELECT COUNT(*) AS n FROM deliveries").one().n).toBe(1);
    });
    expect(await forwardedEvents()).toHaveLength(150);
    expect(forwardedBodies).toHaveLength(1);
  });

  it("forwards a sent status, and a late sent never moves a read message back", async () => {
    await gatewayStub().logOutbound("wamid.OUT", "34600000000", '{"to":"34600000000","type":"text"}', "sent", null, "api", "PNID1");

    await postMetaWebhook({ statuses: [{ id: "wamid.OUT", status: "read", timestamp: "1700000002", recipient_id: "34600000000" }] });
    await postMetaWebhook({ statuses: [{ id: "wamid.OUT", status: "sent", timestamp: "1700000001", recipient_id: "34600000000" }] });

    const events = await forwardedEvents();
    expect(events.map((ev) => ev.type).sort()).toEqual(["read", "sent"]);
    expect(events.find((ev) => ev.type === "sent")).toMatchObject({ transportMessageId: "wamid.OUT", phoneNumberId: "PNID1" });

    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      const row = instance.sql.exec("SELECT status FROM messages WHERE id = 'wamid.OUT'").toArray()[0];
      expect(row?.status).toBe("read");
    });
  });

  it("forwards the payload of template quick replies and interactive replies", async () => {
    await postMetaWebhook({
      contacts: [{ wa_id: "34600000000", profile: { name: "Ana" } }],
      messages: [
        { from: "34600000000", id: "wamid.BTN", timestamp: "1700000000", type: "button", button: { text: "Stop promotions", payload: "STOP_PROMO" }, context: { from: "15550555555", id: "wamid.TPL" } },
        { from: "34600000000", id: "wamid.BR", timestamp: "1700000000", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "poll_yes", title: "Yes" } } },
        { from: "34600000000", id: "wamid.LR", timestamp: "1700000000", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "lang_nl", title: "Nederlands" } } },
        { from: "34600000000", id: "wamid.TXT", timestamp: "1700000000", type: "text", text: { body: "STOP" } },
      ],
    });

    const events = await forwardedEvents();
    const byId = Object.fromEntries(events.map((ev) => [ev.messageId, ev]));
    expect(byId["wamid.BTN"]).toMatchObject({ type: "reply", text: "Stop promotions", payload: "STOP_PROMO", profileName: "Ana", replyTo: "wamid.TPL" });
    expect(byId["wamid.BR"]).toMatchObject({ type: "reply", text: "Yes", payload: "poll_yes" });
    expect(byId["wamid.LR"]).toMatchObject({ type: "reply", text: "Nederlands", payload: "lang_nl" });
    expect(byId["wamid.TXT"]).toEqual({ type: "reply", from: "34600000000", messageId: "wamid.TXT", text: "STOP", at: 1_700_000_000_000, phoneNumberId: "PNID1", profileName: "Ana" });
  });
});

describe("forwarded envelope", () => {
  const STORED = JSON.stringify({
    events: [{ type: "reply", from: "34600000000", messageId: "wamid.OLD", text: "hola", at: 1700000000000, phoneNumberId: "PNID1" }],
  });

  it("sends { wabaId, events }, signed over the sent bytes, keyed by the stored batch", async () => {
    await postMetaWebhook({ messages: [{ from: "34600000000", id: "wamid.ENV", timestamp: "1700000000", type: "text", text: { body: "hi" } }] });
    await runAlarm();
    const stored = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      String(instance.sql.exec("SELECT payload FROM deliveries").one().payload),
    );
    expect(Object.keys(JSON.parse(stored))).toEqual(["events"]);
    expect(forwardedBodies).toEqual([JSON.stringify({ wabaId: TEST_WABA_ID, ...JSON.parse(stored) })]);
    expect(forwardedKeys).toEqual([await sha256Hex(stored)]);
  });

  it("keeps the key of a batch stored before the envelope through failures and a manual retry", async () => {
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(
        `INSERT INTO deliveries (id, phone_number_id, payload, status, attempts, last_error, next_attempt_at, created_at, finished_at)
         VALUES (1, 'PNID1', ?, 'failed', 6, 'subscriber returned 500', 0, ?, ?)`,
        STORED,
        Date.now() - 60_000,
        Date.now() - 1_000,
      );
      expect(instance.retryFailedDeliveries(Date.now() - 120_000, Date.now())).toEqual({ requeued: 1, skippedRedacted: 0 });
    });
    subscriberStatus = 500;
    await runAlarm();
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec("UPDATE deliveries SET next_attempt_at = 0 WHERE id = 1");
    });
    subscriberStatus = 200;
    await runAlarm();

    const key = await sha256Hex(STORED);
    expect(forwardedKeys).toEqual([key, key]);
    expect(forwardedBodies.map((body) => JSON.parse(body))).toEqual([
      { wabaId: TEST_WABA_ID, ...JSON.parse(STORED) },
      { wabaId: TEST_WABA_ID, ...JSON.parse(STORED) },
    ]);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.getDelivery(1)).toMatchObject({ status: "delivered", payload: STORED });
    });
  });
});

describe("business-scoped user ids (BSUID)", () => {
  it("forwards and stores a message from a username user Meta sends without a phone number", async () => {
    await postMetaWebhook({
      messaging_product: "whatsapp",
      contacts: [{ profile: { name: "Ana", username: "@ana" }, user_id: "US.13491208655302741918" }],
      messages: [{ from_user_id: "US.13491208655302741918", id: "wamid.BSUID", timestamp: "1700000000", type: "text", text: { body: "hola" } }],
    });

    const [event] = await forwardedEvents();
    expect(event).toEqual({
      type: "reply",
      from: "US.13491208655302741918",
      fromUserId: "US.13491208655302741918",
      messageId: "wamid.BSUID",
      text: "hola",
      at: 1_700_000_000_000,
      phoneNumberId: "PNID1",
      profileName: "Ana",
    });
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      const row = instance.sql.exec("SELECT wa_id FROM messages WHERE id = 'wamid.BSUID'").toArray()[0];
      expect(row?.wa_id).toBe("US.13491208655302741918");
    });
  });

  it("logs the WABA, keys and missing fields of a message that yields no event, never its values", async () => {
    const log = vi.spyOn(console, "log");
    await postMetaWebhook({
      messaging_product: "whatsapp",
      messages: [{ id: "wamid.NOFROM", timestamp: "1700000000", type: "text", text: { body: "secret text" } }],
    });

    const line = log.mock.calls.map(([arg]) => JSON.parse(String(arg))).find((entry) => entry.event === "webhook_ignored");
    expect(line).toMatchObject({ reason: "no_events", wabaIds: TEST_WABA_ID });
    expect(line.shape).toContain("dropped:text:missing=from;keys=id+text+timestamp+type");
    expect(JSON.stringify(line)).not.toContain("secret text");
  });
});

describe("webhook ingest failure", () => {
  it("answers 503 so Meta retries, and the retry is stored once", async () => {
    const value = { metadata: { phone_number_id: "PNID1" }, messages: [{ from: "34600000000", id: "wamid.RETRY", timestamp: "1700000000", type: "text", text: { body: "hola" } }] };
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: TEST_WABA_ID, changes: [{ field: "messages", value }] }] });
    const post = async () =>
      exports.default.fetch("http://example.com/webhooks/meta", {
        method: "POST",
        headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
        body,
      });

    const ingest = vi.spyOn(EccosGateway.prototype, "ingest").mockImplementationOnce(() => {
      throw new Error("Durable Object storage operation exceeded timeout which caused object to be reset.");
    });
    expect((await post()).status).toBe(503);
    ingest.mockRestore();

    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.sql.exec("SELECT COUNT(*) AS c FROM inbound_events").toArray()[0]!.c).toBe(1);
    });
  });
});
