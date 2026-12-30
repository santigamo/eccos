import { env, exports } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { putMedia } from "../../src/media-store";
import { PURGE_BATCH } from "../../src/relay-purge";
import { RELAY_CONTENT_MAX_AGE_MS, sendKeyHash } from "../../src/relay-storage";
import { GatewayRPC } from "../../src/rpc";
import { RUN_MAX_BATCHES } from "../../src/storage-mode";
import { PURGE_LEASE_MS } from "../../src/waba-removals";
import worker from "../../src/worker";
import { bootstrapAccount, holdAlarms, runAlarm, storedTraces, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const SECOND = "WABA_SECOND";
const OTHER = "WABA_OTHER";
const OTHER_ACCOUNT = "other-account";
const PHONE_IDS: Record<string, string> = { [TEST_WABA_ID]: "PNID1", [SECOND]: "PNID2", [OTHER]: "PNID3" };
const PHONE = "34699112233";
const ERASED = "34699445566";
const NAME = "Sentinel Name";
const TEXT = "sentinel text 7f3a";
const BSUID = "US.13491208655302741918";
const SENTINELS = [PHONE, BSUID, ERASED, NAME, TEXT];
const HOUR = 3_600_000;

let apiKey: string;
let logged: string[];
let forwarded: string[];
let subscriberStatus: number;
/** A request to Meta whose URL contains the key waits at its gate. */
let gates: Record<string, Gate>;
let requested: string[];

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const stub = (wabaId: string) => getGatewayStubForWaba(env, wabaId);
const data = <T>(wabaId: string, fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(stub(wabaId), fn);
const rows = (wabaId: string, sql: string) => data(wabaId, (i) => i.sql.exec(sql).toArray());
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const turn = (mode: "full" | "relay") => rpc().setStorageMode(TEST_ACCOUNT_ID, mode);
const cron = () => worker.scheduled!(createScheduledController({ scheduledTime: new Date() }), env, createExecutionContext());
const event = (kind: string) => logged.filter((line) => line.startsWith("{")).map((line) => JSON.parse(line)).filter((line) => line.event === kind);

function at(now: number): void {
  vi.useFakeTimers({ now, toFake: ["Date"] });
}
/** The cron run that follows a purge attempt that did not finish. */
async function nextCron(): Promise<void> {
  at(Date.now() + PURGE_LEASE_MS + 1);
  await cron();
}

/** Holds a call in flight. Polled: a promise shared between a test and a Durable Object can stay unresolved. */
class Gate {
  reached = false;
  opened = false;
  async pass(): Promise<void> {
    this.reached = true;
    while (!this.opened) await scheduler.wait(5);
  }
  whenReached(): Promise<void> {
    return vi.waitFor(() => expect(this.reached).toBe(true));
  }
}

async function traces(...wabaIds: string[]): Promise<string[]> {
  const inLog = logged.some((line) => SENTINELS.some((sentinel) => line.includes(sentinel)));
  return [...(await storedTraces(SENTINELS, Object.fromEntries(wabaIds.map((id) => [id, id])))), ...(inLog ? ["log"] : [])];
}

const message = (id: string, content: Record<string, unknown> = { type: "text", text: { body: TEXT } }) => ({
  field: "messages",
  value: {
    metadata: { phone_number_id: "PNID1" },
    contacts: [{ profile: { name: NAME }, wa_id: PHONE, user_id: BSUID }],
    messages: [{ from: PHONE, from_user_id: BSUID, id, timestamp: String(Math.floor(Date.now() / 1000)), ...content }],
  },
});
const image = (id: string, mediaId: string) => message(id, { type: "image", image: { id: mediaId, mime_type: "image/jpeg", caption: TEXT } });
const history = (id: string) => ({
  field: "history",
  value: { metadata: { phone_number_id: "PNID1" }, history: [{ threads: [{ id: PHONE, messages: [{ from: PHONE, id, timestamp: "1600000000", type: "text", text: { body: TEXT } }] }] }] },
});

async function post(wabaId: string, ...changes: unknown[]): Promise<number> {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: wabaId, changes }] }).replaceAll("PNID1", PHONE_IDS[wabaId]!);
  const response = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  return response.status;
}

const api = (wabaId: string, method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  exports.default.fetch(`http://example.com/v1/wabas/${wabaId}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const send = (wabaId: string, key: string) =>
  api(wabaId, "POST", "/messages", { to: PHONE, type: "text", text: { body: TEXT } }, { "idempotency-key": key });

const template = { name: "promo", language: { code: "es" }, components: [{ type: "body", parameters: [{ type: "text", text: TEXT }] }] };
const schedule = (wabaId: string, key: string) => api(wabaId, "PUT", `/scheduled/${key}`, { to: PHONE, template, sendAt: Date.now() + HOUR });
const broadcast = (wabaId: string) => api(wabaId, "POST", "/broadcasts", { template, recipients: [{ to: PHONE }], label: TEXT });

/** What a sync webhook that came back needs to be explained: it happens now and then (eccos-bfc5). Read after the
 * failure, never between steps, so the timing under test stays as it is. */
async function syncTrace(turns: unknown[]): Promise<string> {
  // A table that cannot be read is an answer too: it must not hide the failure, nor the rest.
  const read = (sql: string) => rows(TEST_WABA_ID, sql).catch(String);
  const stored = await read(
    `SELECT id, sha256, received_at, processed_at, error, attempts,
       (SELECT group_concat(CAST(chunk AS TEXT), '') FROM sync_payload_parts WHERE payload_id = sync_payloads.id) AS body FROM sync_payloads`,
  );
  const deleted = await read("SELECT sha256 FROM sync_payloads_deleted");
  const lastId = await read("SELECT seq FROM sqlite_sequence WHERE name = 'sync_payloads'");
  return JSON.stringify({ turns, stored, deleted, lastId, logged }, null, 1);
}

/** Content in every table a WABA's object has, and an object in R2. */
async function fill(wabaId: string): Promise<void> {
  await stub(wabaId).eraseByPhone(ERASED);
  expect(await post(wabaId, message(`wamid.IN.${wabaId}`), image(`wamid.IMG.${wabaId}`, "9001"))).toBe(200);
  expect(await post(wabaId, history(`wamid.H.${wabaId}`))).toBe(200);
  expect((await send(wabaId, `to-${PHONE}`)).status).toBe(200);
  await runAlarm(stub(wabaId));
  // Live events go first: this one sends the imported history.
  await runAlarm(stub(wabaId));
  expect((await schedule(wabaId, `visit-${PHONE}`)).status).toBe(201);
  expect((await broadcast(wabaId)).status).toBe(202);
  await data(wabaId, async (i) => {
    i.sql.exec("INSERT INTO history_media (id, at, type, text) VALUES ('wamid.ORPHAN', 1, 'image', ?)", TEXT);
    i.sql.exec("INSERT INTO conversation_reads (wa_id, read_seq) VALUES (?, 1) ON CONFLICT DO NOTHING", PHONE);
    i.sql.exec("INSERT INTO platform_notices (id, received_at) VALUES (1, ?)", Date.now());
    i.sql.exec("INSERT INTO sync_payloads_deleted (sha256) VALUES ('hash')");
    const failure = JSON.stringify({ error: { message: `to ${PHONE}`, code: 131026, error_data: { details: TEXT } } });
    i.logOutbound(null, PHONE, TEXT, "failed", failure, "scheduled", "PNID1", null, { scheduleKey: `visit-${PHONE}` });
    i.logOutbound("wamid.BULK", PHONE, "{}", "sent", null, "broadcast", "PNID1", PHONE, { broadcastId: "bc_1" });
    const phoneNumberId = PHONE_IDS[wabaId]!;
    await i.hold(phoneNumberId, [{ type: "message", from: PHONE, messageId: "wamid.HELD", at: Date.now(), phoneNumberId, messageType: "text", text: TEXT }]);
  });
}

const emptyTables = (wabaId: string) =>
  data(wabaId, (i) =>
    i.sql
      .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name != 'sqlite_sequence'")
      .toArray()
      .filter(({ name }) => i.sql.exec(`SELECT 1 FROM ${name} LIMIT 1`).toArray().length === 0)
      .map(({ name }) => name),
  );

beforeEach(async () => {
  logged = [];
  forwarded = [];
  requested = [];
  gates = {};
  subscriberStatus = 200;
  let sent = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    requested.push(url);
    for (const [part, gate] of Object.entries(gates)) if (url.includes(part)) await gate.pass();
    if (url === SUBSCRIBER_URL) {
      forwarded.push(String(init?.body));
      return new Response(null, { status: subscriberStatus });
    }
    if (url === "https://cdn.test/media") return new Response(TEXT);
    if (/\/900\d$/.test(url)) return Response.json({ url: "https://cdn.test/media", mime_type: "image/jpeg", file_size: TEXT.length });
    if (url.includes("/message_templates")) return Response.json({ data: [{ name: "promo", language: "es", status: "APPROVED" }] });
    if (!url.endsWith("/messages")) return Response.json({ success: true });
    return Response.json({ contacts: [{ wa_id: PHONE }], messages: [{ id: `wamid.SENT${++sent}` }] });
  });
  ({ apiKey } = await bootstrapAccount());
  await bootstrapAccount(TEST_ACCOUNT_ID, SECOND, [{ phoneNumberId: "PNID2" }]);
  await bootstrapAccount(OTHER_ACCOUNT, OTHER, [{ phoneNumberId: "PNID3" }]);
  for (const wabaId of [TEST_WABA_ID, SECOND, OTHER]) {
    await holdAlarms(stub(wabaId));
    await stub(wabaId).saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
  }
  for (const method of ["log", "warn", "error", "info"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
  }
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("an erasure by phone", () => {
  // `fill` leaves the customer in every table: a new one fails until it is filled there, and then here if the erasure misses it.
  it("leaves the customer in no table or file but the ones said here", async () => {
    await fill(TEST_WABA_ID);
    expect(await emptyTables(TEST_WABA_ID)).toEqual([]);
    expect(await stub(TEST_WABA_ID).eraseByPhone(PHONE)).toMatchObject({ ok: true });
    const left = ["broadcasts", "erased_numbers", "history_media", "send_keys"];
    expect(await traces(TEST_WABA_ID)).toEqual(left.map((table) => `${TEST_WABA_ID}.${table}`));
    // The text every recipient of a broadcast gets, and a file's caption whose message never came: neither names anybody.
    expect(await storedTraces([PHONE, BSUID, NAME], { waba: TEST_WABA_ID })).toEqual([
      // Keeps the raw sync payloads left from bringing the customer back.
      "waba.erased_numbers",
      // The client's own idempotency key, until it expires (eccos-hbmx).
      "waba.send_keys",
    ]);
  });
});

describe("turning relay-only on", () => {
  it("leaves no phone, name or text of either WABA, and both still send, receive and forward", async () => {
    for (const wabaId of [TEST_WABA_ID, SECOND]) await fill(wabaId);
    for (const wabaId of [TEST_WABA_ID, SECOND]) {
      expect(await emptyTables(wabaId)).toEqual([]);
      expect(await env.MEDIA.head(`waba/${wabaId}/media/9001`)).not.toBeNull();
    }
    expect(await rpc().previewStorageMode(TEST_ACCOUNT_ID)).toEqual({ scheduledSends: 2, runningBroadcasts: 2 });
    logged = [];

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });

    // Only the batch still held for its number waits for the subscriber.
    expect(await traces(TEST_WABA_ID, SECOND)).toEqual([`${SECOND}.held_webhooks`, `${TEST_WABA_ID}.held_webhooks`]);
    expect(event("storage_mode_changed")).toEqual([
      { event: "storage_mode_changed", accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1, wabas: 2, removedWabas: 0 },
    ]);
    expect(event("storage_purge")).toHaveLength(2);
    expect(event("storage_purge")[0]).toMatchObject({ state: "done", counts: { scheduledStopped: 1, broadcastsStopped: 1, messages: 5 } });
    expect(await rows(TEST_WABA_ID, "SELECT error, origin FROM outbound_messages WHERE id > 1 ORDER BY id")).toEqual([
      { error: JSON.stringify({ error: { code: 131026 } }), origin: null },
      { error: null, origin: JSON.stringify({ broadcastId: "bc_1" }) },
    ]);
    expect(await rpc().previewStorageMode(TEST_ACCOUNT_ID)).toEqual({ scheduledSends: 0, runningBroadcasts: 0 });

    for (const wabaId of [TEST_WABA_ID, SECOND]) {
      forwarded = [];
      expect(await post(wabaId, message(`wamid.NEW.${wabaId}`))).toBe(200);
      await vi.waitFor(async () => expect(await rows(wabaId, "SELECT 1 FROM held_webhooks")).toEqual([]));
      expect((await send(wabaId, "after")).status).toBe(200);
      await runAlarm(stub(wabaId));
      expect(forwarded.join()).toContain(`wamid.NEW.${wabaId}`);
      expect(forwarded.join()).toContain(TEXT);
    }
    expect(await traces(TEST_WABA_ID, SECOND)).toEqual([]);
  });

  it("still delivers a batch waiting at the change, unless it was received over 72 hours ago", async () => {
    const now = Date.now();
    subscriberStatus = 500;
    for (const id of ["wamid.OLD", "wamid.RECENT"]) await post(TEST_WABA_ID, message(id));
    await runAlarm();
    await data(TEST_WABA_ID, (i) => {
      const age = (id: number, ms: number) => i.sql.exec("UPDATE deliveries SET created_at = ? WHERE id = ?", now - ms, id);
      age(1, RELAY_CONTENT_MAX_AGE_MS + 60_000);
      age(2, RELAY_CONTENT_MAX_AGE_MS - HOUR);
    });

    await turn("relay");
    expect(await data(TEST_WABA_ID, (_, state) => state.storage.getAlarm())).toBeLessThanOrEqual(now + HOUR + 1);
    subscriberStatus = 200;
    forwarded = [];
    at(now + HOUR / 2);
    await runAlarm();

    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toContain("wamid.RECENT");
    expect(forwarded[0]).toContain(TEXT);
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it("stays pending when a WABA fails halfway, until the cron finishes it", async () => {
    for (const wabaId of [TEST_WABA_ID, SECOND]) await fill(wabaId);
    await data(SECOND, (i) =>
      i.sql.exec(
        `INSERT INTO contacts (wa_id, name, source, updated_at)
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) SELECT 'c' || i, ?, 'live', 1 FROM n`,
        PURGE_BATCH + 10,
        NAME,
      ).toArray(),
    );
    const real = EccosGateway.prototype.purgeForRelay;
    let calls = 0;
    const purge = vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockImplementation(function (this: EccosGateway, ...args) {
      if (this.ctx.id.name?.endsWith(SECOND) && ++calls === 2) throw new Error("evicted");
      return real.apply(this, args);
    });

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    expect(await rows(TEST_WABA_ID, "SELECT 1 FROM contacts")).toEqual([]);
    expect(await rows(SECOND, "SELECT 1 FROM messages")).toEqual([]);
    expect((await rows(SECOND, "SELECT 1 FROM contacts")).length).toBeGreaterThan(0);
    expect(event("storage_purge_failed")).toHaveLength(1);

    // The attempt's lease holds the cron back.
    purge.mockClear();
    await cron();
    expect(purge).not.toHaveBeenCalled();
    await nextCron();

    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
    expect(await traces(SECOND)).toEqual([`${SECOND}.held_webhooks`]);
  });

  it("answers pending when the purge does not fit in one run, and leaves the rest to the next", async () => {
    const purge = vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockResolvedValue({ state: "more", counts: {} });

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    expect(purge.mock.calls.length).toBe(RUN_MAX_BATCHES);

    purge.mockRestore();
    await cron();
    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
  });

  it("is not done while R2 refuses the deletes", async () => {
    await fill(TEST_WABA_ID);
    const refuse = await data(TEST_WABA_ID, (i) => {
      const bucket = (i as unknown as { env: Env }).env.MEDIA;
      return vi.spyOn(bucket, "delete").mockRejectedValue(new Error("R2 unavailable"));
    });
    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    refuse.mockRestore();

    await nextCron();

    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
    expect((await env.MEDIA.list()).objects).toEqual([]);
  });

  it("purges at once a WABA removed earlier, and leaves another account's removal its grace period", async () => {
    await fill(SECOND);
    await rpc().removeAccountWaba(SECOND, TEST_ACCOUNT_ID);
    await rpc().removeAccountWaba(OTHER, OTHER_ACCOUNT);
    expect(await rows(SECOND, "SELECT 1 FROM messages")).not.toEqual([]);

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });

    expect(await traces(SECOND)).toEqual([]);
    expect(await cp((i) => i.sql.exec("SELECT waba_id, purge_at FROM waba_removals").toArray())).toEqual([{ waba_id: OTHER, purge_at: null }]);
  });

  describe("a WABA removed earlier that another account is connecting", () => {
    const register = (accountId: string) =>
      cp((i) => i.beginWabaProvisioning({ accountId, wabaId: SECOND, metaAccessToken: "t", callbackUrl: "https://gateway.example/webhooks/meta", phones: [{ phoneNumberId: "PNID2" }] }));

    beforeEach(async () => {
      await fill(SECOND);
      await rpc().removeAccountWaba(SECOND, TEST_ACCOUNT_ID);
      await register(OTHER_ACCOUNT);
      expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
      // The connection is not held back.
      await register(OTHER_ACCOUNT);
    });

    it("is pending until the new owner's claim wipes it", async () => {
      await stub(SECOND).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID, { accountId: OTHER_ACCOUNT, mode: "full", revision: 0 });
      await cp((i) => i.clearWabaRemoval(SECOND));

      expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
      expect(await traces(SECOND)).toEqual([]);
    });

    it("is purged at once when the new owner removes it, and nobody registers it before", async () => {
      const purge = vi.spyOn(EccosGateway.prototype, "purge").mockRejectedValueOnce(new Error("R2 unavailable"));
      await rpc().removeAccountWaba(SECOND, OTHER_ACCOUNT);
      expect(purge).toHaveBeenCalledTimes(1);
      await cp((i) =>
        expect(i.beginWabaProvisioning({ accountId: TEST_ACCOUNT_ID, wabaId: SECOND, metaAccessToken: "t", callbackUrl: "https://gateway.example/webhooks/meta", phones: [] })).rejects.toThrow(/still being deleted/),
      );
      await nextCron();

      expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
      expect(await traces(SECOND)).toEqual([]);
    });
  });

  it("deletes the media whose message was gone before the change", async () => {
    await data(TEST_WABA_ID, (i) => {
      const add = (id: number, state: string) => i.sql.exec("INSERT INTO media (media_id, state, attempts, updated_at) VALUES (?, ?, 1, 1)", String(id), state);
      for (let id = 1; id <= PURGE_BATCH + 10; id++) add(id, "gone");
      add(9002, "stored");
    });
    await putMedia(env.MEDIA, { wabaId: TEST_WABA_ID, mediaId: "9002", body: TEXT, contentType: "image/jpeg" });

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });

    expect(await rows(TEST_WABA_ID, "SELECT * FROM media")).toEqual([]);
    expect((await env.MEDIA.list()).objects).toEqual([]);
    expect(event("storage_purge").map((line) => line.state)).toContain("more");
  });

  it("wakes an idle WABA when the content of a batch that failed before the change expires", async () => {
    const start = Date.now();
    at(start);
    await post(TEST_WABA_ID, message("wamid.FAILED"));
    await data(TEST_WABA_ID, async (i, state) => {
      i.sql.exec("UPDATE deliveries SET status = 'failed'");
      await state.storage.deleteAlarm();
    });

    await turn("relay");

    expect(await data(TEST_WABA_ID, (_, state) => state.storage.getAlarm())).toBe(start + RELAY_CONTENT_MAX_AGE_MS + 1);
  });

  it("answers a repeated send key after each change with its first answer, sending nothing", async () => {
    await send(TEST_WABA_ID, "key-1");
    await turn("relay");
    await send(TEST_WABA_ID, "key-2");
    await turn("full");
    await turn("relay");

    for (const key of ["key-1", "key-2"]) expect((await send(TEST_WABA_ID, key)).status).toBe(200);
    expect(requested.filter((url) => url.endsWith("/messages"))).toHaveLength(2);
    expect((await rows(TEST_WABA_ID, "SELECT key FROM send_keys ORDER BY key")).map((row) => row.key)).toEqual(["key-1", "key-2"].map(sendKeyHash).sort());
  });
});

describe("what was in flight at the change", () => {
  it("a media download leaves no object, and the purge waits for it", async () => {
    await post(TEST_WABA_ID, image("wamid.IMG", "9001"));
    const gate = new Gate();
    gates["cdn.test"] = gate;
    const alarm = runAlarm();
    await gate.whenReached();

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    gate.opened = true;
    await alarm;
    await nextCron();

    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
    expect((await env.MEDIA.list()).objects).toEqual([]);
    expect(await rows(TEST_WABA_ID, "SELECT * FROM media")).toEqual([]);
  });

  it("a media download the runtime cut short leaves no object", async () => {
    await putMedia(env.MEDIA, { wabaId: TEST_WABA_ID, mediaId: "9009", body: TEXT, contentType: "image/jpeg" });

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });

    expect((await env.MEDIA.list()).objects).toEqual([]);
  });

  it("a media download of a WABA removed meanwhile leaves no object", async () => {
    await post(TEST_WABA_ID, image("wamid.IMG", "9001"));
    const gate = new Gate();
    gates["cdn.test"] = gate;
    const alarm = runAlarm();
    await gate.whenReached();
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    gate.opened = true;
    await alarm;
    // As if the runtime had cut the alarm short once the object was written.
    await putMedia(env.MEDIA, { wabaId: TEST_WABA_ID, mediaId: "9001", body: TEXT, contentType: "image/jpeg" });
    await nextCron();

    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it.each(["purge", "claim"])("a media download that ends while a removed WABA's %s lists its files leaves no object", async (by) => {
    await post(TEST_WABA_ID, image("wamid.IMG", "9001"));
    const gate = new Gate();
    gates["cdn.test"] = gate;
    let ended = false;
    const alarm = runAlarm().then(() => {
      ended = true;
    });
    await gate.whenReached();
    const list = env.MEDIA.list.bind(env.MEDIA);
    vi.spyOn(env.MEDIA, "list").mockImplementationOnce(async (options) => {
      const listed = await list(options);
      gate.opened = true;
      while (!ended) await scheduler.wait(5);
      return listed;
    });

    if (by === "purge") await stub(TEST_WABA_ID).purge(1);
    else await stub(TEST_WABA_ID).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID);
    await alarm;

    expect(ended).toBe(true);
    expect((await env.MEDIA.list()).objects).toEqual([]);
  });

  it("a purge overtaken by the WABA's next owner deletes none of the media stored since", async () => {
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/1`, "old");
    const gate = new Gate();
    const list = env.MEDIA.list.bind(env.MEDIA);
    vi.spyOn(env.MEDIA, "list").mockImplementationOnce(async (options) => {
      await gate.pass();
      return list(options);
    });
    const purge = stub(TEST_WABA_ID).purgeForRelay({ accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 }).catch(() => null);
    await gate.whenReached();
    await stub(TEST_WABA_ID).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID, { accountId: OTHER_ACCOUNT, mode: "full", revision: 1 });
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/2`, "new");
    gate.opened = true;
    await purge;

    expect((await env.MEDIA.list()).objects.map((object) => object.key)).toEqual([`waba/${TEST_WABA_ID}/media/2`]);
  });

  it("a claim overtaken by a later one deletes nothing of the owner that claimed since", async () => {
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/1`, "old");
    const gate = new Gate();
    const list = env.MEDIA.list.bind(env.MEDIA);
    vi.spyOn(env.MEDIA, "list").mockImplementationOnce(async (options) => {
      await gate.pass();
      return list(options);
    });
    const stalled = stub(TEST_WABA_ID).claimOwner("stalled-account", TEST_ACCOUNT_ID).then(() => "claimed", () => "refused");
    await gate.whenReached();
    await stub(TEST_WABA_ID).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID, { accountId: OTHER_ACCOUNT, mode: "full", revision: 0 });
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/2`, "new");
    gate.opened = true;

    expect(await stalled).toBe("refused");
    expect((await env.MEDIA.list()).objects.map((object) => object.key)).toEqual([`waba/${TEST_WABA_ID}/media/2`]);
    expect(await rows(TEST_WABA_ID, "SELECT value FROM ops_state WHERE key = 'owner_account'")).toEqual([{ value: OTHER_ACCOUNT }]);
  });

  it("a claim overtaken by the purge of the WABA's removal does not claim what was purged", async () => {
    const gate = new Gate();
    const list = env.MEDIA.list.bind(env.MEDIA);
    vi.spyOn(env.MEDIA, "list").mockImplementationOnce(async (options) => {
      await gate.pass();
      return list(options);
    });
    const theirs = { accountId: OTHER_ACCOUNT, mode: "full" as const, revision: 0 };
    const stalled = stub(TEST_WABA_ID).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID, theirs).then(() => "claimed", () => "refused");
    await gate.whenReached();
    await stub(TEST_WABA_ID).purge(1, { ...theirs, mode: "relay", revision: 1 });
    gate.opened = true;

    expect(await stalled).toBe("refused");
    await data(TEST_WABA_ID, (i) => i.ingest([{ type: "reply", from: PHONE, messageId: "wamid.LATE", text: TEXT, at: 1 }], theirs));
    expect(await rows(TEST_WABA_ID, "SELECT id FROM messages")).toEqual([]);
  });

  it("no media download starts while a claim wipes the files", async () => {
    await post(TEST_WABA_ID, image("wamid.IMG", "9001"));
    const gate = new Gate();
    const list = env.MEDIA.list.bind(env.MEDIA);
    vi.spyOn(env.MEDIA, "list").mockImplementationOnce(async (options) => {
      await gate.pass();
      return list(options);
    });
    const claim = stub(TEST_WABA_ID).claimOwner(OTHER_ACCOUNT, TEST_ACCOUNT_ID);
    await gate.whenReached();
    await runAlarm();
    gate.opened = true;
    await claim;

    expect(requested.filter((url) => url.includes("cdn.test"))).toEqual([]);
  });

  it("a batch being held is marked, so it keeps the rules after the mode is off again", async () => {
    const before = { accountId: TEST_ACCOUNT_ID, mode: "full" as const, revision: 0 };
    const events = [{ type: "reply" as const, from: PHONE, messageId: "wamid.HOLD", text: TEXT, at: 1 }];
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const gate = new Gate();
    vi.spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, bytes) => {
      if (new TextDecoder().decode(bytes as ArrayBuffer).includes("wamid.HOLD")) await gate.pass();
      return digest(algorithm, bytes);
    });
    const held = [stub(TEST_WABA_ID).hold("PNID1", events, before), stub(TEST_WABA_ID).holdUnknownPhone("PNID9", events, before)];
    await gate.whenReached();
    await turn("relay");
    gate.opened = true;
    await Promise.all(held);

    expect(await rows(TEST_WABA_ID, "SELECT relay FROM held_webhooks")).toEqual([{ relay: 1 }, { relay: 1 }]);
  });

  it("a forward in flight is emptied on its 2xx, though the drain read it before the change and the mode is off again", async () => {
    await post(TEST_WABA_ID, message("wamid.FLY"));
    const gate = new Gate();
    gates[SUBSCRIBER_URL] = gate;
    const alarm = runAlarm();
    await gate.whenReached();
    await turn("relay");
    await turn("full");
    gate.opened = true;
    await alarm;

    expect(await rows(TEST_WABA_ID, "SELECT status, payload FROM deliveries")).toEqual([{ status: "delivered", payload: "" }]);
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it("a delivered batch retried before its WABA was purged is emptied again", async () => {
    await post(TEST_WABA_ID, message("wamid.AGAIN"));
    await runAlarm();
    vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockRejectedValue(new Error("down"));
    await turn("relay");
    expect(await rpc().retryDelivery(1, TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
    await turn("full");
    await runAlarm();

    expect(await rows(TEST_WABA_ID, "SELECT status, payload FROM deliveries")).toEqual([{ status: "delivered", payload: "" }]);
  });

  it.each(["before", "after"])("a send of a WABA removed %s the change leaves no content in its wiped object", async (when) => {
    const gate = new Gate();
    gates["/messages"] = gate;
    const single = send(SECOND, `to-${PHONE}`);
    await gate.whenReached();
    if (when === "after") await cp((i) => i.changeStorageMode(TEST_ACCOUNT_ID, "relay"));
    await rpc().removeAccountWaba(SECOND, TEST_ACCOUNT_ID);
    if (when === "before") await turn("relay");
    gate.opened = true;

    expect((await single).status).toBe(200);
    expect(await rows(SECOND, "SELECT recipient FROM outbound_messages")).toEqual([{ recipient: "" }]);
    expect(await traces(SECOND)).toEqual([]);
  });

  it("a sync webhook being stored is refused, for Meta to send again", async () => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const gate = new Gate();
    vi.spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, bytes) => {
      if (new TextDecoder().decode(bytes as ArrayBuffer).includes("wamid.SYNC")) await gate.pass();
      return digest(algorithm, bytes);
    });
    const answer = post(TEST_WABA_ID, history("wamid.SYNC"));
    await gate.whenReached();

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });
    gate.opened = true;

    expect(await answer).toBeGreaterThanOrEqual(500);
    expect(await rows(TEST_WABA_ID, "SELECT 1 FROM sync_payloads")).toEqual([]);
    expect(await post(TEST_WABA_ID, history("wamid.SYNC"))).toBe(200);
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it("a sync batch being applied writes no history", async () => {
    await post(TEST_WABA_ID, history("wamid.SYNC"));
    const gate = new Gate();
    vi.spyOn(EccosControlPlane.prototype, "getConversationRetentionDaysForWaba").mockImplementation((async () => {
      await gate.pass();
      return { days: null };
    }) as never);
    await data(TEST_WABA_ID, (i) => i.saveConfig({ __last_sweep_at__: String(Date.now()) }));
    const alarm = runAlarm();
    await gate.whenReached();

    // Before its purge: the payload is still there for the batch to read.
    vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockRejectedValueOnce(new Error("busy"));
    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    await stub(TEST_WABA_ID).adoptStorage({ accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 });
    gate.opened = true;
    await alarm;

    expect(await rows(TEST_WABA_ID, "SELECT 1 FROM messages")).toEqual([]);
    await nextCron();
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it("a send keeps only its metadata, and a broadcast's writes nothing", async () => {
    expect((await broadcast(TEST_WABA_ID)).status).toBe(202);
    const gate = new Gate();
    gates["/messages"] = gate;
    const alarm = runAlarm();
    const single = send(TEST_WABA_ID, `to-${PHONE}`);
    await vi.waitFor(() => expect(requested.filter((url) => url.endsWith("/messages"))).toHaveLength(2));

    await turn("relay");
    gate.opened = true;
    await alarm;

    expect((await single).status).toBe(200);
    expect(await rows(TEST_WABA_ID, "SELECT recipient, request, source FROM outbound_messages")).toEqual([{ recipient: "", request: "{}", source: "api" }]);
    expect(await rows(TEST_WABA_ID, "SELECT 1 FROM broadcast_recipients")).toEqual([]);
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it.each(["the purge", "a cancel"])("a broadcast recipient waiting at the rate limiter is not sent after %s", async (by) => {
    expect((await broadcast(TEST_WABA_ID)).status).toBe(202);
    const gate = new Gate();
    const limiters = env as { SEND_RATE_LIMITER?: RateLimit };
    const original = limiters.SEND_RATE_LIMITER;
    limiters.SEND_RATE_LIMITER = { limit: () => gate.pass().then(() => ({ success: true })) };
    try {
      const alarm = runAlarm();
      await gate.whenReached();
      if (by === "the purge") await turn("relay");
      else await stub(TEST_WABA_ID).stopOutbound();
      gate.opened = true;
      await alarm;
    } finally {
      limiters.SEND_RATE_LIMITER = original;
    }

    expect(requested.filter((url) => url.endsWith("/messages"))).toEqual([]);
    expect(await rows(TEST_WABA_ID, "SELECT status FROM broadcast_recipients")).toEqual(by === "the purge" ? [] : [{ status: "cancelled" }]);
  });

  it("a broadcast being created is refused", async () => {
    const gate = new Gate();
    vi.spyOn(EccosGateway.prototype, "runningBroadcasts").mockImplementationOnce(async () => {
      await gate.pass();
      return 0;
    });
    const answer = broadcast(TEST_WABA_ID);
    await gate.whenReached();
    await turn("relay");
    gate.opened = true;

    expect((await answer).status).toBe(409);
    expect(await rows(TEST_WABA_ID, "SELECT 1 FROM broadcasts")).toEqual([]);
  });
});

describe("turning it off", () => {
  it("stores content from then on, and bulk sends work before the WABA has heard of the change", async () => {
    await fill(TEST_WABA_ID);
    await turn("relay");
    // Without the call that carries the mode to each WABA.
    await cp((i) => i.changeStorageMode(TEST_ACCOUNT_ID, "full"));

    expect((await schedule(TEST_WABA_ID, "visit-2")).status).toBe(201);
    expect((await broadcast(TEST_WABA_ID)).status).toBe(202);
    await post(TEST_WABA_ID, message("wamid.AFTER"));
    await vi.waitFor(async () => expect(await rows(TEST_WABA_ID, "SELECT 1 FROM held_webhooks")).toEqual([]));

    expect(await rows(TEST_WABA_ID, "SELECT id FROM messages WHERE direction = 'in'")).toContainEqual({ id: "wamid.AFTER" });
    expect(await rows(TEST_WABA_ID, "SELECT id FROM messages WHERE id LIKE 'wamid.IN.%' OR id LIKE 'wamid.H.%'")).toEqual([]);
    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "full", purge: "done" });
  });

  it("keeps out Meta's retry of a sync webhook whose raw copy the purge deleted", async () => {
    expect(await post(TEST_WABA_ID, history("wamid.PAST"))).toBe(200);
    await runAlarm();
    await stub(TEST_WABA_ID).eraseByPhone(PHONE);
    expect(await post(TEST_WABA_ID, history("wamid.PENDING"))).toBe(200);
    const turns = [await turn("relay"), await turn("full")];
    for (const id of ["wamid.PAST", "wamid.PENDING"]) expect(await post(TEST_WABA_ID, history(id))).toBe(200);
    await runAlarm();
    const left = await rows(TEST_WABA_ID, "SELECT id FROM sync_payloads");
    expect(left, left.length > 0 ? await syncTrace(turns) : undefined).toEqual([]);
    expect(await rows(TEST_WABA_ID, "SELECT id FROM messages")).toEqual([]);
  });

  it("carries the mode to a WABA that gets no write", async () => {
    await turn("relay");
    expect(await turn("full")).toEqual({ mode: "full", purge: "done" });
    expect(await rows(TEST_WABA_ID, "SELECT json_extract(value, '$.mode') AS mode FROM ops_state WHERE key = 'storage'")).toEqual([{ mode: "full" }]);
  });

  it("a late purge of the first change deletes nothing stored since, and the second change's does", async () => {
    vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down"));
    await post(TEST_WABA_ID, message("wamid.BEFORE"));
    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    const late = { accountId: TEST_ACCOUNT_ID, mode: "relay" as const, revision: 1 };
    expect(await turn("full")).toEqual({ mode: "full", purge: "done" });
    await post(TEST_WABA_ID, image("wamid.WHILE_OFF", "9002"));
    expect((await schedule(TEST_WABA_ID, "while-off")).status).toBe(201);
    await runAlarm();

    expect(await stub(TEST_WABA_ID).purgeForRelay(late)).toEqual({ state: "done", counts: {} });
    await cp((i) => i.settleStoragePurge(TEST_WABA_ID, late, true));
    await nextCron();
    expect((await rows(TEST_WABA_ID, "SELECT id FROM messages ORDER BY id")).map((row) => row.id)).toEqual(["wamid.BEFORE", "wamid.WHILE_OFF"]);
    expect(await rows(TEST_WABA_ID, "SELECT status FROM scheduled_sends")).toEqual([{ status: "pending" }]);
    expect(await env.MEDIA.head(`waba/${TEST_WABA_ID}/media/9002`)).not.toBeNull();

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });
    expect(await traces(TEST_WABA_ID)).toEqual([]);
  });

  it("the first change's confirmation does not end the second's purge", async () => {
    vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockRejectedValue(new Error("down"));
    await turn("relay");
    await turn("full");
    await turn("relay");

    await cp((i) => i.settleStoragePurge(TEST_WABA_ID, { accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 }, true));

    expect(await cp((i) => i.sql.exec("SELECT revision FROM storage_purges WHERE waba_id = ?", TEST_WABA_ID).toArray())).toEqual([{ revision: 3 }]);
  });

  it("nor does an earlier owner's confirmation with the same revision", async () => {
    vi.spyOn(EccosGateway.prototype, "purgeForRelay").mockRejectedValue(new Error("down"));
    await turn("relay");
    const purge = () => cp((i) => i.sql.exec("SELECT * FROM storage_purges WHERE waba_id = ?", TEST_WABA_ID).one());
    const before = await purge();

    for (const done of [false, true]) {
      await cp((i) => i.settleStoragePurge(TEST_WABA_ID, { accountId: OTHER_ACCOUNT, mode: "relay", revision: 1 }, done));
    }

    expect(await purge()).toEqual(before);
  });
});

describe("whose mode it is", () => {
  describe("in an object that names no owner, as those from before claims existed", () => {
    const next = (mode: "full" | "relay") => ({ accountId: OTHER_ACCOUNT, mode, revision: 1 });
    const held = [{ type: "reply" as const, from: PHONE, messageId: "wamid.NEXT", text: TEXT, at: 1 }];
    const register = () =>
      cp((i) => i.beginWabaProvisioning({ accountId: OTHER_ACCOUNT, wabaId: SECOND, metaAccessToken: "t", callbackUrl: "https://gateway.example/webhooks/meta", phones: [{ phoneNumberId: "PNID2" }] }));

    beforeEach(async () => {
      await post(SECOND, message("wamid.MINE"));
      await data(SECOND, (i) => {
        i.sql.exec("UPDATE deliveries SET status = 'failed'");
        i.sql.exec("DELETE FROM ops_state WHERE key IN ('owner_account', 'storage')");
      });
    });

    it("a retry before the purge puts the delivery under relay-only's rules", async () => {
      expect(await stub(SECOND).retryDelivery(1, { accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 })).toMatchObject({ ok: true });
      expect(await rows(SECOND, "SELECT relay FROM deliveries")).toEqual([{ relay: 1 }]);
    });

    it("the account's own data is purged", async () => {
      expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });
      expect(await rows(SECOND, "SELECT id FROM messages")).toEqual([]);
    });

    it("a late purge of an older change deletes nothing once the account is back to full", async () => {
      await cp((i) => {
        i.changeStorageMode(TEST_ACCOUNT_ID, "relay");
        i.changeStorageMode(TEST_ACCOUNT_ID, "full");
      });

      expect(await stub(SECOND).purgeForRelay({ accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 })).toEqual({ state: "done", counts: {} });

      expect(await rows(SECOND, "SELECT id FROM messages")).toEqual([{ id: "wamid.MINE" }]);
      expect(await rows(SECOND, "SELECT relay FROM deliveries")).toEqual([{ relay: 0 }]);
    });

    it("a new relay-only owner's alarm and webhooks do not touch the data of the one that may come back", async () => {
      await rpc().removeAccountWaba(SECOND, TEST_ACCOUNT_ID);
      await rpc().setStorageMode(OTHER_ACCOUNT, "relay");
      await register();

      await stub(SECOND).hold("PNID2", held, next("relay"));
      await runAlarm(stub(SECOND));

      expect(await rows(SECOND, "SELECT status, relay FROM deliveries")).toEqual([{ status: "failed", relay: 0 }]);
      expect(await rows(SECOND, "SELECT relay FROM held_webhooks")).toEqual([{ relay: 1 }]);
      expect(await rows(SECOND, "SELECT value FROM ops_state WHERE key = 'storage'")).toEqual([]);
    });

    it("a late purge of the account that removed it does not touch what the new owner receives before its claim", async () => {
      await cp((i) => i.removeWaba(TEST_ACCOUNT_ID, SECOND, { confirmActiveWabaId: SECOND }));
      await cp((i) => i.clearWabaRemoval(SECOND));
      await register();
      await stub(SECOND).hold("PNID2", held, next("full"));

      expect(await stub(SECOND).purgeForRelay({ accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 })).toEqual({ state: "waiting", counts: {} });

      expect(await rows(SECOND, "SELECT relay FROM held_webhooks")).toEqual([{ relay: 0 }]);
    });
  });

  it("the mode a removal's purge left does not reach what the next owner receives before its claim, after a restart too", async () => {
    const theirs = { accountId: OTHER_ACCOUNT, mode: "full" as const, revision: 0 };
    await stub(SECOND).purge(1, { accountId: TEST_ACCOUNT_ID, mode: "relay", revision: 1 });
    await stub(SECOND).hold("PNID2", [{ type: "reply", from: PHONE, messageId: "wamid.EARLY", text: TEXT, at: 1 }], theirs);
    await data(SECOND, (i) => (i as unknown as { initSchema: () => void }).initSchema());
    await stub(SECOND).claimOwner(OTHER_ACCOUNT, null, theirs);
    await stub(SECOND).releaseHeld(["PNID2"], theirs);

    expect(await rows(SECOND, "SELECT id FROM messages")).toEqual([{ id: "wamid.EARLY" }]);
    expect(await rows(SECOND, "SELECT relay FROM deliveries")).toEqual([{ relay: 0 }]);
  });

  it("keeps the name a Worker of the release before reads a removal's purge by", async () => {
    await turn("relay");
    vi.spyOn(EccosGateway.prototype, "purge").mockRejectedValue(new Error("down"));
    await rpc().removeAccountWaba(SECOND, TEST_ACCOUNT_ID);

    const attempt = await cp((i) => i.wabaPurgeAttempt(SECOND));
    expect(attempt).toEqual(expect.any(Number));
    expect(attempt).toBe((await cp((i) => i.wabaPurge(SECOND)))!.attempt);
    expect(await cp((i) => i.wabaPurgeAttempt(TEST_WABA_ID))).toBeNull();
  });

  it("leaves another account's data and mode as they were", async () => {
    await cp((i) => i.issueApiKey(OTHER_ACCOUNT)).then((key) => {
      const mine = apiKey;
      apiKey = key.apiKey;
      return fill(OTHER).finally(() => {
        apiKey = mine;
      });
    });
    const before = await storedTraces(SENTINELS, { [OTHER]: OTHER });

    await turn("relay");
    await nextCron();

    expect(await storedTraces(SENTINELS, { [OTHER]: OTHER })).toEqual(before);
    expect(await rpc().getStorageMode(OTHER_ACCOUNT)).toEqual({ mode: "full", purge: "done" });
    expect(await rpc().previewStorageMode(OTHER_ACCOUNT)).toEqual({ scheduledSends: 1, runningBroadcasts: 1 });
  });

  it("does not touch an object that still holds another account's data, and purges what the owner's late writes left once its claim has wiped it", async () => {
    const theirs = { accountId: OTHER_ACCOUNT, mode: "full" as const, revision: 0 };
    const before = { ...theirs, accountId: TEST_ACCOUNT_ID };
    await stub(SECOND).claimOwner(OTHER_ACCOUNT, OTHER_ACCOUNT, theirs);
    await stub(SECOND).ingest([{ type: "reply", from: PHONE, messageId: "wamid.THEIRS", text: TEXT, at: 1 }], theirs);

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "pending" });
    expect(await rows(SECOND, "SELECT id FROM messages")).toEqual([{ id: "wamid.THEIRS" }]);

    // The connection and a webhook that read the mode before it changed.
    await stub(SECOND).claimOwner(TEST_ACCOUNT_ID, null, before);
    await stub(SECOND).ingest([{ type: "reply", from: PHONE, messageId: "wamid.LATE", text: TEXT, at: 1 }], before);
    await nextCron();

    expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toEqual({ mode: "relay", purge: "done" });
    expect(await rows(SECOND, "SELECT id FROM messages")).toEqual([]);
  });

  it.each([["", "relay"], ["no-such-account", "relay"], [TEST_ACCOUNT_ID, "partial"]])("refuses account %j with mode %s, changing nothing", async (accountId, mode) => {
    await post(TEST_WABA_ID, message("wamid.KEPT"));

    await expect(rpc().setStorageMode(accountId, mode as "relay")).rejects.toThrow();

    expect(await cp((i) => i.sql.exec("SELECT DISTINCT storage_mode, storage_revision FROM accounts").toArray())).toEqual([{ storage_mode: "full", storage_revision: 0 }]);
    expect(await rows(TEST_WABA_ID, "SELECT id FROM messages")).toEqual([{ id: "wamid.KEPT" }]);
  });

  it("changes nothing when the account already has the mode, and works for a closed or suspended account", async () => {
    await cp((i) => {
      i.sql.exec("UPDATE accounts SET connect_policy = 'closed' WHERE account_id = ?", TEST_ACCOUNT_ID);
      i.setAccountSuspension(TEST_ACCOUNT_ID, "policy_violation");
    });
    await turn("relay");
    logged = [];

    expect(await turn("relay")).toEqual({ mode: "relay", purge: "done" });

    expect(event("storage_mode_changed")).toEqual([]);
    expect(await cp((i) => i.sql.exec("SELECT storage_revision FROM accounts WHERE account_id = ?", TEST_ACCOUNT_ID).one().storage_revision)).toBe(1);
  });
});
