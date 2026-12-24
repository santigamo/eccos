import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { HEALTH_DATA_LIMIT } from "@eccos/gateway-contract/health-data";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { checkActiveWabas } from "../../src/meta-check";
import { GatewayRPC } from "../../src/rpc";
import { runRetentionPasses } from "../../src/retention-pass";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const OTHER_ACCOUNT = "other-account";
const OWNER = "user-owner";

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const answer = (handles: boolean, retentionDays: number | null = null, accountId = TEST_ACCOUNT_ID) =>
  rpc().setHealthData(accountId, { handles, userId: OWNER, retentionDays });
const read = (accountId = TEST_ACCOUNT_ID) => rpc().getHealthData(accountId);
const days = (accountId = TEST_ACCOUNT_ID) => rpc().getConversationRetention(accountId);

let logged: string[];

beforeEach(async () => {
  logged = [];
  for (const level of ["log", "warn"] as const) vi.spyOn(console, level).mockImplementation((line) => void logged.push(String(line)));
  await bootstrapAccount(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1" }, { phoneNumberId: "PNID2" }]);
  await bootstrapAccount(OTHER_ACCOUNT, "WABA_OTHER", [{ phoneNumberId: "PNID3" }]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("detecting a health number", () => {
  const profile = (vertical?: string) => () =>
    Response.json({ data: [{ messaging_product: "whatsapp", ...(vertical === undefined ? {} : { vertical }) }] });
  const refused = () => Response.json({ error: { code: 200, message: "no permission" } }, { status: 403 });

  /** The daily check of every WABA, with each number's profile answered as given; any other number names no category. */
  async function dailyCheck(profiles: Record<string, () => Response>) {
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/whatsapp_business_profile")) return (profiles[url.pathname.split("/").at(-2)!] ?? profile())();
      return Response.json({ id: "1", data: [] });
    });
    await cp((i) => i.sql.exec("UPDATE wabas SET created_at = 1, meta_check_next_at = 0"));
    await checkActiveWabas(env);
    return fetched.mock.calls.map(([input]) => String(input)).filter((url) => url.includes("/whatsapp_business_profile"));
  }
  const healthNumber = async (accountId = TEST_ACCOUNT_ID) => (await read(accountId)).healthNumber;

  it("asks for each number's category only, and finds the one in health among several, in its own account", async () => {
    expect(await healthNumber()).toBe(false);
    const urls = await dailyCheck({ PNID1: profile("RETAIL"), PNID2: profile("HEALTH") });
    expect(urls.map((url) => url.replace(/^.*?\/(PNID)/, "$1")).sort()).toEqual(
      ["PNID1", "PNID2", "PNID3"].map((id) => `${id}/whatsapp_business_profile?fields=vertical`),
    );
    expect(await healthNumber()).toBe(true);
    expect(await healthNumber(OTHER_ACCOUNT)).toBe(false);
  });

  it.each([
    ["another category", profile("RETAIL"), false],
    ["a cleared category", profile(""), false],
    ["an answer without the field", profile(), true],
    ["an empty answer", () => Response.json({ data: [] }), true],
    ["a refused read", refused, true],
    ["a failed read", () => Response.error(), true],
  ])("after a health category, %s leaves the account with a health number: %s", async (_name, next, stays) => {
    await dailyCheck({ PNID1: profile("HEALTH") });
    await dailyCheck({ PNID1: next });
    expect(await healthNumber()).toBe(stays);
  });

  it("a read that fails changes neither the WABA nor its quality, and the log names no number or category", async () => {
    const state = () => cp((i) => i.sql.exec("SELECT status, meta_check_failures, bulk_pause_reason FROM wabas ORDER BY waba_id").toArray());
    const before = await state();
    await dailyCheck({ PNID1: refused, PNID2: profile("HEALTH") });
    expect(await state()).toEqual(before);
    expect(await healthNumber()).toBe(true);
    const lines = logged.filter((line) => line.includes("waba_profile_read_failed")).map((line) => JSON.parse(line));
    expect(lines).toEqual([{ level: "warn", event: "waba_profile_read_failed", accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, failed: 1 }]);
    expect(logged.join()).not.toMatch(/HEALTH|PNID/);
  });

  it("a number confirmed off the Cloud API does not count, though its WABA is active; one dropped reading is not enough", async () => {
    await dailyCheck({ PNID1: profile("HEALTH"), PNID2: profile("RETAIL") });
    const drop = (streak: number) => cp((i) => i.sql.exec("UPDATE phones SET phone_disconnected_streak = ? WHERE phone_number_id = 'PNID1'", streak));
    await drop(1);
    expect(await healthNumber()).toBe(true);
    await drop(2);
    expect(await healthNumber()).toBe(false);
  });

  it("a disconnected WABA's number does not count", async () => {
    await dailyCheck({ PNID1: profile("HEALTH") });
    await cp((i) => i.sql.exec("UPDATE wabas SET status = 'disconnected' WHERE waba_id = ?", TEST_WABA_ID));
    expect(await healthNumber()).toBe(false);
  });
});

describe("the owner's answer", () => {
  it("starts unanswered, keeps who answered and when, and can change; another account is never affected", async () => {
    expect(await read()).toEqual({ healthNumber: false, answer: null, needsWindow: true });
    await answer(false);
    expect((await read()).answer).toEqual({ handles: false, userId: OWNER, at: expect.any(Number) });
    await answer(true, 30);
    expect((await read()).answer).toMatchObject({ handles: true });
    expect(await read(OTHER_ACCOUNT)).toMatchObject({ answer: null });
    expect(await days(OTHER_ACCOUNT)).toBeNull();
  });

  it.each([
    [null, 60, 60],
    [365, 30, 30],
    [91, 90, 90],
    // Set to 90 by somebody else since the owner confirmed deleting down to 30.
    [90, 30, 30],
    // Within the limit already: the answer never lengthens what is kept, nor shortens it unasked.
    [90, null, 90],
    [30, 90, 30],
  ])("yes with a window of %s and %s chosen keeps %s days", async (stored, chosen, kept) => {
    await rpc().setConversationRetention(TEST_ACCOUNT_ID, stored);
    expect(await answer(true, chosen)).toEqual({ retentionDays: kept });
    expect(await days()).toBe(kept);
    expect(await read()).toMatchObject({ answer: { handles: true }, needsWindow: false });
  });

  it.each([
    [null, null],
    [365, null],
    [null, 91],
    [365, 365],
  ])("yes with a window of %s and %s chosen is refused, and nothing is stored", async (stored, chosen) => {
    await rpc().setConversationRetention(TEST_ACCOUNT_ID, stored);
    await expect(answer(true, chosen)).rejects.toThrow(HEALTH_DATA_LIMIT);
    expect(await days()).toBe(stored);
    expect((await read()).answer).toBeNull();
  });

  it("yes in relay-only needs no window", async () => {
    await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
    expect((await read()).needsWindow).toBe(false);
    expect(await answer(true)).toEqual({ retentionDays: null });
    expect((await read()).answer).toMatchObject({ handles: true });
  });

  it("a write that fails halfway stores neither the answer nor the window", async () => {
    await cp((i) => {
      i.sql.exec("CREATE TRIGGER fail_answer BEFORE UPDATE ON accounts WHEN NEW.health_data = 1 BEGIN SELECT RAISE(ABORT, 'disk'); END");
    });
    await expect(answer(true, 30)).rejects.toThrow();
    expect(await days()).toBeNull();
    expect((await read()).answer).toBeNull();

    await cp((i) => {
      i.sql.exec("DROP TRIGGER fail_answer");
      i.sql.exec("CREATE TRIGGER fail_window BEFORE UPDATE ON accounts WHEN NEW.conversation_retention_days = 30 BEGIN SELECT RAISE(ABORT, 'disk'); END");
    });
    await expect(answer(true, 30)).rejects.toThrow();
    expect((await read()).answer).toBeNull();
  });

  it("fails closed without an account, a person or a real answer", async () => {
    await expect(read("")).rejects.toThrow(/accountId is required/);
    await expect(read("acct-missing")).rejects.toThrow(/does not exist/);
    await expect(answer(true, 30, "acct-missing")).rejects.toThrow(/does not exist/);
    await expect(rpc().setHealthData(TEST_ACCOUNT_ID, { handles: true, userId: " ", retentionDays: 30 })).rejects.toThrow(/userId/);
    await expect(rpc().setHealthData(TEST_ACCOUNT_ID, { handles: "yes" as never, userId: OWNER, retentionDays: 30 })).rejects.toThrow(/handles/);
    await expect(answer(true, 29)).rejects.toThrow(/invalid conversation retention/);
    expect((await read()).answer).toBeNull();
  });
});

describe("while the answer is yes", () => {
  beforeEach(async () => {
    await answer(true, 90);
  });

  it.each([null, 91, 365])("a window of %s is refused and the stored one stays", async (longer) => {
    await expect(rpc().setConversationRetention(TEST_ACCOUNT_ID, longer)).rejects.toThrow(HEALTH_DATA_LIMIT);
    expect(await days()).toBe(90);
    expect(await rpc().setConversationRetention(OTHER_ACCOUNT, longer)).toBe(longer);
  });

  it("a window within the limit goes through", async () => {
    for (const shorter of [30, 60, 90]) expect(await rpc().setConversationRetention(TEST_ACCOUNT_ID, shorter)).toBe(shorter);
  });

  it("relay-only with a short window turns on and off", async () => {
    await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
    expect(await rpc().setStorageMode(TEST_ACCOUNT_ID, "full")).toMatchObject({ mode: "full" });
  });

  it("changing to no lifts the limit and leaves the window as it is", async () => {
    expect(await answer(false, 30)).toEqual({ retentionDays: 90 });
    expect(await rpc().setConversationRetention(TEST_ACCOUNT_ID, null)).toBeNull();
  });
});

describe("a WABA the workspace removed, in its 30 days", () => {
  const DAY_MS = 24 * 3600_000;
  const window = (dataOwner: string | null) => cp((i) => i.getConversationRetentionDaysForWaba(TEST_WABA_ID, dataOwner));

  beforeEach(async () => {
    await answer(true, 90);
    await rpc().setConversationRetention(OTHER_ACCOUNT, 30);
    await cp((i) => i.removeWaba(TEST_ACCOUNT_ID, TEST_WABA_ID, { confirmActiveWabaId: TEST_WABA_ID }));
  });

  it("keeps the window of the account whose data it holds, and no other's", async () => {
    for (const owner of [null, TEST_ACCOUNT_ID]) expect(await window(owner)).toEqual({ days: 90 });
    expect(await window(OTHER_ACCOUNT)).toBeNull();
    // Registered by another account that has not claimed the object yet: the data is still the first one's.
    await cp((i) =>
      i.registerWaba({ accountId: OTHER_ACCOUNT, wabaId: TEST_WABA_ID, metaAccessToken: "t", provisioningStatus: "active", phones: [{ phoneNumberId: "PNID1" }] }),
    );
    for (const owner of [null, TEST_ACCOUNT_ID]) expect(await window(owner)).toEqual({ days: 90 });
    expect(await window(OTHER_ACCOUNT)).toEqual({ days: 30 });
  });

  it("the daily pass deletes what goes over 90 days, and keeps the rest", async () => {
    await holdAlarms();
    await runInDurableObject(gatewayStub(), async (i: EccosGateway, state) => {
      for (const age of [89, 91]) {
        i.sql.exec(
          "INSERT INTO messages (id, wa_id, direction, origin, type, text, at, created_at) VALUES (?1, '34600000001', 'in', 'live', 'text', 'x', ?2, ?2)",
          `wamid.${age}`,
          Date.now() - age * DAY_MS,
        );
      }
      i.saveConfig({ __last_sweep_at__: String(Date.now() - 1800_000) });
      await state.storage.deleteAlarm();
    });
    await runRetentionPasses(env);
    expect(await runInDurableObject(gatewayStub(), (_, state) => state.storage.getAlarm())).not.toBeNull();
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => i.sql.exec("DELETE FROM config WHERE key = '__last_sweep_at__'").toArray());
    await runAlarm();
    expect(await runInDurableObject(gatewayStub(), (i: EccosGateway) => i.sql.exec("SELECT id FROM messages").toArray())).toEqual([{ id: "wamid.89" }]);
  });
});

it("every refusal reaches the console over its binding as the bare code", async () => {
  const binding = (env as unknown as { GATEWAY_RPC: Service<GatewayRPC> }).GATEWAY_RPC;
  const message = (call: Promise<unknown>) => call.then(() => "accepted", (error: Error) => error.message);
  expect(await message(binding.setHealthData(TEST_ACCOUNT_ID, { handles: true, userId: OWNER, retentionDays: null }))).toBe(HEALTH_DATA_LIMIT);
  await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
  await answer(true);
  expect(await message(binding.setConversationRetention(TEST_ACCOUNT_ID, 365))).toBe(HEALTH_DATA_LIMIT);
  expect(await message(binding.setStorageMode(TEST_ACCOUNT_ID, "full"))).toBe(HEALTH_DATA_LIMIT);
});

it("relay-only cannot be left with a longer window until it is shortened", async () => {
  await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
  await answer(true);
  await expect(rpc().setStorageMode(TEST_ACCOUNT_ID, "full")).rejects.toThrow(HEALTH_DATA_LIMIT);
  expect(await rpc().getStorageMode(TEST_ACCOUNT_ID)).toMatchObject({ mode: "relay" });
  await rpc().setConversationRetention(TEST_ACCOUNT_ID, 60);
  expect(await rpc().setStorageMode(TEST_ACCOUNT_ID, "full")).toMatchObject({ mode: "full" });
});
