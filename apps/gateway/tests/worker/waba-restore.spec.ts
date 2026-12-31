import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * Cloudflare's point-in-time recovery does not run locally, so `rewind` stands for it: the restart
 * puts back every table as `savePoint` found it, as the real one does (rehearsed: docs/data-lifecycle.md).
 */
type Tables = Record<string, Record<string, SqlStorageValue>[]>;

const PERSON = "34600000001";
const OTHER = "34600000002";
let point: Tables;
let scheduled: string[];

const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const restore = () => rpc().restoreWaba(TEST_WABA_ID, TEST_ACCOUNT_ID, "point");
const query = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const reply = (from: string, id: string) => ({ type: "reply" as const, from, messageId: id, text: `hello from ${from}`, at: Date.now(), phoneNumberId: "PNID1" });

function dump(sql: SqlStorage): Tables {
  const names = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'").toArray();
  return Object.fromEntries(names.map(({ name }) => [name, sql.exec(`SELECT * FROM ${name}`).toArray()]));
}

function load(sql: SqlStorage, tables: Tables): void {
  for (const name of Object.keys(tables).sort((a, b) => Number(a === "sqlite_sequence") - Number(b === "sqlite_sequence"))) {
    sql.exec(`DELETE FROM ${name}`);
    for (const row of tables[name]!) {
      const columns = Object.keys(row);
      sql.exec(`INSERT INTO ${name} (${columns.join()}) VALUES (${columns.map(() => "?").join()})`, ...Object.values(row));
    }
  }
}

const savePoint = async () => {
  point = await data((i) => dump(i.sql));
};

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  scheduled = [];
  let next: Tables;
  const undo = new Map<string, Tables>();
  await data((i) => {
    const { storage } = (i as unknown as { ctx: DurableObjectState }).ctx;
    vi.spyOn(storage, "onNextSessionRestoreBookmark").mockImplementation(async (bookmark) => {
      scheduled.push(bookmark);
      next = undo.get(bookmark) ?? point;
      undo.set("undo", dump(i.sql));
      return "undo";
    });
  });
  vi.spyOn(EccosGateway.prototype, "restart").mockImplementation(async function (this: EccosGateway) {
    load(this.sql, next);
    (this as unknown as { restoreScheduled: boolean }).restoreScheduled = false;
    throw new Error("restarted");
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("restoring a WABA's data", () => {
  it("needs the WABA suspended, and the account that owns it", async () => {
    await savePoint();
    await expect(restore()).rejects.toThrow("suspend the WABA");
    await expect(rpc().restoreWaba(TEST_WABA_ID, "another-account", "point")).rejects.toThrow("no such WABA");
    expect(scheduled).toEqual([]);
  });

  it("brings lost messages back, but nobody erased since, not even for the second time", async () => {
    await data(async (i) => {
      i.sql.exec("INSERT INTO erased_numbers (digits, erased_at) VALUES (?, 1), ('34600000009', 1)", PERSON);
      await i.ingest([reply(PERSON, "wamid.P"), reply(OTHER, "wamid.O")]);
    });
    await savePoint();
    await data(async (i) => {
      await i.eraseByPhone(PERSON);
      i.sql.exec("DELETE FROM messages");
      i.sql.exec("DELETE FROM inbound_events");
    });
    await rpc().setWabaSuspension(TEST_WABA_ID, "restore");

    expect(await restore()).toMatchObject({ undo: "undo", erased: 1 });
    expect(await query("SELECT id FROM messages")).toEqual([{ id: "wamid.O" }]);
    expect(await query("SELECT message_id FROM inbound_events")).toEqual([{ message_id: "wamid.O" }]);
    expect(JSON.stringify(await data((i) => dump(i.sql).deliveries))).not.toContain(PERSON);
  });

  it("stops the sends pending then, keeps today's settings and never reuses a row id", async () => {
    await data((i) => {
      i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://old.example/hook" });
      i.sql.exec(
        `INSERT INTO scheduled_sends (account_id, key, phone_number_id, recipient, template_name, language, status, send_at, expires_at, next_attempt_at, created_at, updated_at)
         VALUES (?, 'k', 'PNID1', ?, 'promo', 'es', 'pending', 1, 1, 1, 1, 1)`,
        TEST_ACCOUNT_ID,
        PERSON,
      );
    });
    await savePoint();
    const last = await data(async (i) => {
      i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://new.example/hook" });
      i.sql.exec("UPDATE scheduled_sends SET status = 'sent'");
      await i.ingest([reply(OTHER, "wamid.LATER")]);
      return Number(i.sql.exec("SELECT MAX(id) AS id FROM inbound_events").one().id);
    });
    await rpc().setWabaSuspension(TEST_WABA_ID, "restore");

    expect(await restore()).toMatchObject({ scheduled: 1, broadcasts: 0, erased: 0 });
    expect(await query("SELECT status FROM scheduled_sends")).toEqual([{ status: "cancelled" }]);
    expect(await query("SELECT value FROM config WHERE key = 'SUBSCRIBER_WEBHOOK_URL'")).toEqual([{ value: "https://new.example/hook" }]);
    await data((i) => i.ingest([reply(OTHER, "wamid.NEXT")]));
    expect(await query("SELECT id FROM inbound_events")).toEqual([{ id: last + 1 }]);
  });

  it.each([
    ["other_owner", "UPDATE ops_state SET value = 'another-account' WHERE key = 'owner_account'"],
    ["purged_since", "INSERT INTO ops_state (key, value) VALUES ('last_purge', '1')"],
    ["storage_mode_changed", "UPDATE ops_state SET value = json_set(value, '$.revision', 7) WHERE key = 'storage'"],
  ])("is undone when the data may not come back: %s", async (reason, then) => {
    await data(async (i) => {
      await i.ingest([reply(OTHER, "wamid.NOW")]);
      const now = dump(i.sql);
      i.sql.exec(then);
      point = dump(i.sql);
      load(i.sql, now);
    });
    await rpc().setWabaSuspension(TEST_WABA_ID, "restore");
    const before = await data((i) => dump(i.sql));

    await expect(restore()).rejects.toThrow(`restore undone: ${reason}`);
    expect(scheduled).toEqual(["point", "undo"]);
    expect(await data((i) => dump(i.sql))).toEqual(before);
  });

  it("settles nothing on an object that did not restart", async () => {
    await savePoint();
    await rpc().setWabaSuspension(TEST_WABA_ID, "restore");
    vi.mocked(EccosGateway.prototype.restart).mockImplementation(async () => {});
    await expect(restore()).rejects.toThrow("has not restarted");
  });
});
