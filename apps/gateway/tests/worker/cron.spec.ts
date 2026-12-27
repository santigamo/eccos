import { env } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { EccosGateway } from "../../src/gateway";
import { RETENTION_PASS_EVERY_MS, runRetentionPasses } from "../../src/retention-pass";
import { SYNC_APPLIED_MAX_AGE_MS } from "../../src/sync-expiry";
import worker from "../../src/worker";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { bootstrapAccount, setNotices, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const CALLBACK_URL = "https://gateway.example/webhooks/meta";

/**
 * Drives the worker's `scheduled` handler the same way the cron trigger (every
 * 5 minutes, per the crons schedule in wrangler.jsonc) does: the main module's
 * default export is imported directly (the vitest-pool-workers main module
 * runs in the same isolate as the tests), so this exercises
 * `reconcilePendingWabas(env)` with the real test env and any global fetch
 * mocks applied.
 */
function runScheduled(): Promise<void> {
  return worker.scheduled!(createScheduledController({ scheduledTime: new Date() }), env, createExecutionContext());
}

async function registerPending(wabaId: string, phoneId: string): Promise<void> {
  await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) =>
    instance.beginWabaProvisioning({
      accountId: TEST_ACCOUNT_ID,
      wabaId,
      metaAccessToken: "cron-token",
      callbackUrl: CALLBACK_URL,
      phones: [{ phoneNumberId: phoneId, displayPhoneNumber: "+34 600 000 001" }],
    }),
  );
}

function metaOkMock(): ReturnType<typeof vi.spyOn> {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
}

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

beforeEach(async () => {
  await bootstrapAccount();
});

describe("scheduled handler", () => {
  it("purges expired connect states without removing live handoffs", async () => {
    await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) => {
      instance.startConnectState("WABA_CRON_EXPIRED_STATE", TEST_ACCOUNT_ID, Date.now() + 60_000);
      instance.sql.exec(
        "UPDATE connect_states SET expires_at = ? WHERE state = ?",
        Date.now() - 1,
        "WABA_CRON_EXPIRED_STATE",
      );
      instance.startConnectState("WABA_CRON_LIVE_STATE", TEST_ACCOUNT_ID, Date.now() + 60_000);
    });

    await runScheduled();

    await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) => {
      expect(instance.getConnectState("WABA_CRON_EXPIRED_STATE")).toBeNull();
      expect(instance.getConnectState("WABA_CRON_LIVE_STATE")).toMatchObject({ accountId: TEST_ACCOUNT_ID });
    });
  });

  it("drives a due, unleased pending row to active and configures its gateway DO", async () => {
    await registerPending("WABA_CRON_ACTIVATE", "PN_CRON_ACTIVATE");
    const fetchMock = metaOkMock();

    await runScheduled();

    // The subscription, the owner portfolio's read, then the numbers' status.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/WABA_CRON_ACTIVATE/subscribed_apps");

    await runInDurableObject(getControlPlaneStub(env), async (instance: EccosControlPlane) => {
      expect(await instance.getWabaRecord(TEST_ACCOUNT_ID, "WABA_CRON_ACTIVATE")).toMatchObject({
        status: "active",
        provisioningError: null,
      });
    });
    await runInDurableObject(getGatewayStubForWaba(env, "WABA_CRON_ACTIVATE"), (instance: EccosGateway) => {
      expect(instance.getConfigValue("META_WABA_ID")).toBe("WABA_CRON_ACTIVATE");
      expect(instance.getConfigValue("META_PHONE_NUMBER_ID")).toBe("PN_CRON_ACTIVATE");
      expect(instance.getConfigValue("META_WEBHOOK_CALLBACK_URL")).toBe(CALLBACK_URL);
      expect(instance.getConfigValue("CONNECTED_AT")).toEqual(expect.any(String));
    });
  });

  it("skips pending rows that are still leased or not yet due (backoff respected)", async () => {
    await registerPending("WABA_CRON_LEASED", "PN_CRON_LEASED");
    await registerPending("WABA_CRON_NOT_DUE", "PN_CRON_NOT_DUE");
    await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) => {
      // WABA_CRON_LEASED is due but another worker still holds its lease.
      instance.sql.exec(
        "UPDATE wabas SET provisioning_lease_until = ? WHERE waba_id = ?",
        Date.now() + 60_000,
        "WABA_CRON_LEASED",
      );
      // WABA_CRON_NOT_DUE sits inside its backoff window.
      instance.sql.exec(
        "UPDATE wabas SET provisioning_next_attempt_at = ?, provisioning_lease_until = NULL WHERE waba_id = ?",
        Date.now() + 60_000,
        "WABA_CRON_NOT_DUE",
      );
    });
    const fetchMock = metaOkMock();

    await runScheduled();

    expect(fetchMock).not.toHaveBeenCalled();
    await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) => {
      for (const wabaId of ["WABA_CRON_LEASED", "WABA_CRON_NOT_DUE"]) {
        const row = instance.sql
          .exec("SELECT status, provisioning_attempts FROM wabas WHERE waba_id = ?", wabaId)
          .toArray()[0];
        expect(row).toMatchObject({ status: "pending", provisioning_attempts: 0 });
      }
    });
  });

  it("claims each due pending row at most once per run", async () => {
    const wabas = ["WABA_CRON_A", "WABA_CRON_B", "WABA_CRON_C"];
    for (const [index, wabaId] of wabas.entries()) {
      await registerPending(wabaId, `PN_CRON_${index}`);
    }
    const fetchMock = metaOkMock();

    await runScheduled();

    expect(fetchMock).toHaveBeenCalledTimes(wabas.length * 3);
    for (const wabaId of wabas) {
      const subscribedCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes(`/${wabaId}/subscribed_apps`),
      );
      expect(subscribedCalls).toHaveLength(1);
    }
    await runInDurableObject(getControlPlaneStub(env), async (instance: EccosControlPlane) => {
      for (const wabaId of wabas) {
        expect((await instance.getWabaRecord(TEST_ACCOUNT_ID, wabaId))?.status).toBe("active");
      }
    });
  });

  it("arms each idle WABA's sync expiry once a day, in any status or removed, retrying the ones that fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    metaOkMock();
    // An object with nothing queued: provisioning would leave a waba_connected in it.
    await setNotices(false);
    const statuses = ["active", "failed", "disconnected", "removed"];
    const wabaOf = (status: string) => `WABA_CRON_IDLE_${status}`;
    const inWaba = <T>(status: string, fn: (i: EccosGateway, state: DurableObjectState) => T | Promise<T>) =>
      runInDurableObject(getGatewayStubForWaba(env, wabaOf(status)), fn);
    const armedAt = () => Promise.all(statuses.map((status) => inWaba(status, (_, state) => state.storage.getAlarm())));
    const processedAt = Date.now();
    for (const status of statuses) {
      await registerPending(wabaOf(status), `PN_CRON_IDLE_${status}`);
      await runInDurableObject(getControlPlaneStub(env), async (instance: EccosControlPlane) => {
        if (status === "removed") await instance.removeWaba(TEST_ACCOUNT_ID, wabaOf(status));
        else instance.sql.exec("UPDATE wabas SET status = ? WHERE waba_id = ?", status, wabaOf(status));
      });
      // As an object left idle before payloads expired: one applied, no alarm.
      await inWaba(status, async (i, state) => {
        i.sql.exec(
          "INSERT INTO sync_payloads (fields, sha256, byte_size, part_count, received_at, processed_at) VALUES ('history', 'x', 1, 1, ?, ?)",
          processedAt,
          processedAt,
        );
        await state.storage.deleteAlarm();
      });
    }
    // An object still running the previous version: the call is refused.
    await inWaba("failed", (i) => {
      Object.assign(i, { armRetention: undefined });
    });
    const due = processedAt + SYNC_APPLIED_MAX_AGE_MS;

    await runScheduled();
    expect(await armedAt()).toEqual([due, null, due, due]);

    await inWaba("failed", (i) => {
      delete (i as { armRetention?: unknown }).armRetention;
    });
    await inWaba("active", (_, state) => state.storage.deleteAlarm());
    await runScheduled();
    // The failed one is retried; the active one was marked, so it is not visited again yet.
    expect(await armedAt()).toEqual([null, due, due, due]);

    // An alarm lost later, as while a rollback ran the previous version, comes back the next day.
    await runInDurableObject(getControlPlaneStub(env), (instance: EccosControlPlane) =>
      instance.sql.exec("UPDATE retention_passes SET next_at = next_at - ?", RETENTION_PASS_EVERY_MS),
    );
    await runScheduled();
    expect(await armedAt()).toEqual([due, due, due, due]);
  });

  it("visits every WABA for retention although as many as fit in a run keep failing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const armed: string[] = [];
    vi.spyOn(EccosGateway.prototype, "armRetention").mockImplementation(async function (this: EccosGateway) {
      const wabaId = this.wabaIdForOps();
      if (["WABA_ARM_1", "WABA_ARM_2"].includes(wabaId)) throw new Error("down");
      armed.push(wabaId);
    });
    for (const n of [1, 2, 3, 4]) await registerPending(`WABA_ARM_${n}`, `PN_ARM_${n}`);
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    for (let run = 0; run < 4; run++) {
      await runRetentionPasses(env, 2);
      now += 5 * 60_000;
    }
    expect(armed.sort()).toEqual(["WABA_ARM_3", "WABA_ARM_4", TEST_WABA_ID]);
  });

  it("forgets a purged WABA's retention visit, even when the pass ends after the purge", async () => {
    await registerPending("WABA_ARM_GONE", "PN_ARM_GONE");
    await runInDurableObject(getControlPlaneStub(env), async (instance: EccosControlPlane) => {
      const listed = () => instance.sql.exec("SELECT waba_id FROM retention_passes WHERE waba_id = 'WABA_ARM_GONE'").toArray();
      await instance.removeWaba(TEST_ACCOUNT_ID, "WABA_ARM_GONE");
      expect(instance.claimRetentionPasses(20)).toContainEqual({ wabaId: "WABA_ARM_GONE", conversationDays: null });
      expect(listed()).toEqual([{ waba_id: "WABA_ARM_GONE" }]);
      instance.clearWabaRemoval("WABA_ARM_GONE");
      instance.endRetentionPasses(["WABA_ARM_GONE"]);
      expect(listed()).toEqual([]);
    });
  });
});
