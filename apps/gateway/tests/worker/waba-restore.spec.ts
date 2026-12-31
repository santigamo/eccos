import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { GatewayRPC } from "../../src/rpc";
import { RESTORED_MEDIA_KEEP_MS } from "../../src/waba-restore";
import { alarmOf, bootstrapAccount, holdAlarms, metaEnvelope, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * Cloudflare's point-in-time recovery does not run locally, so the restart stands for it: it loads the
 * tables as they were at the bookmark armed (the real one was rehearsed: docs/data-lifecycle.md).
 */
type Tables = Record<string, Record<string, SqlStorageValue>[]>;

const PERSON = "34600000001";
const OTHER = "34600000002";
let bookmarks: Map<string, Tables>;
/** Runs between the restart and whatever comes next, where a webhook or an alarm could slip in. */
let onRestart: () => Promise<void>;

const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), fn);
const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const restore = (bookmark = "point") => rpc().restoreWaba(TEST_WABA_ID, TEST_ACCOUNT_ID, bookmark);
const query = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const messageIds = async () => (await query("SELECT id FROM messages ORDER BY id")).map((row) => row.id);
const reply = (from: string, id: string) => ({ type: "reply" as const, from, messageId: id, text: `hello from ${from}`, at: Date.now(), phoneNumberId: "PNID1" });
const closed = () => cp((i) => i.isRestoring(TEST_WABA_ID));

function dump(sql: SqlStorage): Tables {
  const names = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'").toArray();
  return Object.fromEntries(names.map(({ name }) => [name, sql.exec(`SELECT * FROM ${name}`).toArray()]));
}

function load(sql: SqlStorage, tables: Tables): void {
  // The counters last: every insert moves them.
  for (const name of Object.keys(tables).sort((a, b) => Number(a === "sqlite_sequence") - Number(b === "sqlite_sequence"))) {
    sql.exec(`DELETE FROM ${name}`);
    for (const row of tables[name]!) {
      const columns = Object.keys(row);
      sql.exec(`INSERT INTO ${name} (${columns.join()}) VALUES (${columns.map(() => "?").join()})`, ...Object.values(row));
    }
  }
}

const savePoint = async (name = "point") => {
  bookmarks.set(name, await data((i) => dump(i.sql)));
};

const addScheduled = (status: string, expiresAt: number) =>
  data((i) =>
    i.sql.exec(
      `INSERT INTO scheduled_sends (account_id, key, phone_number_id, recipient, template_name, language, status, send_at, expires_at, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, 'PNID1', ?, 'promo', 'es', ?, 1, ?, 1, 1, 1)`,
      TEST_ACCOUNT_ID,
      status,
      OTHER,
      status,
      expiresAt,
    ),
  );

async function webhook(id: string): Promise<number> {
  const body = JSON.stringify(
    metaEnvelope({ metadata: { phone_number_id: "PNID1" }, messages: [{ from: OTHER, id, timestamp: "1700000000", type: "text", text: { body: "hi" } }] }),
  );
  const response = await exports.default.fetch("https://gateway.example/webhooks/meta", {
    method: "POST",
    headers: { "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  return response.status;
}

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(scheduler, "wait").mockResolvedValue(undefined);
  bookmarks = new Map();
  onRestart = async () => {};
  let armed: Tables | null = null;
  await data((i) => {
    const { storage } = (i as unknown as { ctx: DurableObjectState }).ctx;
    vi.spyOn(storage, "getCurrentBookmark").mockImplementation(async () => {
      const name = `now-${bookmarks.size}`;
      bookmarks.set(name, dump(i.sql));
      return name;
    });
    vi.spyOn(storage, "onNextSessionRestoreBookmark").mockImplementation(async (bookmark) => {
      if (armed) throw new Error("A point-in-time recovery has already been scheduled");
      const tables = bookmarks.get(bookmark);
      if (!tables) throw new Error("unknown bookmark");
      armed = tables;
      return "before";
    });
  });
  vi.spyOn(EccosGateway.prototype, "restart").mockImplementation(async function (this: EccosGateway) {
    if (armed) load(this.sql, armed);
    armed = null;
    Object.assign(this, { restoreArmed: false, restoreChecked: false });
    await onRestart();
    throw new Error("restarted");
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("restoring a WABA's data", () => {
  it("is refused for another account, and closes nothing", async () => {
    await savePoint();
    await expect(rpc().restoreWaba(TEST_WABA_ID, "another-account", "point")).rejects.toThrow("no such WABA");
    await expect(rpc().undoWabaRestore(TEST_WABA_ID, TEST_ACCOUNT_ID)).rejects.toThrow("no restore is under way");
    expect(await closed()).toBe(false);
  });

  it("brings lost messages back, and nobody erased since", async () => {
    await data((i) => i.ingest([reply(PERSON, "wamid.P"), reply(OTHER, "wamid.O")]));
    await savePoint();
    await data(async (i) => {
      await i.eraseByPhone(PERSON);
      i.sql.exec("DELETE FROM messages");
      i.sql.exec("DELETE FROM inbound_events");
    });

    expect(await restore()).toMatchObject({ erased: 1 });
    expect(await messageIds()).toEqual(["wamid.O"]);
    expect(await query("SELECT message_id FROM inbound_events")).toEqual([{ message_id: "wamid.O" }]);
    expect(JSON.stringify(await data((i) => dump(i.sql).deliveries))).not.toContain(PERSON);
    expect(await closed()).toBe(false);
  });

  it("keeps what an erased person wrote later when it is undone, and one erased before the point", async () => {
    await data(async (i) => {
      i.sql.exec("INSERT INTO erased_numbers (digits, erased_at) VALUES (?, 1)", OTHER);
      await i.ingest([reply(OTHER, "wamid.O"), reply(PERSON, "wamid.P1")]);
    });
    await savePoint();
    await data(async (i) => {
      await i.eraseByPhone(PERSON);
      await i.ingest([reply(PERSON, "wamid.P2")]);
    });

    const { undo } = await restore();
    expect(await messageIds()).toEqual(["wamid.O"]);
    expect(await restore(undo)).toMatchObject({ erased: 0 });
    expect(await messageIds()).toEqual(["wamid.O", "wamid.P2"]);
  });

  it("sends nothing twice: pending sends stop without a word, and a retried one finds its key", async () => {
    await addScheduled("pending", 2);
    await addScheduled("sending", 2);
    await savePoint();
    await data((i) => {
      i.sql.exec("UPDATE scheduled_sends SET status = 'sent'");
      i.sql.exec("INSERT INTO send_keys (account_id, key, body_hash, result, created_at) VALUES (?, 'retried', 'h', '{}', ?)", TEST_ACCOUNT_ID, Date.now());
    });
    onRestart = () => data((i) => alarmOf(i));

    expect(await restore()).toMatchObject({ scheduled: 2 });
    expect(await query("SELECT DISTINCT status FROM scheduled_sends")).toEqual([{ status: "cancelled" }]);
    expect(await query("SELECT key FROM send_keys")).toEqual([{ key: "retried" }]);
    expect(await query("SELECT id FROM deliveries")).toEqual([]);
  });

  it("keeps today's settings, never reuses a row id, and dates the end of media nothing names", async () => {
    await data((i) => i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://old.example/hook" }));
    await savePoint();
    const last = await data(async (i) => {
      i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://new.example/hook" });
      i.sql.exec("INSERT INTO media (media_id, state, attempts, updated_at) VALUES ('987654', 'stored', 0, 1)");
      await i.ingest([reply(OTHER, "wamid.LATER")]);
      return Number(i.sql.exec("SELECT MAX(id) AS id FROM inbound_events").one().id);
    });
    await env.MEDIA.put(`waba/${TEST_WABA_ID}/media/987654`, "bytes");

    await restore();
    expect(await query("SELECT value FROM config WHERE key = 'SUBSCRIBER_WEBHOOK_URL'")).toEqual([{ value: "https://new.example/hook" }]);
    await data((i) => i.ingest([reply(OTHER, "wamid.NEXT")]));
    expect(await query("SELECT id FROM inbound_events")).toEqual([{ id: last + 1 }]);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    await data((i) => alarmOf(i));
    expect(await env.MEDIA.head(`waba/${TEST_WABA_ID}/media/987654`)).not.toBeNull();
    const [media] = await query("SELECT next_attempt_at FROM media WHERE media_id = '987654'");
    expect(Number(media?.next_attempt_at) - Date.now()).toBeGreaterThan(RESTORED_MEDIA_KEEP_MS - 60_000);
    await query("UPDATE media SET next_attempt_at = 1");
    await data((i) => alarmOf(i));
    expect(await env.MEDIA.head(`waba/${TEST_WABA_ID}/media/987654`)).toBeNull();
  });

  it("lets nobody in until it is settled: Meta is told to retry, and the alarm waits", async () => {
    await data((i) => i.ingest([reply(OTHER, "wamid.O")]));
    await savePoint();
    let during: { webhook: number; before: Tables; after: Tables } | undefined;
    onRestart = async () => {
      const before = await data((i) => dump(i.sql));
      const status = await webhook("wamid.DURING");
      await data((i) => alarmOf(i));
      during = { webhook: status, before, after: await data((i) => dump(i.sql)) };
      await expect(rpc().getStatus(TEST_WABA_ID, TEST_ACCOUNT_ID)).rejects.toThrow("being restored");
      await expect(rpc().setStorageMode(TEST_ACCOUNT_ID, "relay")).rejects.toThrow("being restored");
    };

    await restore();
    expect(during?.webhook).toBe(503);
    expect(during?.after).toEqual(during?.before);
    expect(await webhook("wamid.AFTER")).toBe(200);
  });

  it.each([
    ["other_owner", "UPDATE ops_state SET value = 'another-account' WHERE key = 'owner_account'"],
    ["purged_since", "INSERT INTO ops_state (key, value) VALUES ('last_purge', '1')"],
    ["storage_mode_changed", "UPDATE ops_state SET value = json_set(value, '$.revision', 7) WHERE key = 'storage'"],
  ])("undoes itself when the data may not come back: %s", async (reason, then) => {
    await data(async (i) => {
      await i.ingest([reply(OTHER, "wamid.NOW")]);
      const now = dump(i.sql);
      i.sql.exec(then);
      bookmarks.set("point", dump(i.sql));
      load(i.sql, now);
    });
    const before = await data((i) => dump(i.sql));

    await expect(restore()).rejects.toThrow(`restore undone: ${reason}`);
    expect(await data((i) => dump(i.sql))).toEqual(before);
    expect(await closed()).toBe(false);
  });

  it("stays closed when even the undo fails, until the operator repeats it", async () => {
    await data((i) => i.ingest([reply(OTHER, "wamid.NOW")]));
    await savePoint();
    await data((i) => i.ingest([reply(OTHER, "wamid.LATER")]));
    const before = await data((i) => dump(i.sql));
    vi.spyOn(EccosGateway.prototype, "settleRestore").mockRejectedValue(new Error("lost"));
    const broken = vi.spyOn(EccosGateway.prototype, "assertRestored").mockRejectedValue(new Error("lost too"));

    await expect(restore()).rejects.toThrow("lost too");
    expect(await webhook("wamid.DURING")).toBe(503);
    expect(await rpc().getRestorePoint(TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ underWay: { undo: expect.any(String) } });

    broken.mockRestore();
    await rpc().undoWabaRestore(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(await data((i) => dump(i.sql))).toEqual(before);
    expect(await webhook("wamid.AFTER")).toBe(200);
  });

  it("goes back to the retention window of today before anyone reads", async () => {
    await data((i) => i.ingest([{ ...reply(OTHER, "wamid.OLD"), at: Date.now() - 200 * 86_400_000 }]));
    await savePoint();
    await rpc().setConversationRetention(TEST_ACCOUNT_ID, 90);
    await restore();
    expect(await messageIds()).toEqual([]);
  });
});
