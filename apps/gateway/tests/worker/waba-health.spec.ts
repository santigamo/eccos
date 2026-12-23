import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { provisioningErrorMessage, type ProvisioningFailure } from "../../src/control-plane";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { wabaReason } from "../../src/waba-reason";
import { bootstrapAccount, gatewayStub, holdAlarms, setSendState, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

let apiKey = "";
let otherKey = "";
let fetchSpy: ReturnType<typeof vi.spyOn>;

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);

beforeEach(async () => {
  await holdAlarms();
  apiKey = (await bootstrapAccount()).apiKey;
  otherKey = (await bootstrapAccount("other-account", "WABA_FOREIGN", [{ phoneNumberId: "PN_FOREIGN" }])).apiKey;
  fetchSpy = vi.spyOn(globalThis, "fetch");
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

async function health(wabaId = TEST_WABA_ID, key = apiKey) {
  fetchSpy.mockClear();
  const res = await exports.default.fetch(`http://example.com/v1/wabas/${wabaId}/health`, {
    headers: { authorization: `Bearer ${key}` },
  });
  expect(fetchSpy).not.toHaveBeenCalled();
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function ingest(id: string): Promise<void> {
  await gatewayStub().ingest([
    { type: "message", from: "34600000009", messageId: `wamid.${id}`, at: Date.now(), phoneNumberId: "PNID1", messageType: "text", text: "hola" },
  ]);
}

const setStatus = (status: string) =>
  runInDurableObject(getControlPlaneStub(env), (cp) => {
    cp.sql.exec("UPDATE wabas SET status = ? WHERE waba_id = ?", status, TEST_WABA_ID);
  });

describe("GET /v1/wabas/{wabaId}/health", () => {
  it("answers only for the key's own WABA, without calling anything outside", async () => {
    expect((await health("WABA_FOREIGN")).status).toBe(404);
    expect((await health("WABA_UNKNOWN")).status).toBe(404);
    expect((await health("bad%20id")).status).toBe(404);
    expect((await health("WABA_FOREIGN", otherKey)).status).toBe(200);
    expect((await exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/health`)).status).toBe(401);
  });

  it("is never healthy without a target, and names where the target comes from", async () => {
    expect(await health()).toEqual({
      status: 200,
      body: {
        ok: true,
        wabaId: TEST_WABA_ID,
        health: "degraded",
        reason: "no_target",
        status: "active",
        target: null,
        lastForward: null,
        held: 0,
        sendState: "verified",
        blockCode: null,
        bulkPause: null,
        quality: null,
      },
    });

    await rpc().setAccountWebhook({ url: "https://account.example/hook", secret: "account-secret" }, TEST_ACCOUNT_ID);
    expect((await health()).body).toMatchObject({ health: "healthy", reason: null, target: "account" });

    await rpc().setSubscriberConfig({ url: "https://local.example/hook" }, TEST_WABA_ID, TEST_ACCOUNT_ID);
    const body = (await health()).body;
    expect(body).toMatchObject({ health: "healthy", target: "waba" });
    expect(JSON.stringify(body)).not.toMatch(/example\/hook|account-secret/);
  });

  it("puts the connection first: a disconnected or failed WABA is unhealthy, a pending one is setting up", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    await setStatus("disconnected");
    expect((await health()).body).toMatchObject({ health: "unhealthy", reason: "not_connected", status: "disconnected" });
    await setStatus("failed");
    expect((await health()).body).toMatchObject({ health: "unhealthy", reason: "not_connected", status: "failed" });
    await setStatus("pending");
    expect((await health()).body).toMatchObject({ health: "degraded", reason: "setting_up", status: "pending" });
  });

  it("reports the newest forward as a short code, the held events and the send state", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    await ingest("FAILED");
    const finishedAt = Date.now();
    await data((i) => {
      i.sql.exec(
        "UPDATE deliveries SET status = 'failed', attempts = 5, last_error = 'subscriber returned 503', finished_at = ?",
        finishedAt,
      );
    });
    expect((await health()).body).toMatchObject({
      health: "unhealthy",
      reason: "batch_failed",
      lastForward: { status: "failed", ok: false, finishedAt, httpStatus: 503, error: "http_error" },
    });

    await data((i) => {
      i.sql.exec("UPDATE deliveries SET last_error = 'The operation was aborted due to timeout'");
    });
    expect((await health()).body).toMatchObject({ lastForward: { httpStatus: null, error: "timeout" } });

    await ingest("HELD_1");
    await ingest("HELD_2");
    await data((i) => {
      i.sql.exec("UPDATE deliveries SET status = 'held', finished_at = NULL WHERE status = 'pending'");
    });
    await setSendState("blocked", "131042");
    expect((await health()).body).toMatchObject({
      held: 2,
      lastForward: { status: "held", ok: false, finishedAt: null, httpStatus: null, error: null },
      sendState: "blocked",
      blockCode: "131042",
    });
  });

  it("exposes phone status, platformType and isOnBizApp in quality once read", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    await runInDurableObject(getControlPlaneStub(env), (cp) =>
      cp.recordWabaQuality(TEST_ACCOUNT_ID, TEST_WABA_ID, [
        { phoneNumberId: "PNID1", rating: "GREEN", limit: "TIER_250", status: "DISCONNECTED", platformType: "ON_PREMISE", isOnBizApp: true },
      ]),
    );
    expect((await health()).body).toMatchObject({
      quality: [
        { phoneNumberId: "PNID1", rating: "GREEN", limit: "TIER_250", status: "DISCONNECTED", platformType: "ON_PREMISE", isOnBizApp: true },
      ],
    });
  });
});

describe("GatewayRPC.getWabaHealth", () => {
  it("answers what GET /health answers, for the owning account only", async () => {
    const { body } = await health();
    const { ok: _ok, ...report } = body;
    expect(await rpc().getWabaHealth(TEST_WABA_ID, TEST_ACCOUNT_ID)).toEqual(report);
    expect(await rpc().getWabaHealth("WABA_FOREIGN", TEST_ACCOUNT_ID)).toBeNull();
  });
});

describe("GET /v1/wabas/{wabaId}/health, held or not yet yours", () => {
  it("is unhealthy while the account's forwarding is held, with nothing failed yet", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" });

    expect((await health()).body).toMatchObject({ health: "unhealthy", reason: "forwarding_held", target: "account" });
  });

  it("is unhealthy while the WABA is suspended, listed so only then, and the connection still comes first", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    const listed = async () => {
      const res = await exports.default.fetch("http://example.com/v1/wabas", { headers: { authorization: `Bearer ${apiKey}` } });
      return ((await res.json()) as { wabas: Record<string, unknown>[] }).wabas[0]!;
    };
    expect(await listed()).not.toHaveProperty("suspended");

    await rpc().setWabaSuspension(TEST_WABA_ID, "policy_violation");
    expect((await health()).body).toMatchObject({ health: "unhealthy", reason: "waba_suspended", status: "active", held: 0 });
    expect(await listed()).toMatchObject({ status: "active", suspended: true });
    expect((await health("WABA_FOREIGN", otherKey)).body).toMatchObject({ reason: "no_target" });

    // Over a billing hold, which keeps its own reason once the suspension is lifted.
    await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" });
    expect((await health()).body).toMatchObject({ reason: "waba_suspended" });
    await setStatus("disconnected");
    expect((await health()).body).toMatchObject({ reason: "not_connected" });
    await setStatus("active");
    await rpc().setWabaSuspension(TEST_WABA_ID, null);
    expect((await health()).body).toMatchObject({ reason: "forwarding_held" });
    expect(await listed()).not.toHaveProperty("suspended");
  });

  it("shows nothing of the data a previous owner left in the object", async () => {
    await rpc().setAccountWebhook({ url: "https://account.example/hook" }, TEST_ACCOUNT_ID);
    await ingest("PREVIOUS_OWNER");
    await data((i) => {
      i.sql.exec("UPDATE deliveries SET status = 'held'");
      i.sql.exec("INSERT OR REPLACE INTO ops_state (key, value) VALUES ('owner_account', 'previous-owner')");
    });

    expect((await health()).body).toMatchObject({ health: "degraded", reason: "setting_up", held: 0, lastForward: null });
  });
});

describe("GET /v1/wabas reason", () => {
  it("maps every provisioning sentence to a stable code and keeps Meta's disconnect cause", () => {
    const cases: [ProvisioningFailure, string][] = [
      [{ kind: "awaiting_phone_number", retryable: true }, "awaiting_phone_number"],
      [{ kind: "meta", status: 500, retryable: true }, "meta_subscription_failed"],
      [{ kind: "meta", retryable: true }, "meta_subscription_failed"],
      [{ kind: "coexistence", retryable: true }, "coexistence_failed"],
      [{ kind: "coexistence_expired", retryable: false }, "coexistence_expired"],
      [{ kind: "coexistence_unconfirmed", retryable: false }, "coexistence_unconfirmed"],
      [{ kind: "gateway", retryable: true }, "setup_failed"],
      [{ kind: "configuration", retryable: false }, "setup_failed"],
      [{ kind: "unknown", retryable: false }, "setup_failed"],
    ];
    for (const [failure, code] of cases) {
      expect(wabaReason({ disconnection: null, provisioningError: provisioningErrorMessage(failure) })).toBe(code);
    }
    expect(wabaReason({ disconnection: null, provisioningError: "meta access token is not encrypted; reconnect the number" })).toBe(
      "reconnect_required",
    );
    expect(wabaReason({ disconnection: { reason: "partner_removed", at: 1 }, provisioningError: "anything" })).toBe("partner_removed");
    expect(wabaReason({ disconnection: null, provisioningError: null })).toBeNull();
  });
});
