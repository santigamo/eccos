import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";
import { nextBroadcastWake, STALE_SENDING_MS, sweepStaleRecipients } from "../../src/broadcasts";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { signPayload } from "@eccos/core/signature";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { BROADCAST_RECIPIENT_STATUSES } from "@eccos/gateway-contract/closed-lists";

let API_KEY = "";
const BASE = `http://example.com/v1/wabas/${TEST_WABA_ID}/broadcasts`;

beforeEach(async () => {
  forwarded = [];
  API_KEY = (await bootstrapAccount()).apiKey;
  await holdAlarms();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

/** Bodies the subscriber received. */
let forwarded: string[] = [];

type SendAnswer = { status: number; body: unknown };

/**
 * Meta: the template lookup answers with `templateStatus`, and each send takes
 * the next answer from `sends` (default: accepted with a fresh wamid).
 */
function mockMeta(opts: { templateStatus?: string | null; sends?: SendAnswer[]; onSend?: () => Promise<void>; components?: unknown[] } = {}) {
  const sends = [...(opts.sends ?? [])];
  let wamid = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === SUBSCRIBER_URL) {
      forwarded.push(String(init?.body));
      return new Response("ok");
    }
    if (url.includes("/message_templates")) {
      const status = opts.templateStatus === undefined ? "APPROVED" : opts.templateStatus;
      const data = status === null ? [] : [{ name: "promo", language: "es", status, id: "1", components: opts.components }];
      return Response.json({ data });
    }
    await opts.onSend?.();
    const answer = sends.shift();
    if (answer) return Response.json(answer.body, { status: answer.status });
    wamid++;
    return Response.json({ contacts: [{ wa_id: "34600000000" }], messages: [{ id: `wamid.${wamid}` }] });
  });
}

function sendBodies(fetchSpy: ReturnType<typeof mockMeta>) {
  return fetchSpy.mock.calls
    .filter(([input]) => String(input).endsWith("/messages"))
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
}

function create(body: unknown, headers: Record<string, string> = {}) {
  return exports.default.fetch(BASE, {
    method: "POST",
    headers: { authorization: `Bearer ${API_KEY}`, "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function get(path = "") {
  return exports.default.fetch(`${BASE}${path}`, { headers: { authorization: `Bearer ${API_KEY}` } });
}

const broadcast = (to: string[], extra: Record<string, unknown> = {}) => ({
  template: { name: "promo", language: { code: "es" } },
  recipients: to.map((number) => ({
    to: number,
    components: [{ type: "body", parameters: [{ type: "text", text: `name-${number}` }] }],
  })),
  ...extra,
});

/** Makes every running broadcast due, then runs one alarm: one paced tick. */
async function tick() {
  await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
    instance.sql.exec(`UPDATE broadcasts SET next_send_at = 0 WHERE status = 'running'`);
  });
  await runAlarm();
}

async function createdId(body: unknown): Promise<string> {
  const res = await create(body);
  expect(res.status).toBe(202);
  return ((await res.json()) as { broadcast: { id: string } }).broadcast.id;
}

async function summary(id: string) {
  return ((await (await get(`/${id}`)).json()) as { broadcast: Record<string, unknown> }).broadcast;
}

describe("POST /broadcasts", () => {
  it("queues the recipients and reports the broadcast", async () => {
    mockMeta();
    const res = await create(broadcast(["34600000001", "34600000002", "+34 600 000 001"]));
    expect(res.status).toBe(202);
    const body = (await res.json()) as { broadcast: Record<string, unknown> };
    expect(body.broadcast).toMatchObject({
      status: "running",
      total: 2,
      duplicatesSkipped: 1,
      ratePerMinute: 60,
      template: { name: "promo", language: "es" },
      counts: { queued: 2, sent: 0 },
    });
  });

  it("refuses the whole request when any recipient is invalid, naming it", async () => {
    mockMeta();
    const res = await create(broadcast(["34600000001", "not-a-phone"]));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ invalid: [{ index: 1 }] });
  });

  it("refuses a template that is not approved, or not there, before queueing anything", async () => {
    mockMeta({ templateStatus: "PENDING" });
    expect((await create(broadcast(["34600000001"]))).status).toBe(422);
    vi.restoreAllMocks();
    mockMeta({ templateStatus: null });
    const missing = await create(broadcast(["34600000001"]));
    expect(await missing.json()).toMatchObject({ error: "template_not_found" });
    expect(((await (await get()).json()) as { broadcasts: unknown[] }).broadcasts).toEqual([]);
  });

  it("an Idempotency-Key replays the broadcast, and refuses a different body", async () => {
    mockMeta();
    const first = await create(broadcast(["34600000001"]), { "idempotency-key": "campaign-1" });
    const again = await create(broadcast(["34600000001"]), { "idempotency-key": "campaign-1" });
    const firstId = ((await first.json()) as { broadcast: { id: string } }).broadcast.id;
    expect(((await again.json()) as { broadcast: { id: string } }).broadcast.id).toBe(firstId);
    const other = await create(broadcast(["34600000002"]), { "idempotency-key": "campaign-1" });
    expect(other.status).toBe(422);
  });

  it("needs an API key", async () => {
    const res = await exports.default.fetch(BASE, { method: "POST", body: "{}" });
    expect(res.status).toBe(401);
  });
});

describe("sending", () => {
  it("sends one template per recipient with its own values, paced per tick, and logs each send", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001", "34600000002"]));
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(1);
    await tick();
    const bodies = sendBodies(fetchSpy);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({
      messaging_product: "whatsapp",
      to: "34600000002",
      type: "template",
      template: {
        name: "promo",
        language: { code: "es" },
        components: [{ type: "body", parameters: [{ type: "text", text: "name-34600000002" }] }],
      },
    });
    await tick();
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { sent: 2, queued: 0 } });

    const outbound = await new GatewayRPC(createExecutionContext(), env).listOutbound(
      { wabaId: TEST_WABA_ID },
      TEST_ACCOUNT_ID,
    );
    expect(outbound.map((row) => row.transport_message_id).sort()).toEqual(["wamid.1", "wamid.2"]);
  });

  it("reads the template's copy from Meta once for the whole broadcast", async () => {
    const fetchSpy = mockMeta({ components: [{ type: "BODY", text: "Hola {{1}}" }] });
    await createdId(broadcast(["34600000001", "34600000002", "34600000003"]));
    for (let n = 0; n < 3; n++) await tick();
    await vi.waitFor(async () => {
      const texts = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
        instance.sql.exec(`SELECT text FROM messages ORDER BY text`).toArray().map((row) => row.text),
      );
      expect(texts).toEqual(["Hola name-34600000001", "Hola name-34600000002", "Hola name-34600000003"]);
    });
    const lookups = fetchSpy.mock.calls.filter(([input]) => String(input).includes("components"));
    expect(lookups).toHaveLength(1);
  });

  it("keeps no message values once a recipient is settled", async () => {
    mockMeta();
    await createdId(broadcast(["34600000001"]));
    await tick();
    const components = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      instance.sql.exec(`SELECT components FROM broadcast_recipients`).toArray()[0]?.components,
    );
    expect(components).toBeNull();
  });

  it("queues a throttled recipient again and backs off; it is sent on a later tick", async () => {
    const fetchSpy = mockMeta({ sends: [{ status: 400, body: { error: { code: 130429, message: "Rate limit hit" } } }] });
    const id = await createdId(broadcast(["34600000001"]));
    await tick();
    expect(await summary(id)).toMatchObject({ status: "running", counts: { queued: 1 } });
    const nextSendAt = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      Number(instance.sql.exec(`SELECT next_send_at FROM broadcasts`).toArray()[0]?.next_send_at),
    );
    expect(nextSendAt).toBeGreaterThan(Date.now() + 3_000);
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(2);
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { sent: 1 } });
  });

  it("never retries an unknown outcome", async () => {
    const fetchSpy = mockMeta({ sends: [{ status: 503, body: { error: { code: 1 } } }] });
    const id = await createdId(broadcast(["34600000001"]));
    await tick();
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(1);
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { unknown: 1 } });
  });

  it("a recipient's own failure does not stop the others", async () => {
    mockMeta({ sends: [{ status: 400, body: { error: { code: 131026, message: "Message undeliverable" } } }] });
    const id = await createdId(broadcast(["34600000001", "34600000002"]));
    await tick();
    await tick();
    await tick();
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { failed: 1, sent: 1 } });
    const failed = (await (await get(`/${id}/recipients?status=failed`)).json()) as {
      recipients: { to: string; error: { error: { code: number } } }[];
    };
    expect(failed.recipients).toMatchObject([{ to: "34600000001", error: { error: { code: 131026 } } }]);
  });

  it("halts on an error every recipient would hit, cancelling the rest", async () => {
    const fetchSpy = mockMeta({ sends: [{ status: 400, body: { error: { code: 132001, message: "Template does not exist" } } }] });
    const id = await createdId(broadcast(["34600000001", "34600000002", "34600000003"]));
    await tick();
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(1);
    expect(await summary(id)).toMatchObject({
      status: "halted",
      counts: { failed: 1, cancelled: 2 },
      haltReason: "Meta refused the send with error 132001",
    });
  });

  it("a send left mid-flight by a dead run ends as unknown, never sent again", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(`UPDATE broadcast_recipients SET status = 'sending', updated_at = ?`, Date.now() - 120_000);
    });
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(0);
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { unknown: 1 } });
  });
});

describe("reading and cancelling", () => {
  it("cancel stops the recipients not yet sent", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001", "34600000002"]));
    await tick();
    const res = await exports.default.fetch(`${BASE}/${id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${API_KEY}` },
    });
    expect(((await res.json()) as { broadcast: Record<string, unknown> }).broadcast).toMatchObject({
      status: "cancelled",
      counts: { sent: 1, cancelled: 1 },
    });
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(1);
  });

  it("delivery receipts are counted against the broadcast's messages", async () => {
    mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    await tick();
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(
        `INSERT INTO inbound_events (type, transport_message_id, payload, received_at) VALUES ('delivered', 'wamid.1', '{}', ?)`,
        Date.now(),
      );
    });
    expect(await summary(id)).toMatchObject({ delivery: { delivered: 1, read: 0, failed: 0 } });
  });

  it("recipients page with a cursor", async () => {
    mockMeta();
    const id = await createdId(broadcast(["34600000001", "34600000002", "34600000003"]));
    const first = (await (await get(`/${id}/recipients?limit=2`)).json()) as { recipients: { seq: number }[]; next: number };
    expect(first.recipients.map((row) => row.seq)).toEqual([0, 1]);
    const second = (await (await get(`/${id}/recipients?limit=2&after=${first.next}`)).json()) as {
      recipients: { seq: number }[];
      next?: number;
    };
    expect(second.recipients.map((row) => row.seq)).toEqual([2]);
    expect(second.next).toBeUndefined();
  });

  it("recipients filter by every status of the contract and refuse an unknown one", async () => {
    mockMeta();
    const id = await createdId(broadcast(BROADCAST_RECIPIENT_STATUSES.map((_, seq) => `3460000000${seq}`)));
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      for (const [seq, status] of BROADCAST_RECIPIENT_STATUSES.entries()) {
        instance.sql.exec(`UPDATE broadcast_recipients SET status = ? WHERE seq = ?`, status, seq);
      }
    });
    for (const [seq, status] of BROADCAST_RECIPIENT_STATUSES.entries()) {
      const res = await get(`/${id}/recipients?status=${status}`);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { recipients: { seq: number }[] }).recipients.map((row) => row.seq)).toEqual([seq]);
    }
    const refused = await get(`/${id}/recipients?status=nope`);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ ok: false, error: "invalid status" });
  });

  it("another account's broadcast is not found", async () => {
    mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    const other = await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PNID_OTHER" }]);
    const res = await exports.default.fetch(`${BASE}/${id}`, { headers: { authorization: `Bearer ${other.apiKey}` } });
    expect(res.status).toBe(404);
  });
});

describe("a broadcast stopped with a send mid-flight", () => {
  const CUT = "34600000001";
  const OTHER = "34600000002";
  const refusedForAll: SendAnswer = { status: 400, body: { error: { code: 132001, message: "Template does not exist" } } };

  const cancel = (id: string) =>
    exports.default.fetch(`${BASE}/${id}/cancel`, { method: "POST", headers: { authorization: `Bearer ${API_KEY}` } });

  /** What a restart mid-send leaves: the first recipient claimed at `at`, and no run to settle it. */
  const leaveSending = (at: number) =>
    runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(`UPDATE broadcast_recipients SET status = 'sending', updated_at = ? WHERE recipient = ?`, at, CUT);
    });

  const cutRecipient = () =>
    runInDurableObject(gatewayStub(), async (instance: EccosGateway, state: DurableObjectState) => ({
      ...instance.sql.exec(`SELECT status, components FROM broadcast_recipients WHERE recipient = ?`, CUT).one(),
      alarmAt: await state.storage.getAlarm(),
    }));

  const sentTo = (fetchSpy: ReturnType<typeof mockMeta>) => sendBodies(fetchSpy).map((body) => body.to);

  it.each([
    { how: "cancelled", status: "cancelled", sends: [], stop: cancel },
    { how: "halted by an error", status: "halted", sends: [refusedForAll], stop: tick },
    { how: "stopped as its WABA is removed", status: "cancelled", sends: [], stop: () => gatewayStub().stopOutbound() },
  ])("$how: the send a restart cut ends as unknown without its values", async ({ status, sends, stop }) => {
    const fetchSpy = mockMeta({ sends });
    const id = await createdId(broadcast([CUT, OTHER]));
    await leaveSending(Date.now());
    await stop(id);
    expect(await summary(id)).toMatchObject({ status, counts: { sending: 1, queued: 0 } });

    await leaveSending(Date.now() - STALE_SENDING_MS - 1);
    await runAlarm();
    expect(await cutRecipient()).toEqual({ status: "unknown", components: null, alarmAt: null });
    expect(await summary(id)).toMatchObject({ status, counts: { sending: 0, unknown: 1 } });
    expect(sentTo(fetchSpy)).not.toContain(CUT);
  });

  it("a send that may still be in flight is left alone, with the alarm armed for when it goes stale", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast([CUT, OTHER]));
    const claimedAt = Date.now();
    await leaveSending(claimedAt);
    await cancel(id);
    await runAlarm();
    expect(await cutRecipient()).toEqual({
      status: "sending",
      components: expect.stringContaining(`name-${CUT}`),
      alarmAt: claimedAt + STALE_SENDING_MS,
    });
    expect(sendBodies(fetchSpy)).toHaveLength(0);
  });

  it("ends at the very moment the alarm is armed for", async () => {
    mockMeta();
    const id = await createdId(broadcast([CUT, OTHER]));
    const claimedAt = Date.now();
    await leaveSending(claimedAt);
    await cancel(id);
    const wakes = await runInDurableObject(gatewayStub(), ({ sql }: EccosGateway) => {
      const armed = nextBroadcastWake(sql);
      sweepStaleRecipients(sql, Number(armed));
      return [armed, nextBroadcastWake(sql)];
    });
    expect(wakes).toEqual([claimedAt + STALE_SENDING_MS, null]);
  });

  it("costs an idle alarm the same however many broadcasts were sent", async () => {
    const read = await runInDurableObject(gatewayStub(), ({ sql }: EccosGateway) => {
      sql.exec(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300)
         INSERT INTO broadcasts (id, account_id, phone_number_id, template_name, language, status, total, duplicates, rate_per_minute, body_hash, next_send_at, created_at)
         SELECT 'old' || i, 'a', 'p', 't', 'es', 'completed', 1, 0, 60, 'h', i, i FROM n`,
      );
      sql.exec(
        `INSERT INTO broadcast_recipients (broadcast_id, seq, recipient, status, updated_at) SELECT id, 1, '34600000001', 'sent', 1 FROM broadcasts`,
      );
      const cursors: SqlStorageCursor<Record<string, SqlStorageValue>>[] = [];
      const counted = {
        exec: (query: string, ...bindings: unknown[]) => {
          const cursor = sql.exec(query, ...bindings);
          cursors.push(cursor);
          return cursor;
        },
      } as unknown as SqlStorage;
      sweepStaleRecipients(counted, Date.now());
      expect(nextBroadcastWake(counted)).toBeNull();
      return cursors.reduce((total, cursor) => total + cursor.rowsRead, 0);
    });
    expect(read).toBeLessThan(10);
  });

  it.each([
    { outcome: "sent", sends: [] },
    { outcome: "failed", sends: [{ status: 400, body: { error: { code: 131026, message: "Message undeliverable" } } }] },
  ])("a cancel during the send lets it settle as $outcome, once", async ({ outcome, sends }) => {
    let id = "";
    const fetchSpy = mockMeta({
      sends,
      onSend: async () => {
        await cancel(id);
      },
    });
    id = await createdId(broadcast([CUT, OTHER]));
    await tick();
    await runAlarm();
    expect(sentTo(fetchSpy)).toEqual([CUT]);
    expect(await summary(id)).toMatchObject({ status: "cancelled", counts: { [outcome]: 1, cancelled: 1, sending: 0, unknown: 0 } });
    expect(await cutRecipient()).toMatchObject({ status: outcome, components: null });
  });
});

describe("privacy", () => {
  it("erasing a customer removes them from broadcasts", async () => {
    mockMeta();
    await createdId(broadcast(["34600000001", "34600000002"]));
    await runInDurableObject(gatewayStub(), async (instance: EccosGateway) => {
      await instance.eraseByPhone("34600000001");
    });
    const left = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      instance.sql.exec(`SELECT recipient FROM broadcast_recipients`).toArray().map((row) => row.recipient),
    );
    expect(left).toEqual(["34600000002"]);
  });

  it("finished broadcasts leave with the content window", async () => {
    mockMeta();
    await createdId(broadcast(["34600000001"]));
    await tick();
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.pruneExpired(Date.now() + 31 * 86_400_000, 30, 90);
      expect(instance.sql.exec(`SELECT COUNT(*) AS n FROM broadcast_recipients`).toArray()[0]?.n).toBe(0);
      expect(instance.sql.exec(`SELECT COUNT(*) AS n FROM broadcasts`).toArray()[0]?.n).toBe(0);
    });
  });

  /** What a 30-day sweep leaves of a one-recipient broadcast with these dates, in days ago. */
  async function sweep(status: string, createdDaysAgo: number, finishedDaysAgo: number | null) {
    mockMeta();
    await createdId(broadcast(["34600000001"]));
    return runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      const now = Date.now();
      const daysAgo = (days: number) => now - days * 86_400_000;
      instance.sql.exec(
        `UPDATE broadcasts SET status = ?, created_at = ?, finished_at = ?`,
        status,
        daysAgo(createdDaysAgo),
        finishedDaysAgo === null ? null : daysAgo(finishedDaysAgo),
      );
      instance.pruneExpired(now, 30, 90);
      const count = (table: string) => Number(instance.sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).toArray()[0]?.n);
      return { broadcasts: count("broadcasts"), recipients: count("broadcast_recipients") };
    });
  }
  const KEPT = { broadcasts: 1, recipients: 1 };
  const DELETED = { broadcasts: 0, recipients: 0 };

  it("a broadcast created 40 days ago that finished 5 days ago is kept with its recipients", async () => {
    expect(await sweep("completed", 40, 5)).toEqual(KEPT);
  });

  it.each(["completed", "cancelled", "halted"])("a %s broadcast that ended 31 days ago is deleted with its recipients", async (status) => {
    expect(await sweep(status, 40, 31)).toEqual(DELETED);
  });

  it("a broadcast still running is kept, however old", async () => {
    expect(await sweep("running", 40, null)).toEqual(KEPT);
  });

  it("an ended broadcast with no end date goes by its creation", async () => {
    expect(await sweep("completed", 31, null)).toEqual(DELETED);
    expect(await sweep("completed", 29, null)).toEqual(KEPT);
  });

  describe("delivery figures after the receipts' events are pruned", () => {
    const DAY = 86_400_000;
    const receipt = (type: "delivered" | "read" | "failed", n: number) =>
      ({ type, transportMessageId: `wamid.${n}`, at: 1 }) as WhatsAppCallbackEvent;

    /** Three sends 40 days ago, two with receipts from then and one with a receipt from today. */
    async function agedBroadcast(status: "running" | "completed"): Promise<string> {
      mockMeta();
      const id = await createdId(broadcast(["34600000001", "34600000002", "34600000003"]));
      for (let i = 0; i < 3; i++) await tick();
      await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
        const now = Date.now();
        i.ingest([receipt("delivered", 1), receipt("read", 1), receipt("failed", 2)]);
        i.sql.exec(`UPDATE inbound_events SET received_at = ?`, now - 40 * DAY);
        i.ingest([receipt("delivered", 3)]);
        i.sql.exec(
          `UPDATE broadcasts SET status = ?, created_at = ?, finished_at = ?`,
          status,
          now - 41 * DAY,
          status === "running" ? null : now - 5 * DAY,
        );
      });
      return id;
    }
    const prune = () =>
      runInDurableObject(gatewayStub(), (i: EccosGateway) => {
        i.pruneExpired(Date.now(), 30, 90);
        return i.sql.exec(`SELECT type, transport_message_id AS wamid FROM inbound_events`).toArray();
      });

    it.each(["running", "completed"] as const)("a kept %s broadcast keeps its figures", async (status) => {
      const id = await agedBroadcast(status);
      const delivery = { delivered: 2, read: 1, failed: 1 };
      expect(await summary(id)).toMatchObject({ counts: { sent: 3 }, delivery });
      expect(await prune()).toEqual([{ type: "delivered", wamid: "wamid.3" }]);
      expect(await summary(id)).toMatchObject({ counts: { sent: 3 }, delivery });
      await prune();
      expect((await summary(id)).delivery).toEqual(delivery);
    });

    it("a receipt Meta repeats after its event was pruned is not counted twice, and a new one is", async () => {
      const id = await agedBroadcast("completed");
      await prune();
      await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
        i.ingest([receipt("delivered", 1), receipt("read", 3)]);
      });
      expect((await summary(id)).delivery).toEqual({ delivered: 2, read: 2, failed: 1 });
    });
  });
});

describe("review cases", () => {
  const setSql = (query: string, ...params: unknown[]) =>
    runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(query, ...(params as SqlStorageValue[]));
    });

  it("a recipient whose own values Meta refuses fails alone; the broadcast goes on", async () => {
    mockMeta({ sends: [{ status: 400, body: { error: { code: 132000, message: "Number of parameters does not match" } } }] });
    const id = await createdId(broadcast(["34600000001", "34600000002"]));
    await tick();
    await tick();
    await tick();
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { failed: 1, sent: 1 } });
  });

  it("the same parameter error on the template's own values halts", async () => {
    mockMeta({ sends: [{ status: 400, body: { error: { code: 132000 } } }] });
    const id = await createdId({
      template: { name: "promo", language: "es", components: [{ type: "body", parameters: [] }] },
      recipients: [{ to: "34600000001" }, { to: "34600000002" }],
    });
    await tick();
    expect(await summary(id)).toMatchObject({ status: "halted", counts: { failed: 1, cancelled: 1 } });
  });

  it("stops when the first sends all fail, whatever the code", async () => {
    mockMeta({ sends: Array.from({ length: 25 }, () => ({ status: 400, body: { error: { code: 131026 } } })) });
    const numbers = Array.from({ length: 25 }, (_, i) => `346000001${String(i).padStart(2, "0")}`);
    const id = await createdId(broadcast(numbers));
    await setSql(`UPDATE broadcasts SET rate_per_minute = 300`);
    for (let i = 0; i < 6; i++) await tick();
    expect(await summary(id)).toMatchObject({
      status: "halted",
      haltReason: "the first 20 sends all failed",
      counts: { failed: 20, cancelled: 5 },
    });
  });

  it("a throttled recipient gives up as failed after the last attempt", async () => {
    mockMeta({ sends: [{ status: 400, body: { error: { code: 130429 } } }] });
    const id = await createdId(broadcast(["34600000001"]));
    await setSql(`UPDATE broadcast_recipients SET attempts = 7`);
    await tick();
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { failed: 1 } });
  });

  it("the limiter refusing a send queues it again without spending an attempt", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    const refused = { limit: async () => ({ success: false }) };
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      (instance as unknown as { env: Record<string, unknown> }).env.SEND_RATE_LIMITER = refused;
    });
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(0);
    const row = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      instance.sql.exec(`SELECT status, attempts FROM broadcast_recipients`).toArray()[0],
    );
    expect(row).toEqual({ status: "queued", attempts: 0 });
    expect(await summary(id)).toMatchObject({ status: "running" });
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      delete (instance as unknown as { env: Record<string, unknown> }).env.SEND_RATE_LIMITER;
    });
  });

  it("a WABA that is no longer connected halts the broadcast; a failed lookup waits", async () => {
    mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      vi.spyOn(instance as unknown as { sendToken: () => Promise<string> }, "sendToken").mockResolvedValueOnce("unavailable");
    });
    await tick();
    expect(await summary(id)).toMatchObject({ status: "running", counts: { queued: 1 } });
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      vi.spyOn(instance as unknown as { sendToken: () => Promise<string> }, "sendToken").mockResolvedValueOnce("missing");
    });
    await tick();
    expect(await summary(id)).toMatchObject({ status: "halted", counts: { cancelled: 1 } });
  });

  it("waits while the billing status blocks sends and goes on once it does not", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001"]));
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" });
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(0);
    expect(await summary(id)).toMatchObject({ status: "running", counts: { queued: 1 } });
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active" });
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(1);
    expect(await summary(id)).toMatchObject({ status: "completed", counts: { sent: 1 } });
  });

  it("one still waiting after 97 days halts, dropping what was queued; a day earlier it keeps waiting", async () => {
    const fetchSpy = mockMeta();
    const id = await createdId(broadcast(["34600000001", "34600000002"]));
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" });
    await setSql(`UPDATE broadcasts SET created_at = ?`, Date.now() - 96 * 86_400_000);
    await tick();
    expect(await summary(id)).toMatchObject({ status: "running", counts: { queued: 2 } });
    await setSql(`UPDATE broadcasts SET created_at = ?`, Date.now() - 97 * 86_400_000);
    await tick();
    expect(await summary(id)).toMatchObject({
      status: "halted",
      haltReason: "it did not finish within 97 days",
      counts: { queued: 0, cancelled: 2 },
    });
    expect(sendBodies(fetchSpy)).toHaveLength(0);
  });

  it("a failing broadcast step never takes the rest of the alarm down", async () => {
    mockMeta();
    await createdId(broadcast(["34600000001"]));
    const alarmAt = await runInDurableObject(gatewayStub(), async (instance: EccosGateway, state: DurableObjectState) => {
      vi.spyOn(instance as unknown as { broadcastStep: () => Promise<number> }, "broadcastStep").mockRejectedValue(new Error("boom"));
      instance.sql.exec(`UPDATE broadcasts SET next_send_at = 0`);
      await state.storage.deleteAlarm();
      await Object.getPrototypeOf(instance).alarm.call(instance);
      return state.storage.getAlarm();
    });
    expect(alarmAt).toBeGreaterThan(Date.now() + 20_000);
  });

  it("two broadcasts progress together, and a sixth running one is refused", async () => {
    const fetchSpy = mockMeta();
    const a = await createdId(broadcast(["34600000001"]));
    const b = await createdId(broadcast(["34600000002"]));
    await tick();
    expect(sendBodies(fetchSpy)).toHaveLength(2);
    expect(await summary(a)).toMatchObject({ counts: { sent: 1 } });
    expect(await summary(b)).toMatchObject({ counts: { sent: 1 } });
    for (let i = 0; i < 5; i++) await createdId(broadcast([`3460000003${i}`]));
    expect((await create(broadcast(["34600000040"]))).status).toBe(409);
  });

  it("a retry with the same key gets its broadcast back without asking Meta again", async () => {
    const fetchSpy = mockMeta();
    const first = await create(broadcast(["34600000001"]), { "idempotency-key": "k" });
    const id = ((await first.json()) as { broadcast: { id: string } }).broadcast.id;
    const lookups = () => fetchSpy.mock.calls.filter(([input]) => String(input).includes("/message_templates")).length;
    expect(lookups()).toBe(1);
    const again = await create(broadcast(["34600000001"]), { "idempotency-key": "k" });
    expect(((await again.json()) as { broadcast: { id: string } }).broadcast.id).toBe(id);
    expect(lookups()).toBe(1);
  });
});

describe("event origin", () => {
  const PHONE = "PNID1";
  const GUEST = "34600000001";

  async function postMetaWebhook(value: Record<string, unknown>) {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: TEST_WABA_ID, changes: [{ field: "messages", value: { metadata: { phone_number_id: PHONE }, ...value } }] }],
    });
    const res = await exports.default.fetch("http://example.com/webhooks/meta", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
      body,
    });
    expect(res.status).toBe(200);
  }

  const status = (id: string, name: string, extra: Record<string, unknown> = {}) =>
    postMetaWebhook({ statuses: [{ id, status: name, timestamp: "1700000000", recipient_id: GUEST, ...extra }] });

  const buttonReply = (id: string, contextId?: string) =>
    postMetaWebhook({
      messages: [
        {
          from: GUEST,
          id,
          timestamp: "1700000000",
          type: "button",
          button: { text: "Yes", payload: "yes" },
          ...(contextId ? { context: { from: "15550555555", id: contextId } } : {}),
        },
      ],
    });

  const imageMessage = (id: string, contextId: string) =>
    postMetaWebhook({
      messages: [
        { from: GUEST, id, timestamp: "1700000000", type: "image", image: { id: "media-1", mime_type: "image/jpeg", sha256: "x" }, context: { from: "15550555555", id: contextId } },
      ],
    });

  async function forwardedEvents(): Promise<Record<string, unknown>[]> {
    await runAlarm();
    return forwarded.flatMap((body) => JSON.parse(body).events);
  }

  const storedEvent = (wamid: string) =>
    runInDurableObject(gatewayStub(), (i: EccosGateway) =>
      JSON.parse(String(i.sql.exec(`SELECT payload FROM inbound_events WHERE transport_message_id = ?`, wamid).toArray()[0]?.payload)),
    );

  async function sendOne(onSend?: () => Promise<void>) {
    mockMeta({ onSend });
    await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    const id = await createdId(broadcast([GUEST]));
    await tick();
    return id;
  }

  it("status events of a broadcast message carry its broadcastId", async () => {
    const id = await sendOne();
    for (const name of ["sent", "delivered", "read"]) await status("wamid.1", name);
    await status("wamid.1", "failed", { errors: [{ code: 131026, title: "Undeliverable" }] });
    const events = await forwardedEvents();
    expect(events.map((ev) => ev.type).sort()).toEqual(["delivered", "failed", "read", "sent"]);
    for (const ev of events) expect(ev.broadcastId).toBe(id);
    expect((await storedEvent("wamid.1")).broadcastId).toBe(id);
  });

  it("a reply or message whose replyTo is a broadcast message carries its broadcastId", async () => {
    const id = await sendOne();
    await buttonReply("wamid.BTN", "wamid.1");
    await imageMessage("wamid.IMG", "wamid.1");
    const events = await forwardedEvents();
    expect(events.map((ev) => ev.type).sort()).toEqual(["message", "reply"]);
    for (const ev of events) expect(ev).toMatchObject({ replyTo: "wamid.1", broadcastId: id });
  });

  it("single sends and unrelated replies do not carry a broadcastId", async () => {
    await sendOne();
    await gatewayStub().logOutbound("wamid.SINGLE", GUEST, "{}", "sent", null, "api", PHONE);
    await status("wamid.SINGLE", "delivered");
    await buttonReply("wamid.R1", "wamid.SINGLE");
    await buttonReply("wamid.R2");
    await buttonReply("wamid.R3", "wamid.NEVER_SENT");
    const events = await forwardedEvents();
    expect(events).toHaveLength(4);
    for (const ev of events) expect("broadcastId" in ev).toBe(false);
  });

  it("a status that arrives while the send is in flight still carries the broadcastId", async () => {
    const id = await sendOne(() => status("wamid.1", "sent"));
    const events = await forwardedEvents();
    expect(events).toMatchObject([{ type: "sent", transportMessageId: "wamid.1", broadcastId: id }]);
    expect((await storedEvent("wamid.1")).broadcastId).toBe(id);
  });

  it("adds the origin to a status that overtook its send, before the batch is first attempted", async () => {
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      i.ingest([{ type: "sent", transportMessageId: "wamid.R", at: 1 }]);
      i.logOutbound("wamid.R", GUEST, "{}", "sent", null, "api", PHONE, null, { broadcastId: "bc_x" });
      expect(JSON.parse(String(i.sql.exec(`SELECT payload FROM deliveries`).one().payload)).events[0].broadcastId).toBe("bc_x");
      expect(JSON.parse(String(i.sql.exec(`SELECT payload FROM inbound_events`).one().payload)).broadcastId).toBe("bc_x");
    });
  });

  it("never rewrites a batch that was already attempted", async () => {
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      i.ingest([{ type: "sent", transportMessageId: "wamid.L", at: 1 }]);
      i.sql.exec(`UPDATE deliveries SET attempts = 1`);
      i.logOutbound("wamid.L", GUEST, "{}", "sent", null, "api", PHONE, null, { broadcastId: "bc_x" });
      expect(String(i.sql.exec(`SELECT payload FROM deliveries`).one().payload)).not.toContain("broadcastId");
      expect(String(i.sql.exec(`SELECT payload FROM inbound_events`).one().payload)).not.toContain("broadcastId");
    });
  });
});

describe("send source", () => {
  it("counts an API broadcast's sends as API use and a console broadcast's as broadcast", async () => {
    mockMeta();
    const api = await createdId(broadcast(["34600000001"]));
    const console = await createdId(broadcast(["34600000002"], { idempotencyKey: undefined }));
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.sql.exec(`UPDATE broadcasts SET created_via = NULL WHERE id = ?`, console);
    });
    await tick();
    const sources = await runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
      instance.sql
        .exec(`SELECT json_extract(origin, '$.broadcastId') AS id, source FROM outbound_messages`)
        .toArray()
        .map((row) => [row.id, row.source]),
    );
    expect(new Map(sources as [string, string][])).toEqual(
      new Map([
        [api, "api"],
        [console, "broadcast"],
      ]),
    );
  });
});
