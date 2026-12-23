import type { Actor } from "@eccos/console-contract";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { beforeEach, describe, expect, it } from "vitest";
import { TOOLS } from "../../src/tools";
import type { AccountFixture } from "../stubs/gateway";
import { ALL_SCOPES, accountResources, activeWaba, connect, consoleStub, gatewayStub, grantToken, makeActor, resetStubs, wabaIn } from "./helpers";
import { T0, relayTrafficFixture, trafficFixture } from "./traffic";

beforeEach(resetStubs);

const CLOSED = {
  ok: true,
  billing: { billingStatus: "setup", canAddNumber: false, numbers: 0, monthlyEuros: 0, hasCustomer: false, explicitStatus: false },
} as const;

const ORDER_UPDATE = {
  id: "900100",
  name: "order_update",
  language: "en_US",
  status: "APPROVED",
  category: "UTILITY",
  components: [{ type: "BODY", text: "Hi {{1}}, order {{2}}." }],
};
/** Rejected, so template_edit's success path runs. */
const ORDER_FIX = { ...ORDER_UPDATE, id: "900101", name: "order_fix", status: "REJECTED" };

const { inbound, outbound, deliveries } = trafficFixture("acct-a", "w-live");

const disconnected = (wabaId: string, reason: "partner_removed" | "account_disabled"): AccountWabaResource => ({
  ...wabaIn("disconnected", wabaId, "acct-a", ["9"]),
  disconnection: { reason, at: 1 },
});

/** Every state a result can describe, and refusals that point elsewhere. */
const FIXTURES: Record<string, AccountFixture> = {
  empty: { resources: accountResources("acct-a") },
  busy: {
    resources: accountResources("acct-a", [
      wabaIn("pending", "w-pending", "acct-a", ["1"]),
      wabaIn("failed", "w-failed", "acct-a", ["2"]),
      wabaIn("active", "w-nophone", "acct-a"),
      activeWaba("w-live", "acct-a", ["4"]),
      disconnected("w-gone", "partner_removed"),
      disconnected("w-banned", "account_disabled"),
    ]),
    templates: { "w-live": { ok: true, data: { data: [ORDER_UPDATE, ORDER_FIX] } } },
    connectLink: { state: "connected", expiresAt: Date.UTC(2027, 0, 1), connectedPhone: "+34 600", creatorUserId: "someone" },
    connectSession: { ok: false, code: "platform_not_enabled" },
    inbound,
    outbound,
    deliveries,
    replayHeld: { ok: false, code: "subscription_required" },
    results: {
      createTemplate: { ok: false, code: "name_taken", detail: null },
      editTemplate: { ok: false, code: "not_found", detail: null },
      deleteTemplate: { ok: false, code: "graph", detail: null },
      sendTemplateTest: { ok: false, code: "subscription_required", detail: null },
    },
  },
  relay: relayTrafficFixture("acct-a", "w-live"),
  // Every write succeeds, so their success-path details are said too.
  succeeding: {
    resources: accountResources("acct-a", [activeWaba("w-live", "acct-a", ["4"])]),
    templates: { "w-live": { ok: true, data: { data: [ORDER_UPDATE, ORDER_FIX] } } },
  },
};

const SEND = { to: "34600000011", name: "order_update", language: "en_US", bodyParams: ["a", "b"] };
const CONTENT = { name: "order_update", language: "en_US", category: "UTILITY", bodyText: "Hi {{1}}.", bodyExamples: ["Ana"] };

/** The arguments each tool is called with, besides one call per WABA id. */
const ARGS: Record<string, Record<string, unknown>[]> = {
  templates_list: [{ name: "order" }],
  template_create: [CONTENT],
  template_edit: [{ ...CONTENT, name: "order_fix", templateId: "900101" }],
  template_delete: [{ templateId: "900100", name: "order_update" }],
  template_send_test: [SEND, { ...SEND, name: "missing" }],
  number_reference_set: [{ reference: "r-1" }],
  connect_session_create: [{ reference: "r-1", returnUrl: "https://platform.example/back" }],
  connect_link_create: [{}, { replace: true }],
  api_key_revoke: [{ keyId: "key_missing" }],
  messages_list: [{ direction: "inbound" }, { direction: "outbound" }, { direction: "outbound", messageId: "wamid.OUT1" }],
  delivery_get: [{ deliveryId: 11 }, { deliveryId: 13 }, { deliveryId: 14 }, { deliveryId: 99 }],
  delivery_retry: [{ deliveryId: 11 }, { deliveryId: 13 }, { deliveryId: 99 }],
  deliveries_retry_failed: [{ from: new Date(T0).toISOString(), to: new Date(T0 + 3_600_000).toISOString() }],
};

const CONNECTIONS: [string, Partial<Actor>, string[]][] = [
  ["a viewer", { role: "viewer", actions: ["view"] }, ALL_SCOPES],
  ["an operator", { role: "operator", actions: ["view", "operate", "send"] }, ALL_SCOPES],
  ["an admin granted view and configure", { role: "admin", actions: ["view", "configure"] }, ["eccos:view", "eccos:configure"]],
  ["an owner granted view and send", { role: "owner", actions: ["view", "send"] }, ["eccos:view", "eccos:send"]],
  ["an owner granted administer only", { role: "owner", actions: ["administer"] }, ["eccos:administer"]],
];

const NAMES = TOOLS.map((tool) => tool.name);
const CALLS_PER_ACTOR = 20;

describe("tool names in results", () => {
  it.each(CONNECTIONS)("never names a tool %s cannot call", async (_label, overrides, scope) => {
    for (const [state, fixture] of Object.entries(FIXTURES)) {
      await resetStubs();
      await gatewayStub.seed("acct-a", fixture);
      await consoleStub.setBilling("acct-a", CLOSED);
      // A new actor every CALLS_PER_ACTOR calls, so they stay under the per-agent rate limit.
      const as = async () => connect(await grantToken(makeActor({ ...overrides, elevatedUntil: Date.now() + 600_000 }), scope));
      const lister = await as();
      const callable = new Set((await lister.listTools()).tools.map((tool) => tool.name));
      await lister.close();
      const wabaIds = fixture.resources.wabas.map((waba) => ({ wabaId: waba.wabaId }));
      const texts: string[] = [];
      for (const name of callable) {
        const variants = [{}, ...(ARGS[name] ?? [])].flatMap((args) => [args, ...wabaIds.map((waba) => ({ ...args, ...waba }))]);
        for (let start = 0; start < variants.length; start += CALLS_PER_ACTOR) {
          const client = await as();
          for (const args of variants.slice(start, start + CALLS_PER_ACTOR)) {
            const result = await client.callTool({ name, arguments: args });
            texts.push(...(result.content as { text?: string }[]).map((block) => block.text ?? ""));
          }
          await client.close();
        }
      }

      const named = NAMES.filter((name) => !callable.has(name)).filter((name) => texts.some((text) => new RegExp(`\\b${name}\\b`).test(text)));
      expect({ state, named }).toEqual({ state, named: [] });
    }
  });
});
