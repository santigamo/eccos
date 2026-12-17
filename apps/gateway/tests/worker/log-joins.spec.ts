import { runInDurableObject, reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_FAILURES_SQL, type EccosGateway, RECENT_SENDS_SQL, REFUSED_SENDS_SQL } from "../../src/gateway";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { bootstrapAccount, gatewayStub } from "./helpers";

afterEach(async () => {
  await reset();
});

beforeEach(async () => {
  await bootstrapAccount();
});

/**
 * THE JOINS THE OPERATOR CONSOLE COULD NOT MAKE (eccos-9ty).
 *
 * Three tables held the whole story of one message and shared no keys the
 * reader could follow: an event's forwarding batch was only implied by a
 * matching `received_at`, and the wamid that ties a status callback to the send
 * it is about was printed on two screens and joined on neither.
 *
 * `inbound_events.delivery_id` is the new key; the rest is read-time joining.
 * `WhatsAppCallbackEvent` — the public forwarding contract — is untouched, and
 * every added column is additive and nullable.
 */

const REPLY: WhatsAppCallbackEvent = {
  type: "reply",
  from: "34600000000",
  messageId: "wamid.M1",
  text: "hola",
  at: 1_700_000_000_000,
};

function statusEvent(
  type: "delivered" | "read",
  wamid: string,
  at: number,
): WhatsAppCallbackEvent {
  return { type, transportMessageId: wamid, at };
}

describe("ingest links every event to the batch that carries it", () => {
  it("stamps the delivery id inside the same transaction", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY, statusEvent("delivered", "wamid.O1", 1)]);
      const rows = i.listInbound();
      const batches = new Set(rows.map((row) => row.delivery_id));
      // One ingest is one batch, and BOTH events name it — the link is a
      // column now, not a coincidence of timestamps.
      expect(batches.size).toBe(1);
      expect([...batches][0]).toBeTypeOf("number");
      expect(rows.every((row) => row.delivery_event_count === 2)).toBe(true);
    });
  });

  it("an all-duplicate callback creates no batch and re-links nothing", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY]);
      const first = i.listInbound()[0]?.delivery_id;
      // Meta re-delivers; `INSERT OR IGNORE` drops the row, and no second
      // forward may be enqueued — the subscriber would receive it twice.
      i.ingest([REPLY]);
      expect(i.listDeliveries()).toHaveLength(1);
      // The duplicate keeps the batch that actually carried it, which is the
      // honest answer to "where did my receiver get this".
      expect(i.listInbound()[0]?.delivery_id).toBe(first);
    });
  });

  it("batch ids stay gapless, because the console shows them as `#N`", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY]);
      i.ingest([REPLY]); // all duplicates: no batch
      i.ingest([statusEvent("delivered", "wamid.O1", 1)]);
      expect(i.listDeliveries().map((row) => row.id).sort()).toEqual([1, 2]);
    });
  });
});

describe("listInbound resolves its joins", () => {
  it("carries the batch's state, attempts and moment", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY]);
      const [batch] = i.listDeliveries();
      i.sql.exec(
        "UPDATE deliveries SET status='failed', attempts=6, last_error=?, finished_at=? WHERE id=?",
        "subscriber returned 502",
        1_700_000_009_000,
        batch?.id,
      );
      const row = i.listInbound()[0];
      expect(row?.delivery_status).toBe("failed");
      expect(row?.delivery_attempts).toBe(6);
      expect(row?.delivery_last_error).toBe("subscriber returned 502");
      expect(row?.delivery_finished_at).toBe(1_700_000_009_000);
    });
  });

  it("a status event names the outbound message it is about", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const request = JSON.stringify({
        to: "34600000000",
        type: "template",
        template: { name: "cita_encontrada", language: { code: "es" } },
      });
      i.logOutbound("wamid.O1", "34600000000", request, "sent", null, "api", "PNID1");
      i.ingest([statusEvent("delivered", "wamid.O1", 1_700_000_005_000)]);
      const row = i.listInbound()[0];
      expect(row?.outbound_id).toBe(1);
      expect(row?.outbound_request).toBe(request);
    });
  });

  it("a status event names its recipient: Meta's wa_id, else the number as sent", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.O1", "525512345678", "{}", "sent", null, "api", "PNID1", "5215512345678");
      i.ingest([statusEvent("delivered", "wamid.O1", 1_700_000_005_000)]);
      expect(i.listInbound()[0]?.outbound_recipient).toBe("5215512345678");

      i.sql.exec("DELETE FROM messages");
      expect(i.listInbound()[0]?.outbound_recipient).toBe("525512345678");
    });
  });

  it("a reply never claims to be about one of our sends", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      // A reply carries `message_id`, not `transport_message_id`, so the wamid
      // join must miss — SQL's NULL != NULL is what guarantees it, and this
      // pins that the column list did not accidentally join on the wrong one.
      i.logOutbound(null, "34600000000", "{}", "failed", '{"code":1}', "api", "PNID1");
      i.ingest([REPLY]);
      expect(i.listInbound()[0]?.outbound_id ?? null).toBeNull();
      expect(i.listInbound()[0]?.outbound_recipient ?? null).toBeNull();
    });
  });

  it("a status about a Business app send names its recipient without a send row", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([
        { type: "echo", to: "34600000002", messageId: "wamid.APP", text: "hola", at: 1_700_000_000_000 },
        statusEvent("delivered", "wamid.APP", 1_700_000_005_000),
      ]);
      const status = i.listInbound().find((row) => row.type === "delivered");
      expect(status?.outbound_id ?? null).toBeNull();
      expect(status?.outbound_recipient).toBe("34600000002");
    });
  });

  it("a status never takes its recipient from an inbound message", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY, statusEvent("delivered", "wamid.M1", 1_700_000_005_000)]);
      const status = i.listInbound().find((row) => row.type === "delivered");
      expect(status?.outbound_recipient ?? null).toBeNull();
    });
  });

  it("filters by kind and by the batch's state", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([REPLY]);
      i.ingest([statusEvent("delivered", "wamid.O1", 2)]);
      const [oldest] = i.listDeliveries({ status: "pending" }).slice(-1);
      i.sql.exec("UPDATE deliveries SET status='delivered' WHERE id=?", oldest?.id);

      expect(i.listInbound({ type: "reply" }).map((row) => row.type)).toEqual(["reply"]);
      // The delivery-state filter runs on the JOINED table, so an event with no
      // batch is excluded rather than counted as waiting.
      expect(i.listInbound({ deliveryStatus: "delivered" }).map((row) => row.type)).toEqual([
        "reply",
      ]);
      expect(i.listInbound({ deliveryStatus: "pending" }).map((row) => row.type)).toEqual([
        "delivered",
      ]);
    });
  });

  it("pages backwards through the `before` cursor", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      for (let n = 0; n < 3; n++) {
        i.ingest([statusEvent("delivered", `wamid.${n}`, n)]);
      }
      const first = i.listInbound({ limit: 2 });
      expect(first.map((row) => row.id)).toEqual([3, 2]);
      const older = i.listInbound({ limit: 2, before: first.at(-1)?.id });
      expect(older.map((row) => row.id)).toEqual([1]);
    });
  });
});

describe("listOutbound hangs the trail off each message", () => {
  it("returns the status callbacks in order, with Meta's own timestamps", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.O1", "34600000000", "{}", "sent", null, "api", "PNID1");
      i.ingest([statusEvent("delivered", "wamid.O1", 1_700_000_005_000)]);
      i.ingest([statusEvent("read", "wamid.O1", 1_700_000_006_000)]);
      const trail = i.listOutbound()[0]?.trail;
      expect(trail?.map((event) => event.type)).toEqual(["delivered", "read"]);
      // The EVENT's own `at`, not `received_at`: the two differ by the
      // callback's flight time, and the first is what an operator compares
      // against a customer's screenshot.
      expect(trail?.[0]?.at).toBe(1_700_000_005_000);
      expect(trail?.[0]?.deliveryStatus).toBe("pending");
    });
  });

  it("carries the Graph error code and Meta's sentence of a failed status", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.O1", "34600000000", "{}", "sent", null, "api", "PNID1");
      i.ingest([
        {
          type: "failed",
          transportMessageId: "wamid.O1",
          at: 1,
          errorCode: "131047",
          errorMessage: "Re-engagement message",
        },
      ]);
      expect(i.listOutbound()[0]?.trail?.[0]?.errorCode).toBe("131047");
      expect(i.listOutbound()[0]?.trail?.[0]?.errorMessage).toBe("Re-engagement message");
    });
  });

  it("a refused send has an empty trail — no wamid, nothing to be about", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound(null, "34600000000", "{}", "failed", '{"code":131047}', "api", "PNID1");
      expect(i.listOutbound()[0]?.trail).toEqual([]);
    });
  });

  it("filters by what Meta answered", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.O1", "34600000000", "{}", "sent", null, "api", "PNID1");
      i.logOutbound(null, "34600000000", "{}", "failed", "{}", "api", "PNID1");
      expect(i.listOutbound({ status: "failed" }).map((row) => row.status)).toEqual(["failed"]);
    });
  });
});

describe("the undelivered view: sends Meta accepted and later reported failed", () => {
  const failed = (wamid: string, errorCode: string): WhatsAppCallbackEvent => ({
    type: "failed",
    transportMessageId: wamid,
    at: 1,
    errorCode,
  });

  it("lists them newest failure first, pages on the failure, and counts them", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.A", "34600000001", "{}", "sent", null, "api", "PNID1");
      i.logOutbound("wamid.B", "34600000002", "{}", "sent", null, "api", "PNID1");
      i.logOutbound("wamid.C", "34600000003", "{}", "sent", null, "api", "PNID1");
      i.logOutbound(null, "34600000004", "{}", "failed", '{"code":131030}', "api", "PNID1");
      // B fails before A: the view follows the failures, not the sends.
      i.ingest([failed("wamid.B", "131026")]);
      i.ingest([statusEvent("delivered", "wamid.C", 2)]);
      i.ingest([failed("wamid.A", "131049")]);
      // A failure about a send Eccos did not make has no row here.
      i.ingest([failed("wamid.ELSEWHERE", "131026")]);

      const all = i.listOutbound({ outcome: "undelivered" });
      expect(all.map((row) => row.transport_message_id)).toEqual(["wamid.A", "wamid.B"]);
      expect(all.map((row) => row.status)).toEqual(["sent", "sent"]);
      expect(all[0]?.trail?.find((event) => event.type === "failed")?.errorCode).toBe("131049");

      const [first] = i.listOutbound({ outcome: "undelivered", limit: 1 });
      const next = i.listOutbound({ outcome: "undelivered", before: first?.failed_event_id });
      expect(next.map((row) => row.transport_message_id)).toEqual(["wamid.B"]);
      expect(i.listOutbound({ outcome: "undelivered", status: "failed" })).toHaveLength(2);

      expect(i.getCounts().undelivered).toBe(2);
    });
  });
});

describe("getCounts splits inbound by kind", () => {
  it("tells a customer writing in from a receipt for our own send", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.ingest([statusEvent("delivered", "wamid.O1", 1), statusEvent("delivered", "wamid.O2", 2)]);
      const counts = i.getCounts();
      // THE MISREAD THIS ENDS: the flat total says "2 inbound events" on a
      // workspace where nobody wrote in.
      expect(counts.inbound).toBe(2);
      expect(counts.inboundByType).toEqual({ delivered: 2 });
      expect(counts.inboundByType?.reply ?? 0).toBe(0);
    });
  });
});

describe("one customer's traffic (`to`)", () => {
  const REPLY_FROM = (from: string, messageId: string): WhatsAppCallbackEvent => ({
    type: "reply",
    from,
    messageId,
    text: "hola",
    at: 1_700_000_000_000,
  });

  it("finds a number's sends, refusals and events in any format, and nobody else's", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.S1", "+34 600 000 001", "{}", "sent", null, "api", "PNID1", "34600000001");
      i.logOutbound(null, "+34 600-000-001", "{}", "failed", '{"code":131030}', "api", "PNID1");
      i.logOutbound("wamid.S2", "34600000002", "{}", "sent", null, "api", "PNID1", "34600000002");
      i.ingest([REPLY_FROM("34600000001", "wamid.R1"), REPLY_FROM("34600000002", "wamid.R2")]);
      i.ingest([statusEvent("delivered", "wamid.S1", 2), statusEvent("delivered", "wamid.S2", 3)]);
      i.ingest([{ type: "failed", transportMessageId: "wamid.S1", at: 4, errorCode: "131026" }]);

      for (const to of ["+34 600 000 001", "0034600000001", "34600000001"]) {
        expect(i.listOutbound({ to }).map((row) => row.status)).toEqual(["failed", "sent"]);
        const events = i.listInbound({ to });
        expect(events.map((row) => row.type)).toEqual(["failed", "delivered", "reply"]);
      }
      expect(i.listOutbound({ to: "34600000001", outcome: "undelivered" }).map((row) => row.transport_message_id)).toEqual([
        "wamid.S1",
      ]);
      expect(i.listOutbound({ to: "34600000002", outcome: "undelivered" })).toEqual([]);
      expect(i.listInbound({ to: "34600000001", type: "reply" }).map((row) => row.message_id)).toEqual(["wamid.R1"]);
      expect(i.listOutbound({ to: "123" })).toEqual([]);
      expect(i.listOutbound({ to: "00123" })).toEqual([]);
      expect(i.listInbound({ to: "34699999999" })).toEqual([]);
      expect(i.listOutbound({ to: "34600000001", status: "sent" }).map((row) => row.transport_message_id)).toEqual(["wamid.S1"]);
      expect(i.listOutbound({ to: "34600000001", status: "failed" }).map((row) => row.status)).toEqual(["failed"]);
    });
  });

  it("matches a few digits anywhere in a number, across customers and however Meta wrote it", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.A", "34600000001", "{}", "sent", null, "api", "PNID1", "34600000001");
      i.logOutbound("wamid.B", "34600000002", "{}", "sent", null, "api", "PNID1", "34600000002");
      i.logOutbound("wamid.MX", "+52 55 1234 5678", "{}", "sent", null, "api", "PNID1", "5215512345678");
      i.logOutbound(null, "+52 55 1234 5678", "{}", "failed", '{"code":131030}', "api", "PNID1");
      const sent = (to: string) => i.listOutbound({ to }).map((row) => row.transport_message_id);
      expect(sent("346000")).toEqual(["wamid.B", "wamid.A"]);
      expect(sent("0002")).toEqual(["wamid.B"]);
      expect(sent("55 1234 5678")).toEqual([null, "wamid.MX"]);
      expect(sent("34")).toEqual([]);

      // Events and the undelivered view narrow on the same digits.
      i.ingest([REPLY_FROM("34600000002", "wamid.R2")]);
      i.ingest([{ type: "failed", transportMessageId: "wamid.A", at: 4, errorCode: "131026" }]);
      expect(i.listInbound({ to: "346000" }).map((row) => row.type)).toEqual(["failed", "reply"]);
      const undelivered = (to: string) => i.listOutbound({ to, outcome: "undelivered" }).map((row) => row.transport_message_id);
      expect(undelivered("346000")).toEqual(["wamid.A"]);
      expect(undelivered("999")).toEqual([]);

      // Digits never match inside a BSUID, and "00" is a prefix only before a country code.
      i.logOutbound("wamid.U", "US.13491208655302741918", "{}", "sent", null, "api", "PNID1", "US.13491208655302741918");
      expect(sent("1349")).toEqual([]);
      expect(sent("US.13491208655302741918")).toEqual(["wamid.U"]);
      expect(sent("00002")).toEqual(["wamid.B"]);
    });
  });

  it("reads a number's undelivered sends from its conversations, not from every failure", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const plan = i.sql
        .exec(`EXPLAIN QUERY PLAN ${CUSTOMER_FAILURES_SQL}`, '["34600000001"]')
        .toArray()
        .map((row) => String(row.detail))
        .join(" | ");
      expect(plan).toContain("idx_messages_wa_at");
      expect(plan).toContain("uq_inbound_status");
      expect(plan).not.toContain("idx_inbound_type");
    });
  });

  it("names a send's recipient as Meta knows them, so its row's number finds it again", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.MX", "+52 55 1234 5678", "{}", "sent", null, "api", "PNID1", "5215512345678");
      i.ingest([{ type: "failed", transportMessageId: "wamid.MX", at: 4, errorCode: "131026" }]);
      const [row] = i.listOutbound();
      expect(row?.recipient_wa_id).toBe("5215512345678");
      expect(i.listOutbound({ to: row?.recipient_wa_id ?? "" })).toHaveLength(1);
      expect(i.listOutbound({ outcome: "undelivered" })[0]?.recipient_wa_id).toBe("5215512345678");
    });
  });

  it("reads refused sends through their partial index, not every send", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const plan = i.sql
        .exec(`EXPLAIN QUERY PLAN ${REFUSED_SENDS_SQL}`, 1)
        .toArray()
        .map((row) => String(row.detail))
        .join(" | ");
      expect(plan).toContain("idx_outbound_failed");
    });
  });

  it("finds a BSUID's refused sends and failed scheduled sends by the phone it belongs to", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.sql.exec("INSERT INTO customer_ids (user_id, wa_id) VALUES (?, ?)", "US.13491208655302741918", "15550100001");
      i.logOutbound(null, "US.13491208655302741918", "{}", "failed", '{"code":131030}', "api", "PNID1");
      i.ingest([{ type: "scheduled_failed", scheduleKey: "cita-1", to: "+1 555 010 0001", reason: "expired", at: 5 }]);
      for (const to of ["+1 555 010 0001", "US.13491208655302741918"]) {
        expect(i.listOutbound({ to }).map((row) => row.recipient)).toEqual(["US.13491208655302741918"]);
        expect(i.listInbound({ to }).map((row) => row.type)).toEqual(["scheduled_failed"]);
      }
      expect(i.listInbound({ to: "15550100001", type: "reply" })).toEqual([]);
      i.sql.exec("INSERT INTO inbound_events (type, payload, received_at) VALUES ('scheduled_failed', 'null', 6)");
      i.sql.exec("INSERT INTO inbound_events (type, payload, received_at) VALUES ('scheduled_failed', '{', 7)");
      expect(i.listInbound({ to: "15550100001" }).map((row) => row.type)).toEqual(["scheduled_failed"]);
    });
  });
});

describe("the last 24 hours of sends", () => {
  it("counts accepted sends and their later failures by code and by line", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.logOutbound("wamid.R1", "34600000001", "{}", "sent", null, "api", "PN1");
      i.logOutbound("wamid.R2", "34600000002", "{}", "sent", null, "api", "PN1");
      i.logOutbound("wamid.R3", "34600000003", "{}", "sent", null, "api", "PN2");
      i.logOutbound(null, "34600000004", "{}", "failed", '{"code":131030}', "api", "PN1");
      i.logOutbound("wamid.OLD", "34600000005", "{}", "sent", null, "api", "PN1");
      i.sql.exec("UPDATE outbound_messages SET created_at = ? WHERE transport_message_id = 'wamid.OLD'", Date.now() - 2 * 86_400_000);
      i.ingest([
        { type: "failed", transportMessageId: "wamid.R1", at: 1, errorCode: "131026" },
        { type: "failed", transportMessageId: "wamid.R3", at: 1, errorCode: "131049" },
        { type: "failed", transportMessageId: "wamid.OLD", at: 1, errorCode: "131026" },
        statusEvent("delivered", "wamid.R2", 1),
      ]);
      expect(i.getCounts().recent).toEqual({
        sends: 3,
        undelivered: 2,
        byCode: { "131026": 1, "131049": 1 },
        byPhone: { PN1: { sends: 2, undelivered: 1 }, PN2: { sends: 1, undelivered: 1 } },
      });
    });
  });

  it("names a send with no line, a failure with no code, and ignores failures about other sends", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      expect(i.getCounts().recent).toEqual({ sends: 0, undelivered: 0, byCode: {}, byPhone: {} });
      i.logOutbound("wamid.N1", "34600000001", "{}", "sent", null, "api", null);
      i.logOutbound("wamid.N2", "34600000002", "{}", "sent", null, "api", null);
      i.logOutbound("wamid.N3", "34600000003", "{}", "sent", null, "api", null);
      i.logOutbound("wamid.N4", "34600000004", "{}", "sent", null, "api", null);
      i.ingest([
        { type: "failed", transportMessageId: "wamid.N1", at: 1 },
        { type: "failed", transportMessageId: "wamid.N2", at: 1, errorCode: "131026" },
        { type: "failed", transportMessageId: "wamid.N4", at: 1, errorCode: "131026" },
        { type: "failed", transportMessageId: "wamid.ELSEWHERE", at: 1, errorCode: "131026" },
      ]);
      // A number stored as a JSON number and an unreadable payload still land in their buckets.
      i.sql.exec(
        "INSERT INTO inbound_events (type, transport_message_id, payload, received_at) VALUES ('failed', 'wamid.N3', '{bad', 1)",
      );
      i.sql.exec("UPDATE inbound_events SET payload = '{\"errorCode\":131026}' WHERE transport_message_id = 'wamid.N2'");
      expect(i.getCounts().recent).toEqual({
        sends: 4,
        undelivered: 4,
        byCode: { "": 2, "131026": 2 },
        byPhone: { "": { sends: 4, undelivered: 4 } },
      });
    });
  });

  it("reads the day's sends through their indexes", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const plan = i.sql
        .exec(`EXPLAIN QUERY PLAN ${RECENT_SENDS_SQL}`, 1)
        .toArray()
        .map((row) => String(row.detail))
        .join(" | ");
      expect(plan).toContain("idx_outbound_created");
      expect(plan).toContain("uq_inbound_status");
    });
  });
});
