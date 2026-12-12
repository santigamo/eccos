import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { checkActiveWabas } from "../../src/meta-check";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, setSendState, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * The per-WABA bulk pause (`bulk-pause.ts`): set by error 368 on a send or a RED number in the
 * daily read, never lifted by a delivered status, lifted by a later read with no RED number
 * (`quality_red` only) or by the operator. Running broadcasts and scheduled sends wait meanwhile.
 */

const DAY = 24 * 3600_000;
const GUEST = "34600000001";
const BLOCKED = { status: 400, body: { error: { code: 368, message: "Temporarily blocked for policies violations" } } };

let apiKey = "";
let sends: { status: number; body: unknown }[];
let quality: { status: number; body: unknown };
let qualityPage2: { status: number; body: unknown } | null;
let sent: string[];
let duringSend: ((body: string) => Promise<unknown>) | null;

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);

const pause = () =>
  cp((i) => i.sql.exec("SELECT bulk_pause_reason, bulk_pause_at, send_state, send_block_code FROM wabas WHERE waba_id = ?", TEST_WABA_ID).one());
const setPause = (reason: string | null) =>
  cp((i) => i.sql.exec("UPDATE wabas SET bulk_pause_reason = ?, bulk_pause_at = ? WHERE waba_id = ?", reason, Date.now(), TEST_WABA_ID));

function call(method: string, path: string, body?: unknown): Promise<Response> {
  return exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const template = { name: "promo", language: { code: "es" } };
const sendOne = (to = GUEST) => call("POST", "/messages", { to, type: "template", template });
const createBroadcast = (to: string[]) => call("POST", "/broadcasts", { template, recipients: to.map((number) => ({ to: number })) });
const putScheduled = (key: string) => call("PUT", `/scheduled/${key}`, { to: GUEST, template, sendAt: Date.now() + 3600_000 });

async function statuses(list: { id: string; status: string; at: number; code?: number }[]): Promise<void> {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: TEST_WABA_ID,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "PNID1" },
              statuses: list.map((s) => ({
                id: s.id,
                status: s.status,
                timestamp: String(Math.floor(s.at / 1000)),
                recipient_id: GUEST,
                ...(s.code ? { errors: [{ code: s.code, title: "blocked" }] } : {}),
              })),
            },
          },
        ],
      },
    ],
  });
  const res = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  expect(res.status).toBe(200);
}

/** Makes running broadcasts and pending scheduled sends due, then runs one alarm. */
async function tick(): Promise<void> {
  await data((i) => {
    i.sql.exec("UPDATE broadcasts SET next_send_at = 0 WHERE status = 'running'");
    i.sql.exec("UPDATE scheduled_sends SET next_attempt_at = 0, send_at = 0 WHERE status = 'pending'");
    i.sql.exec("DELETE FROM ops_state WHERE key = 'scheduled_next_tick_at'");
  });
  await runAlarm();
}

const broadcastStatus = (id: string) => data((i) => i.sql.exec("SELECT status FROM broadcasts WHERE id = ?", id).one().status);
const scheduledStatus = (key: string) => data((i) => i.sql.exec("SELECT status FROM scheduled_sends WHERE key = ?", key).one().status);

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await holdAlarms();
  sends = [];
  sent = [];
  duringSend = null;
  quality = { status: 200, body: { data: [] } };
  qualityPage2 = null;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/message_templates")) return Response.json({ data: [{ name: "promo", language: "es", status: "APPROVED", id: "1" }] });
    if (url.includes("/phone_numbers?fields=id")) {
      const page = url.includes("after=2") && qualityPage2 ? qualityPage2 : quality;
      return Response.json(page.body, { status: page.status });
    }
    if (url.endsWith("/messages")) {
      await duringSend?.(String(init?.body));
      const answer = sends.shift();
      if (answer) return Response.json(answer.body, { status: answer.status });
      sent.push(String(init?.body));
      return Response.json({ contacts: [{ wa_id: GUEST }], messages: [{ id: `wamid.${sent.length}` }] });
    }
    return Response.json({ id: TEST_WABA_ID });
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("error 368", () => {
  it("pauses bulk sends, and a later delivered status never lifts it, before or after the alarm", async () => {
    expect((await sendOne()).status).toBe(200);
    sends.push(BLOCKED);
    expect((await sendOne("34600000002")).status).toBe(502);
    // Delivered before the alarm reports the 368: the condensed evidence keeps only this.
    await statuses([{ id: "wamid.1", status: "delivered", at: Date.now() + 60_000 }]);

    await runAlarm();
    expect(await pause()).toMatchObject({ bulk_pause_reason: "meta_368", send_state: "verified" });

    await statuses([{ id: "wamid.1", status: "read", at: Date.now() + 120_000 }]);
    await runAlarm();
    expect(await pause()).toMatchObject({ bulk_pause_reason: "meta_368" });
  });

  it("is noted from a failed status even when a newer delivered one shares its batch", async () => {
    await sendOne();
    await sendOne("34600000002");
    await statuses([
      { id: "wamid.1", status: "failed", at: Date.now(), code: 368 },
      { id: "wamid.2", status: "delivered", at: Date.now() + 60_000 },
    ]);

    await runAlarm();

    expect(await pause()).toMatchObject({ bulk_pause_reason: "meta_368", send_state: "verified" });
  });

  it("older than the operator's lift pauses nothing again", async () => {
    await sendOne();
    await setPause("meta_368");
    expect(await rpc().liftBulkPause(TEST_WABA_ID)).toEqual({ lifted: "meta_368", sendState: "verified" });

    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, Date.now() - 60_000));
    expect((await pause()).bulk_pause_reason).toBeNull();
    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, Date.now() + 1));
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
  });

  it("still pauses after quality_red was lifted later than the 368 happened", async () => {
    await setPause("quality_red");
    const at = Date.now() - 60_000;
    await cp((i) => i.recordWabaQuality(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1", rating: "YELLOW", limit: null }]));
    expect((await pause()).bulk_pause_reason).toBeNull();

    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, at));
    expect(await pause()).toMatchObject({ bulk_pause_reason: "meta_368", bulk_pause_at: at });
  });

  it("older than the operator's lift never turns a later quality_red into meta_368", async () => {
    await setPause("meta_368");
    await rpc().liftBulkPause(TEST_WABA_ID);
    await cp((i) => i.recordWabaQuality(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1", rating: "RED", limit: null }]));
    const red = await pause();
    expect(red.bulk_pause_reason).toBe("quality_red");

    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, Date.now() - 60_000));
    expect(await pause()).toMatchObject({ bulk_pause_reason: "quality_red", bulk_pause_at: red.bulk_pause_at });
    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, Date.now() + 1));
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
  });

  it("mid-scheduled-send leaves it pending, waiting, until it expires with scheduled_failed", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    expect((await putScheduled("appt-1")).status).toBe(201);
    sends.push(BLOCKED);

    await tick();
    expect(await scheduledStatus("appt-1")).toBe("pending");
    await runAlarm();
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
    await tick();
    expect(sent).toEqual([]);
    expect(await scheduledStatus("appt-1")).toBe("pending");

    await data((i) => i.sql.exec("UPDATE scheduled_sends SET expires_at = ?, next_attempt_at = ?", Date.now() - 1, Date.now() - 1));
    await runAlarm();
    await runAlarm();
    expect(await data((i) => i.sql.exec("SELECT status, reason FROM scheduled_sends").one())).toEqual({ status: "failed", reason: "expired" });
    const events = vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(([input]) => String(input) === "https://account.example/hook")
      .flatMap(([, init]) => (JSON.parse(String(init?.body)) as { events: { type: string; reason?: string }[] }).events);
    expect(events).toMatchObject([{ type: "scheduled_failed", reason: "expired" }]);
    expect(sent).toEqual([]);
  });

  it.each([
    ["scheduled send", () => putScheduled("appt-1")],
    ["broadcast", () => createBroadcast([GUEST])],
  ])("on a %s erased in flight stores nothing of it, and still pauses", async (_, create) => {
    expect((await create()).ok).toBe(true);
    sends.push(BLOCKED);
    duringSend = () => data((i) => i.eraseByPhone(GUEST));

    await tick();
    const left = (table: string) => data((i) => i.sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).one().n);
    expect([await left("outbound_messages"), await left("scheduled_sends"), await left("broadcast_recipients")]).toEqual([0, 0, 0]);
    expect(sends).toEqual([]);
    await runAlarm();
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
  });

  it("mid-broadcast puts the recipient back and the broadcast waits instead of halting", async () => {
    sends.push(BLOCKED);
    const created = await createBroadcast([GUEST, "34600000002"]);
    const { broadcast } = (await created.json()) as { broadcast: { id: string } };

    await tick();
    expect(await broadcastStatus(broadcast.id)).toBe("running");
    expect(await data((i) => i.sql.exec("SELECT status FROM broadcast_recipients ORDER BY seq").toArray().map((r) => r.status))).toEqual([
      "queued",
      "queued",
    ]);
    await runAlarm();
    expect(await pause()).toMatchObject({ bulk_pause_reason: "meta_368", send_state: "blocked", send_block_code: "368" });

    await tick();
    expect(sent).toEqual([]);
    expect(await broadcastStatus(broadcast.id)).toBe("running");

    // Both locks: the operator's lift, and a number Meta delivers for again.
    expect(await rpc().liftBulkPause(TEST_WABA_ID)).toEqual({ lifted: "meta_368", sendState: "blocked" });
    await tick();
    expect(await broadcastStatus(broadcast.id)).toBe("running");
    await setSendState("verified");
    await tick();
    await tick();
    expect(sent).toHaveLength(2);
    expect(await broadcastStatus(broadcast.id)).toBe("completed");
  });
});

describe("while paused", () => {
  it("refuses new broadcasts and scheduled sends, over HTTP and from the console", async () => {
    await setPause("quality_red");

    const broadcast = await createBroadcast([GUEST]);
    expect(broadcast.status).toBe(409);
    expect(await broadcast.json()).toEqual({ ok: false, error: "bulk_paused", reason: "quality_red" });
    const scheduled = await putScheduled("k1");
    expect(scheduled.status).toBe(409);
    expect(await scheduled.json()).toEqual({ ok: false, error: "bulk_paused", reason: "quality_red" });
    const consoleSchedule = await rpc().scheduleSend(
      {
        wabaId: TEST_WABA_ID,
        phoneNumberId: "PNID1",
        to: GUEST,
        templateName: "promo",
        languageCode: "es",
        key: "console-1",
        sendAt: Date.now() + 3600_000,
        expiresAt: Date.now() + 7200_000,
      },
      TEST_ACCOUNT_ID,
    );
    expect(consoleSchedule).toEqual({ ok: false, code: "bulk_paused", detail: "quality_red" });
    expect((await sendOne()).status).toBe(200);
  });

  it("makes running broadcasts and scheduled sends wait, and both go on once the operator lifts it", async () => {
    const { broadcast } = (await (await createBroadcast([GUEST])).json()) as { broadcast: { id: string } };
    expect((await putScheduled("appt-1")).status).toBe(201);
    await setPause("meta_368");

    await tick();
    await tick();
    expect(sent).toEqual([]);
    expect(await broadcastStatus(broadcast.id)).toBe("running");
    expect(await scheduledStatus("appt-1")).toBe("pending");

    expect(await rpc().liftBulkPause(TEST_WABA_ID)).toEqual({ lifted: "meta_368", sendState: "verified" });
    expect(await rpc().liftBulkPause(TEST_WABA_ID)).toEqual({ lifted: null, sendState: "verified" });
    expect(await rpc().liftBulkPause("999999999")).toBeNull();
    await tick();
    await tick();
    expect(sent).toHaveLength(2);
    expect(await broadcastStatus(broadcast.id)).toBe("completed");
    expect(await scheduledStatus("appt-1")).toBe("sent");
  });
});

describe("the daily quality read", () => {
  const due = () => cp((i) => i.sql.exec("UPDATE wabas SET created_at = ?, meta_check_next_at = 0", Date.now() - 2 * DAY));
  const read = async (rating: string | null) => {
    quality = {
      status: 200,
      body: { data: [{ id: "PNID1", quality_rating: rating, whatsapp_business_manager_messaging_limit: "TIER_2K" }, { id: "PN_OTHER", quality_rating: "RED" }] },
    };
    await due();
    await checkActiveWabas(env);
  };
  const health = async () =>
    (await (await exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/health`, { headers: { authorization: `Bearer ${apiKey}` } })).json()) as Record<
      string,
      unknown
    >;

  it("pauses on a RED number, shows it in health, and lifts on a later read with none RED", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    expect(await health()).toMatchObject({ health: "healthy", bulkPause: null, quality: null });

    await read("RED");
    expect((await pause()).bulk_pause_reason).toBe("quality_red");
    expect(await health()).toMatchObject({
      health: "degraded",
      reason: "bulk_paused",
      bulkPause: { reason: "quality_red", at: expect.any(Number) },
      quality: [{ phoneNumberId: "PNID1", rating: "RED", limit: "TIER_2K", updatedAt: expect.any(Number) }],
    });

    await read("YELLOW");
    expect((await pause()).bulk_pause_reason).toBeNull();
    expect(await health()).toMatchObject({ health: "healthy", bulkPause: null, quality: [{ rating: "YELLOW" }] });
  });

  it("never lifts a 368 pause, nor replaces it with quality_red", async () => {
    await setPause("meta_368");
    await read("GREEN");
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
    await read("RED");
    expect((await pause()).bulk_pause_reason).toBe("meta_368");
  });

  it("reads every page: a RED number past the first pauses, and a failed page lifts nothing", async () => {
    const next = `https://graph.facebook.com/v25.0/${TEST_WABA_ID}/phone_numbers?fields=id&after=2`;
    quality = { status: 200, body: { data: [{ id: "PN_OTHER", quality_rating: "GREEN" }], paging: { next } } };
    qualityPage2 = { status: 200, body: { data: [{ id: "PNID1", quality_rating: "RED" }] } };
    await due();
    await checkActiveWabas(env);
    expect((await pause()).bulk_pause_reason).toBe("quality_red");

    quality = { status: 200, body: { data: [{ id: "PNID1", quality_rating: "GREEN" }], paging: { next } } };
    qualityPage2 = { status: 500, body: { error: { code: 1, message: "unknown" } } };
    await due();
    await checkActiveWabas(env);
    expect((await pause()).bulk_pause_reason).toBe("quality_red");
  });

  it("lifts nothing when it read none of the WABA's numbers", async () => {
    await setPause("quality_red");
    quality = { status: 200, body: { data: [{ id: "PN_OTHER", quality_rating: "GREEN" }] } };
    await due();
    await checkActiveWabas(env);
    expect((await pause()).bulk_pause_reason).toBe("quality_red");
  });

  it("that fails is logged and never counts toward a disconnect", async () => {
    quality = { status: 401, body: { error: { code: 190, message: "token expired" } } };
    const warn = vi.mocked(console.warn);
    await due();
    await checkActiveWabas(env);
    await due();
    await checkActiveWabas(env);

    expect(await cp((i) => i.sql.exec("SELECT status, meta_check_failures FROM wabas").one())).toEqual({ status: "active", meta_check_failures: 0 });
    expect(await cp((i) => i.wabaReputation(TEST_WABA_ID))).toEqual({ bulkPause: null, quality: null });
    const lines = warn.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines.filter((line) => line.event === "waba_quality_read_failed")).toHaveLength(2);
    expect(lines[0]).toMatchObject({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, code: 190 });
  });
});
