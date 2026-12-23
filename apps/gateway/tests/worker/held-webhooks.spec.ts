/**
 * eccos-brqz: webhooks of a registered WABA that is not active (pending: provisioning or a re-run
 * Embedded Signup; or failed) are held in its Durable Object and forwarded once it is active again.
 */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import type { EccosGateway } from "../../src/gateway";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { HELD_MAX_AGE_MS, HELD_MAX_EVENTS } from "../../src/held-webhooks";
import { provisionWaba, reconcileWaba } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, runAlarm, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

let log: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
let apiKey: string;

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await holdAlarms();
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

function lines(event: string, spy = log): Record<string, unknown>[] {
  return spy.mock.calls
    .map(([arg]) => (typeof arg === "string" && arg.startsWith("{") ? JSON.parse(arg) : null))
    .filter((line) => line?.event === event);
}

function cp<T>(fn: (instance: EccosControlPlane) => T | Promise<T>): Promise<T> {
  return runInDurableObject(getControlPlaneStub(env), fn);
}

function inboundCount(): Promise<number> {
  return runInDurableObject(gatewayStub(), (instance: EccosGateway) => instance.getCounts().inbound);
}

function heldRows(): Promise<number> {
  return runInDurableObject(gatewayStub(), (instance: EccosGateway) =>
    Number(instance.sql.exec("SELECT COUNT(*) AS n FROM held_webhooks").one().n),
  );
}

async function post(wabaId: string, messageId: string, phoneNumberId = "PNID1") {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: wabaId,
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: phoneNumberId },
          messages: [{ from: "34600000000", id: messageId, timestamp: "1700000000", type: "text", text: { body: "secret text" } }],
        },
      }],
    }],
  });
  return exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
}

/** Re-runs Embedded Signup on the test WABA once it failed, which sets it back to pending.
 * (An active WABA stays active through a reconnect: platform-notices.spec.ts.) */
function reprovision() {
  return cp(async (instance) => {
    instance.sql.exec("UPDATE wabas SET status = 'failed' WHERE waba_id = ?", TEST_WABA_ID);
    return instance.beginWabaProvisioning({
      accountId: TEST_ACCOUNT_ID,
      wabaId: TEST_WABA_ID,
      metaAccessToken: "token-v2",
      callbackUrl: "https://gateway.example/webhooks/meta",
      phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
    });
  });
}

/** Leaves the test WABA `failed`, as a terminal provisioning failure does (with a sealed token, so it can be retried). */
async function fail() {
  await reprovision();
  return cp((instance) => instance.sql.exec("UPDATE wabas SET status = 'failed' WHERE waba_id = ?", TEST_WABA_ID));
}

describe("held webhooks", () => {
  it("holds events while a WABA re-provisions and forwards them once it is active", async () => {
    await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    await reprovision();

    const response = await post(TEST_WABA_ID, "wamid.HELD");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, received: 0 });
    expect(await inboundCount()).toBe(0);
    expect(await heldRows()).toBe(1);
    expect(lines("webhook_held")).toEqual([
      expect.objectContaining({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", eventCount: 1, heldEvents: 1 }),
    ]);
    expect(lines("webhook_ignored")).toEqual([]);

    const forwarded: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === SUBSCRIBER_URL) forwarded.push(String(init?.body));
      return new Response("ok", { status: 200 });
    });
    expect(await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ attempted: true, error: null });

    expect(await heldRows()).toBe(0);
    expect(await inboundCount()).toBe(1);
    expect(lines("held_released")).toEqual([
      expect.objectContaining({ wabaId: TEST_WABA_ID, released: 1, discarded: 0 }),
    ]);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => alarmOf(instance));
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toContain("wamid.HELD");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret text");
  });

  it("a coexistence onboarding whose contacts sync Meta refuses (#10) activates and forwards its held events once", async () => {
    await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    await cp((instance) => {
      instance.sql.exec("UPDATE wabas SET status = 'failed' WHERE waba_id = ?", TEST_WABA_ID);
      return instance.beginWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId: TEST_WABA_ID,
        metaAccessToken: "token-coex",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
        onboardingType: "coexistence",
      });
    });
    await post(TEST_WABA_ID, "wamid.COEX_HELD");
    expect(await heldRows()).toBe(1);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const forwarded: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === SUBSCRIBER_URL) forwarded.push(String(init?.body));
      if (url.includes("is_on_biz_app")) {
        return new Response(JSON.stringify({ is_on_biz_app: true, platform_type: "CLOUD_API" }), { status: 200 });
      }
      if (url.includes("smb_app_data")) {
        return String(init?.body).includes("smb_app_state_sync")
          ? new Response(JSON.stringify({ error: { code: 10, message: "(#10) Application does not have permission for this action" } }), { status: 400 })
          : new Response(JSON.stringify({ request_id: "REQ_HIST" }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    const run = await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    expect(run.waba?.status).toBe("active");
    expect(run.waba?.coexistence.status).toBe("unavailable");

    expect(await heldRows()).toBe(0);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => alarmOf(instance));
    // A later re-check has nothing left to release or to sync.
    await reconcileWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => alarmOf(instance));
    expect(forwarded.filter((body) => body.includes("wamid.COEX_HELD"))).toHaveLength(1);
    expect(await inboundCount()).toBe(1);
  });

  it("releases on the next webhook when activation raced the hold", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.RACE_HELD");
    await cp((instance) => instance.sql.exec("UPDATE wabas SET status = 'active' WHERE waba_id = ?", TEST_WABA_ID));

    const response = await post(TEST_WABA_ID, "wamid.RACE_LIVE");
    expect(await response.json()).toEqual({ ok: true, received: 1 });
    await vi.waitFor(async () => expect(await inboundCount()).toBe(2));
    expect(await heldRows()).toBe(0);
  });

  it("discards held events of a phone the activated WABA does not register", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.OTHER_PHONE", "PN_FOREIGN");
    const result = await runInDurableObject(gatewayStub(), (instance: EccosGateway) => instance.releaseHeld(["PNID1"]));
    expect(result).toEqual({ released: 0, discarded: 1 });
    expect(await inboundCount()).toBe(0);
  });

  it("erases a customer's held events so a release cannot bring them back", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.ERASE");
    await runInDurableObject(gatewayStub(), async (instance: EccosGateway) => {
      expect(await instance.eraseByPhone("+34600000000")).toMatchObject({ ok: true, counts: { inboundEventsDeleted: 1 } });
      expect(instance.releaseHeld(["PNID1"])).toEqual({ released: 0, discarded: 0 });
    });
    expect(await inboundCount()).toBe(0);
  });

  it("keeps ignoring unknown WABAs", async () => {
    expect((await post("WABA_UNKNOWN", "wamid.U", "PN_UNKNOWN")).status).toBe(200);
    expect(lines("webhook_held")).toEqual([]);
    expect(lines("webhook_ignored").map((line) => [line.wabaId, line.reason])).toEqual([["WABA_UNKNOWN", "unknown_waba"]]);
  });

  it("holds events of a failed WABA and forwards them once a re-check activates it", async () => {
    await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    await fail();

    const response = await post(TEST_WABA_ID, "wamid.FAILED_HELD");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, received: 0 });
    expect(await heldRows()).toBe(1);
    expect(lines("webhook_held")).toEqual([expect.objectContaining({ wabaId: TEST_WABA_ID, eventCount: 1 })]);
    expect(lines("webhook_ignored")).toEqual([]);

    const forwarded: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === SUBSCRIBER_URL) forwarded.push(String(init?.body));
      return new Response("ok", { status: 200 });
    });
    const run = await reconcileWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    expect(run.waba?.status).toBe("active");

    expect(await heldRows()).toBe(0);
    expect(await inboundCount()).toBe(1);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => alarmOf(instance));
    expect(forwarded[0]).toContain("wamid.FAILED_HELD");
  });

  it("releases a hold of a failed WABA that became active before the hold landed", async () => {
    await fail();
    await cp((instance) => {
      const proto = Object.getPrototypeOf(instance) as EccosControlPlane;
      const getWabaById = proto.getWabaById;
      vi.spyOn(proto, "getWabaById").mockImplementationOnce(function (this: EccosControlPlane, wabaId: string) {
        const waba = getWabaById.call(this, wabaId);
        this.sql.exec("UPDATE wabas SET status = 'active' WHERE waba_id = ?", wabaId);
        return waba;
      });
    });
    expect((await post(TEST_WABA_ID, "wamid.FAILED_RACE")).status).toBe(200);
    await vi.waitFor(async () => expect(await inboundCount()).toBe(1));
    expect(await heldRows()).toBe(0);
  });

  it("refuses to hold a failed WABA past the event cap", async () => {
    await fail();
    const filler: WhatsAppCallbackEvent[] = Array.from({ length: HELD_MAX_EVENTS }, (_, i) => ({
      type: "reply",
      from: "34600000000",
      messageId: `wamid.FFILL${i}`,
      text: "x",
      at: 1_700_000_000_000,
    }));
    expect(await gatewayStub().hold("PNID1", filler)).toMatchObject({ held: true });
    expect((await post(TEST_WABA_ID, "wamid.FOVER")).status).toBe(200);
    expect(lines("webhook_ignored")).toEqual([expect.objectContaining({ reason: "hold_full", wabaId: TEST_WABA_ID })]);
    expect(await heldRows()).toBe(1);
  });

  it("expires events held for a failed WABA on the retention sweep", async () => {
    await fail();
    await post(TEST_WABA_ID, "wamid.FAILED_OLD");
    await runInDurableObject(gatewayStub(), async (instance: EccosGateway) => {
      instance.sql.exec("UPDATE held_webhooks SET held_at = ?", Date.now() - HELD_MAX_AGE_MS - 1);
      await alarmOf(instance);
    });
    expect(await heldRows()).toBe(0);
    expect(lines("held_expired")).toEqual([expect.objectContaining({ wabaId: TEST_WABA_ID, eventCount: 1 })]);
  });

  it("refuses to hold past the event cap", async () => {
    await reprovision();
    const filler: WhatsAppCallbackEvent[] = Array.from({ length: HELD_MAX_EVENTS }, (_, i) => ({
      type: "reply",
      from: "34600000000",
      messageId: `wamid.FILL${i}`,
      text: "x",
      at: 1_700_000_000_000,
    }));
    expect(await gatewayStub().hold("PNID1", filler)).toMatchObject({ held: true });

    expect((await post(TEST_WABA_ID, "wamid.OVER")).status).toBe(200);
    expect(lines("webhook_ignored")).toEqual([
      expect.objectContaining({ reason: "hold_full", wabaId: TEST_WABA_ID, eventCount: 1 }),
    ]);
    expect(await heldRows()).toBe(1);
  });

  it("holds a batch Meta resends after a 5xx once, so the retry does not count against the cap", async () => {
    await reprovision();
    expect((await post(TEST_WABA_ID, "wamid.RETRIED")).status).toBe(200);
    expect((await post(TEST_WABA_ID, "wamid.RETRIED")).status).toBe(200);
    expect(await heldRows()).toBe(1);
    expect(lines("webhook_held").map((line) => line.heldEvents)).toEqual([1, 1]);

    const filler: WhatsAppCallbackEvent[] = Array.from({ length: HELD_MAX_EVENTS - 1 }, (_, i) => ({
      type: "reply",
      from: "34600000000",
      messageId: `wamid.FILL${i}`,
      text: "x",
      at: 1_700_000_000_000,
    }));
    expect(await gatewayStub().hold("PNID1", filler)).toEqual({ held: true, heldEvents: HELD_MAX_EVENTS });
    expect((await post(TEST_WABA_ID, "wamid.RETRIED")).status).toBe(200);
    expect(lines("webhook_ignored")).toEqual([]);
  });

  it("expires held events past the age bound on the retention sweep", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.OLD");
    await runInDurableObject(gatewayStub(), async (instance: EccosGateway) => {
      instance.sql.exec("UPDATE held_webhooks SET held_at = ?", Date.now() - HELD_MAX_AGE_MS - 1);
      await alarmOf(instance);
    });
    expect(await heldRows()).toBe(0);
    expect(lines("held_expired")).toEqual([expect.objectContaining({ wabaId: TEST_WABA_ID, eventCount: 1 })]);
  });

  it("brings a far alarm forward for a hold, and keeps one a hold armed while the alarm ran", async () => {
    const hour = 60 * 60 * 1000;
    const armedAt = () => runInDurableObject(gatewayStub(), (_: EccosGateway, state) => state.storage.getAlarm());
    // An applied sync payload keeps the alarm armed weeks ahead.
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => instance.captureSyncPayload(["history"], "{}"));
    await runAlarm();
    expect(await armedAt()).toBeGreaterThan(Date.now() + 29 * 24 * hour);

    await reprovision();
    await post(TEST_WABA_ID, "wamid.FAR_ALARM");
    expect(await armedAt()).toBeLessThanOrEqual(Date.now() + hour);

    await runInDurableObject(gatewayStub(), async (instance: EccosGateway, state) => {
      instance.sql.exec("DELETE FROM held_webhooks");
      await state.storage.deleteAlarm();
      // Lands after alarm() looked for held batches.
      const steps = instance as unknown as { mediaStep(now: number): Promise<unknown> };
      const mediaStep = steps.mediaStep;
      steps.mediaStep = async (now) => {
        steps.mediaStep = mediaStep;
        await instance.hold("PNID1", [{ type: "reply", from: "34600000000", messageId: "wamid.MID_ALARM", text: "x", at: 1 }]);
        return mediaStep.call(instance, now);
      };
      await alarmOf(instance);
    });
    expect(await armedAt()).toBeLessThanOrEqual(Date.now() + hour);
  });

  it("releases a hold that activation's own release missed, with no later webhook", async () => {
    await reprovision();
    // Activation, and its release finding nothing held, lands right after the worker read
    // the WABA pending and before its hold.
    await cp((instance) => {
      const proto = Object.getPrototypeOf(instance) as EccosControlPlane;
      const getWabaById = proto.getWabaById;
      vi.spyOn(proto, "getWabaById").mockImplementationOnce(function (this: EccosControlPlane, wabaId: string) {
        const waba = getWabaById.call(this, wabaId);
        this.sql.exec("UPDATE wabas SET status = 'active' WHERE waba_id = ?", wabaId);
        return waba;
      });
    });

    expect((await post(TEST_WABA_ID, "wamid.RACE_QUIET")).status).toBe(200);
    await vi.waitFor(async () => expect(await inboundCount()).toBe(1));
    expect(await heldRows()).toBe(0);
  });

  it("answers 503 when the hold fails, so Meta retries", async () => {
    await reprovision();
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      vi.spyOn(Object.getPrototypeOf(instance) as EccosGateway, "hold").mockRejectedValueOnce(new Error("storage down"));
    });
    const response = await post(TEST_WABA_ID, "wamid.HOLD_FAIL");
    expect(response.status).toBe(503);
    expect(lines("webhook_hold_failed")).toEqual([expect.objectContaining({ wabaIds: TEST_WABA_ID })]);
  });

  it("keeps events held when a release fails, and a later release delivers them once", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.RETRY");
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      vi.spyOn(Object.getPrototypeOf(instance) as EccosGateway, "releaseHeld").mockImplementationOnce(() => {
        throw new Error("release down");
      });
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok", { status: 200 }));
    expect(await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ attempted: true, error: null });
    expect(lines("held_release_failed", warn)).toEqual([expect.objectContaining({ wabaId: TEST_WABA_ID })]);
    expect(await heldRows()).toBe(1);

    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.releaseHeld(["PNID1"])).toEqual({ released: 1, discarded: 0 });
      expect(instance.releaseHeld(["PNID1"])).toEqual({ released: 0, discarded: 0 });
    });
    expect(await inboundCount()).toBe(1);
    expect(await heldRows()).toBe(0);
  });

  it("erases and exports held content of a WABA that is not active, for its owner only", async () => {
    await reprovision();
    await post(TEST_WABA_ID, "wamid.PENDING_DATA");
    const rpc = new GatewayRPC(createExecutionContext(), env);

    const exported = await rpc.exportData(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(exported.held).toEqual([expect.objectContaining({ phone_number_id: "PNID1", event_count: 1 })]);
    expect(exported.held[0]?.events).toContain("wamid.PENDING_DATA");

    await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PN_OTHER" }]);
    await expect(rpc.exportData(TEST_WABA_ID, "other-account")).rejects.toThrow(/not owned/);
    await expect(rpc.eraseByPhone("+34600000000", TEST_WABA_ID, "other-account")).rejects.toThrow(/not owned/);

    const res = await exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/privacy/erasure`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ phone: "+34600000000" }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, counts: { inboundEventsDeleted: 1 } });
    expect(await heldRows()).toBe(0);
  });

  it("erases held events by BSUID, through the phone number a held event pairs it with", async () => {
    await reprovision();
    const BSUID = "US.13491208655302741918";
    await gatewayStub().hold("PNID1", [
      { type: "reply", from: "34600000000", fromUserId: BSUID, messageId: "wamid.PAIRED", text: "x", at: 1_700_000_000_000 },
      { type: "reply", from: "34600000000", messageId: "wamid.PHONE_ONLY", text: "y", at: 1_700_000_000_000 },
      { type: "reply", from: "34611111111", messageId: "wamid.OTHER", text: "z", at: 1_700_000_000_000 },
    ]);
    await runInDurableObject(gatewayStub(), async (instance: EccosGateway) => {
      expect(await instance.eraseByPhone(BSUID)).toMatchObject({ ok: true, counts: { inboundEventsDeleted: 2 } });
      expect(instance.releaseHeld(["PNID1"])).toEqual({ released: 1, discarded: 0 });
    });
  });
});
