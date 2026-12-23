import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { sha256Hex } from "../../src/encoding";
import { EccosGateway } from "../../src/gateway";
import { releaseHeldBatches } from "../../src/held-webhooks";
import { RELAY_CONTENT_MAX_AGE_MS, type StorageStamp } from "../../src/relay-storage";
import { registerWabasForToken } from "../../src/routes/connect";
import { GatewayRPC } from "../../src/rpc";
import { purgeRemovedWabas } from "../../src/waba-purge";
import { PURGE_LEASE_MS } from "../../src/waba-removals";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, setSendState, storedTraces, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/** The customer, and what they and the business write: what a relay-only account must not keep. */
const PHONE = "34699112233";
const BSUID = "US.13491208655302741918";
const TEXT = "sentinel text 7f3a";
const SENTINELS = [PHONE, BSUID, TEXT];
const HOUR = 3_600_000;
/** A message id as Meta builds it, with the customer's number inside. */
const messageId = (number: string, tail: string) => `wamid.${btoa(`\x1c\x18${String.fromCharCode(number.length)}${number}\x15\x02\x00${tail}`)}`;

let apiKey: string;
let logged: string[];
let forwarded: string[];
let subscriberStatus: number;
/** Runs once, while the subscriber answers a forward. */
let duringForward: (() => Promise<unknown>) | null;
/** Runs once, before Meta answers a send. */
let duringSend: (() => Promise<unknown>) | null;
/** Meta's next answers to a send; an accepted send with a fresh id once they run out. */
let graphAnswers: Array<{ status: number; body: unknown }>;

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rows = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const storage = () => cp(async (i) => (await i.getWabaById(TEST_WABA_ID))!.storage);

const setMode = (mode: string) =>
  cp((i) => {
    i.sql.exec("UPDATE accounts SET storage_mode = ?, storage_revision = storage_revision + 1 WHERE account_id = ?", mode, TEST_ACCOUNT_ID);
  });
const setStatus = (status: string) =>
  cp((i) => {
    i.sql.exec("UPDATE wabas SET status = ? WHERE waba_id = ?", status, TEST_WABA_ID);
  });

function at(now: number): void {
  vi.useFakeTimers({ now, toFake: ["Date"] });
}

/** Where a sentinel is stored or logged. */
async function traces(): Promise<string[]> {
  const inLog = logged.some((line) => SENTINELS.some((sentinel) => line.includes(sentinel)));
  return [...(await storedTraces(SENTINELS, { waba: TEST_WABA_ID })), ...(inLog ? ["log"] : [])];
}

function change(field: string, value: Record<string, unknown>, phoneNumberId = "PNID1") {
  return { field, value: { messaging_product: "whatsapp", metadata: { display_phone_number: "34600000000", phone_number_id: phoneNumberId }, ...value } };
}

const text = (id: string, extra: Record<string, unknown> = {}) => ({
  contacts: [{ profile: { name: `${TEXT} name` }, wa_id: PHONE, user_id: BSUID }],
  messages: [{ from: PHONE, from_user_id: BSUID, id, timestamp: "1700000000", type: "text", text: { body: TEXT }, ...extra }],
});
const status = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  statuses: [{ id, status: name, timestamp: "1700000100", recipient_id: PHONE, ...extra }],
});

async function post(...changes: unknown[]): Promise<Response> {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: TEST_WABA_ID, changes }] });
  return exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
}

function api(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Response> {
  return exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}${path}`, {
    method: init.method ?? "GET",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", ...init.headers },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}

const sendText = (headers: Record<string, string> = {}) =>
  api("/phones/PNID1/messages", { method: "POST", headers, body: { to: `+${PHONE}`, type: "text", text: { body: TEXT } } });

/** A refusal whose text repeats the recipient and the message, as Meta's can. */
const refusal = (code: number) => ({
  status: 400,
  body: { error: { message: `to ${PHONE}`, type: "OAuthException", code, error_subcode: 33, fbtrace_id: "Trace1", error_data: { details: TEXT } } },
});

beforeEach(async () => {
  logged = [];
  forwarded = [];
  subscriberStatus = 200;
  duringForward = null;
  duringSend = null;
  graphAnswers = [];
  ({ apiKey } = await bootstrapAccount());
  await holdAlarms();
  await setMode("relay");
  await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
  for (const method of ["log", "warn", "error", "info"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
  }
  let sent = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === SUBSCRIBER_URL) {
      forwarded.push(String(init?.body));
      const during = duringForward;
      duringForward = null;
      await during?.();
      return new Response(null, { status: subscriberStatus });
    }
    if (url.includes("/phone_numbers")) return Response.json({ data: [{ id: "PNID1" }, { id: "PNID_LATE", display_phone_number: "+34 600 000 009" }] });
    if (url.includes("/message_templates")) return Response.json({ data: [{ name: "promo", language: "es", status: "APPROVED", components: [] }] });
    if (!url.endsWith("/messages")) return Response.json({ success: true });
    const sending = duringSend;
    duringSend = null;
    await sending?.();
    const answer = graphAnswers.shift() ?? { status: 200, body: { contacts: [{ wa_id: PHONE }], messages: [{ id: `wamid.SENT${++sent}` }] } };
    return Response.json(answer.body, { status: answer.status });
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("a relay-only account keeps no content", () => {
  it("leaves a phone and a text sent through every path in no table, R2 object or log after the 2xx", async () => {
    const answers = [
      await post(
        change("messages", text("wamid.IN1")),
        change("messages", {
          messages: [{ from: PHONE, id: "wamid.IN2", timestamp: "1700000001", type: "image", image: { id: "9001", mime_type: "image/jpeg", caption: TEXT } }],
        }),
        change("smb_message_echoes", {
          message_echoes: [{ from: "34600000000", to: PHONE, id: "wamid.ECHO", timestamp: "1700000002", type: "text", text: { body: TEXT } }],
        }),
      ),
      await post(
        change("history", { history: [{ threads: [{ id: PHONE, messages: [{ from: PHONE, id: "wamid.H", timestamp: "1600000000", type: "text", text: { body: TEXT } }] }] }] }),
        change("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { full_name: TEXT, phone_number: PHONE } }] }),
      ),
      // A number Eccos does not know yet: held, then adopted and released.
      await post(change("messages", text("wamid.LATE"), "PNID_LATE")),
    ];
    await vi.waitFor(async () => expect(await rows("SELECT message_id FROM inbound_events WHERE message_id = 'wamid.LATE'")).toHaveLength(1));
    // While the WABA is not active: held, then released.
    await setStatus("pending");
    answers.push(await post(change("messages", text("wamid.HELD"))));
    expect(await rows("SELECT id FROM held_webhooks")).toHaveLength(1);
    await setStatus("active");
    await releaseHeldBatches(env, TEST_WABA_ID, ["PNID1"], await storage());

    expect((await sendText({ "idempotency-key": `to-${PHONE}` })).status).toBe(200);
    graphAnswers = [refusal(131026)];
    expect((await sendText({ "idempotency-key": `again-${PHONE}` })).status).toBe(502);
    graphAnswers = [{ status: 500, body: refusal(131000).body }];
    expect((await sendText()).status).toBe(502);
    const target = { wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: PHONE };
    await rpc().sendText({ ...target, text: TEXT, idempotencyKey: `console-${PHONE}` }, TEST_ACCOUNT_ID);
    graphAnswers = [refusal(131047)];
    await rpc().sendText({ ...target, text: TEXT, idempotencyKey: `refused-${PHONE}` }, TEST_ACCOUNT_ID);
    await rpc().sendReaction({ ...target, messageId: "wamid.IN1", emoji: "👍" }, TEST_ACCOUNT_ID);
    await rpc().sendTemplateTest({ ...target, to: BSUID, templateName: "promo", languageCode: "es", bodyParams: [TEXT] }, TEST_ACCOUNT_ID);
    graphAnswers = [refusal(132000)];
    await rpc().sendTemplateTest({ ...target, templateName: "promo", languageCode: "es", bodyParams: [TEXT], idempotencyKey: `t-${PHONE}` }, TEST_ACCOUNT_ID);
    answers.push(
      await post(
        change("messages", status("wamid.SENT1", "delivered")),
        change("messages", status("wamid.SENT2", "failed", { errors: [{ code: 131026, title: TEXT, error_data: { details: `to ${PHONE}` } }] })),
      ),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200]);
    // Only what waits for the subscriber holds it.
    expect(await traces()).toEqual(["waba.deliveries"]);

    await runAlarm();

    for (const sentinel of SENTINELS) expect(forwarded.join()).toContain(sentinel);
    expect((await rows("SELECT DISTINCT status FROM deliveries")).map((row) => row.status)).toEqual(["delivered"]);
    for (const event of ["webhook_ingested", "outbound_send", "delivered"]) expect(logged.join()).toContain(`"event":"${event}"`);
    expect(await traces()).toEqual([]);
    for (const table of ["messages", "contacts", "customer_ids", "conversation_reads", "history_media", "media", "sync_payloads", "sync_payload_parts"]) {
      expect(await rows(`SELECT * FROM ${table}`), table).toEqual([]);
    }
    expect(await rows("SELECT payload FROM inbound_events WHERE message_id = 'wamid.IN2'")).toEqual([
      { payload: JSON.stringify({ type: "message", at: 1700000001000, messageId: "wamid.IN2", phoneNumberId: "PNID1", messageType: "image" }) },
    ]);
    expect(await rows("SELECT recipient, request, error FROM outbound_messages WHERE status = 'failed' ORDER BY id LIMIT 1")).toEqual([
      { recipient: "", request: "{}", error: JSON.stringify({ error: { code: 131026, error_subcode: 33, fbtrace_id: "Trace1" } }) },
    ]);
  });

  it("drops failed, undelivered and held content 72 hours after receiving it", async () => {
    const start = Date.now();
    subscriberStatus = 500;
    await post(change("messages", text("wamid.FAILED")));
    for (let hour = 0; hour < 4; hour++) {
      at(start + hour * HOUR);
      await runAlarm();
    }
    await cp((i) => i.setAccountSuspension(TEST_ACCOUNT_ID, "policy_violation"));
    await post(change("messages", text("wamid.PAUSED")));
    await runAlarm();
    await cp((i) => i.setAccountSuspension(TEST_ACCOUNT_ID, null));
    await post(change("messages", text("wamid.PENDING")));
    await setStatus("pending");
    await post(change("messages", text("wamid.HELD")));
    expect((await rows("SELECT status FROM deliveries ORDER BY id")).map((row) => row.status)).toEqual(["failed", "held", "pending"]);
    expect(await traces()).toEqual(["waba.deliveries", "waba.held_webhooks"]);

    at(start + 3 * HOUR + RELAY_CONTENT_MAX_AGE_MS + 60_000);
    await runAlarm();

    expect(await traces()).toEqual([]);
    expect(await rows("SELECT status, payload FROM deliveries")).toEqual([{ status: "failed", payload: "" }]);
  });

  it("wakes an idle WABA for a failed batch's content", async () => {
    const start = Date.now();
    at(start);
    subscriberStatus = 500;
    await post(change("messages", text("wamid.IDLE")));
    for (let hour = 0; hour < 4; hour++) {
      at(start + hour * HOUR);
      await runAlarm();
    }

    expect(await data((_, state) => state.storage.getAlarm())).toBe(start + RELAY_CONTENT_MAX_AGE_MS + 1);
  });

  describe("past its 72 hours, before any alarm runs", () => {
    /** One batch stored now and left in `state`, read again once it is too old. */
    async function expired(state: "failed" | "held" | "waiting"): Promise<void> {
      const start = Date.now();
      at(start);
      if (state === "waiting") await setStatus("pending");
      await post(change("messages", text("wamid.OLD")));
      if (state === "waiting") await setStatus("active");
      else await data((i) => i.sql.exec("UPDATE deliveries SET status = ?", state).toArray());
      at(start + RELAY_CONTENT_MAX_AGE_MS + 1);
    }

    it("retryDelivery refuses it", async () => {
      await expired("failed");
      const id = (await rows("SELECT id FROM deliveries"))[0]!.id as number;
      expect(await rpc().retryDelivery(id, TEST_WABA_ID, TEST_ACCOUNT_ID)).toEqual({ ok: false, previousStatus: "failed" });
      expect(await rows("SELECT status, payload FROM deliveries")).toEqual([{ status: "failed", payload: "" }]);
    });

    it("retryFailedDeliveries skips it", async () => {
      await expired("failed");
      expect(await rpc().retryFailedDeliveries({ from: 0, to: Date.now() }, TEST_WABA_ID, TEST_ACCOUNT_ID)).toEqual({ requeued: 0, skippedRedacted: 1 });
      expect(await rows("SELECT status, payload FROM deliveries")).toEqual([{ status: "failed", payload: "" }]);
    });

    it("replayHeldEvents finds nothing", async () => {
      await expired("held");
      expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: true, replayed: 0 });
      expect(await rows("SELECT id FROM deliveries")).toEqual([]);
    });

    it("releaseHeld ingests nothing", async () => {
      await expired("waiting");
      expect(await gatewayStub().releaseHeld(["PNID1"], await storage())).toEqual({ released: 0, discarded: 0 });
      expect(await rows("SELECT id FROM held_webhooks")).toEqual([]);
      expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
    });
  });

  it("counts a released batch's 72 hours from when it was held", async () => {
    const start = Date.now();
    at(start);
    await setStatus("pending");
    await post(change("messages", text("wamid.HELD")));
    await setStatus("active");
    at(start + 71 * HOUR);
    await releaseHeldBatches(env, TEST_WABA_ID, ["PNID1"], await storage());

    expect(await rows("SELECT status, created_at FROM deliveries")).toEqual([{ status: "pending", created_at: start }]);
  });

  it("drops a sync webhook but still records that history sharing is off", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET onboarding_type = 'coexistence' WHERE waba_id = ?", TEST_WABA_ID).toArray());

    expect((await post(change("history", { history: [{ errors: [{ code: 2593109, message: TEXT }] }] }))).status).toBe(200);

    expect(await cp((i) => i.sql.exec("SELECT history_sync_request_id AS id FROM wabas").one().id)).toBe("unavailable:history_sharing_off");
    expect(await rows("SELECT id FROM sync_payloads")).toEqual([]);
    expect(await traces()).toEqual([]);
  });

  it("erases a customer from what waits to be delivered, by phone or by BSUID, and does not note the number", async () => {
    await post(change("messages", text("wamid.PAIR")));
    await post(change("messages", { messages: [{ from_user_id: BSUID, id: "wamid.BSUID", timestamp: "1700000001", type: "text", text: { body: TEXT } }] }));
    expect(await rows("SELECT id FROM deliveries")).toHaveLength(2);

    expect((await api("/privacy/erasure", { method: "POST", body: { phone: `+${PHONE}` } })).status).toBe(200);

    expect(await traces()).toEqual([]);
    expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
    expect(await rows("SELECT digits FROM erased_numbers")).toEqual([]);
  });

  it("erases a customer's delivered messages and sends by the number in their ids, and nobody else's", async () => {
    const [mine, sent, status, other] = [messageId(PHONE, "IN"), messageId(PHONE, "OUT"), messageId(PHONE, "OLD"), messageId("34600000099", "IN")];
    await data((i) => {
      for (const id of [mine, other]) {
        i.sql.exec("INSERT INTO inbound_events (type, message_id, payload, received_at) VALUES ('reply', ?, ?, 1)", id, JSON.stringify({ type: "reply", messageId: id }));
      }
      i.sql.exec("INSERT INTO inbound_events (type, transport_message_id, payload, received_at) VALUES ('read', ?, '{}', 1)", status);
      i.sql.exec("INSERT INTO outbound_messages (transport_message_id, recipient, request, status, created_at) VALUES (?, '', '{}', 'sent', 1)", sent);
    });

    const res = await api("/privacy/erasure", { method: "POST", body: { phone: `+${PHONE}` } });

    expect(await res.json()).toMatchObject({ ok: true, counts: { inboundEventsDeleted: 2, outboundMessagesDeleted: 1 } });
    expect(await rows("SELECT message_id FROM inbound_events")).toEqual([{ message_id: other }]);
    expect(await rows("SELECT id FROM outbound_messages")).toEqual([]);
  });

  it("never erases someone else's conversation by the number in an id", async () => {
    const [id, queued] = [messageId(PHONE, "THEIRS"), messageId(PHONE, "QUEUED")];
    const other = "34600000099";
    const event = JSON.stringify({ type: "reply", from: other, messageId: id });
    await data((i) => {
      i.sql.exec("INSERT INTO inbound_events (type, message_id, payload, received_at) VALUES ('reply', ?, ?, 1)", id, event);
      i.sql.exec("INSERT INTO messages (id, wa_id, direction, origin, type, at, created_at) VALUES (?, ?, 'in', 'live', 'text', 1, 1)", id, other);
      i.sql.exec(
        "INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES (?, 'pending', 0, ?, ?)",
        JSON.stringify({ events: [JSON.parse(event), { type: "read", transportMessageId: queued }] }),
        Date.now() + HOUR,
        Date.now(),
      );
    });

    expect((await api("/privacy/erasure", { method: "POST", body: { phone: PHONE } })).status).toBe(200);

    expect(await rows("SELECT message_id FROM inbound_events")).toEqual([{ message_id: id }]);
    expect(await rows("SELECT wa_id FROM messages")).toEqual([{ wa_id: other }]);
    // Of the waiting batch, only the status that names nobody goes.
    expect((await rows("SELECT payload FROM deliveries")).map((row) => JSON.parse(row.payload as string).events)).toEqual([[JSON.parse(event)]]);
  });
});

describe("an erasure with raw sync payloads left from a full period", () => {
  const capture = (id: string) =>
    data((i) =>
      i.captureSyncPayload(
        ["history"],
        JSON.stringify({
          entry: [{ id: TEST_WABA_ID, changes: [change("history", { history: [{ threads: [{ id: PHONE, messages: [text(id).messages[0]] }] }] })] }],
        }),
      ),
    );

  it.each([
    ["does not note the number when all were applied", false, []],
    ["notes the number and its BSUID while one is pending", true, [{ digits: PHONE }, { digits: BSUID }]],
  ])("%s", async (_name, pending, noted) => {
    await setMode("full");
    await capture("wamid.APPLIED");
    await runAlarm();
    if (pending) await capture("wamid.PENDING");
    await setMode("relay");

    expect(await rpc().eraseByPhone(PHONE, TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });

    expect(await rows("SELECT id FROM sync_payloads")).toHaveLength(pending ? 1 : 0);
    expect(await rows("SELECT digits FROM erased_numbers ORDER BY digits")).toEqual(noted);
  });
});

describe("content that comes back or goes while it waits", () => {
  it("queues only the new events of a callback that repeats a delivered one", async () => {
    await post(change("messages", text("wamid.IN1")));
    await runAlarm();
    await post(change("messages", text("wamid.IN1")), change("messages", text("wamid.IN2")));
    await runAlarm();

    expect(forwarded.map((body) => JSON.parse(body).events.map((ev: { messageId: string }) => ev.messageId))).toEqual([["wamid.IN1"], ["wamid.IN2"]]);
  });

  it.each(["full", "relay"])("does not forward what was erased after the drain read it, in %s mode", async (mode) => {
    await setMode(mode);
    const other = { from: "34600000077", timestamp: "1700000000", type: "text", text: { body: "kept" } };
    // More than the drain sends at a time, so the last two are still in memory while the first goes out.
    for (let n = 0; n < 6; n++) await post(change("messages", { messages: [{ ...other, id: `wamid.O${n}` }] }));
    await post(change("messages", text("wamid.ERASED")));
    await post(change("messages", text("wamid.MIXED")), change("messages", { messages: [{ ...other, id: "wamid.KEPT" }] }));
    const gateway = await data((i) => i);
    duringForward = () => gateway.eraseByPhone(PHONE);

    await runAlarm();
    await runAlarm();

    expect(forwarded.join()).toContain("wamid.KEPT");
    for (const erased of [TEXT, "wamid.ERASED", "wamid.MIXED"]) expect(forwarded.join()).not.toContain(erased);
  });

  it("does not forward what passed its 72 hours after the drain read it", async () => {
    const start = Date.now();
    at(start);
    // More than the drain sends at a time.
    for (let n = 0; n < 8; n++) await post(change("messages", text(`wamid.S${n}`)));
    at(start + RELAY_CONTENT_MAX_AGE_MS);
    duringForward = async () => at(start + RELAY_CONTENT_MAX_AGE_MS + 1);

    await runAlarm();
    expect(forwarded.length).toBeGreaterThan(0);
    expect(forwarded.length).toBeLessThan(8);
    await runAlarm();

    expect(forwarded.length).toBeLessThan(8);
    expect(await traces()).toEqual([]);
  });

  it.each(["pending", "failed", "held"])("erases a number that only Meta's error text names, from %s content", async (state) => {
    const failed = (id: string, details: string) => change("messages", status(id, "failed", { errors: [{ code: 131026, title: "x", error_data: { details } }] }));
    await post(failed("wamid.F1", `131026 ${PHONE} is not on WhatsApp`));
    await post(failed("wamid.F2", "could not send to +34 699-11 22 33."));
    await post(failed("wamid.F3", `another number, 1${PHONE}`));
    await data((i) => i.sql.exec("UPDATE deliveries SET status = ?", state).toArray());

    expect(await rpc().eraseByPhone(`+${PHONE}`, TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });

    const left = (await rows("SELECT payload FROM deliveries WHERE payload != ''")).map((row) => String(row.payload));
    expect(left).toHaveLength(1);
    expect(left[0]).toContain("wamid.F3");
  });

  it("erases by Meta's error text only the customer it names, from the event log too", async () => {
    await setMode("full");
    const spaced = PHONE.replace(/^(...)(...)/, "$1-$2-");
    const texts = [`could not send to +${spaced}`, `could not send to +1 ${spaced}`, `1-${spaced} is not on WhatsApp`, "(#131026) Message undeliverable"];
    for (const [n, details] of texts.entries()) {
      await post(change("messages", status(`wamid.F${n}`, "failed", { errors: [{ code: 131026, title: "x", error_data: { details } }] })));
    }
    const left = async (table: string) => (await rows(`SELECT payload FROM ${table} WHERE payload != ''`)).map((row) => /wamid\.F\d/.exec(String(row.payload))?.[0]);

    for (const key of [`+${PHONE}`, "131026"]) {
      expect(await rpc().eraseByPhone(key, TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
    }

    for (const table of ["inbound_events", "deliveries"]) expect(await left(table)).toEqual(["wamid.F1", "wamid.F2", "wamid.F3"]);
  });

  it("brings an alarm set for later forward when it holds a batch, during an alarm too", async () => {
    const later = Date.now() + 30 * 24 * HOUR;
    const hold = (i: EccosGateway, id: string) => i.hold("PNID1", [{ type: "reply", from: PHONE, messageId: id, text: TEXT, at: 1 }]);
    await data((_, state) => state.storage.setAlarm(later));
    await data((i) => hold(i, "wamid.H1"));
    expect(await data((_, state) => state.storage.getAlarm())).toBeLessThanOrEqual(Date.now() + HOUR);

    await data((i) => {
      i.sql.exec("DELETE FROM held_webhooks");
      // The alarm's last step, after every other read.
      const steps = i as unknown as { mediaStep: () => Promise<{ wakeAt: number; due: number }> };
      steps.mediaStep = async () => {
        await hold(i, "wamid.H2");
        return { wakeAt: later, due: 0 };
      };
    });
    await runAlarm();
    expect(await data((_, state) => state.storage.getAlarm())).toBeLessThanOrEqual(Date.now() + HOUR);
  });
});

describe("a WABA's object with no mode or owner stamped", () => {
  const reply = { type: "reply" as const, from: PHONE, messageId: "wamid.R", text: TEXT, at: Date.now() };
  const routeDown = () => vi.spyOn(EccosControlPlane.prototype, "forwardingRoute").mockRejectedValue(new Error("control plane down"));
  const alarmAt = () => data((_, state) => state.storage.getAlarm());
  const due = (key: string, sendAt: number) =>
    data((i) => void i.sql.exec(
      `INSERT INTO scheduled_sends (account_id, key, phone_number_id, recipient, template_name, language, status, send_at, expires_at, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, 'PNID1', ?, 'promo', 'es', 'pending', ?, 9e12, ?, 1, 1)`, TEST_ACCOUNT_ID, key, PHONE, sendAt, sendAt));

  beforeEach(async () => {
    await setMode("full");
    await data((i) => void i.sql.exec("DELETE FROM ops_state WHERE key IN ('storage', 'owner_account')"));
  });

  it("refuses what would store content, and claims no send key, when the call carries no mode", async () => {
    await data(async (i) => {
      expect(() => i.ingest([reply])).toThrow("storage mode unresolved");
      expect(() => i.claimSendKey(TEST_ACCOUNT_ID, "k", "hash")).toThrow("storage mode unresolved");
      await expect(i.hold("PNID1", [reply])).rejects.toThrow("storage mode unresolved");
      await expect(i.captureSyncPayload(["history"], TEXT)).rejects.toThrow("storage mode unresolved");
    });
    expect(await traces()).toEqual([]);
    expect(await rows("SELECT key FROM send_keys")).toEqual([]);
  });

  it("records a send Meta has already accepted, without its content, rather than fail", async () => {
    await gatewayStub().logOutbound("wamid.O", PHONE, JSON.stringify({ type: "text", text: { body: TEXT } }), "sent", null, "api", "PNID1");
    await data((i) => void i.sql.exec("INSERT INTO send_keys (account_id, key, body_hash, result, created_at) VALUES (?, 'k', 'hash', NULL, ?)", TEST_ACCOUNT_ID, Date.now()));
    await gatewayStub().settleSendKey(TEST_ACCOUNT_ID, "k", JSON.stringify({ status: 502, body: { ok: false, error: refusal(131026).body } }));

    expect(await rows("SELECT transport_message_id AS id, status, recipient FROM outbound_messages")).toEqual([{ id: "wamid.O", status: "sent", recipient: "" }]);
    expect(JSON.parse(String((await rows("SELECT result FROM send_keys"))[0]!.result))).toMatchObject({ status: 502, body: { error: { error: { code: 131026 } } } });
    expect(await traces()).toEqual([]);
  });

  it("sends from the API with the mode the request read, stored in full", async () => {
    expect((await sendText({ "idempotency-key": "k" })).status).toBe(200);
    expect(await rows("SELECT id, text FROM messages")).toEqual([{ id: "wamid.SENT1", text: TEXT }]);
  });

  it("an alarm that cannot learn the mode sends nothing and comes back, then sends once", async () => {
    await due("due", 1);
    await due("next", Date.now() + HOUR);
    const down = routeDown();
    await runAlarm();
    expect(await rows("SELECT status FROM scheduled_sends")).toEqual([{ status: "pending" }, { status: "pending" }]);
    expect(await alarmAt()).toBeLessThanOrEqual(Date.now() + 60_000);

    down.mockRestore();
    await runAlarm();
    await runAlarm();

    expect(await rows("SELECT key, status FROM scheduled_sends ORDER BY key")).toEqual([{ key: "due", status: "sent" }, { key: "next", status: "pending" }]);
    expect(await rows("SELECT recipient FROM outbound_messages")).toEqual([{ recipient: PHONE }]);
  });

  it("an alarm goes on sweeping, and wakes with the sweep, for a WABA nobody owns", async () => {
    await due("later", 1);
    await cp((i) => void i.sql.exec("DELETE FROM wabas"));
    await data((i) => {
      const old = Date.now() - 400 * 24 * HOUR;
      i.sql.exec("INSERT INTO inbound_events (type, message_id, payload, received_at) VALUES ('reply', 'wamid.OLD', '{}', ?)", old);
    });

    await runAlarm();

    expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
    const next = (await alarmAt())!;
    expect(next).toBeGreaterThan(Date.now() + 60_000);
    expect(next).toBeLessThanOrEqual(Date.now() + HOUR);
  });

  it("takes a broadcast and a scheduled send from a Worker that does not pass the mode it read", async () => {
    for (const method of ["createBroadcast", "putScheduled"] as const) {
      const original = EccosGateway.prototype[method] as (input: object) => Promise<never>;
      vi.spyOn(EccosGateway.prototype, method).mockImplementation(function (this: EccosGateway, input: object) {
        return original.call(this, { ...input, storage: undefined });
      });
    }
    const template = { name: "promo", language: { code: "es" } };
    expect((await api("/broadcasts", { method: "POST", body: { template, recipients: [{ to: PHONE }] } })).status).toBe(202);
    expect((await api("/scheduled/k", { method: "PUT", body: { to: PHONE, template, sendAt: Date.now() + HOUR } })).status).toBe(201);
  });
});

describe("content received in relay-only once the account is back to full", () => {
  const state = () => rows("SELECT status, payload LIKE '%sentinel%' AS content FROM deliveries ORDER BY id");

  it("is emptied on the 2xx, unlike what arrived since", async () => {
    await post(change("messages", text("wamid.RELAY")));
    await setMode("full");
    await post(change("messages", text("wamid.FULL")));
    await runAlarm();

    expect(forwarded.join()).toContain("wamid.RELAY");
    expect(await state()).toEqual([{ status: "delivered", content: 0 }, { status: "delivered", content: 1 }]);
    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.FULL" }]);
  });

  it.each(["failed", "held"])("is emptied when a %s batch is retried or replayed, and stays out of the conversations", async (status) => {
    await post(change("messages", text("wamid.RELAY")));
    await data((i) => void i.sql.exec("UPDATE deliveries SET status = ?", status));
    await setMode("full");
    if (status === "held") expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: true, replayed: 1 });
    else expect(await rpc().retryFailedDeliveries({ from: 0, to: Date.now() }, TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ requeued: 1 });
    await runAlarm();

    expect(forwarded.join()).toContain(TEXT);
    expect(await state()).toEqual([{ status: "delivered", content: 0 }]);
    expect(await rows("SELECT id FROM messages")).toEqual([]);
    expect(await traces()).toEqual([]);
  });

  it("is released from the hold with the date it arrived, stored nowhere else", async () => {
    const start = Date.now();
    at(start);
    await setStatus("pending");
    await post(change("messages", text("wamid.HELD")));
    await setStatus("active");
    await setMode("full");
    at(start + HOUR);
    await releaseHeldBatches(env, TEST_WABA_ID, ["PNID1"], await storage());

    expect(await rows("SELECT created_at, relay FROM deliveries")).toEqual([{ created_at: start, relay: 1 }]);
    await runAlarm();
    expect(forwarded.join()).toContain(TEXT);
    expect(await traces()).toEqual([]);
  });

  it("a release or a retry that read the mode before the switch leaves what arrived since in full", async () => {
    const before = await storage();
    const hold = async (messageId: string) =>
      gatewayStub().hold("PNID1", [{ type: "reply", from: PHONE, messageId, text: TEXT, at: 1 }], await storage());
    await hold("wamid.RELAY");
    await setMode("full");
    await hold("wamid.FULL");

    expect(await gatewayStub().releaseHeld(["PNID1"], before)).toEqual({ released: 2, discarded: 0 });

    expect(await rows("SELECT id, text FROM messages")).toEqual([{ id: "wamid.FULL", text: TEXT }]);
    expect(await rows("SELECT relay FROM deliveries ORDER BY id")).toEqual([{ relay: 1 }, { relay: 0 }]);
    expect(await gatewayStub().retryDelivery(2, before)).toMatchObject({ ok: true });
    expect(await rows("SELECT relay FROM deliveries ORDER BY id")).toEqual([{ relay: 1 }, { relay: 0 }]);
  });

  it("is gone at 72 hours, with an alarm set for it, and what arrived in full is not", async () => {
    const start = Date.now();
    at(start);
    for (const id of ["wamid.R1", "wamid.R2", "wamid.R3"]) await post(change("messages", text(id)));
    await data((i) => void i.sql.exec("UPDATE deliveries SET status = CASE id WHEN 1 THEN 'failed' WHEN 2 THEN 'held' ELSE status END, next_attempt_at = 9e15"));
    await setStatus("pending");
    await post(change("messages", text("wamid.R4")));
    await setStatus("active");
    await setMode("full");
    at(start + 1);
    // Not a webhook, which would release the held batch.
    await gatewayStub().ingest([{ type: "reply", from: PHONE, messageId: "wamid.FULL", text: TEXT, at: 1 }], await storage());
    await data((i) => void i.sql.exec("UPDATE deliveries SET status = 'failed' WHERE relay = 0"));
    await runAlarm();
    at(start + RELAY_CONTENT_MAX_AGE_MS - 1);
    await runAlarm();
    expect(await data((_, alarm) => alarm.storage.getAlarm())).toBeLessThanOrEqual(start + RELAY_CONTENT_MAX_AGE_MS + 1);

    at(start + RELAY_CONTENT_MAX_AGE_MS + 1);
    await runAlarm();

    expect(await state()).toEqual([{ status: "failed", content: 0 }, { status: "failed", content: 1 }]);
    expect(await rows("SELECT id FROM held_webhooks")).toEqual([]);
  });

  it("covers a platform notice too", async () => {
    await gatewayStub().acceptNotice(1, TEST_ACCOUNT_ID, { type: "waba_suspended", at: 1 }, await storage());
    expect(await rows("SELECT relay FROM deliveries")).toEqual([{ relay: 1 }]);
  });

  it("is marked too when an earlier release stored it, once the object starts again", async () => {
    await post(change("messages", text("wamid.RELAY")));
    await data((i) => {
      i.sql.exec("UPDATE deliveries SET relay = 0");
      (i as unknown as { initSchema: () => void }).initSchema();
    });
    expect(await rows("SELECT relay FROM deliveries")).toEqual([{ relay: 1 }]);
  });
});

describe("the mode a write runs in", () => {
  it.each([
    ["the control plane is down", () => void vi.spyOn(EccosControlPlane.prototype, "getWabaById").mockRejectedValue(new Error("control plane down"))],
    ["the account's mode is not one Eccos knows", () => setMode("partial")],
  ])("answers 5xx and stores nothing when %s", async (_, fail) => {
    await fail();

    expect((await post(change("messages", text("wamid.X")))).status).toBe(503);
    expect((await post(change("history", { history: [{ threads: [{ id: PHONE, messages: [] }] }] }))).status).toBe(503);

    expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
    expect(await traces()).toEqual([]);
  });

  it("does not go back for a request in flight when the mode changed, and follows a later change for what arrives after it", async () => {
    const before = { ...(await storage()), mode: "full" as const, revision: 0 };
    await post(change("messages", text("wamid.RELAY")));
    await gatewayStub().ingest([{ type: "reply", from: PHONE, messageId: "wamid.STALE", text: TEXT, at: 1 }], before);
    await expect(data((i) => i.captureSyncPayload(["history"], TEXT, undefined, before))).rejects.toThrow("relay_only");
    expect(await rows("SELECT id FROM messages")).toEqual([]);

    await setMode("full");
    await post(change("messages", text("wamid.FULL")));
    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.FULL" }]);
    await runAlarm();
    expect(await rows("SELECT payload != '' AS kept FROM deliveries ORDER BY id")).toEqual([{ kept: 0 }, { kept: 0 }, { kept: 1 }]);
  });

  it("runs another account's write in the stricter mode without stamping it, and takes that account's once it claims the object", async () => {
    const reply = (messageId: string) => [{ type: "reply" as const, from: PHONE, messageId, text: TEXT, at: 1 }];
    await setMode("full");
    const mine = await storage();
    const next: StorageStamp = { accountId: "next-account", mode: "relay", revision: 0 };
    await gatewayStub().claimOwner(TEST_ACCOUNT_ID, null, mine);
    await gatewayStub().ingest(reply("wamid.NEXT"), next);
    await gatewayStub().ingest(reply("wamid.MINE"));
    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.MINE" }]);

    await gatewayStub().claimOwner("next-account", null, next);
    await gatewayStub().ingest(reply("wamid.LATE"), mine);
    expect(await rows("SELECT message_id FROM inbound_events")).toEqual([{ message_id: "wamid.LATE" }]);
    expect(await rows("SELECT id FROM messages")).toEqual([]);
  });

  it("keeps a write that began in relay-only without content when it lands after the switch to full", async () => {
    const before = await storage();
    await setMode("full");
    await gatewayStub().adoptStorage(await storage());
    const reply = (messageId: string) => [{ type: "reply" as const, from: PHONE, messageId, text: TEXT, at: 1 }];

    await gatewayStub().ingest(reply("wamid.ROUTED"), before);
    await gatewayStub().hold("PNID1", reply("wamid.HOLD"), before);
    await gatewayStub().logOutbound("wamid.SENT", PHONE, JSON.stringify({ type: "text", text: { body: TEXT } }), "sent", null, "api", "PNID1", PHONE, undefined, before);

    expect(await rows("SELECT id FROM messages")).toEqual([]);
    expect(await rows("SELECT recipient FROM outbound_messages")).toEqual([{ recipient: "" }]);
    expect(await rows("SELECT relay FROM deliveries UNION ALL SELECT relay FROM held_webhooks")).toEqual([{ relay: 1 }, { relay: 1 }]);
    // The mode itself did not go back.
    await gatewayStub().ingest(reply("wamid.FULL"), await storage());
    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.FULL" }]);
  });

  it.each(["hold", "holdUnknownPhone"] as const)("%s keeps relay-only's rules when the mode goes to full while the batch waits", async (method) => {
    const stale = { ...(await storage()), mode: "full" as const, revision: 0 };
    await gatewayStub().adoptStorage(await storage());
    await setMode("full");
    const full = await storage();
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "digest").mockImplementationOnce(async (algorithm, bytes) => {
      await gatewayStub().adoptStorage(full);
      return digest(algorithm, bytes);
    });

    await gatewayStub()[method]("PNID1", [{ type: "reply", from: PHONE, messageId: "wamid.H", text: TEXT, at: 1 }], stale);

    expect(await rows("SELECT relay FROM held_webhooks")).toEqual([{ relay: 1 }]);
  });

  it("records a send that lands after the WABA passed to another account without its content", async () => {
    await setMode("full");
    const mine = await storage();
    const next: StorageStamp = { accountId: "next-account", mode: "full", revision: 0 };
    await gatewayStub().claimOwner(TEST_ACCOUNT_ID, null, mine);
    duringSend = () => gatewayStub().claimOwner("next-account", null, next);

    expect((await sendText({ "idempotency-key": `to-${PHONE}` })).status).toBe(200);

    expect(await rows("SELECT recipient, request FROM outbound_messages")).toEqual([{ recipient: "", request: "{}" }]);
    expect(await traces()).toEqual([]);
    await gatewayStub().ingest([{ type: "reply", from: PHONE, messageId: "wamid.THEIRS", text: TEXT, at: 1 }], next);
    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.THEIRS" }]);
  });

  it("releases a relay-only owner's held batch in that mode while the object is still another account's", async () => {
    await setMode("full");
    await gatewayStub().claimOwner(TEST_ACCOUNT_ID, null, await storage());
    const next: StorageStamp = { accountId: "next-account", mode: "relay", revision: 0 };
    const hold = (messageId: string) => gatewayStub().hold("PNID1", [{ type: "reply", from: PHONE, messageId, text: TEXT, at: 1 }], next);
    const start = Date.now();
    at(start);
    await hold("wamid.OLD");
    at(start + RELAY_CONTENT_MAX_AGE_MS + 1);
    await hold("wamid.NEW");

    expect(await gatewayStub().releaseHeld(["PNID1"], next)).toEqual({ released: 1, discarded: 0 });

    expect(await rows("SELECT id FROM messages")).toEqual([]);
    expect(await rows("SELECT message_id, payload LIKE '%sentinel%' AS content FROM inbound_events")).toEqual([{ message_id: "wamid.NEW", content: 0 }]);
  });

  it("keeps a key apart from another that is its hash", async () => {
    const hash = await sha256Hex("key-1");
    await sendText({ "idempotency-key": "key-1" });
    await sendText({ "idempotency-key": hash });
    await setMode("full");
    await sendText({ "idempotency-key": hash });

    expect(await rows("SELECT id FROM outbound_messages")).toHaveLength(2);
  });

  it("recognises a send key claimed before the mode changed, in either direction", async () => {
    await setMode("full");
    await sendText({ "idempotency-key": "key-full" });
    await setMode("relay");
    await sendText({ "idempotency-key": "key-full" });
    await sendText({ "idempotency-key": "key-relay" });
    await setMode("full");
    await sendText({ "idempotency-key": "key-relay" });

    expect(await rows("SELECT id FROM outbound_messages")).toHaveLength(2);
  });

  it("answers a repeated send key with the stored result, without Meta's text", async () => {
    graphAnswers = [refusal(131026)];
    const first = await sendText({ "idempotency-key": "key-1" });
    expect(await first.json()).toMatchObject({ error: { error: { message: `to ${PHONE}` } } });

    const repeated = await sendText({ "idempotency-key": "key-1" });
    expect(repeated.status).toBe(502);
    expect(await repeated.json()).toEqual({ ok: false, error: { error: { code: 131026, error_subcode: 33, fbtrace_id: "Trace1" } } });
  });

  it("leaves what an earlier full mode stored alone: no history applied, no media downloaded", async () => {
    await setMode("full");
    await post(change("messages", { messages: [{ from: PHONE, id: "wamid.IMG", timestamp: "1700000001", type: "image", image: { id: "9001", mime_type: "image/jpeg" } }] }));
    await post(change("history", { history: [{ threads: [{ id: PHONE, messages: [{ from: PHONE, id: "wamid.H", timestamp: "1600000000", type: "text", text: { body: TEXT } }] }] }] }));
    await setMode("relay");
    await post(change("messages", status("wamid.NONE", "sent")));

    await runAlarm();

    expect(await rows("SELECT id FROM messages")).toEqual([{ id: "wamid.IMG" }]);
    expect(await rows("SELECT media_id FROM media")).toEqual([]);
  });
});

describe("what needs stored content answers relay_only", () => {
  const template = { name: "promo", language: { code: "es" } };
  const broadcast = { template, recipients: [{ to: PHONE }] };
  const scheduled = { to: PHONE, template, sendAt: Date.now() + HOUR };
  const bulk = [
    ["POST", "/broadcasts", broadcast],
    ["PUT", "/scheduled/key-1", scheduled],
  ] as const;

  it.each([["GET", "/events", undefined], ...bulk] as const)("%s %s with 409", async (method, path, body) => {
    const response = await api(path, { method, body });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: "relay_only" });
  });

  it.each(bulk)("%s %s after the suspension and the billing refusals", async (method, path, body) => {
    await cp((i) => i.sql.exec("UPDATE accounts SET connect_policy = 'closed' WHERE account_id = ?", TEST_ACCOUNT_ID).toArray());
    expect((await api(path, { method, body })).status).toBe(402);
    await cp((i) => i.setAccountSuspension(TEST_ACCOUNT_ID, "policy_violation"));
    expect((await api(path, { method, body })).status).toBe(403);
  });

  it("also when the mode changed after the request read it", async () => {
    await post(change("messages", text("wamid.STAMP")));
    const original = EccosControlPlane.prototype.getWabaForSend;
    vi.spyOn(EccosControlPlane.prototype, "getWabaForSend").mockImplementation(async function (this: EccosControlPlane, ...args) {
      const waba = await original.apply(this, args);
      return waba && typeof waba !== "string" ? { ...waba, storage: { ...waba.storage, mode: "full" } } : waba;
    });
    for (const [method, path, body] of bulk) {
      const response = await api(path, { method, body });
      expect(response.status, path).toBe(409);
      expect(await response.json()).toEqual({ ok: false, error: "relay_only" });
    }
    const send = { wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", templateName: "promo", languageCode: "es" };
    const refused = { ok: false, code: "relay_only", detail: null };
    expect(await rpc().createBroadcast({ ...send, columns: [], recipients: [{ to: PHONE, values: [] }], idempotencyKey: "k" }, TEST_ACCOUNT_ID)).toEqual(refused);
    expect(await rpc().scheduleSend({ ...send, to: PHONE, key: "k", sendAt: Date.now() + HOUR, expiresAt: Date.now() + 2 * HOUR }, TEST_ACCOUNT_ID)).toEqual(refused);
  });

  it("the console's broadcasts and scheduled sends too, while listing and cancelling go on", async () => {
    const send = { wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", templateName: "promo", languageCode: "es" };
    await expect(
      rpc().createBroadcast({ ...send, columns: [], recipients: [{ to: PHONE, values: [] }], idempotencyKey: "k" }, TEST_ACCOUNT_ID),
    ).resolves.toEqual({ ok: false, code: "relay_only", detail: null });
    await expect(
      rpc().scheduleSend({ ...send, to: PHONE, key: "k", sendAt: Date.now() + HOUR, expiresAt: Date.now() + 2 * HOUR }, TEST_ACCOUNT_ID),
    ).resolves.toEqual({ ok: false, code: "relay_only", detail: null });

    await data((i) => i.sql.exec(
      `INSERT INTO scheduled_sends (account_id, key, phone_number_id, recipient, template_name, language, status, send_at, expires_at, next_attempt_at, created_at, updated_at)
       VALUES (?, 'earlier', 'PNID1', '34600000001', 'promo', 'es', 'pending', 9e12, 9e12, 9e12, 1, 1)`, TEST_ACCOUNT_ID).toArray());
    expect(await (await api("/scheduled")).json()).toMatchObject({ scheduled: [{ key: "earlier" }] });
    expect(await (await api("/scheduled/earlier", { method: "DELETE" })).json()).toMatchObject({ scheduled: { status: "cancelled" } });
    expect((await api("/broadcasts")).status).toBe(200);
  });
});

describe("removing a relay-only WABA", () => {
  const purged = () => rows("SELECT id FROM inbound_events").then((found) => found.length === 0);
  const register = (accountId: string) =>
    exports.default.fetch(`https://example.com/v1/accounts/${accountId}/wabas`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.ECCOS_ADMIN_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ wabaId: TEST_WABA_ID, meta_access_token: "t", phones: [{ phoneNumberId: "PNID1" }] }),
    });

  beforeEach(async () => {
    await post(change("messages", text("wamid.IN")));
    await cp((i) => i.createAccount({ accountId: "next-account" }));
  });

  it("purges it at once, and then it can be registered again", async () => {
    expect(await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });

    expect(await purged()).toBe(true);
    expect(await cp((i) => i.removedOwnerOfWaba(TEST_WABA_ID))).toBeNull();
    expect((await register("next-account")).status).toBe(202);
  });

  it("refuses every registration until the purge ends, without naming who removed it, and the cron finishes it", async () => {
    const purge = vi.spyOn(EccosGateway.prototype, "purge").mockRejectedValueOnce(new Error("R2 unavailable"));
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(await purged()).toBe(false);

    for (const accountId of [TEST_ACCOUNT_ID, "next-account"]) {
      const refused = await register(accountId);
      expect(refused.status).toBe(409);
      expect(await refused.text()).not.toContain(TEST_ACCOUNT_ID);
      await cp((i) =>
        expect(i.registerWaba({ accountId, wabaId: TEST_WABA_ID, metaAccessToken: "t", provisioningStatus: "active", phones: [{ phoneNumberId: "PNID1" }] })).rejects.toThrow(/still being deleted/),
      );
    }
    const connect = await registerWabasForToken(env, () => {}, {
      accountId: "next-account",
      businessToken: "t",
      callbackOrigin: "https://gateway.example",
      onboardingType: "standard",
      discovered: [{ wabaId: TEST_WABA_ID, phones: [{ id: "PNID1" }] }],
    });
    expect(connect).toEqual({ ok: false, code: "failed", error: expect.stringMatching(/still being deleted/) });

    // The removal's own attempt has its lease first.
    await purgeRemovedWabas(env);
    expect(purge).toHaveBeenCalledTimes(1);
    at(Date.now() + PURGE_LEASE_MS + 1);
    await purgeRemovedWabas(env);
    expect(await purged()).toBe(true);
    expect((await register("next-account")).status).toBe(202);
  });

  it.each(["list", "delete"] as const)("neither wipes nor clears for an attempt overtaken during its R2 %s, once the WABA is registered again", async (step) => {
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/1`, "old");
    // The removal's own attempt stalls on R2, already inside the object.
    let resume = () => {};
    const stalled = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const original = env.MEDIA[step].bind(env.MEDIA) as (arg: unknown) => Promise<never>;
    const reached = vi.spyOn(env.MEDIA, step).mockImplementationOnce(async (arg: unknown) => {
      await stalled;
      return original(arg);
    });
    const removal = rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    await vi.waitFor(() => expect(reached).toHaveBeenCalledTimes(1));
    const first = (await cp((i) => i.wabaPurge(TEST_WABA_ID)))!.attempt;

    at(Date.now() + PURGE_LEASE_MS + 1);
    const [second] = await cp((i) => i.claimWabaPurges(1));
    await cp((i) => i.clearWabaRemoval(TEST_WABA_ID, first));
    expect((await register("next-account")).status).toBe(409);
    await gatewayStub().purge(second!.attempt);
    await cp((i) => i.clearWabaRemoval(TEST_WABA_ID, second!.attempt));
    expect((await register("next-account")).status).toBe(202);
    await gatewayStub().claimOwner("next-account", null, { accountId: "next-account", mode: "full", revision: 0 });
    await gatewayStub().ingest([{ type: "reply", from: PHONE, messageId: "wamid.NEXT", text: TEXT, at: 1 }]);
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/2`, "new");

    resume();
    await removal;
    await expect(data((i) => i.purge(first))).rejects.toThrow(/already purged/);

    expect(await rows("SELECT message_id FROM inbound_events")).toEqual([{ message_id: "wamid.NEXT" }]);
    expect((await env.MEDIA.list()).objects.map((object) => object.key)).toEqual([`waba/${TEST_WABA_ID}/media/2`]);
  });

  it("purges at once what an earlier removal was keeping for its grace period", async () => {
    await cp((i) => i.sql.exec("INSERT INTO waba_removals (waba_id, account_id, removed_at) VALUES (?, 'next-account', ?)", TEST_WABA_ID, Date.now()).toArray());

    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);

    expect(await purged()).toBe(true);
    expect(await cp((i) => i.sql.exec("SELECT waba_id FROM waba_removals").toArray())).toEqual([]);
  });
});

describe("operations without the conversation store", () => {
  it("activates and verifies sending from a delivered status that overtook its send", async () => {
    await setSendState("unverified");
    graphAnswers = [{ status: 200, body: { messages: [{ id: "wamid.FAST" }] } }];
    await post(change("messages", status("wamid.FAST", "delivered")));
    await sendText();
    expect(await rows("SELECT json_extract(value, '$.trigger') AS trigger FROM config WHERE key = '__activation__'")).toEqual([{ trigger: "outbound_delivered" }]);

    await runAlarm();

    expect(await cp((i) => i.sql.exec("SELECT send_state FROM wabas").one().send_state)).toBe("verified");
    expect(await cp((i) => i.sql.exec("SELECT activated_at FROM accounts").one().activated_at)).toEqual(expect.any(Number));
  });

  it("reads the last delivered send, the usage and the capabilities from the events and the sends", async () => {
    await sendText();
    expect(await gatewayStub().lastDeliveredSendAt()).toBeNull();
    await post(change("messages", status("wamid.SENT1", "read")), change("messages", text("wamid.IN")));
    await post(change("smb_message_echoes", { message_echoes: [{ from: "34600000000", to: PHONE, id: "wamid.E", timestamp: "1700000002", type: "text", text: { body: TEXT } }] }));
    await sendText();
    await post(change("messages", status("wamid.SENT2", "failed", { errors: [{ code: 131042 }] })));

    const [first, second] = (await rows("SELECT created_at FROM outbound_messages ORDER BY id")).map((row) => row.created_at);
    expect(await gatewayStub().lastDeliveredSendAt()).toBe(first);
    expect((await gatewayStub().usageFacts()).weeks[0]).toMatchObject({ sent: { api: 2 }, customerMessages: 1, appEchoes: 1 });
    expect(await gatewayStub().capabilityFacts()).toMatchObject({
      receivedAt: 1700000002000,
      deliveredAt: first,
      block: { code: "131042", at: second },
    });
  });

  it("counts refused sends in health and the alerts by their code", async () => {
    graphAnswers = [refusal(131000), refusal(131000), refusal(131000), refusal(131005)];
    for (let i = 0; i < 4; i++) await sendText();

    expect(await gatewayStub().getHealth(true)).toMatchObject({ health: "degraded", signals: { reason: "sends_failing" } });
    const facts = await gatewayStub().alertFacts({ accountId: TEST_ACCOUNT_ID, operational: true }, true);
    expect(facts?.accessDenied).toMatchObject({ lastAt: expect.any(Number) });
    expect((await gatewayStub().recentSendErrors(1))[0]).toMatchObject({ code: 131005, subcode: 33, fbtraceId: "Trace1" });
  });

  it("forwards a reply with the origin of the send it answers", async () => {
    await gatewayStub().logOutbound("wamid.BROADCAST", PHONE, TEXT, "sent", null, "broadcast", "PNID1", PHONE, { broadcastId: "bc_1" }, await storage());
    await post(change("messages", text("wamid.REPLY", { context: { id: "wamid.BROADCAST" } })));
    await runAlarm();

    expect(JSON.parse(forwarded[0]!).events[0]).toMatchObject({ messageId: "wamid.REPLY", replyTo: "wamid.BROADCAST", broadcastId: "bc_1" });
    expect(await traces()).toEqual([]);
  });
});
