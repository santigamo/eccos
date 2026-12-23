/**
 * Retention on a WABA with no traffic (eccos-b86w.11): the cron's daily pass wakes the ones that hold something
 * overdue, and only those. Every number and id here is made up.
 */
import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { runRetentionPasses } from "../../src/retention-pass";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const CUSTOMER = "34600000001";
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WINDOW = 60;

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const count = (table: string) => data((i) => Number(i.sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).one().n));
const setWindow = (days: number | null) => cp((i) => i.setConversationRetentionDays(TEST_ACCOUNT_ID, days));
const armedAt = () => data((_, state) => state.storage.getAlarm());

/** One row of each kind, last written at `?1`. */
const ROWS = {
  inbound_events: "INSERT INTO inbound_events (type, message_id, payload, received_at) VALUES ('reply', 'wamid.1', '{}', ?1)",
  outbound_messages: "INSERT INTO outbound_messages (recipient, request, status, created_at) VALUES ('34600000001', '{}', 'sent', ?1)",
  deliveries: "INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('', 'delivered', 1, ?1, ?1)",
  send_keys: "INSERT INTO send_keys (account_id, key, body_hash, created_at) VALUES ('test-account', 'k', 'h', ?1)",
  messages: "INSERT INTO messages (id, wa_id, direction, origin, type, text, at, created_at) VALUES ('wamid.1', '34600000001', 'in', 'live', 'text', 'x', ?1, ?1)",
  history_media: "INSERT INTO history_media (id, at, type) VALUES ('wamid.1', ?1, 'image')",
  contacts: "INSERT INTO contacts (wa_id, name, source, updated_at) VALUES ('34600000001', 'Test Contact', 'app_state', ?1)",
};
type Table = keyof typeof ROWS;
const CONVERSATION: Table[] = ["messages", "history_media", "contacts"];

const store = (table: Table, ageMs: number) => data((i) => i.sql.exec(ROWS[table], Date.now() - ageMs).toArray());

/** The daily pass, then the alarm it armed, if any. Answers whether it armed one. */
async function passes(): Promise<boolean> {
  await cp((i) => i.sql.exec("DELETE FROM retention_passes").toArray());
  // A sweep half an hour ago puts the alarm ahead: one due now would fire before the test sees it.
  await data((i) => i.saveConfig({ __last_sweep_at__: String(Date.now() - HOUR_MS / 2) }));
  await runRetentionPasses(env);
  const armed = (await armedAt()) !== null;
  await data((i) => i.sql.exec("DELETE FROM config WHERE key = '__last_sweep_at__'").toArray());
  if (armed) await runAlarm();
  return armed;
}

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  await data((_, state) => state.storage.deleteAlarm());
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("the daily retention pass over an idle WABA", () => {
  it.each([
    ["inbound_events", 30],
    ["outbound_messages", 30],
    ["deliveries", 90],
    ["send_keys", 1],
    ["messages", WINDOW],
    ["history_media", WINDOW],
    ["contacts", WINDOW],
  ] as const)("prunes %s past %i days, and does not wake it before nor after", async (table, days) => {
    await setWindow(WINDOW);
    await store(table, days * DAY_MS - HOUR_MS);
    expect(await passes()).toBe(false);
    expect(await count(table)).toBe(1);

    await data((i) => i.sql.exec(`DELETE FROM ${table}`).toArray());
    await store(table, days * DAY_MS + HOUR_MS);
    expect(await passes()).toBe(true);
    expect(await count(table)).toBe(0);
    expect(await armedAt()).toBeNull();
    expect(await passes()).toBe(false);
  });

  it("empties a delivered payload past 30 days once", async () => {
    await data((i) => i.sql.exec(ROWS.deliveries.replace("''", "'{}'"), Date.now() - 31 * DAY_MS).toArray());
    expect(await passes()).toBe(true);
    expect(await data((i) => i.sql.exec("SELECT payload FROM deliveries").toArray())).toEqual([{ payload: "" }]);
    expect(await passes()).toBe(false);
  });

  it("prunes in a relay-only account and in a WABA removed less than 30 days ago", async () => {
    await cp((i) => i.sql.exec("UPDATE accounts SET storage_mode = 'relay'").toArray());
    await store("inbound_events", 31 * DAY_MS);
    expect(await passes()).toBe(true);
    expect(await count("inbound_events")).toBe(0);

    await cp((i) => i.sql.exec("UPDATE accounts SET storage_mode = 'full'").toArray());
    await cp((i) => i.removeWaba(TEST_ACCOUNT_ID, TEST_WABA_ID, { confirmActiveWabaId: TEST_WABA_ID }));
    await store("inbound_events", 31 * DAY_MS);
    expect(await passes()).toBe(true);
    expect(await count("inbound_events")).toBe(0);
  });

  it("waits for the hour between sweeps instead of waking the object for nothing", async () => {
    const sweptAt = Date.now() - HOUR_MS / 2;
    await data((i) => i.saveConfig({ __last_sweep_at__: String(sweptAt) }));
    await store("inbound_events", 31 * DAY_MS);
    await runRetentionPasses(env);
    expect(await armedAt()).toBe(sweptAt + HOUR_MS);
  });
});

describe("conversations the daily retention pass must keep", () => {
  /** Conversations years old, and an overdue event that makes the alarm sweep all the same. */
  async function storeOld(): Promise<void> {
    for (const table of CONVERSATION) await store(table, 4000 * DAY_MS);
    await store("inbound_events", 31 * DAY_MS);
  }
  async function expectOnlyTheEventGone(): Promise<void> {
    expect(await count("inbound_events")).toBe(0);
    for (const table of CONVERSATION) expect(await count(table)).toBe(1);
  }

  it("with no window set, and nothing wakes for them", async () => {
    await storeOld();
    expect(await passes()).toBe(true);
    await expectOnlyTheEventGone();
    expect(await passes()).toBe(false);
  });

  it("when the control plane cannot answer, to the cron or to the alarm", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await setWindow(30);
    await storeOld();
    vi.spyOn(EccosControlPlane.prototype, "claimRetentionPasses").mockImplementationOnce(() => {
      throw new Error("down");
    });
    await expect(runRetentionPasses(env)).rejects.toThrow("down");
    expect(await armedAt()).toBeNull();

    vi.spyOn(EccosControlPlane.prototype, "getConversationRetentionDaysForWaba").mockImplementation(() => {
      throw new Error("down");
    });
    expect(await passes()).toBe(true);
    await expectOnlyTheEventGone();
    expect(await armedAt()).toBeNull();
  });

  it.each([
    ["its removal", "ops_state WHERE key = 'owner_account'"],
    ["the object's stamp", "waba_removals"],
  ])("when they are a previous owner's and the window is the next one's, as only %s tells", async (name, other) => {
    await cp(async (i) => {
      await i.removeWaba(TEST_ACCOUNT_ID, TEST_WABA_ID, { confirmActiveWabaId: TEST_WABA_ID });
      await i.createAccount({ accountId: "next-account" });
      i.setConversationRetentionDays("next-account", 30);
      await i.registerWaba({ accountId: "next-account", wabaId: TEST_WABA_ID, metaAccessToken: "t", provisioningStatus: "active", phones: [{ phoneNumberId: "PNID1" }] });
    });
    await (other.startsWith("waba") ? cp : data)((i: { sql: SqlStorage }) => i.sql.exec(`DELETE FROM ${other}`).toArray());
    if (name === "its removal") {
      // Known before the visit, so they do not wake the object every day either.
      await store("messages", 4000 * DAY_MS);
      expect(await passes()).toBe(false);
      await data((i) => i.sql.exec("DELETE FROM messages").toArray());
    }
    await storeOld();
    expect(await passes()).toBe(true);
    await expectOnlyTheEventGone();
  });

  it("keeps an address-book contact that still has a conversation, or was updated within the window", async () => {
    await setWindow(WINDOW);
    await store("contacts", 4000 * DAY_MS);
    await store("messages", DAY_MS);
    expect(await passes()).toBe(false);
    await data((i) => i.pruneConversations(Date.now()));
    expect(await count("contacts")).toBe(1);

    await data((i) => {
      i.sql.exec("DELETE FROM messages");
      i.sql.exec("UPDATE contacts SET updated_at = ? WHERE wa_id = ?", Date.now() - DAY_MS, CUSTOMER);
    });
    await data((i) => i.pruneConversations(Date.now()));
    expect(await count("contacts")).toBe(1);
  });
});
