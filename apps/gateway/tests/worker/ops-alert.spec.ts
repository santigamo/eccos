/**
 * eccos-r8x0: a failed forward writes one structured log line per attempt. A
 * customer's failing endpoint is not a platform problem, so it raises no Telegram
 * alert; only the logs show it. The throttle serves the platform alerts only.
 * No alert names a customer: its reference leads to the log line that does.
 */
import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import accountAlerts from "../../../../packages/core/tests/fixtures/meta/account_alerts.json";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { type EccosGateway, OPS_ALERT_INTERVAL_MS } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { registerNewNumbers } from "../../src/phone-registration";
import { GatewayRPC } from "../../src/rpc";
import { tokenFingerprint } from "../../src/token-health";
import worker from "../../src/worker";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
});

describe("ops alert throttle", () => {
  it("sends the first alert, then counts quietly until the window has passed", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const t0 = 1_800_000_000_000;
      expect(i.recordOpsAlert("drop", t0)).toEqual({ send: true, count: 1 });
      expect(i.recordOpsAlert("drop", t0 + 1_000)).toEqual({ send: false, count: 1 });
      expect(i.recordOpsAlert("drop", t0 + 2_000)).toEqual({ send: false, count: 2 });
      // The next alert reports the two it held back plus its own.
      expect(i.recordOpsAlert("drop", t0 + OPS_ALERT_INTERVAL_MS)).toEqual({ send: true, count: 3 });
    });
  });

  it("keeps its bookkeeping out of the config the console reads", async () => {
    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      i.recordOpsAlert("drop", 1_800_000_000_000);
    });
    const config = await new GatewayRPC(createExecutionContext(), env).getConfig(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(Object.keys(config).some((key) => key.includes("alert") || key.includes("failures"))).toBe(false);
  });
});

describe("a delivery that exhausts its attempts", () => {
  it("logs every failed attempt and raises no ops alert", async () => {
    await new GatewayRPC(createExecutionContext(), env).setSubscriberConfig(
      { url: "https://subscriber.example/hook" },
      TEST_WABA_ID,
      TEST_ACCOUNT_ID,
    );
    await gatewayStub().ingest([
      { type: "reply", from: "34600000000", messageId: "wamid.OPS", text: "hello", at: 1_700_000_000_000 },
    ]);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("down", { status: 503 }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      // FORWARD_MAX_ATTEMPTS is 3 in the test bindings; make each retry due now.
      for (let attempt = 0; attempt < 3; attempt++) {
        i.sql.exec("UPDATE deliveries SET next_attempt_at = 0 WHERE status = 'pending'");
        await alarmOf(i);
      }
      expect(i.getDelivery(1)).toMatchObject({ status: "failed", last_error: "subscriber returned 503" });
      expect(i.sql.exec("SELECT key FROM ops_state WHERE key LIKE '%alert%'").toArray()).toEqual([]);
    });

    const lines = warn.mock.calls
      .map(([line]) => (typeof line === "string" && line.startsWith("{") ? JSON.parse(line) : null))
      .filter((line) => line?.area === "forward");
    expect(lines.map((line) => line.event)).toEqual(["attempt-failed", "attempt-failed", "delivery-failed"]);
    expect(lines[2]).toMatchObject({ deliveryId: 1, attempt: 3, error: "subscriber returned 503" });
    // The object knows which WABA it serves (its idFromName name), so the line is actionable.
    expect(lines[2].wabaId).toContain(TEST_WABA_ID);
    expect(lines[2]).toMatchObject({ httpStatus: 503, phoneNumberId: null });
    expect(lines[2].durationMs).toBeTypeOf("number");
    // Identifiers only: the forwarded text never reaches the log.
    expect(JSON.stringify(lines)).not.toContain("hello");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
  });
});

describe("what an ops alert says about the customer", () => {
  const ACCOUNT = "acct-ops-alert";
  const WABA = "102290129340398";
  const PHONE = "106540352242922";
  const UNKNOWN_PHONE = "206540352242922";
  const PORTFOLIO = "506914307656634";
  const DISPLAY = "+34600111222";
  const NAMES = ["Named Workspace", "Named Portfolio"];
  const SECRETS = { OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };

  let bodies: string[];
  let logged: string[];

  const controlPlane = () => getControlPlaneStub(env);
  const alerting = (instance: object) => {
    const own = instance as { env: object };
    own.env = { ...own.env, ...SECRETS };
  };
  const references = () =>
    logged
      .filter((line) => line.includes('"alert-reference"'))
      .map((line) => JSON.parse(line));

  beforeEach(async () => {
    await controlPlane().createAccount({ accountId: ACCOUNT, name: NAMES[0] });
    await bootstrapAccount(ACCOUNT, WABA, [{ phoneNumberId: PHONE, displayPhoneNumber: DISPLAY }]);
    await controlPlane().recordWabaOwner(ACCOUNT, WABA, { id: PORTFOLIO, name: NAMES[1]! });
    await holdAlarms(getGatewayStubForWaba(env, WABA));
    await runInDurableObject(controlPlane(), alerting);
    await runInDurableObject(getGatewayStubForWaba(env, WABA), alerting);
    bodies = [];
    logged = [];
    for (const method of ["log", "warn"] as const) {
      vi.spyOn(console, method).mockImplementation((line) => void logged.push(String(line)));
    }
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input).includes("api.telegram.org")) {
        bodies.push(String(init?.body));
        return Response.json({ ok: true, result: { message_thread_id: 7 } });
      }
      return Response.json({ data: [{ id: PHONE, display_phone_number: DISPLAY }] });
    });
  });

  async function webhook(payload: unknown): Promise<void> {
    const body = JSON.stringify(payload);
    const request = new Request("https://gateway.example/webhooks/meta", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
      body,
    });
    const ctx = createExecutionContext();
    expect((await worker.fetch!(request as Parameters<NonNullable<typeof worker.fetch>>[0], { ...env, ...SECRETS }, ctx)).status).toBe(200);
    await waitOnExecutionContext(ctx);
  }

  const messageTo = (phoneNumberId: string, message: Record<string, unknown>) => ({
    object: "whatsapp_business_account",
    entry: [
      {
        id: WABA,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: phoneNumberId, display_phone_number: DISPLAY },
              messages: [{ id: "wamid.OPS", timestamp: "1700000000", type: "text", text: { body: "hello" }, ...message }],
            },
          },
        ],
      },
    ],
  });

  it.each<{ alert: string; fire: () => Promise<unknown>; says: string; ids: Record<string, string> }>([
    {
      alert: "a rejected token",
      fire: async () => controlPlane().reportRejectedToken(WABA, await tokenFingerprint("tenant-token")),
      says: "Meta rejected a WABA token",
      ids: { accountId: ACCOUNT, wabaId: WABA },
    },
    {
      alert: "a bulk pause",
      fire: async () => controlPlane().recordWabaQuality(ACCOUNT, WABA, [{ phoneNumberId: PHONE, rating: "RED", limit: null }]),
      says: "bulk sends paused (quality_red, by meta_check)",
      ids: { accountId: ACCOUNT, wabaId: WABA },
    },
    {
      alert: "a lifted bulk pause",
      fire: async () => {
        await runInDurableObject(controlPlane(), (i) => {
          i.sql.exec("UPDATE wabas SET bulk_pause_reason = 'meta_368', bulk_pause_at = 1 WHERE waba_id = ?", WABA);
        });
        await controlPlane().liftBulkPause(WABA);
      },
      says: "bulk sends lifted (meta_368, by operator)",
      ids: { accountId: ACCOUNT, wabaId: WABA },
    },
    {
      alert: "a Meta account alert",
      fire: () => webhook(accountAlerts.payload),
      says: "Meta account alert WARNING",
      ids: { wabaId: WABA, entityId: PORTFOLIO },
    },
    {
      alert: "a number that could not be adopted",
      fire: () => webhook(messageTo(UNKNOWN_PHONE, { from: "34600000000" })),
      says: "a number Eccos could not adopt: not_listed",
      ids: { accountId: ACCOUNT, wabaId: WABA, phoneNumberId: UNKNOWN_PHONE },
    },
    {
      alert: "a new number that could not be registered",
      fire: async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        const stubbed = vi.mocked(fetch).getMockImplementation()!;
        vi.mocked(fetch).mockImplementation(async (input, init) => {
          if (String(input).endsWith("/register")) return Response.json({ error: { code: 200 } }, { status: 403 });
          if (!String(input).includes("/phone_numbers")) return stubbed(input, init);
          return Response.json({ data: [{ id: PHONE, status: "PENDING", platform_type: "NOT_APPLICABLE", is_on_biz_app: false }] });
        });
        await registerNewNumbers({ ...env, ...SECRETS }, (await controlPlane().getWabaRecord(ACCOUNT, WABA))!);
      },
      says: "registering its new number with the Cloud API failed (Meta #200)",
      ids: { accountId: ACCOUNT, wabaId: WABA },
    },
    {
      alert: "dropped messages",
      fire: () => webhook(messageTo(PHONE, {})),
      says: "Latest: text without from",
      ids: { wabaId: WABA },
    },
  ])("$alert: no id, number or name in Telegram, and a reference to the log line with the ids", async ({ fire, says, ids }) => {
    await fire();

    expect(bodies).toHaveLength(1);
    for (const secret of [ACCOUNT, WABA, PHONE, UNKNOWN_PHONE, PORTFOLIO, DISPLAY.slice(1), "34600000000", ...NAMES]) {
      expect(bodies[0]).not.toContain(secret);
    }
    const { text } = JSON.parse(bodies[0]!);
    expect(text).toContain(says);
    expect(references()).toEqual([
      { level: "info", area: "ops-alert", event: "alert-reference", ref: expect.stringMatching(/^[0-9a-f]{8}$/), ...ids },
    ]);
    expect(text.endsWith(`\nRef ${references()[0].ref}`)).toBe(true);
  });
});
