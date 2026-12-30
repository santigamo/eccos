import type { AccountWabaResource } from "@eccos/gateway-contract";
import type { Client } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  METADATA_URL,
  accountResources,
  activeWaba,
  call,
  connect,
  consoleStub,
  errorOf,
  gatewayStub,
  grantToken,
  listedTools,
  makeActor,
  postMcp,
  resetStubs,
  toolsCall,
  wabaIn,
} from "./helpers";

let logLines: string[] = [];

beforeEach(async () => {
  await resetStubs();
  logLines = [];
  for (const level of ["info", "log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logLines.push(args.map(String).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const elevated = (overrides = {}) => makeActor({ elevatedUntil: Date.now() + 3_600_000, ...overrides });
const operator = () => makeActor({ role: "operator", actions: ["view", "operate"] });

async function seedA(...wabas: AccountWabaResource[]) {
  await gatewayStub.seed("acct-a", {
    resources: accountResources("acct-a", wabas.length > 0 ? wabas : [activeWaba("waba-1", "acct-a", ["111"])]),
    subscriber: {
      "waba-1": {
        url: "https://old.example.test/hook",
        hasSecret: true,
        lastForward: { status: "failed", attempts: 3, createdAt: Date.UTC(2026, 10, 20), finishedAt: Date.UTC(2026, 10, 20, 0, 5), lastError: "HTTP 500" },
      },
    },
  });
}

async function seedB() {
  await gatewayStub.seed("acct-b", { resources: accountResources("acct-b", [activeWaba("waba-b", "acct-b", ["900"])]) });
}

const writes = async (method: string) => (await gatewayStub.calls()).filter((entry) => entry.method === method);
const audits = () =>
  logLines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((line) => line.area === "audit");

async function structuredOf(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await call(client, name, args);
  expect(result.isError).toBeFalsy();
  return result.structuredContent as Record<string, unknown>;
}

describe("webhook_get", () => {
  it("returns the target, whether a secret is set and the last forward, to an operator", async () => {
    await seedA();
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "webhook_get");
    await client.close();

    expect(result).toEqual({
      wabaId: "waba-1",
      url: "https://old.example.test/hook",
      source: "waba",
      hasSecret: true,
      lastForward: {
        status: "failed",
        attempts: 3,
        createdAt: "2026-11-20T00:00:00.000Z",
        finishedAt: "2026-11-20T00:05:00.000Z",
        lastError: "HTTP 500",
      },
      detail: "Events are forwarded to this URL, signed in the x-eccos-signature header.",
      nextTool: null,
    });
    expect(JSON.stringify(result)).not.toMatch(/secret"\s*:\s*"/i);
  });

  it("sends a missing target to the console, which alone sets it (eccos-sqtv.3)", async () => {
    await gatewayStub.seed("acct-a", { resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]) });
    const client = await connect(await grantToken(makeActor()));
    const result = await structuredOf(client, "webhook_get");
    await client.close();

    expect(result).toMatchObject({
      url: null,
      source: null,
      hasSecret: false,
      lastForward: null,
      detail: "No webhook is set, so events are kept, not forwarded, until one is. A workspace owner or admin sets it on the console's Webhooks screen.",
    });
  });

  it("says when the target in force is the account's webhook", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]),
      subscriber: { "waba-1": { url: "https://account.example.test/hook", hasSecret: false, lastForward: null, source: "account" } },
    });
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "webhook_get");
    await client.close();

    expect(result).toMatchObject({
      url: "https://account.example.test/hook",
      source: "account",
      hasSecret: false,
      detail:
        "Events are forwarded to the account's webhook URL (this WABA has none of its own) unsigned: no signing secret is set. A workspace owner or admin sets it on the console's Webhooks screen.",
    });
  });

  it("returns the account's webhook before any WABA, without its secret", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a"),
      accountWebhook: { url: "https://account.example.test/hook", hasSecret: true, secret: "whsec_never" } as never,
    });
    const client = await connect(await grantToken(makeActor()));
    const result = await structuredOf(client, "webhook_get");
    await client.close();

    expect(result).toEqual({
      wabaId: null,
      url: "https://account.example.test/hook",
      source: "account",
      hasSecret: true,
      lastForward: null,
      detail:
        "The account's webhook is set, so every number connected later forwards its events there, signed in the x-eccos-signature header. Call connect_link_create and give the person the link to connect a number.",
      nextTool: "connect_link_create",
    });
    expect(JSON.stringify(result)).not.toContain("whsec_never");
  });

  it("says no webhook is set before any WABA when the account has none, and that a number needs a connection link", async () => {
    await gatewayStub.seed("acct-a", { resources: accountResources("acct-a") });
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "webhook_get");
    await client.close();
    const owner = await connect(await grantToken(makeActor()));
    const offered = await structuredOf(owner, "webhook_get");
    await owner.close();

    expect(result).toMatchObject({ wabaId: null, url: null, source: null, hasSecret: false, nextTool: null });
    expect(result.detail).toBe(
      "No webhook is set and no WhatsApp Business account is connected yet. A workspace owner or admin sets it on the console's Webhooks screen. Connecting a number takes a connection link. This connection acts for an operator, and administer needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
    );
    expect(offered).toMatchObject({ source: null, nextTool: "connect_link_create" });
    expect(offered.detail).toBe(
      "No webhook is set and no WhatsApp Business account is connected yet. A workspace owner or admin sets it on the console's Webhooks screen. Call connect_link_create and give the person the link to connect a number.",
    );
  });

  it("returns the account's webhook without a wabaId on several WABAs, with or without one set", async () => {
    const wabas = [activeWaba("waba-1", "acct-a", ["111"]), activeWaba("waba-2", "acct-a", ["222"])];
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", wabas),
      accountWebhook: { url: "https://account.example.test/hook", hasSecret: false },
    });
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "webhook_get");
    await client.close();
    await gatewayStub.seed("acct-a", { resources: accountResources("acct-a", wabas) });
    const again = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const none = await structuredOf(again, "webhook_get");
    await again.close();

    expect(result).toMatchObject({ wabaId: null, url: "https://account.example.test/hook", source: "account", hasSecret: false, nextTool: null });
    expect(result.detail).toBe(
      "Every WABA without its own webhook forwards to the account's webhook unsigned: no signing secret is set. A workspace owner or admin sets it on the console's Webhooks screen. This workspace has 2 WABAs: waba-1, waba-2; call webhook_get with wabaId for one WABA's target in force and its last forward.",
    );
    expect(none).toEqual({
      wabaId: null,
      url: null,
      source: null,
      hasSecret: false,
      lastForward: null,
      detail:
        "The account has no webhook, so only a WABA's own webhook forwards its events. A workspace owner or admin sets it on the console's Webhooks screen. This workspace has 2 WABAs: waba-1, waba-2; call webhook_get with wabaId for one WABA's target in force and its last forward.",
      nextTool: null,
    });
  });

  it("describes wabaId the way webhook_get reads it", async () => {
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const { tools } = await client.listTools();
    await client.close();
    const wabaId = (tools.find((tool) => tool.name === "webhook_get")?.inputSchema.properties as Record<string, { description?: string }>).wabaId;
    expect(wabaId?.description).toBe("The WABA id from numbers_list. Omit it for the only WABA, or for the account's webhook with none or several.");
  });

  it("is not listed for a viewer, and challenges a grant without eccos:operate", async () => {
    await seedA();
    const viewer = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] })));
    expect(await listedTools(viewer)).not.toContain("webhook_get");
    await viewer.close();

    const response = await postMcp(toolsCall("webhook_get"), { token: await grantToken(makeActor(), ["eccos:view"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:operate", resource_metadata="${METADATA_URL}"`,
    );
    expect(await gatewayStub.calls()).toEqual([]);
  });

  it("challenges a grant without eccos:view, which finding the WABA needs", async () => {
    await seedA();
    const response = await postMcp(toolsCall("webhook_get"), { token: await grantToken(operator(), ["eccos:operate"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="eccos:view"');
    expect(await gatewayStub.calls()).toEqual([]);
  });
});

describe("webhook_resubscribe", () => {
  it("redoes the Meta subscription of the only WABA", async () => {
    await seedA();
    const client = await connect(await grantToken(elevated()));
    const result = await structuredOf(client, "webhook_resubscribe");
    await client.close();

    expect(result).toEqual({ status: "resubscribed", wabaId: "waba-1", detail: "Meta confirmed that WABA waba-1 sends its events to Eccos.", nextTool: null });
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources", "resubscribe"]);
    expect(audits()[0]).toMatchObject({ action: "webhook_resubscribe", outcome: "success", resource: { wabaId: "waba-1" } });
  });

  it("sends a WABA still being set up to number_recheck, as the console only resubscribes an active one", async () => {
    await seedA(wabaIn("pending", "waba-1", "acct-a", ["111"]));
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, "webhook_resubscribe"));
    await client.close();

    expect(text).toBe(
      "WABA waba-1 is pending, not active, so there is no subscription to redo. Call number_recheck to finish its setup, which subscribes it.",
    );
    expect(await writes("resubscribe")).toEqual([]);
  });

  it("sends a disconnected WABA to a new connection link, not to number_recheck", async () => {
    await seedA({ ...wabaIn("disconnected", "waba-1", "acct-a", ["111"]), disconnection: { reason: "partner_removed", at: 3 } });
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, "webhook_resubscribe"));
    await client.close();

    expect(text).toBe(
      "WABA waba-1 is disconnected: the business removed Eccos as a partner of the WhatsApp Business account. Resubscribing cannot fix that. If the account still exists, the person connects it again through a new connection link; otherwise a workspace owner or admin removes it on the console's Numbers page. Call connect_link_create with replace: true and give them the link.",
    );
    expect(await writes("resubscribe")).toEqual([]);
  });

  it("does not ask to reconnect a WABA Meta disabled", async () => {
    await seedA({ ...wabaIn("disconnected", "waba-1", "acct-a", ["111"]), disconnection: { reason: "account_disabled", at: 3 } });
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, "webhook_resubscribe"));
    await client.close();

    expect(text).toMatch(/Reconnecting will not help: when Meta lifts the ban, Eccos reactivates it by itself\./);
    expect(text).not.toMatch(/connect_link_create/);
  });

  it("tells the person to add a number to an active WABA that has none, without calling the gateway", async () => {
    await seedA(activeWaba("waba-1", "acct-a", []));
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, "webhook_resubscribe"));
    await client.close();

    expect(text).toBe(
      "WABA waba-1 has no business phone number yet, so there is no subscription to redo. The person adds one in WhatsApp Manager and Eccos picks it up on its own within minutes. Call number_recheck once they have added it to check now.",
    );
    expect(await writes("resubscribe")).toEqual([]);
  });

  it("does not repeat Meta's error text", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]),
      resubscribe: { "waba-1": { ok: false, error: "Error: (#100) access_token=EAAB-secret-ish" } },
    });
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, "webhook_resubscribe"));
    await client.close();

    expect(text).toBe(
      "Meta did not accept the subscription for WABA waba-1 just now. Call webhook_resubscribe again in a few minutes; if it keeps failing, the person should contact Eccos support.",
    );
    expect(logLines.join("\n")).not.toContain("EAAB");
    expect(audits()[0]).toMatchObject({ outcome: "failed", detail: "resubscribe_failed" });
  });

  it("asks for approval without an elevation, and runs after URL elicitation", async () => {
    await seedA();
    const structuredClient = await connect(await grantToken(makeActor()));
    const asked = await call(structuredClient, "webhook_resubscribe");
    await structuredClient.close();
    expect(asked.isError).toBe(true);
    expect(asked.structuredContent).toMatchObject({ status: "approval_required", retry: { tool: "webhook_resubscribe" } });
    expect(await gatewayStub.calls()).toEqual([]);

    const actor = makeActor();
    const client = await connect(await grantToken(actor), {
      capabilities: { elicitation: { url: {} } },
      onElicit: async () => {
        await consoleStub.approve(actor, Date.now() + 86_400_000);
        return { action: "accept" };
      },
    });
    expect(await structuredOf(client, "webhook_resubscribe")).toMatchObject({ status: "resubscribed" });
    await client.close();
  });

  it("challenges a grant without eccos:configure", async () => {
    const response = await postMcp(toolsCall("webhook_resubscribe"), { token: await grantToken(elevated(), ["eccos:view"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="eccos:configure"');
  });

  it("challenges a grant without eccos:view, which finding the WABA needs", async () => {
    await seedA();
    const response = await postMcp(toolsCall("webhook_resubscribe"), { token: await grantToken(elevated(), ["eccos:configure"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="eccos:view"');
    expect(await gatewayStub.calls()).toEqual([]);
  });
});

describe("webhook tools: two accounts", () => {
  it("reads the actor's own account webhook only, never another account's", async () => {
    await gatewayStub.seed("acct-a", { resources: accountResources("acct-a") });
    await gatewayStub.seed("acct-b", { resources: accountResources("acct-b"), accountWebhook: { url: "https://b.example.test/hook", hasSecret: true } });
    const client = await connect(await grantToken(makeActor()));
    const result = await structuredOf(client, "webhook_get");
    await client.close();

    expect(result).toMatchObject({ wabaId: null, url: null, hasSecret: false });
    expect(JSON.stringify(result)).not.toContain("b.example.test");
    const calls = await gatewayStub.calls();
    expect(calls.map((entry) => entry.method)).toEqual(["listAccountResources", "getAccountWebhook"]);
    expect(calls.every((entry) => entry.accountId === "acct-a")).toBe(true);
  });


  it.each([
    ["webhook_get", { wabaId: "waba-b" }],
    ["webhook_resubscribe", { wabaId: "waba-b" }],
  ])("refuses %s with account B's WABA and never calls the gateway for B", async (name, args) => {
    await seedA();
    await seedB();
    const client = await connect(await grantToken(elevated()));
    const text = errorOf(await call(client, name, args));
    await client.close();

    expect(text).toBe("WABA waba-b is not connected to this workspace. Its WABAs are: waba-1. Call numbers_list to see them.");
    const calls = await gatewayStub.calls();
    expect(calls.map((entry) => entry.method)).toEqual(["listAccountResources"]);
    expect(calls.every((entry) => entry.accountId === "acct-a")).toBe(true);
  });
});
