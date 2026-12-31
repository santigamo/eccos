import type { Client } from "@modelcontextprotocol/client";
import type { AccountResources } from "@eccos/gateway-contract";
import { beforeEach, describe, expect, it } from "vitest";
import type { AgentAction, MemberRole } from "@eccos/console-contract";
import { RELAY_ONLY_NOTE } from "../../src/tools/storage";
import {
  activeWaba,
  ALL_SCOPES,
  connect,
  ADMIN_CONNECTS_IN_CONSOLE,
  CONNECT_IN_CONSOLE,
  consoleStub,
  gatewayStub,
  grantToken,
  makeActor,
  OR_SEND_A_LINK,
  resetStubs,
} from "./helpers";

beforeEach(resetStubs);

const OPEN = {
  ok: true,
  billing: { billingStatus: "active", canAddNumber: true, numbers: 1, monthlyEuros: 15, hasCustomer: true, explicitStatus: false },
} as const;
const CLOSED = {
  ok: true,
  billing: { billingStatus: "setup", canAddNumber: false, numbers: 0, monthlyEuros: 0, hasCustomer: false, explicitStatus: false },
} as const;

const account = (accountId: string, resources: Partial<AccountResources> = {}): AccountResources => ({
  account: { accountId, name: "Acme", createdAt: 1, billingStatus: "open", canAddNumber: true },
  keys: [],
  wabas: [],
  phones: [],
  ...resources,
});

async function workspaceGet(client: Client) {
  const result = await client.callTool({ name: "workspace_get", arguments: {} });
  const [block] = result.content as { type: string; text: string }[];
  expect(JSON.parse(block?.text ?? "null")).toEqual(result.structuredContent);
  return result;
}

describe("workspace_get", () => {
  it("reports an empty workspace, naming the next tool only where this connection may call it", async () => {
    const actor = makeActor({ role: "admin", actions: ["view", "administer"] });
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", CLOSED);
    const client = await connect(await grantToken(actor, ["eccos:view", "eccos:administer", "offline_access"]));
    const result = await workspaceGet(client);
    await client.close();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      actingAs: { userId: actor.userId, role: "admin" },
      workspace: { organizationId: "org-a", name: "Shop" },
      scopes: ["eccos:view", "eccos:administer", "offline_access"],
      actions: ["view", "administer"],
      elevatedUntil: null,
      timeZone: null,
      storageMode: "full",
      setup: {
        complete: false,
        steps: [
          {
            id: "subscription",
            state: "todo",
            count: null,
            detail:
              "A subscription is required before a number can be connected. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them. Once they have, call billing_get to confirm.",
            nextTool: "billing_get",
            blockedBy: null,
          },
          {
            id: "number",
            state: "todo",
            count: 0,
            detail: "No WhatsApp number is connected. It waits on the subscription step.",
            nextTool: null,
            blockedBy: "subscription",
          },
          {
            id: "webhook",
            state: "todo",
            count: null,
            detail:
              "No webhook is set. A workspace owner or admin can set the account's webhook on the console's Webhooks screen now, before any number is connected.",
            nextTool: null,
            blockedBy: null,
          },
          {
            id: "api_key",
            state: "todo",
            count: 0,
            detail: "No active API key. Call api_key_create to issue one for the /v1 API.",
            nextTool: "api_key_create",
            blockedBy: null,
          },
          {
            id: "template",
            state: "todo",
            count: 0,
            detail: "No message template can be created until a WhatsApp Business account is connected. It waits on the number step.",
            nextTool: null,
            blockedBy: "number",
          },
        ],
      },
      detail:
        "Setup steps left: subscription, number, webhook, api_key, template. Next, the subscription step: A subscription is required before a number can be connected. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them. Once they have, call billing_get to confirm.",
      nextTool: "billing_get",
    });
  });

  it("says the workspace is relay-only, to a viewer too", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a"), storageMode: "relay" });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const { storageMode, detail } = (await workspaceGet(client)).structuredContent as { storageMode: string; detail: string };
    await client.close();

    expect(storageMode).toBe("relay");
    expect(detail).toMatch(/^Setup steps left: /);
    expect(detail.endsWith(` ${RELAY_ONLY_NOTE}`)).toBe(true);
  });

  it("still answers when the storage mode cannot be read, and does not guess it", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a"), storageMode: "relay" });
    await gatewayStub.fail("getStorageMode", "unavailable");
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const { storageMode, detail } = (await workspaceGet(client)).structuredContent as { storageMode: string | null; detail: string };
    await client.close();

    expect(storageMode).toBeNull();
    expect(detail).toMatch(/^Setup steps left: /);
  });

  it("names the person's time zone and writes its times in it", async () => {
    const until = Date.now() + 60 * 60 * 1000;
    const actor = makeActor({ elevatedUntil: until, timeZone: "America/Sao_Paulo" });
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", CLOSED);
    const client = await connect(await grantToken(actor));
    const result = await workspaceGet(client);
    await client.close();

    const { timeZone, elevatedUntil } = result.structuredContent as { timeZone: string; elevatedUntil: string };
    expect(timeZone).toBe("America/Sao_Paulo");
    expect(elevatedUntil).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-03:00$/);
    expect(Date.parse(elevatedUntil)).toBe(until);
  });

  it("reports a fully set-up workspace", async () => {
    // In the future, or the console reads the elevation as expired and reports null.
    const until = Date.now() + 60 * 60 * 1000;
    const actor = makeActor({ elevatedUntil: until });
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", {
        wabas: [activeWaba("waba-1", "acct-a", ["111", "222"])],
        keys: [
          { keyId: "k1", label: "ci", createdAt: 1, revokedAt: null },
          { keyId: "k0", label: "old", createdAt: 1, revokedAt: 2 },
        ],
      }),
      subscriber: { "waba-1": { url: "https://hooks.acme.example/wa", hasSecret: true, lastForward: null } },
      templates: {
        "waba-1": {
          ok: true,
          data: { data: [{ name: "hello", status: "APPROVED" }, { name: "promo", status: "PENDING" }] },
        },
      },
    });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(actor));
    const result = await workspaceGet(client);
    await client.close();

    expect(result.structuredContent).toMatchObject({ elevatedUntil: new Date(until).toISOString(), detail: "Setup is complete.", nextTool: null });
    expect((result.structuredContent as { setup: unknown }).setup).toEqual({
      complete: true,
      steps: [
        { id: "subscription", state: "done", count: null, detail: "A number can be added.", nextTool: null, blockedBy: null },
        { id: "number", state: "done", count: 2, detail: "2 numbers are connected and active.", nextTool: null, blockedBy: null },
        {
          id: "webhook",
          state: "done",
          count: null,
          detail: "Events from WABA waba-1 are forwarded to its subscriber URL.",
          nextTool: null,
          blockedBy: null,
        },
        { id: "api_key", state: "done", count: 1, detail: "1 active API key.", nextTool: null, blockedBy: null },
        { id: "template", state: "done", count: 1, detail: "1 approved template on WABA waba-1.", nextTool: null, blockedBy: null },
      ],
    });
  });

  it("marks billing not applicable when the deployment runs without it", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", { ok: false, code: "billing_disabled" });
    const client = await connect(await grantToken(makeActor()));
    const result = await workspaceGet(client);
    await client.close();

    expect((result.structuredContent as { setup: { steps: unknown[] } }).setup.steps[0]).toEqual({
      id: "subscription",
      state: "not_applicable",
      count: null,
      detail: "This deployment runs without billing, so no subscription is needed.",
      nextTool: null,
      blockedBy: null,
    });
    expect((result.structuredContent as { setup: { steps: { blockedBy: unknown }[] } }).setup.steps[1]?.blockedBy).toBeNull();
  });

  it("does not ask for billing without administer, says who can see it, and still reports the rest", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = await workspaceGet(client);
    await client.close();

    const steps = (result.structuredContent as { setup: { steps: { id: string; blockedBy: unknown }[] } }).setup.steps;
    expect(result.isError).toBeFalsy();
    expect(steps[0]).toEqual({
      id: "subscription",
      state: "unknown",
      count: null,
      detail:
        "Billing is not shown to this connection. This connection acts for a viewer, and administer needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
      nextTool: null,
      blockedBy: null,
    });
    expect(steps.map((step) => step.id)).toEqual(["subscription", "number", "webhook", "api_key", "template"]);
    expect(steps[1]?.blockedBy).toBeNull();
    expect(await consoleStub.billingCalls()).toEqual([]);
  });

  it("reads only view-level facts for a viewer: whether a forwarding target exists, never its config or the keys", async () => {
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", {
        wabas: [activeWaba("waba-1", "acct-a", ["111"])],
        keys: [{ keyId: "k1", label: "ci-secret-label", createdAt: 1, revokedAt: null }],
      }),
      subscriber: { "waba-1": { url: "https://hooks.acme.example/wa", hasSecret: true, lastForward: null } },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = await workspaceGet(client);
    await client.close();

    const methods = (await gatewayStub.calls()).map((call) => call.method);
    const steps = (result.structuredContent as { setup: { steps: { id: string; state: string }[] } }).setup.steps;
    expect(methods).toContain("hasSubscriber");
    expect(methods).not.toContain("getSubscriberConfig");
    expect(methods).not.toContain("listApiKeys");
    expect(steps.find((step) => step.id === "webhook")?.state).toBe("done");
    expect(steps.find((step) => step.id === "api_key")?.state).toBe("unknown");
    expect(JSON.stringify(result)).not.toMatch(/hooks\.acme|ci-secret-label|k1/);
  });

  it("explains the console's own billing refusal to a connection that holds administer", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", { ok: false, code: "forbidden" });
    const client = await connect(await grantToken(makeActor({ role: "admin" })));
    const result = await workspaceGet(client);
    await client.close();

    expect((result.structuredContent as { setup: { steps: unknown[] } }).setup.steps[0]).toEqual({
      id: "subscription",
      state: "unknown",
      count: null,
      detail: "Billing is visible only to owners and admins of this workspace. Ask one of them whether a subscription is active.",
      nextTool: null,
      blockedBy: null,
    });
  });

  it("names the next tool of every step that is not blocked, for an owner holding every scope", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor()));
    const result = (await workspaceGet(client)).structuredContent as { detail: string; setup: { steps: { nextTool: unknown }[] } };
    await client.close();

    expect(result.setup.steps.map((step) => step.nextTool)).toEqual([null, "numbers_list", null, "api_key_create", null]);
    // The first thing a new person needs is in the summary itself.
    expect(result.detail).toContain(`Next, the number step: No WhatsApp number is connected. ${CONNECT_IN_CONSOLE}${OR_SEND_A_LINK}`);
  });

  it("follows every active WABA, naming the ones without a webhook or an approved template", async () => {
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", { wabas: [activeWaba("waba-1", "acct-a", ["111"]), activeWaba("waba-2", "acct-a", ["222"])] }),
      subscriber: { "waba-1": { url: "https://hooks.acme.example/wa", hasSecret: true, lastForward: null } },
      templates: {
        "waba-1": { ok: true, data: { data: [{ name: "hello", status: "APPROVED" }] } },
        "waba-2": { ok: true, data: { data: [] } },
      },
    });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor()));
    const steps = ((await workspaceGet(client)).structuredContent as { setup: { steps: { id: string }[] } }).setup.steps;
    await client.close();

    expect(steps.find((step) => step.id === "webhook")).toMatchObject({
      state: "todo",
      detail:
        "No subscriber URL is set for WABA waba-2, so inbound events are held. A workspace owner or admin sets the URL that should receive them on the console's Webhooks screen.",
      nextTool: null,
    });
    expect(steps.find((step) => step.id === "template")).toMatchObject({
      state: "todo",
      count: 1,
      detail: "No approved message template on WABA waba-2. Call template_create; Meta reviews a template before it can be sent.",
    });
  });

  it("names no tool an operator cannot call, and says who can", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    const client = await connect(
      await grantToken(makeActor({ role: "operator", actions: ["view", "operate", "send"] }), ["eccos:view", "eccos:operate", "eccos:send"]),
    );
    const steps = ((await workspaceGet(client)).structuredContent as { setup: { steps: { id: string; nextTool: unknown; detail: string }[] } })
      .setup.steps;
    await client.close();

    expect(steps.map((step) => step.nextTool)).toEqual([null, "numbers_list", null, null, null]);
    expect(steps.find((step) => step.id === "number")?.detail).toBe(`No WhatsApp number is connected. ${ADMIN_CONNECTS_IN_CONSOLE}`);
    expect(steps.find((step) => step.id === "api_key")).toMatchObject({ state: "unknown", count: null });
    expect(steps.find((step) => step.id === "api_key")?.detail).toBe(
      "API keys are not shown to this connection. This connection acts for an operator, and administer needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
    );
  });

  it("follows a WABA that is connected and not active yet, and a template read that failed", async () => {
    const pending = { ...activeWaba("waba-1", "acct-a", []), status: "pending" as const, provisionedAt: null };
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", { wabas: [pending] }),
      templates: { "waba-1": { ok: false, error: { message: "Meta is down" } } },
    });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor()));
    const steps = ((await workspaceGet(client)).structuredContent as { setup: { steps: { id: string }[] } }).setup.steps;
    await client.close();

    expect((await gatewayStub.calls()).map((call) => call.method)).not.toContain("hasAccountWebhook");
    expect(steps.find((step) => step.id === "number")).toEqual({
      id: "number",
      state: "in_progress",
      count: 0,
      detail: "A WhatsApp Business account is connected but no number is active yet. Call numbers_list to see its provisioning status.",
      nextTool: "numbers_list",
      blockedBy: null,
    });
    expect(steps.find((step) => step.id === "webhook")).toEqual({
      id: "webhook",
      state: "todo",
      count: null,
      detail:
        "No subscriber URL is set for WABA waba-1, so inbound events are held. A workspace owner or admin sets the URL that should receive them on the console's Webhooks screen.",
      nextTool: null,
      blockedBy: null,
    });
    expect(steps.find((step) => step.id === "template")).toEqual({
      id: "template",
      state: "unknown",
      count: null,
      detail: "Templates of WABA waba-1 could not be read from Meta just now; call workspace_get again later.",
      nextTool: null,
      blockedBy: null,
    });
  });

  it("marks the webhook done before any number when the account's webhook is set, from a view-level read", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a"), accountWebhook: { url: "https://account.example.test/hook", hasSecret: true } });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const steps = ((await workspaceGet(client)).structuredContent as { setup: { steps: { id: string }[] } }).setup.steps;
    await client.close();

    expect(steps.find((step) => step.id === "webhook")).toEqual({
      id: "webhook",
      state: "done",
      count: null,
      detail: "The account's webhook is set, so every number connected later forwards its events there.",
      nextTool: null,
      blockedBy: null,
    });
    expect((await gatewayStub.calls()).map((call) => call.method)).toEqual(["listAccountResources", "getStorageMode", "hasAccountWebhook"]);
  });

  it("probes at most 10 active WABAs, says so, and says how to check the rest", async () => {
    const wabas = Array.from({ length: 12 }, (_, i) => activeWaba(`waba-${i + 1}`, "acct-a", [String(i + 1)]));
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", { wabas, keys: [{ keyId: "key_1", label: null, createdAt: 1, revokedAt: null }] }),
      templates: Object.fromEntries(wabas.map((waba) => [waba.wabaId, { ok: true, data: { data: [{ name: "hi", status: "APPROVED" }] } }])),
      subscriber: Object.fromEntries(wabas.map((waba) => [waba.wabaId, { url: "https://hooks.acme.example/wa", hasSecret: true, lastForward: null }])),
    });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor()));
    const result = (await workspaceGet(client)).structuredContent as {
      setup: { complete: boolean; steps: { id: string; detail: string; nextTool: string | null }[] };
      detail: string;
      nextTool: string | null;
    };
    await client.close();

    const calls = (await gatewayStub.calls()).map((call) => call.method);
    expect(calls.filter((method) => method === "listTemplates")).toHaveLength(10);
    expect(calls.filter((method) => method === "hasSubscriber")).toHaveLength(10);
    const note = " Only the first 10 of 12 active WABAs were checked.";
    const step = (id: string) => result.setup.steps.find((candidate) => candidate.id === id);
    expect(step("webhook")).toMatchObject({ state: "done", nextTool: "webhook_get" });
    expect(step("webhook")?.detail).toMatch(
      new RegExp(`${note} Call webhook_get with wabaId set to each WABA not checked to see its target\\. Call numbers_list for every WABA id\\.$`),
    );
    expect(step("template")).toMatchObject({ state: "done", count: 10, nextTool: "templates_list" });
    expect(step("template")?.detail).toContain(`${note} Call templates_list with wabaId set to each WABA not checked`);
    // Complete for what was checked, without claiming the two WABAs past the cap.
    expect(result.setup.complete).toBe(true);
    expect(result.detail).toBe("Setup is complete for the 10 active WABAs checked. 2 active WABAs were not checked: see the webhook and template steps.");
    expect(result.nextTool).toBe("webhook_get");
  });

  describe("past the cap", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => activeWaba(`waba-${i + 1}`, "acct-a", [String(i + 1)]));
    type Result = { setup: { steps: { id: string; detail: string; nextTool: string | null }[] }; nextTool: string | null };
    async function capped(actor: ReturnType<typeof makeActor>, scopes: string[], { target = true, approved = true, keys = true } = {}) {
      await gatewayStub.seed("acct-a", {
        resources: account("acct-a", { wabas: twelve, keys: keys ? [{ keyId: "key_1", label: null, createdAt: 1, revokedAt: null }] : [] }),
        templates: Object.fromEntries(twelve.map((waba, i) => [waba.wabaId, { ok: true, data: { data: approved || i > 0 ? [{ name: "hi", status: "APPROVED" }] : [] } }])),
        subscriber: Object.fromEntries(
          twelve.filter((_, i) => target || i > 0).map((waba) => [waba.wabaId, { url: "https://hooks.acme.example/wa", hasSecret: true, lastForward: null }]),
        ),
      });
      await consoleStub.setBilling("acct-a", OPEN);
      const client = await connect(await grantToken(actor, scopes));
      const result = (await workspaceGet(client)).structuredContent as Result;
      await client.close();
      return { result, step: (id: string) => result.setup.steps.find((candidate) => candidate.id === id) };
    }

    it("offers no tool on a webhook step left to the console, so an actionable step comes next", async () => {
      const { result, step } = await capped(makeActor(), ALL_SCOPES, { target: false, keys: false });
      expect(step("webhook")).toMatchObject({ state: "todo", nextTool: null });
      expect(step("webhook")?.detail).not.toMatch(/webhook_get|numbers_list/);
      expect(result.nextTool).toBe("api_key_create");
    });

    it("points a view-only connection at number_health_get for the webhooks not checked", async () => {
      const { step } = await capped(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]);
      expect(step("webhook")).toMatchObject({ state: "done", nextTool: "number_health_get" });
      expect(step("webhook")?.detail).toMatch(
        /Call number_health_get with wabaId set to each WABA not checked to see whose webhook receives its events \(target\)\. Call numbers_list for every WABA id\.$/,
      );
      expect(step("webhook")?.detail).not.toContain("webhook_get");
    });

    it("tells a connection without configure why it cannot create a missing template", async () => {
      const operator = makeActor({ role: "operator", actions: ["view", "operate", "send"] });
      const { step } = await capped(operator, ["eccos:view", "eccos:operate", "eccos:send"], { approved: false });
      expect(step("template")).toMatchObject({ state: "todo", nextTool: null });
      expect(step("template")?.detail).toBe(
        "No approved message template on WABA waba-1. Only the first 10 of 12 active WABAs were checked. This connection acts for an operator, and configure needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
      );
    });
  });

  it("names the WABA whose template read failed and still counts the others", async () => {
    await gatewayStub.seed("acct-a", {
      resources: account("acct-a", { wabas: [activeWaba("waba-1", "acct-a", ["111"]), activeWaba("waba-2", "acct-a", ["222"])] }),
      templates: {
        "waba-1": { ok: true, data: { data: [{ name: "hello", status: "APPROVED" }] } },
        "waba-2": { ok: false, error: { message: "Meta is down" } },
      },
    });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor()));
    const steps = ((await workspaceGet(client)).structuredContent as { setup: { steps: { id: string }[] } }).setup.steps;
    await client.close();

    expect(steps.find((step) => step.id === "template")).toEqual({
      id: "template",
      state: "unknown",
      count: 1,
      detail:
        "1 approved template on WABA waba-1. Templates of WABA waba-2 could not be read from Meta just now; call workspace_get again later.",
      nextTool: null,
      blockedBy: null,
    });
  });

  it("reaches only the actor's own account", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a", { wabas: [activeWaba("waba-a", "acct-a", ["1"])] }) });
    await gatewayStub.seed("acct-b", {
      resources: account("acct-b", {
        wabas: [activeWaba("waba-b", "acct-b", ["2"])],
        keys: [{ keyId: "kb", label: "b", createdAt: 1, revokedAt: null }],
      }),
    });
    await consoleStub.setBilling("acct-b", OPEN);
    const client = await connect(await grantToken(makeActor({ organizationId: "org-a", accountId: "acct-a" })));
    const result = await workspaceGet(client);
    await client.close();

    const calls = await gatewayStub.calls();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.accountId === "acct-a")).toBe(true);
    expect(JSON.stringify(result.structuredContent)).not.toMatch(/acct-b|waba-b|org-b/);
    expect(result.structuredContent).toMatchObject({ workspace: { organizationId: "org-a" } });
  });
});

/** What the console's actions resolve to: the role's actions (contract § 4) ∩ the granted scopes. */
const ROLE_ACTIONS: Record<MemberRole, AgentAction[]> = {
  owner: ["view", "operate", "send", "configure", "administer"],
  admin: ["view", "operate", "send", "configure", "administer"],
  operator: ["view", "operate", "send"],
  viewer: ["view"],
};

describe("workspace_get billing gate", () => {
  const WITHOUT_ADMINISTER = ALL_SCOPES.filter((scope) => scope !== "eccos:administer");

  it.each(
    (["owner", "admin", "operator", "viewer"] as const).flatMap((role) => [
      [role, true, role === "owner" || role === "admin"] as const,
      [role, false, false] as const,
    ]),
  )("%s, eccos:administer granted: %s → getBilling called: %s", async (role, administer, called) => {
    const scope = administer ? ALL_SCOPES : WITHOUT_ADMINISTER;
    const actions = ROLE_ACTIONS[role].filter((action) => scope.includes(`eccos:${action}`));
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor({ role, actions }), scope));
    const result = await workspaceGet(client);
    await client.close();

    const subscription = (result.structuredContent as { setup: { steps: { state: string }[] } }).setup.steps[0];
    expect((await consoleStub.billingCalls()).length).toBe(called ? 1 : 0);
    expect(subscription?.state).toBe(called ? "done" : "unknown");
  });

  it("never reads another account's billing, and without administer reads none", async () => {
    await gatewayStub.seed("acct-a", { resources: account("acct-a") });
    await gatewayStub.seed("acct-b", { resources: account("acct-b") });
    await consoleStub.setBilling("acct-a", CLOSED);
    await consoleStub.setBilling("acct-b", OPEN);
    const admin = makeActor({ role: "admin", organizationId: "org-a", accountId: "acct-a" });
    const operator = makeActor({ role: "operator", actions: ["view", "operate", "send"], organizationId: "org-b", accountId: "acct-b" });

    const adminClient = await connect(await grantToken(admin));
    const adminSteps = ((await workspaceGet(adminClient)).structuredContent as { setup: { steps: { state: string }[] } }).setup.steps;
    await adminClient.close();
    const operatorClient = await connect(await grantToken(operator, WITHOUT_ADMINISTER));
    const operatorResult = await workspaceGet(operatorClient);
    await operatorClient.close();

    expect((await consoleStub.billingCalls()).map((ref) => ref.accountId)).toEqual(["acct-a"]);
    expect(adminSteps[0]?.state).toBe("todo");
    expect((operatorResult.structuredContent as { setup: { steps: { state: string }[] } }).setup.steps[0]?.state).toBe("unknown");
    expect(JSON.stringify(operatorResult.structuredContent)).not.toMatch(/monthlyEuros|connectPolicy|A number can be added/);
  });
});
