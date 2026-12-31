/**
 * eccos-rud2.1: every webhook and forward leaves one attributable log line, with
 * business-side ids and counts only, and a registered WABA losing messages alerts.
 */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { SYNC_MAX_BYTES, type EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

let log: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

function lines(event: string): Record<string, unknown>[] {
  return log.mock.calls
    .map(([arg]) => (typeof arg === "string" && arg.startsWith("{") ? JSON.parse(arg) : null))
    .filter((line) => line?.event === event);
}

async function post(entries: Array<{ id: string; time?: number; changes: unknown[] }>, status = 200) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: entries });
  const response = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  expect(response.status).toBe(status);
}

function messages(phoneNumberId: string, value: Record<string, unknown>) {
  return [{ field: "messages", value: { metadata: { phone_number_id: phoneNumberId }, ...value } }];
}

const TEXT = { from: "34600000000", id: "wamid.T", timestamp: "1700000000", type: "text", text: { body: "secret text" } };

describe("webhook log lines", () => {
  it("attributes an ingested webhook to its WABA and phone, with counts by type", async () => {
    await post([
      {
        id: TEST_WABA_ID,
        changes: messages("PNID1", {
          messages: [TEXT, { from: "34600000000", id: "wamid.L", timestamp: "1700000000", type: "location", location: { latitude: 1, longitude: 2 } }],
          statuses: [{ id: "wamid.O", status: "read", timestamp: "1700000000", recipient_id: "34600000000" }],
        }),
      },
    ]);

    expect(lines("webhook_ingested")).toEqual([
      expect.objectContaining({
        wabaId: TEST_WABA_ID,
        phoneNumberId: "PNID1",
        eventCount: 3,
        received: 3,
        ingestMs: expect.any(Number),
        n_reply: 1,
        n_message_location: 1,
        n_status_read: 1,
      }),
    ]);
    expect(lines("ingested")[0]).toMatchObject({
      area: "ingest",
      wabaId: TEST_WABA_ID,
      eventCount: 3,
      inserted: 3,
    });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret text|34600000000/);
  });

  it("says why each batch is ignored", async () => {
    // An active WABA reconciles an unknown number instead (phone-reconcile.spec.ts).
    await runInDurableObject(getControlPlaneStub(env), (i: EccosControlPlane) =>
      i.sql.exec("UPDATE wabas SET status = 'disconnected' WHERE waba_id = ?", TEST_WABA_ID),
    );
    await post([
      { id: "999", changes: messages("PNX", { messages: [TEXT] }) },
      { id: TEST_WABA_ID, changes: messages("PNID_OTHER", { messages: [TEXT] }) },
    ]);
    const reasons = lines("webhook_ignored").map(({ reason, wabaId, phoneNumberId, eventCount }) => ({ reason, wabaId, phoneNumberId, eventCount }));
    expect(reasons).toEqual([
      { reason: "unknown_waba", wabaId: "999", phoneNumberId: "PNX", eventCount: 1 },
      { reason: "phone_not_registered", wabaId: TEST_WABA_ID, phoneNumberId: "PNID_OTHER", eventCount: 1 },
    ]);
  });

  it("answers 503 when a batch's control-plane lookup fails, storing no batch, so Meta's retry lands once", async () => {
    const LOOKUP_FAILS = "777";
    await runInDurableObject(getControlPlaneStub(env), (i: EccosControlPlane) => {
      const proto = Object.getPrototypeOf(i) as EccosControlPlane;
      const getWabaById = proto.getWabaById;
      vi.spyOn(proto, "getWabaById").mockImplementation(function (this: EccosControlPlane, wabaId: string) {
        if (wabaId === LOOKUP_FAILS) throw new Error("control plane down");
        return getWabaById.call(this, wabaId);
      });
    });
    const entries = [
      { id: TEST_WABA_ID, changes: messages("PNID1", { messages: [TEXT] }) },
      { id: LOOKUP_FAILS, changes: messages("PNX", { messages: [{ ...TEXT, id: "wamid.X" }] }) },
    ];
    await post(entries, 503);
    expect(lines("webhook_lookup_failed")).toEqual([
      expect.objectContaining({ status: 503, wabaId: LOOKUP_FAILS, errorType: expect.any(String) }),
    ]);
    expect(lines("webhook_ignored")).toEqual([]);
    expect(lines("webhook_ingested")).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret text|34600000000/);
    const inbound = () => runInDurableObject(gatewayStub(), (i: EccosGateway) => i.getCounts().inbound);
    expect(await inbound()).toBe(0);

    vi.restoreAllMocks();
    log = vi.spyOn(console, "log").mockImplementation(() => {});
    await post(entries);
    expect(lines("webhook_ingested")).toEqual([expect.objectContaining({ wabaId: TEST_WABA_ID, received: 1 })]);
    expect(lines("webhook_ignored")).toEqual([expect.objectContaining({ reason: "unknown_waba", wabaId: LOOKUP_FAILS })]);
    expect(await inbound()).toBe(1);
  });

  it("logs a webhook that parses to no event as no_events, with its WABA ids", async () => {
    await post([{ id: TEST_WABA_ID, changes: [{ field: "phone_number_quality_update", value: { event: "FLAGGED" } }] }]);
    expect(lines("webhook_ignored")).toEqual([
      expect.objectContaining({ reason: "no_events", wabaIds: TEST_WABA_ID, shape: "phone_number_quality_update:event" }),
    ]);
  });

  it("logs every account_update with its event and log-safe details, acting on none of the informational ones", async () => {
    await post([
      {
        id: TEST_WABA_ID,
        changes: [
          {
            field: "account_update",
            value: {
              event: "PARTNER_ADDED",
              event_time: 1700000000,
              actor: { id: "123", name: "ANA LOPEZ" },
              details: { status: "FAILED", note: "phone 34600000000" },
            },
          },
        ],
      },
    ]);
    expect(lines("webhook_account_update")).toEqual([
      expect.objectContaining({
        wabaId: TEST_WABA_ID,
        metaEvent: "PARTNER_ADDED",
        details: "actor.id,actor.name,details.note,details.status=FAILED,event_time",
        at: 1700000000000,
        action: null,
        changed: false,
      }),
    ]);
    expect(lines("webhook_ignored")).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/ANA LOPEZ|34600000000/);
    const [waba] = (await new GatewayRPC(createExecutionContext(), env).listAccountResources(TEST_ACCOUNT_ID)).wabas;
    expect(waba?.status).toBe("active");
  });

  const uninstalled = (partnerAppId: string) => ({
    id: "2949482758682047",
    changes: [
      {
        field: "account_update",
        value: { event: "PARTNER_APP_UNINSTALLED", waba_info: { waba_id: TEST_WABA_ID, owner_business_id: "1", partner_app_id: partnerAppId } },
      },
    ],
  });

  it("marks the WABA named in waba_info disconnected when the event names this app, and keeps ingesting", async () => {
    await post([uninstalled(env.META_APP_ID)]);
    expect(lines("webhook_account_update")).toEqual([
      expect.objectContaining({ wabaId: TEST_WABA_ID, metaEvent: "PARTNER_APP_UNINSTALLED", action: "disconnect", changed: true }),
    ]);
    expect(lines("waba_disconnected")).toEqual([
      { event: "waba_disconnected", accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, reason: "app_uninstalled", source: "webhook" },
    ]);
    const [waba] = (await new GatewayRPC(createExecutionContext(), env).listAccountResources(TEST_ACCOUNT_ID)).wabas;
    expect(waba).toMatchObject({ status: "disconnected", disconnection: { reason: "app_uninstalled", at: expect.any(Number) } });

    // Meta may still deliver: a disconnected WABA ingests and forwards like an active one.
    await post([{ id: TEST_WABA_ID, changes: messages("PNID1", { messages: [TEXT] }) }]);
    expect(lines("webhook_held")).toEqual([]);
    expect(lines("webhook_ingested")).toHaveLength(1);
  });

  it("reads Graph instead of marking for a partner event about another app", async () => {
    const graph = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ id: TEST_WABA_ID }), { status: 200 }));
    await post([uninstalled("someone-else")]);
    expect(lines("webhook_account_update")).toEqual([expect.objectContaining({ action: "check", changed: false })]);
    await vi.waitFor(() => expect(String(graph.mock.calls[0]?.[0])).toContain(`/${TEST_WABA_ID}?fields=id`));
    const [waba] = (await new GatewayRPC(createExecutionContext(), env).listAccountResources(TEST_ACCOUNT_ID)).wabas;
    expect(waba?.status).toBe("active");
  });

  it("ignores an event older than the WABA's last provisioning, and reinstates only a ban", async () => {
    await runInDurableObject(getControlPlaneStub(env), (i: EccosControlPlane) => {
      i.sql.exec("UPDATE wabas SET provisioned_at = ? WHERE waba_id = ?", 1_800_000_000_000, TEST_WABA_ID);
    });
    const update = (value: Record<string, unknown>, time: number) =>
      post([{ id: TEST_WABA_ID, changes: [{ field: "account_update", value }] }].map((entry) => ({ ...entry, time })));
    await update({ event: "ACCOUNT_DELETED" }, 1_700_000_000);
    expect(lines("webhook_account_update").at(-1)).toMatchObject({ action: "disconnect", changed: false });

    await update({ event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "DISABLE" } }, 1_900_000_000);
    const status = async () => (await new GatewayRPC(createExecutionContext(), env).listAccountResources(TEST_ACCOUNT_ID)).wabas[0];
    expect(await status()).toMatchObject({ status: "disconnected", disconnection: { reason: "account_disabled", at: 1_900_000_000_000 } });

    await update({ event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "REINSTATE" } }, 1_900_000_100);
    expect(await status()).toMatchObject({ status: "active", disconnection: null });

    // A DISABLE older than that lift, delivered late, does not undo it.
    await update({ event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "DISABLE" } }, 1_900_000_050);
    expect(await status()).toMatchObject({ status: "active" });
  });

  it("logs a coexistence sync webhook it stored as sync_only, not no_events", async () => {
    await post([{ id: TEST_WABA_ID, changes: [{ field: "history", value: { messaging_product: "whatsapp", history: [] } }] }]);
    expect(lines("webhook_sync_captured")).toHaveLength(1);
    expect(lines("webhook_ignored")).toEqual([expect.objectContaining({ reason: "sync_only", wabaIds: TEST_WABA_ID })]);
  });

  it("logs dropped messages by field and type, and alerts once per window for an active WABA", async () => {
    const dropped = { id: "wamid.D", timestamp: "1700000000", type: "text", text: { body: "secret text" } };
    await post([{ id: TEST_WABA_ID, changes: messages("PNID1", { messages: [TEXT, dropped, { ...dropped, id: "wamid.D2", type: "reaction" }] }) }]);

    expect(lines("webhook_dropped")).toEqual([
      expect.objectContaining({ wabaId: TEST_WABA_ID, dropped: 2, missing: "from", types: "reaction+text", keys: "id+text+timestamp+type" }),
    ]);
    expect(lines("webhook_ingested")[0]).toMatchObject({ eventCount: 1 });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret text");
    // The alert ran off the response path; its window is now open, so the next drop is held.
    await vi.waitFor(() =>
      runInDurableObject(gatewayStub(), (i: EccosGateway) => {
        expect(i.sql.exec("SELECT value FROM ops_state WHERE key = 'drop_alert_at'").toArray()).toHaveLength(1);
      }),
    );
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      expect(i.recordOpsAlert("drop", Date.now(), 3)).toEqual({ send: false, count: 3 });
    });
  });

  it("does not alert for a WABA it does not serve", async () => {
    await post([{ id: "999", changes: messages("PNX", { messages: [{ id: "wamid.D", timestamp: "1700000000", type: "text" }] }) }]);
    expect(lines("webhook_dropped")[0]).toMatchObject({ wabaId: "999", missing: "from" });
    await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
      expect(i.sql.exec("SELECT value FROM ops_state WHERE key = 'drop_alert_at'").toArray()).toHaveLength(0);
    });
  });
});

describe("webhook body size", () => {
  const send = (bytes: number, headers: Record<string, string> = {}) => {
    const chunk = new Uint8Array(1024 * 1024).fill(32);
    let left = bytes;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (left <= 0) return controller.close();
        controller.enqueue(chunk.subarray(0, Math.min(left, chunk.byteLength)));
        left -= chunk.byteLength;
      },
    });
    return exports.default.fetch("http://example.com/webhooks/meta", { method: "POST", headers, body });
  };

  it("refuses a body over 20 MB before the signature check, without a declared length", async () => {
    expect((await send(SYNC_MAX_BYTES + 1)).status).toBe(413);
    expect(lines("webhook_too_large")).toHaveLength(1);
    expect(lines("webhook_signature_invalid")).toHaveLength(0);
  });

  it("reads a body of exactly 20 MB, so its signature decides", async () => {
    expect((await send(SYNC_MAX_BYTES)).status).toBe(401);
  });
});

describe("forward log lines", () => {
  it("logs a successful forward with its WABA, status and timings", async () => {
    await gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok", { status: 200 }));
    await gatewayStub().ingest([{ type: "reply", from: "34600000000", messageId: "wamid.F", text: "hello", at: 1, phoneNumberId: "PNID1" }]);
    await runAlarm();

    const [line] = lines("delivered");
    expect(line).toMatchObject({ area: "forward", wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", deliveryId: 1, attempt: 1, httpStatus: 200 });
    expect(line!.durationMs).toBeTypeOf("number");
    expect(line!.lagMs).toBeTypeOf("number");
  });
});

describe("RPC log lines", () => {
  it("names the account and WABA a console call acts on", async () => {
    await new GatewayRPC(createExecutionContext(), env).getConfig(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(lines("rpc_scope")).toEqual([expect.objectContaining({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID })]);
  });
});
