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
 * tables as they were at the bookmark armed and stops the object, which then starts as in production
 * (the real recovery was rehearsed: docs/data-lifecycle.md).
 */
type Tables = Record<string, Record<string, SqlStorageValue>[]>;

const PERSON = "34600000001";
const OTHER = "34600000002";
let bookmarks: Map<string, Tables>;
let armed: string[];
/** Cloudflare refuses to take a restore back. */
let undoFails: boolean;

const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), fn);
const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const restore = (bookmark = "point") => rpc().restoreWaba(TEST_WABA_ID, TEST_ACCOUNT_ID, bookmark);
const query = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const messageIds = async () => (await query("SELECT id FROM messages ORDER BY id")).map((row) => row.id);
const reply = (from: string, id: string) => ({ type: "reply" as const, from, messageId: id, text: `hello from ${from}`, at: Date.now(), phoneNumberId: "PNID1" });
const underWay = () => cp((i) => i.pendingRestore(TEST_WABA_ID));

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

/** Everything but the bookkeeping the alarm of the new start may already have touched. */
const contents = () => data((i) => ({ ...dump(i.sql), ops_state: [] }));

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
  bookmarks = new Map();
  armed = [];
  undoFails = false;
  let next: Tables | undefined;
  vi.spyOn(EccosGateway.prototype, "currentBookmark").mockImplementation(async function (this: EccosGateway) {
    const name = `now-${bookmarks.size}`;
    bookmarks.set(name, dump(this.sql));
    return name;
  });
  vi.spyOn(EccosGateway.prototype, "armBookmark").mockImplementation(async (bookmark) => {
    if (undoFails && bookmark !== "point") throw new Error("Cloudflare is down");
    next = bookmarks.get(bookmark);
    if (!next) throw new Error("unknown bookmark");
    armed.push(bookmark);
  });
  vi.spyOn(EccosGateway.prototype, "restart").mockImplementation(async function (this: EccosGateway) {
    const { ctx } = this as unknown as { ctx: DurableObjectState };
    if (next) load(this.sql, next);
    next = undefined;
    await ctx.storage.sync();
    ctx.abort("restart");
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("restoring a WABA's data", () => {
  it("is refused for another account and for a bookmark that does not exist, and changes nothing", async () => {
    await data((i) => i.ingest([reply(OTHER, "wamid.O")]));
    await expect(rpc().restoreWaba(TEST_WABA_ID, "another-account", "point")).rejects.toThrow("no such WABA");
    const before = await contents();
    await expect(restore("nowhere")).rejects.toThrow("nothing changed: not_restored");
    expect(await contents()).toEqual(before);
    expect(await underWay()).toBeNull();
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
    // What was kept names people: only the bookmark that takes the restore back stays.
    expect(await cp((i) => i.sql.exec("SELECT kept FROM waba_restores").toArray())).toEqual([{ kept: null }]);
  });

  it("keeps what an erased person wrote later when it is undone, and one erased before the point", async () => {
    await data(async (i) => {
      i.sql.exec("INSERT INTO erased_numbers (digits, erased_at) VALUES (?, 1)", OTHER);
      await i.ingest([reply(OTHER, "wamid.O"), reply(PERSON, "wamid.P1")]);
    });
    await savePoint();
    await data(async (i) => {
      await i.eraseByPhone(PERSON, undefined, 2);
      // Learned from a sync payload since: the person erased before the point is not erased again.
      i.sql.exec("INSERT INTO erased_numbers (digits, erased_at) VALUES ('ES.1', 1)");
      await i.ingest([reply(PERSON, "wamid.P2")]);
    });

    const { undo } = await restore();
    expect(await messageIds()).toEqual(["wamid.O"]);
    expect(await query("SELECT digits, erased_at FROM erased_numbers ORDER BY digits")).toEqual([
      { digits: PERSON, erased_at: 2 },
      { digits: OTHER, erased_at: 1 },
      { digits: "ES.1", erased_at: 1 },
    ]);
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

    expect(await restore()).toMatchObject({ scheduled: 2 });
    await data((i) => alarmOf(i));
    expect(await query("SELECT DISTINCT status FROM scheduled_sends")).toEqual([{ status: "cancelled" }]);
    expect(await query("SELECT key FROM send_keys")).toEqual([{ key: "retried" }]);
    expect(await query("SELECT id FROM deliveries")).toEqual([]);
  });

  it("keeps today's settings and never reuses a row id", async () => {
    await data((i) => i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://old.example/hook" }));
    await savePoint();
    const last = await data(async (i) => {
      i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://new.example/hook" });
      await i.ingest([reply(OTHER, "wamid.LATER")]);
      return Number(i.sql.exec("SELECT MAX(id) AS id FROM inbound_events").one().id);
    });

    await restore();
    expect(await query("SELECT value FROM config WHERE key = 'SUBSCRIBER_WEBHOOK_URL'")).toEqual([{ value: "https://new.example/hook" }]);
    await data((i) => i.ingest([reply(OTHER, "wamid.NEXT")]));
    expect(await query("SELECT id FROM inbound_events")).toEqual([{ id: last + 1 }]);
  });

  it("keeps the file of a message it brings back, and ends the others in seven days", async () => {
    await data(async (i) => {
      await i.ingest([reply(OTHER, "wamid.IMAGE")]);
      i.sql.exec("UPDATE messages SET content = json_object('media', json_object('id', '111'))");
    });
    await savePoint();
    const key = (id: string) => `waba/${TEST_WABA_ID}/media/${id}`;
    for (const id of ["111", "222"]) {
      await env.MEDIA.put(key(id), "bytes");
      await query(`INSERT INTO media (media_id, state, attempts, updated_at) VALUES ('${id}', 'stored', 0, 1)`);
    }

    await restore();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    await data((i) => alarmOf(i));
    expect(await query("SELECT media_id, state FROM media ORDER BY media_id")).toEqual([
      { media_id: "111", state: "stored" },
      { media_id: "222", state: "erased" },
    ]);
    expect(await data((i) => (i as unknown as { ctx: DurableObjectState }).ctx.storage.getAlarm())).toBeLessThanOrEqual(Date.now() + RESTORED_MEDIA_KEEP_MS);
    expect(await env.MEDIA.head(key("222"))).not.toBeNull();

    await query("UPDATE media SET next_attempt_at = 1 WHERE state = 'erased'");
    await data((i) => alarmOf(i));
    expect(await env.MEDIA.head(key("222"))).toBeNull();
    expect(await env.MEDIA.head(key("111"))).not.toBeNull();
  });

  it("shows data not settled to nobody: whoever comes first starts the object, which settles it", async () => {
    await data((i) => i.ingest([reply(PERSON, "wamid.P"), reply(OTHER, "wamid.O")]));
    await savePoint();
    await data((i) => i.eraseByPhone(PERSON));
    // The operator's call dies as the object restarts, so nobody asks how it went.
    await getGatewayStubForWaba(env, TEST_WABA_ID)
      .beginRestore("point", TEST_ACCOUNT_ID, "token")
      .catch(() => {});
    expect(await underWay()).not.toBeNull();

    expect(await webhook("wamid.NEW")).toBe(200);
    expect(await messageIds()).toEqual(["wamid.NEW", "wamid.O"]);
    expect(await underWay()).toBeNull();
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
    const before = await contents();

    await expect(restore()).rejects.toThrow(`nothing changed: ${reason}`);
    expect(armed).toEqual(["point", expect.stringContaining("now-")]);
    expect(await contents()).toEqual(before);
  });

  it("undoes itself when it cannot settle, and answers nobody while it cannot undo either", async () => {
    await data((i) => i.ingest([reply(OTHER, "wamid.NOW")]));
    await savePoint();
    await data((i) => i.ingest([reply(OTHER, "wamid.LATER")]));
    const before = await contents();
    vi.spyOn(EccosGateway.prototype, "pruneConversations").mockResolvedValue(false);
    undoFails = true;

    await expect(restore()).rejects.toThrow("still under way");
    expect(await webhook("wamid.DURING")).toBe(503);

    undoFails = false;
    await query("SELECT 1").catch(() => {});
    expect(await contents()).toEqual(before);
    expect(await cp((i) => i.lastRestore(TEST_WABA_ID)?.outcome)).toEqual({ ok: false, reason: "settle_failed" });
  });

  it("applies the retention window of today before anyone reads", async () => {
    await data((i) => i.ingest([{ ...reply(OTHER, "wamid.OLD"), at: Date.now() - 200 * 86_400_000 }]));
    await savePoint();
    await rpc().setConversationRetention(TEST_ACCOUNT_ID, 90);
    await restore();
    expect(await messageIds()).toEqual([]);
  });
});
