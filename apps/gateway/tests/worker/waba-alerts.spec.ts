import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import alerts from "../../../../packages/core/tests/fixtures/meta/account_alerts.json";
import rejected from "../../../../packages/core/tests/fixtures/meta/template_status-rejected.json";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { GatewayRPC } from "../../src/rpc";
import worker from "../../src/worker";
import { alarmOf, bootstrapAccount, holdAlarms, setNotices, TEST_ACCOUNT_ID } from "./helpers";

/**
 * Meta's WABA-level fields beside `messages`: `message_template_status_update` reaches the
 * account's webhook as a `template_status` notice; `account_alerts` is logged with ids and enums,
 * and alerts the operator on the severities that may need action.
 */

const WABA = "102290129340398";
const HOOK = "https://account.example/hook";

let forwarded: string[];

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, WABA), fn);

async function signed(payload: unknown): Promise<Request> {
  const body = JSON.stringify(payload);
  return new Request("https://gateway.example/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
}

beforeEach(async () => {
  await bootstrapAccount(TEST_ACCOUNT_ID, WABA, [{ phoneNumberId: "PN_ALERTS" }]);
  await holdAlarms(getGatewayStubForWaba(env, WABA));
  await new GatewayRPC(createExecutionContext(), env).setAccountWebhook({ url: HOOK }, TEST_ACCOUNT_ID);
  forwarded = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === HOOK) forwarded.push(String(init?.body));
    if (url.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_thread_id: 7 } });
    return new Response("ok");
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("message_template_status_update", () => {
  it.each([
    ["an account with notices on", true],
    ["a platform with them off", false],
  ])("reaches the webhook of %s as a template_status notice that never activates the account", async (_name, notices) => {
    await setNotices(notices);
    await new GatewayRPC(createExecutionContext(), env).setPlatformEnabled(TEST_ACCOUNT_ID, !notices);
    const res = await exports.default.fetch(await signed(rejected.payload));
    expect(res.status).toBe(200);

    await data((i) => alarmOf(i));

    expect(forwarded.map((body) => JSON.parse(body))).toEqual([
      {
        wabaId: WABA,
        events: [
          {
            type: "template_status",
            at: 1751247548000,
            templateId: "1689556908129835",
            name: "abandoned_cart",
            language: "en",
            status: "REJECTED",
            reason: "INVALID_FORMAT",
          },
        ],
      },
    ]);
    expect(await data((i) => i.sql.exec("SELECT value FROM config WHERE key = '__activation__'").toArray())).toEqual([]);
    expect(await data((i) => i.getCounts().inbound)).toBe(0);
  });

  it("for an account with notices off queues nothing, and the log says so", async () => {
    await setNotices(false);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    expect((await exports.default.fetch(await signed(rejected.payload))).status).toBe(200);
    await data((i) => alarmOf(i));

    expect(forwarded).toEqual([]);
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM waba_notice_handoffs").one().n)).toBe(0);
    const logged = log.mock.calls.map(([line]) => String(line)).find((line) => line.includes('"webhook_template_status"'));
    expect(JSON.parse(logged ?? "{}")).toMatchObject({ wabaId: WABA, status: 200, queued: false });
  });

  it("for a WABA no account holds queues nothing and still answers 200", async () => {
    const payload = structuredClone(rejected.payload);
    payload.entry[0]!.id = "999999999";
    expect((await exports.default.fetch(await signed(payload))).status).toBe(200);
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM waba_notice_handoffs").one().n)).toBe(0);
  });
});

describe("account_alerts", () => {
  const alerting = { ...env, OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };
  const telegram = () =>
    vi
      .mocked(globalThis.fetch)
      .mock.calls.filter(([input]) => String(input).includes("api.telegram.org"))
      .map(([, init]) => String(JSON.parse(String(init?.body)).text));

  async function post(severity: string) {
    const payload = structuredClone(alerts.payload);
    payload.entry[0]!.changes[0]!.value.alert_info.alert_severity = severity;
    const ctx = createExecutionContext();
    const res = await worker.fetch!(await signed(payload), alerting, ctx);
    await waitOnExecutionContext(ctx);
    return res;
  }

  it("is logged with ids and enums only, and alerts the operator on a WARNING", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    expect((await post("WARNING")).status).toBe(200);

    const lines = log.mock.calls.map(([line]) => String(line));
    const logged = lines.map((line) => JSON.parse(line)).find((line) => line.event === "webhook_account_alert");
    expect(logged).toMatchObject({
      wabaId: WABA,
      entityType: "BUSINESS",
      entityId: "506914307656634",
      severity: "WARNING",
      alertStatus: "ACTIVE",
      alertType: "INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED",
    });
    expect(telegram()).toEqual([
      expect.stringMatching(
        /^Eccos: Meta account alert WARNING INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED \(ACTIVE\) on BUSINESS\nRef [0-9a-f]{8}$/,
      ),
    ]);
    expect([...lines, ...telegram()].join("\n")).not.toMatch(/BUSINESS_PORTFOLIO_NAME|Limits cannot/);
  });

  it("stays quiet on an informational one", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    expect((await post("INFORMATIONAL")).status).toBe(200);
    expect(telegram()).toEqual([]);
  });
});
