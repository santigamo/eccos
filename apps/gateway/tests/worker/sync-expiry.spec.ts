/**
 * Raw coexistence sync payloads expire: 30 days after being applied, 90 after arriving otherwise,
 * on an idle WABA too. What was applied stays. Every number and id here is made up.
 */
import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { type EccosGateway, SYNC_MAX_BYTES } from "../../src/gateway";
import { SYNC_APPLIED_MAX_AGE_MS, SYNC_UNAPPLIED_MAX_AGE_MS } from "../../src/sync-expiry";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_WABA_ID } from "./helpers";

const BUSINESS = "34600000000";
const CUSTOMER = "34600000001";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

function data<T>(fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>): Promise<T> {
  return runInDurableObject(gatewayStub(), fn);
}

function query(sql: string, ...args: unknown[]): Promise<Record<string, unknown>[]> {
  return data((i) => i.sql.exec(sql, ...args).toArray());
}

async function capture(value: Record<string, unknown>, field = "history"): Promise<void> {
  const metadata = { display_phone_number: BUSINESS, phone_number_id: "PNID1" };
  const changes = [{ field, value: { messaging_product: "whatsapp", metadata, ...value } }];
  await data((i) => i.captureSyncPayload([field], JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: TEST_WABA_ID, changes }] })));
}

const chat = (id: string, body = "hola") => ({
  history: [{ threads: [{ id: CUSTOMER, messages: [{ from: CUSTOMER, id, timestamp: "1700000000", type: "text", text: { body } }] }] }],
});

/** Leaves payload `id` in the state named, as the alarm would. */
const STATES = {
  applied: () => capture(chat("wamid.APPLIED")).then(runAlarm),
  "ended with a Meta error": () => capture({ history: [{ errors: [{ code: 1, title: "Unknown error" }] }] }).then(runAlarm),
  parked: async () => {
    await capture(chat("wamid.PARKED", "secret text"));
    await query("UPDATE sync_payloads SET byte_size = ? WHERE processed_at IS NULL", SYNC_MAX_BYTES + 1);
    await runAlarm();
  },
  // The control plane no longer knows the WABA, so the alarm leaves the payload pending.
  pending: async () => {
    await runInDurableObject(getControlPlaneStub(env), (cp: EccosControlPlane) => cp.sql.exec("DELETE FROM wabas"));
    await capture(chat("wamid.PENDING"));
  },
};

/** Moves the clock forward for everything stored: payload times and the last sweep. */
async function age(ms: number): Promise<void> {
  await query(
    "UPDATE sync_payloads SET received_at = received_at - ?1, processed_at = processed_at - ?1, reprocessed_at = reprocessed_at - ?1",
    ms,
  );
  await query("DELETE FROM config WHERE key = '__last_sweep_at__'");
}

async function counts() {
  const [row] = await query(
    "SELECT (SELECT COUNT(*) FROM sync_payloads) AS payloads, (SELECT COUNT(*) FROM sync_payload_parts) AS parts",
  );
  return row;
}

const armedAt = () => data((_, state) => state.storage.getAlarm());

function store() {
  return Promise.all([
    query("SELECT * FROM messages ORDER BY id"),
    query("SELECT * FROM contacts ORDER BY wa_id"),
    query("SELECT * FROM history_media ORDER BY id"),
  ]);
}

describe("sync payload terms", () => {
  it.each([
    ["applied", 30],
    ["ended with a Meta error", 90],
    ["parked", 90],
    ["pending", 90],
  ] as const)("deletes a payload %s at %i days, parts included, and not before", async (state, days) => {
    await STATES[state]();
    expect(await counts()).toEqual({ payloads: 1, parts: 1 });

    await age(days * DAY_MS - HOUR_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 1, parts: 1 });

    await age(HOUR_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
  });

  it("keeps the messages and contacts an expired payload was applied to", async () => {
    await STATES.applied();
    await capture({ state_sync: [{ type: "contact", contact: { full_name: "Test Contact", phone_number: CUSTOMER }, action: "add" }] }, "smb_app_state_sync");
    await runAlarm();
    const before = await store();
    expect(before[0]).toHaveLength(1);
    expect(before[1]).toEqual([expect.objectContaining({ wa_id: CUSTOMER, name: "Test Contact" })]);

    await age(SYNC_APPLIED_MAX_AGE_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
    expect(await store()).toEqual(before);
  });

  it("logs one line for the payloads deleted without being applied, with no content", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await STATES.applied();
    await STATES.parked();
    await STATES.pending();
    await age(SYNC_UNAPPLIED_MAX_AGE_MS);
    warn.mockClear();
    await runAlarm();

    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { level: "warn", area: "history", event: "payloads-expired-unapplied", wabaId: TEST_WABA_ID, count: 2, payloads: [2, 3] },
    ]);
  });
});

describe("an idle WABA", () => {
  it.each([
    ["applied", "processed_at", SYNC_APPLIED_MAX_AGE_MS],
    ["parked", "received_at", SYNC_UNAPPLIED_MAX_AGE_MS],
  ] as const)("stays armed for the term of a payload %s, then for nothing", async (state, column, term) => {
    await STATES[state]();
    const [row] = await query(`SELECT ${column} AS since FROM sync_payloads`);
    expect(await armedAt()).toBe(Number(row!.since) + term);

    await age(term);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
    expect(await armedAt()).toBeNull();
  });

  it("waits for the next sweep when a payload falls due right after one, instead of spinning", async () => {
    await STATES.applied();
    await query("UPDATE sync_payloads SET processed_at = processed_at - ?", SYNC_APPLIED_MAX_AGE_MS);
    const before = Date.now();
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 1, parts: 1 });
    expect(await armedAt()).toBeGreaterThan(before + HOUR_MS / 2);
    expect(await armedAt()).toBeLessThanOrEqual(Date.now() + HOUR_MS);
  });
});

describe("reprocessing", () => {
  it("rebuilds the history from a payload received over 90 days ago, then restarts its term", async () => {
    await STATES.applied();
    const before = await query("SELECT id, wa_id, text FROM messages");
    expect(before).toHaveLength(1);
    // Applied late, so it is still stored past 90 days.
    await query("UPDATE sync_payloads SET received_at = received_at - ?", SYNC_UNAPPLIED_MAX_AGE_MS + DAY_MS);
    await query("DELETE FROM config WHERE key = '__last_sweep_at__'");

    await data((i) => i.reprocessSyncPayloads());
    await runAlarm();
    expect(await query("SELECT id, wa_id, text FROM messages")).toEqual(before);
    expect(await counts()).toEqual({ payloads: 1, parts: 1 });

    await age(SYNC_APPLIED_MAX_AGE_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
  });

  it("deletes a payload still pending 90 days after the reprocess, and not before", async () => {
    await STATES.pending();
    await age(SYNC_UNAPPLIED_MAX_AGE_MS - HOUR_MS);
    await data((i) => i.reprocessSyncPayloads());
    await age(SYNC_UNAPPLIED_MAX_AGE_MS - HOUR_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 1, parts: 1 });

    await age(HOUR_MS);
    await runAlarm();
    expect(await counts()).toEqual({ payloads: 0, parts: 0 });
  });
});

describe("reprocessing with raw payloads gone", () => {
  /** A chat, and a media message still waiting for its placeholder. */
  async function applyTwo(): Promise<void> {
    await STATES.applied();
    await capture({ messages: [{ from: BUSINESS, id: "wamid.MEDIA", timestamp: "1700000000", type: "image", image: { id: "M1" } }] });
    await runAlarm();
  }

  it.each([
    ["some are", "WHERE id = 1", 1],
    ["all are", "", 0],
  ])("refuses and leaves the history untouched when %s", async (_name, which, left) => {
    await applyTwo();
    await query(`UPDATE sync_payloads SET processed_at = processed_at - ? ${which}`, SYNC_APPLIED_MAX_AGE_MS);
    await query("DELETE FROM config WHERE key = '__last_sweep_at__'");
    await runAlarm();
    expect(await counts()).toEqual({ payloads: left, parts: left });
    const before = await store();
    expect(before.map((rows) => rows.length)).toEqual([1, 1, 1]);
    const payloads = await query("SELECT * FROM sync_payloads");

    await data((i) => expect(() => i.reprocessSyncPayloads()).toThrow(/raw sync payloads are gone/));

    expect(await store()).toEqual(before);
    expect(await query("SELECT * FROM sync_payloads")).toEqual(payloads);
  });

  it("refuses on a WABA that never captured one", async () => {
    await data((i) => expect(() => i.reprocessSyncPayloads()).toThrow(/raw sync payloads are gone/));
  });
});
