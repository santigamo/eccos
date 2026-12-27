import { env, exports } from "cloudflare:workers";
import { runInDurableObject, reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SYNC_MAX_ATTEMPTS, normalizePhoneNumber, type EccosGateway } from "../../src/gateway";
import { REDACTED_PAYLOAD } from "../../src/retention";
import { bootstrapAccount, FULL_STORAGE, gatewayStub, holdAlarms, runAlarm, TEST_WABA_ID } from "./helpers";

afterEach(async () => {
  await reset();
});

const PHONE_A = "34600000001"; // the erased data subject
const PHONE_B = "34600000002"; // unrelated contact that must survive intact

const replyA = { type: "reply", from: PHONE_A, messageId: "wamid.A1", text: "hi from A", at: 1 };
const replyB = { type: "reply", from: PHONE_B, messageId: "wamid.B1", text: "hi from B", at: 2 };
const echoA = { type: "echo", to: PHONE_A, messageId: "wamid.AECHO", text: "staff reply to A", at: 3 };
const statusOutA = { type: "delivered", transportMessageId: "wamid.OUTA", at: 4 };
const statusOutB = { type: "delivered", transportMessageId: "wamid.OUTB", at: 5 };

/**
 * Seeds both phones across the three tables:
 *  - inbound: reply A, reply B, echo A, delivered status for wamid.OUTA (sent to A),
 *    delivered status for wamid.OUTB (sent to B)
 *  - outbound: one API send to A (formatted number) + one to B
 *  - deliveries: a pending mixed batch (A+B), a pending A-only batch, a delivered
 *    status batch (A+B), and a delivered A-only batch
 */
function seed(i: EccosGateway) {
  const now = Date.now();
  const future = now + 3_600_000; // keep pending rows out of the alarm drain
  const insertInbound = (ev: Record<string, unknown>, tmid: string | null, mid: string | null) =>
    i.sql.exec(
      `INSERT INTO inbound_events (type, transport_message_id, message_id, payload, received_at)
       VALUES (?, ?, ?, ?, ?)`,
      ev.type as string,
      tmid,
      mid,
      JSON.stringify(ev),
      now,
    );
  insertInbound(replyA, null, "wamid.A1");
  insertInbound(replyB, null, "wamid.B1");
  insertInbound(echoA, null, "wamid.AECHO");
  insertInbound(statusOutA, "wamid.OUTA", null);
  insertInbound(statusOutB, "wamid.OUTB", null);

  i.logOutbound("wamid.OUTA", "+34 600-000-001", JSON.stringify({ to: "+34 600-000-001", text: "for A" }), "sent", null, "api");
  i.logOutbound("wamid.OUTB", PHONE_B, JSON.stringify({ to: PHONE_B, text: "for B" }), "sent", null, "api");

  const insertDelivery = (status: string, events: unknown[]) =>
    i.sql
      .exec(
        `INSERT INTO deliveries (payload, status, attempts, last_error, next_attempt_at, created_at)
         VALUES (?, ?, 1, NULL, ?, ?) RETURNING id`,
        JSON.stringify({ events }),
        status,
        future,
        now,
      )
      .toArray()[0]!.id as number;
  return {
    mixedPending: insertDelivery("pending", [replyA, replyB]),
    aOnlyPending: insertDelivery("pending", [echoA]),
    statusDelivered: insertDelivery("delivered", [statusOutA, statusOutB]),
    aOnlyDelivered: insertDelivery("delivered", [replyA]),
  };
}

describe("EccosGateway.eraseByPhone", () => {
  beforeEach(async () => {
    await gatewayStub().claimOwner(FULL_STORAGE.accountId, null, FULL_STORAGE);
  });

  it("erases every trace of the phone across the three tables and reports counts", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const ids = seed(i);
      // The formatted input must normalize to the stored digits.
      const result = await i.eraseByPhone("+34 600 000 001");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.phone).toBe(PHONE_A);
      expect(result.counts).toEqual({
        // reply A + echo A (direct) + status wamid.OUTA (linked via outbound wamid)
        inboundEventsDeleted: 3,
        outboundMessagesDeleted: 1,
        // mixed pending rewritten + status batch rewritten + A-only delivered redacted
        deliveriesRedacted: 3,
        // A-only pending batch had nothing left to forward
        deliveriesDeleted: 1,
        // the send to A is also a conversation message, and A's contact row goes with it
        messagesDeleted: 1,
        contactsDeleted: 1,
      });

      // inbound: only B rows survive.
      const inbound = i.sql.exec("SELECT payload FROM inbound_events ORDER BY id").toArray();
      expect(inbound).toHaveLength(2);
      expect(inbound.map((r) => JSON.parse(r.payload as string))).toEqual([replyB, statusOutB]);

      // outbound: only B's send survives.
      const outbound = i.sql.exec("SELECT recipient FROM outbound_messages").toArray();
      expect(outbound.map((r) => r.recipient)).toEqual([PHONE_B]);

      // mixed pending batch: rewritten to keep only B's event, still pending.
      const mixed = i.getDelivery(ids.mixedPending)!;
      expect(mixed.status).toBe("pending");
      expect(JSON.parse(mixed.payload)).toEqual({ events: [replyB] });

      // A-only pending batch: deleted outright.
      expect(i.getDelivery(ids.aOnlyPending)).toBeNull();

      // status batch: rewritten to keep only the wamid.OUTB status.
      expect(JSON.parse(i.getDelivery(ids.statusDelivered)!.payload)).toEqual({ events: [statusOutB] });

      // A-only terminal batch: redacted in place, metadata kept.
      const redacted = i.getDelivery(ids.aOnlyDelivered)!;
      expect(redacted.payload).toBe(REDACTED_PAYLOAD);
      expect(redacted.status).toBe("delivered");
    });
  });

  it("is idempotent — a second erasure affects nothing", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      seed(i);
      await i.eraseByPhone(PHONE_A);
      const second = await i.eraseByPhone(PHONE_A);
      expect(second).toEqual({
        ok: true,
        phone: PHONE_A,
        counts: {
          inboundEventsDeleted: 0,
          outboundMessagesDeleted: 0,
          deliveriesRedacted: 0,
          deliveriesDeleted: 0,
          messagesDeleted: 0,
          contactsDeleted: 0,
        },
      });
    });
  });

  it("does not match numbers that merely contain the digits as a substring", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      // A longer number containing PHONE_A's digits, and a message text quoting them.
      i.logOutbound("wamid.LONG", `9${PHONE_A}9`, "{}", "sent", null, "api");
      i.sql.exec(
        `INSERT INTO inbound_events (type, transport_message_id, message_id, payload, received_at)
         VALUES ('reply', NULL, 'wamid.TEXT', ?, ?)`,
        JSON.stringify({ type: "reply", from: PHONE_B, messageId: "wamid.TEXT", text: `call ${PHONE_A}`, at: 9 }),
        Date.now(),
      );
      const result = await i.eraseByPhone(PHONE_A);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.counts.outboundMessagesDeleted).toBe(0);
      expect(result.counts.inboundEventsDeleted).toBe(0);
    });
  });

  // Brazil's ninth digit: typed with it, answered by Meta without it.
  const TYPED = "5511900000001";
  const META_ID = "551100000001";

  it.each([
    ["typed", TYPED],
    ["as Meta writes it", META_ID],
  ])("erases a number %s under both of its forms", async (_, phone) => {
    const left = await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const reply = (from: string, messageId: string) => ({ type: "reply" as const, from, messageId, text: "oi", at: 1 });
      await i.ingest([reply(META_ID, "wamid.BR_IN"), reply(PHONE_B, "wamid.B1")], FULL_STORAGE);
      i.logOutbound("wamid.BR_OUT", `+${TYPED}`, JSON.stringify({ to: TYPED }), "sent", null, "api", undefined, META_ID);
      i.logOutbound("wamid.OUTB", PHONE_B, JSON.stringify({ to: PHONE_B }), "sent", null, "api");
      await i.ingest([{ type: "delivered", transportMessageId: "wamid.BR_OUT", at: 2 }], FULL_STORAGE);
      const result = await i.eraseByPhone(phone);
      const ids = (sql: string) => i.sql.exec(sql).toArray().map((row) => row.id);
      return {
        result,
        inbound: ids("SELECT COALESCE(message_id, transport_message_id) AS id FROM inbound_events"),
        outbound: ids("SELECT transport_message_id AS id FROM outbound_messages"),
        messages: ids("SELECT id FROM messages ORDER BY id"),
        erased: ids("SELECT digits AS id FROM erased_numbers ORDER BY digits"),
      };
    });
    expect(left).toMatchObject({
      result: { ok: true, counts: { inboundEventsDeleted: 2, outboundMessagesDeleted: 1, messagesDeleted: 2 } },
      inbound: ["wamid.B1"],
      outbound: ["wamid.OUTB"],
      messages: ["wamid.B1", "wamid.OUTB"],
      erased: [META_ID, TYPED],
    });
  });

  it("leaves another customer alone whose message has an error that quotes the erased number", async () => {
    const left = await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const quoting = { type: "message" as const, from: PHONE_B, messageId: "wamid.B1", messageType: "unsupported", errorMessage: `Failed for ${PHONE_A}`, at: 1 };
      await i.ingest([quoting, { ...replyA, type: "reply" as const }], FULL_STORAGE);
      i.logOutbound("wamid.OUTB", PHONE_B, JSON.stringify({ to: PHONE_B }), "sent", null, "api");
      await i.eraseByPhone(PHONE_A);
      return {
        inbound: i.sql.exec("SELECT message_id FROM inbound_events").toArray(),
        messages: i.sql.exec("SELECT id FROM messages ORDER BY id").toArray(),
        outbound: i.sql.exec("SELECT recipient FROM outbound_messages").toArray(),
        erased: i.sql.exec("SELECT digits FROM erased_numbers").toArray(),
      };
    });
    expect(left).toEqual({
      inbound: [{ message_id: "wamid.B1" }],
      messages: [{ id: "wamid.B1" }, { id: "wamid.OUTB" }],
      outbound: [{ recipient: PHONE_B }],
      erased: [{ digits: PHONE_A }],
    });
  });

  it("never takes a message stored with no number as a customer", async () => {
    const left = await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.OUTA", PHONE_A, JSON.stringify({ to: PHONE_A }), "sent", null, "api");
      i.sql.exec("UPDATE messages SET wa_id = '' WHERE id = 'wamid.OUTA'");
      // A send that kept no recipient, and a status that names nobody: both another customer's.
      i.logOutbound("wamid.OTHER", PHONE_B, JSON.stringify({ to: PHONE_B }), "sent", null, "api");
      i.sql.exec("UPDATE outbound_messages SET recipient = '' WHERE transport_message_id = 'wamid.OTHER'");
      await i.ingest([{ ...replyA, type: "reply" as const }, { type: "delivered", transportMessageId: "wamid.OTHER", at: 2 }], FULL_STORAGE);
      i.sql.exec("UPDATE messages SET wa_id = '' WHERE id = 'wamid.A1'");
      await i.eraseByPhone(PHONE_A);
      return {
        inbound: i.sql.exec("SELECT transport_message_id AS id FROM inbound_events").toArray(),
        outbound: i.sql.exec("SELECT transport_message_id AS id FROM outbound_messages").toArray(),
      };
    });
    expect(left).toEqual({ inbound: [{ id: "wamid.OTHER" }], outbound: [{ id: "wamid.OTHER" }] });
  });

  it("deletes every applied raw sync payload, keeping parked and pending ones and other people's conversations", async () => {
    await bootstrapAccount();
    await holdAlarms();
    const capture = (value: Record<string, unknown>) =>
      runInDurableObject(gatewayStub(), (i: EccosGateway) =>
        i.captureSyncPayload(["history"], JSON.stringify({ entry: [{ id: TEST_WABA_ID, changes: [{ field: "history", value }] }] })),
      );
    const chat = (phone: string, id: string) => ({
      id: phone,
      messages: [{ from: phone, id, timestamp: "1700000000", type: "text", text: { body: `hi from ${phone}` } }],
    });
    await capture({ history: [{ threads: [chat(PHONE_A, "wamid.HA"), chat(PHONE_B, "wamid.HB")] }] });
    await capture({ history: [{ errors: [{ code: 1 }] }, { threads: [chat(PHONE_A, "wamid.HA2")] }] });
    await capture({ history: [{ threads: [chat(PHONE_A, "wamid.PARKED")] }] });
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      i.sql.exec("UPDATE sync_payloads SET attempts = ? WHERE id = 3", SYNC_MAX_ATTEMPTS);
    });
    await runAlarm();
    await capture({ history: [{ threads: [chat(PHONE_A, "wamid.PENDING")] }] });

    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const errors = i.sql.exec("SELECT error FROM sync_payloads ORDER BY id").toArray().map((r) => r.error);
      expect(errors).toEqual([null, "Meta error 1", expect.stringMatching(/^gave up/), null]);
      const storeOf = (phone: string) => [
        i.sql.exec("SELECT * FROM messages WHERE wa_id = ? ORDER BY id", phone).toArray(),
        i.sql.exec("SELECT * FROM contacts WHERE wa_id = ?", phone).toArray(),
      ];
      const other = storeOf(PHONE_B);
      expect(other.map((rows) => rows.length)).toEqual([1, 1]);

      expect(await i.eraseByPhone(PHONE_A)).toMatchObject({ ok: true, counts: { messagesDeleted: 2, contactsDeleted: 1 } });

      expect(i.sql.exec("SELECT id FROM sync_payloads ORDER BY id").toArray()).toEqual([{ id: 3 }, { id: 4 }]);
      expect(i.sql.exec("SELECT payload_id AS id FROM sync_payload_parts ORDER BY id").toArray()).toEqual([{ id: 3 }, { id: 4 }]);
      expect(storeOf(PHONE_A)).toEqual([[], []]);
      expect(storeOf(PHONE_B)).toEqual(other);
      expect(() => i.reprocessSyncPayloads()).toThrow(/raw sync payloads are gone/);
      expect(storeOf(PHONE_B)).toEqual(other);
    });
  });

  it("ignores Meta's retry of a sync webhook whose raw copy the erasure deleted", async () => {
    await bootstrapAccount();
    await holdAlarms();
    const contacts = (action: string, ...phones: string[]) => {
      const state_sync = phones.map((phone_number) => ({ type: "contact", contact: { full_name: `Name ${phone_number}`, phone_number }, action }));
      return JSON.stringify({ entry: [{ id: TEST_WABA_ID, changes: [{ field: "smb_app_state_sync", value: { state_sync } }] }] });
    };
    const capture = (body: string) =>
      runInDurableObject(gatewayStub(), (i: EccosGateway) => i.captureSyncPayload(["smb_app_state_sync"], body));
    const added = contacts("add", PHONE_A, PHONE_B);
    await capture(added);
    await capture(contacts("remove", PHONE_B));
    await runAlarm();
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => i.eraseByPhone(PHONE_A));

    expect(await capture(added)).toMatchObject({ duplicate: true });
    await runAlarm();
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      expect(i.sql.exec("SELECT id FROM sync_payloads").toArray()).toEqual([]);
      expect(i.sql.exec("SELECT payload_id FROM sync_payload_parts").toArray()).toEqual([]);
      expect(i.sql.exec("SELECT wa_id, name FROM contacts").toArray()).toEqual([{ wa_id: PHONE_B, name: null }]);
    });
  });

  it("rejects inputs with fewer than 5 digits", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const result = await i.eraseByPhone("+3-4");
      expect(result).toEqual({ ok: false, error: "invalid phone number: expected at least 5 digits or a BSUID" });
    });
  });

  it("recomputes delivery phone attribution when a mixed batch is rewritten", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const eventA = { ...replyA, phoneNumberId: "PN_A" };
      const eventB = { ...replyB, phoneNumberId: "PN_B" };
      const id = i.sql
        .exec(
          `INSERT INTO deliveries (phone_number_id, payload, status, attempts, next_attempt_at, created_at)
           VALUES (?, ?, 'pending', 0, ?, ?) RETURNING id`,
          "PN_A",
          JSON.stringify({ events: [eventA, eventB] }),
          Date.now() + 3_600_000,
          Date.now(),
        )
        .toArray()[0]!.id as number;
      await i.eraseByPhone(PHONE_A);
      expect(i.getDelivery(id)).toMatchObject({ phone_number_id: "PN_B", payload: JSON.stringify({ events: [eventB] }) });
    });
  });
});

describe("normalizePhoneNumber", () => {
  it("strips every non-digit and requires at least 5 digits", () => {
    expect(normalizePhoneNumber("+34 600-000-001")).toBe("34600000001");
    expect(normalizePhoneNumber("34600000001")).toBe("34600000001");
    expect(normalizePhoneNumber("+1 (555) 010-9999")).toBe("15550109999");
    expect(normalizePhoneNumber("1234")).toBeNull();
    expect(normalizePhoneNumber("")).toBeNull();
  });
});

describe("POST /v1/wabas/WABA_TEST/privacy/erasure", () => {
  const url = "http://example.com/v1/wabas/WABA_TEST/privacy/erasure";
  let API_KEY = "ek-test";
  beforeEach(async () => {
    const boot = await bootstrapAccount();
    API_KEY = boot.apiKey;
  });

  const authed = (body: unknown) =>
    exports.default.fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });

  it("requires the account API key (same gate as the rest of /v1)", async () => {
    const res = await exports.default.fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: PHONE_A }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects bodies without a phone string", async () => {
    for (const body of [{}, { phone: 42 }, { phone: "" }]) {
      const res = await authed(body);
      expect(res.status).toBe(400);
    }
  });

  it("rejects a phone with fewer than 5 digits", async () => {
    const res = await authed({ phone: "12" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid phone number: expected at least 5 digits or a BSUID" });
  });

  it("erases and returns the per-table counts", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      seed(i);
    });
    const res = await authed({ phone: "+34 600 000 001" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      phone: PHONE_A,
      counts: {
        inboundEventsDeleted: 3,
        outboundMessagesDeleted: 1,
        deliveriesRedacted: 3,
        deliveriesDeleted: 1,
        messagesDeleted: 1,
        contactsDeleted: 1,
      },
    });
  });
});
