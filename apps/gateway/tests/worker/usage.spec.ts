/**
 * Every send stores where it came from, and the operator's usage read counts a WABA's
 * last four weeks by week and source (`bun run ops:usage`).
 */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatewayRPC } from "../../src/rpc";
import type { EccosGateway } from "../../src/gateway";
import { bootstrapAccount, gatewayStub, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const TO = "34611112222";
const DAY = 24 * 60 * 60 * 1000;
let apiKey = "";

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await holdAlarms();
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async () =>
      new Response(JSON.stringify({ contacts: [{ wa_id: TO }], messages: [{ id: `wamid.${crypto.randomUUID()}` }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const text = (overrides: Record<string, unknown> = {}) =>
  ({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: TO, text: "hi", ...overrides }) as Parameters<GatewayRPC["sendText"]>[0];

const template = (overrides: Record<string, unknown> = {}) =>
  ({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: TO, templateName: "hello_world", languageCode: "en_US", ...overrides }) as Parameters<
    GatewayRPC["sendTemplateTest"]
  >[0];

function sources(): Promise<unknown[]> {
  return runInDurableObject(gatewayStub(), async (_: EccosGateway, state) =>
    state.storage.sql
      .exec("SELECT source FROM outbound_messages ORDER BY id")
      .toArray()
      .map((row) => row.source),
  );
}

describe("send source", () => {
  it("records the API, a console reply and a console test", async () => {
    const api = await exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ to: TO, type: "text", text: { body: "hi" } }),
    });
    expect(api.status).toBe(200);
    await rpc().sendText(text(), TEST_ACCOUNT_ID);
    await rpc().sendText(text({ source: "console_test" }), TEST_ACCOUNT_ID);
    expect(await sources()).toEqual(["api", "console_reply", "console_test"]);
  });

  it("records a reaction as a reply and a template test as a console test unless the MCP declares itself", async () => {
    await rpc().sendReaction({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: TO, messageId: "wamid.IN1", emoji: "👍" }, TEST_ACCOUNT_ID);
    await rpc().sendTemplateTest(template(), TEST_ACCOUNT_ID);
    await rpc().sendTemplateTest(template({ source: "mcp" }), TEST_ACCOUNT_ID);
    expect(await sources()).toEqual(["console_reply", "console_test", "mcp"]);
  });

  it("refuses a source the caller may not declare, without calling Meta", async () => {
    await expect(rpc().sendText(text({ source: "mcp" }), TEST_ACCOUNT_ID)).rejects.toThrow(/source must be "console_test"/);
    await expect(rpc().sendTemplateTest(template({ source: "console_test" }), TEST_ACCOUNT_ID)).rejects.toThrow(
      /source must be "mcp"/,
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe("usage review", () => {
  it("counts each week back from now by source, customer message, echo and forward", async () => {
    const now = Date.now();
    await runInDurableObject(gatewayStub(), async (i: EccosGateway, state) => {
      i.logOutbound("wamid.A1", TO, "{}", "sent", null, "api", "PNID1");
      i.logOutbound("wamid.A2", TO, "{}", "sent", null, "api", "PNID1");
      i.logOutbound("wamid.R1", TO, "{}", "sent", null, "console_reply", "PNID1");
      i.logOutbound(null, TO, "{}", "failed", "{}", "console_reply", "PNID1");
      i.logOutbound("wamid.OLD", TO, "{}", "sent", null, "broadcast", "PNID1");
      const sql = state.storage.sql;
      sql.exec("UPDATE outbound_messages SET created_at = ? WHERE transport_message_id = 'wamid.OLD'", now - 9 * DAY);
      sql.exec("INSERT INTO outbound_messages (recipient, request, status, created_at) VALUES (?, '{}', 'sent', ?)", TO, now - DAY);
      sql.exec("INSERT INTO outbound_messages (recipient, request, status, source, created_at) VALUES (?, '{}', 'sent', 'api', ?)", TO, now - 40 * DAY);
      const message = (id: string, direction: string, at: number) =>
        sql.exec(
          `INSERT INTO messages (id, wa_id, direction, origin, type, at, created_at) VALUES (?, ?, ?, 'live', 'text', ?, ?)`,
          id,
          TO,
          direction,
          at,
          at,
        );
      message("wamid.IN1", "in", now - DAY);
      message("wamid.IN2", "in", now - 15 * DAY);
      message("wamid.ECHO1", "echo", now - DAY);
      message("wamid.FUTURE", "echo", now + 9 * DAY);
      sql.exec("INSERT INTO deliveries (payload, status, next_attempt_at, created_at) VALUES ('{}', 'delivered', 0, ?)", now - DAY);
      sql.exec("INSERT INTO deliveries (payload, status, next_attempt_at, created_at) VALUES ('{}', 'failed', 0, ?)", now - 22 * DAY);
      sql.exec("INSERT INTO deliveries (payload, status, next_attempt_at, created_at) VALUES ('{}', 'pending', 0, ?)", now - DAY);
    });

    const [review] = await rpc().reviewUsage();
    expect(review).toMatchObject({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, organizationId: null, billingStatus: expect.any(String) });
    expect(review?.facts?.weeks).toEqual([
      {
        sent: { api: 2, console_reply: 1, unknown: 1 },
        failedSends: 1,
        customerMessages: 1,
        appEchoes: 2,
        deliveredForwards: 1,
        failedForwards: 0,
      },
      { sent: { broadcast: 1 }, failedSends: 0, customerMessages: 0, appEchoes: 0, deliveredForwards: 0, failedForwards: 0 },
      { sent: {}, failedSends: 0, customerMessages: 1, appEchoes: 0, deliveredForwards: 0, failedForwards: 0 },
      { sent: {}, failedSends: 0, customerMessages: 0, appEchoes: 0, deliveredForwards: 0, failedForwards: 1 },
    ]);
  });
});
