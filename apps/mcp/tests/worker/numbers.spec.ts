import type { AccountWabaResource } from "@eccos/gateway-contract";
import { beforeEach, describe, expect, it } from "vitest";
import {
  accountResources,
  activeWaba,
  call,
  connect,
  ADMIN_CONNECTS_IN_CONSOLE,
  CONNECT_IN_CONSOLE,
  errorOf,
  gatewayStub,
  grantToken,
  listedTools,
  makeActor,
  METADATA_URL,
  OR_SEND_A_LINK,
  postMcp,
  resetStubs,
  toolsCall,
  wabaIn,
} from "./helpers";

beforeEach(resetStubs);

const owner = () => makeActor();

async function seedA(...wabas: AccountWabaResource[]) {
  await gatewayStub.seed("acct-a", { resources: accountResources("acct-a", wabas) });
}

/** Account B exists next to A with its own WABA; nothing an A actor does may reach it. */
async function seedB() {
  await gatewayStub.seed("acct-b", {
    resources: accountResources("acct-b", [wabaIn("pending", "waba-b", "acct-b", ["900"])]),
    status: {},
  });
}

async function onlyAccountA() {
  const calls = await gatewayStub.calls();
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.filter((entry) => entry.accountId !== "acct-a")).toEqual([]);
}

describe("numbers_list", () => {
  it("gives the console's page, which needs no approval, when nothing is connected", async () => {
    await seedA();
    const client = await connect(await grantToken(owner()));
    const result = await call(client, "numbers_list");
    await client.close();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      wabas: [],
      detail: `No WhatsApp number is connected. ${CONNECT_IN_CONSOLE}${OR_SEND_A_LINK}`,
      nextTool: null,
    });
  });

  it("speaks to an admin whose connection may only read, and offers no link", async () => {
    await seedA();
    const client = await connect(await grantToken(makeActor({ role: "admin", actions: ["view"] }), ["eccos:view"]));
    const { detail } = (await call(client, "numbers_list")).structuredContent as { detail: string };
    await client.close();

    expect(detail).toBe(`No WhatsApp number is connected. ${CONNECT_IN_CONSOLE}`);
  });

  it("asks for no workspace check when the workspace has no name", async () => {
    await seedA();
    const client = await connect(await grantToken(makeActor({ workspaceName: null })));
    const { detail } = (await call(client, "numbers_list")).structuredContent as { detail: string };
    await client.close();

    expect(detail).toContain("at hand. You cannot do it for them.");
  });

  it("says why a WABA is disconnected and points at a new connection link", async () => {
    await seedA({
      ...wabaIn("disconnected", "waba-1", "acct-a", ["111"]),
      disconnection: { reason: "partner_removed", at: 1 },
    });
    const client = await connect(await grantToken(owner()));
    const result = (await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[] };
    await client.close();

    expect(result.wabas[0]).toMatchObject({
      status: "disconnected",
      nextTool: "connect_link_create",
      detail: expect.stringMatching(
        /^Disconnected: the business removed Eccos as a partner of the WhatsApp Business account\. Eccos can no longer send from it; messages Meta still delivers keep arriving\./,
      ),
    });
  });

  it.each([
    [
      "account_disabled",
      "Disconnected: Meta disabled the WhatsApp Business account. Eccos can no longer send from it; messages Meta still delivers keep arriving. Reconnecting will not help: when Meta lifts the ban, Eccos reactivates it by itself. Do not ask the person to reconnect it.",
    ],
    [
      "account_deleted",
      "Disconnected: Meta reports the WhatsApp Business account was deleted. Eccos can no longer send from it; messages Meta still delivers keep arriving. It cannot be reconnected; a workspace owner or admin removes it on the console's Numbers page.",
    ],
  ] as const)("does not ask to reconnect a WABA disconnected for %s", async (reason, detail) => {
    await seedA({ ...wabaIn("disconnected", "waba-1", "acct-a", ["111"]), disconnection: { reason, at: 1 } });
    const client = await connect(await grantToken(owner()));
    const result = (await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[]; nextTool: unknown };
    await client.close();

    expect(result.wabas[0]).toMatchObject({ nextTool: null, detail });
    expect(result.nextTool).toBeNull();
  });

  it("filters by reference and by status", async () => {
    await seedA(
      { ...activeWaba("waba-1", "acct-a", ["111"]), reference: "customer-1" },
      { ...wabaIn("pending", "waba-2", "acct-a", ["222"]), reference: "customer-2" },
      activeWaba("waba-3", "acct-a", ["333"]),
    );
    const client = await connect(await grantToken(owner()));
    const ids = async (args: Record<string, unknown>) =>
      ((await call(client, "numbers_list", args)).structuredContent as { wabas: { wabaId: string }[] }).wabas.map((waba) => waba.wabaId);
    const byReference = await ids({ reference: "customer-2" });
    const byStatus = await ids({ status: "active" });
    const none = (await call(client, "numbers_list", { reference: "nobody" })).structuredContent;
    await client.close();

    expect(byReference).toEqual(["waba-2"]);
    expect(byStatus).toEqual(["waba-1", "waba-3"]);
    expect(none).toEqual({ wabas: [], detail: "None of the workspace's 3 WhatsApp Business accounts matches the filter.", nextTool: null });
  });

  it("names only tools a viewer may call", async () => {
    await seedA(wabaIn("pending", "waba-1", "acct-a", ["111"]));
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = (await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[]; nextTool: unknown };
    await client.close();

    expect(result.nextTool).toBeNull();
    expect(result.wabas[0]).toMatchObject({
      nextTool: null,
      detail:
        "Registered, but Eccos has not finished subscribing it to its Meta webhooks. Eccos keeps retrying on its own. This connection acts for a viewer, and configure needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
    });
  });

  it("lists every WABA with its state, token expiry, coexistence and what to do", async () => {
    const failed = {
      ...wabaIn("failed", "waba-3", "acct-a", ["333"]),
      provisioningError: "subscribed_apps: (#200) Permissions error",
      tokenExpiresAt: null,
    };
    const live = { ...activeWaba("waba-1", "acct-a", ["111"]), tokenExpiresAt: Date.UTC(2027, 0, 1) };
    await seedA(failed, wabaIn("pending", "waba-2", "acct-a", ["222"]), live, wabaIn("active", "waba-4", "acct-a"));
    const client = await connect(await grantToken(owner()));
    const result = await call(client, "numbers_list");
    await client.close();

    const { wabas, detail, nextTool } = result.structuredContent as {
      wabas: Record<string, unknown>[];
      detail: string;
      nextTool: string;
    };
    expect(wabas.map((waba) => [waba.wabaId, waba.status, waba.nextTool])).toEqual([
      ["waba-1", "active", null],
      ["waba-2", "pending", "number_recheck"],
      ["waba-3", "failed", "number_recheck"],
      ["waba-4", "active", "number_recheck"],
    ]);
    expect(wabas[0]).toEqual({
      wabaId: "waba-1",
      reference: null,
      status: "active",
      reason: null,
      sessionId: null,
      phones: [{ phoneNumberId: "111", displayPhoneNumber: "+34 600 111" }],
      createdAt: "1970-01-01T00:00:00.001Z",
      connectedAt: "1970-01-01T00:00:00.002Z",
      provisioningError: null,
      tokenExpiry: "expires",
      tokenExpiresAt: "2027-01-01T00:00:00.000Z",
      coexistence: { onboardingType: "standard", verifiedOnboardingType: null, status: "not_applicable", historyDeadlineAt: null },
      readiness: "ready",
      capabilities: {
        receive: { status: "verified", verifiedAt: "1970-01-01T00:00:00.003Z" },
        send: { status: "verified", changedAt: "1970-01-01T00:00:00.003Z", blockCode: null, suspect: false },
        import: "not_applicable",
      },
      detail: "Live: it sends and receives messages.",
      nextTool: null,
    });
    expect(wabas[1]).toMatchObject({ tokenExpiry: "never", tokenExpiresAt: null, connectedAt: null });
    expect(wabas[2]).toMatchObject({
      tokenExpiry: "unknown",
      provisioningError: "subscribed_apps: (#200) Permissions error",
      detail: expect.stringMatching(/^This number is not connected: Eccos could not finish the setup\..* Call number_recheck to retry it\./),
    });
    expect(wabas[3]?.detail).toMatch(/no business phone number yet/);
    expect(detail).toBe("1 live number on 4 WhatsApp Business accounts. At least one needs attention: see its detail.");
    expect(nextTool).toBe("number_recheck");
  });

  it("carries each WABA's reference, reason code and connect session, as GET /v1/wabas does", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [
        { ...activeWaba("waba-1", "acct-a", ["111"]), reference: "customer-42" },
        { ...wabaIn("failed", "waba-2", "acct-a"), reference: "customer-43" },
      ]),
      platform: { "waba-2": { reason: "setup_failed", sessionId: "cs_8f2c" } },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const { wabas } = (await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[] };
    await client.close();

    expect(wabas.map(({ wabaId, reference, status, reason, sessionId }) => ({ wabaId, reference, status, reason, sessionId }))).toEqual([
      { wabaId: "waba-1", reference: "customer-42", status: "active", reason: null, sessionId: null },
      { wabaId: "waba-2", reference: "customer-43", status: "failed", reason: "setup_failed", sessionId: "cs_8f2c" },
    ]);
  });

  it("points a failed coexistence onboarding at support, never at reconnecting", async () => {
    const waba = wabaIn("failed", "waba-1", "acct-a", ["111"]);
    waba.coexistence = { ...waba.coexistence, onboardingType: "coexistence", status: "expired", deadlineAt: Date.UTC(2026, 10, 20) };
    await seedA(waba);
    const client = await connect(await grantToken(owner()));
    const [row] = ((await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[] }).wabas;
    await client.close();

    expect(row).toMatchObject({
      nextTool: null,
      coexistence: { onboardingType: "coexistence", status: "expired", historyDeadlineAt: "2026-11-20T00:00:00.000Z" },
      detail:
        "This number is not connected: the 24-hour window to import its WhatsApp Business app chat history ran out. Do not reconnect it; the person should contact Eccos support.",
    });
  });

  /** A live coexistence WABA whose stored request ids say which imports Meta refused. */
  const refused = (wabaId: string, contactsRequestId: string | null, historyRequestId: string | null) => {
    const waba = activeWaba(wabaId, "acct-a", [`${wabaId}-phone`]);
    waba.coexistence = { ...waba.coexistence, onboardingType: "coexistence", status: "unavailable", contactsRequestId, historyRequestId };
    return waba;
  };

  const details = async () => {
    const client = await connect(await grantToken(owner()));
    const { wabas } = (await call(client, "numbers_list")).structuredContent as { wabas: { detail: string }[] };
    await client.close();
    return wabas.map((waba) => waba.detail);
  };

  it.each([
    ["already_synced", "not imported: Meta allows that import once per number, and it was already used. To repeat it, the person should contact Eccos support."],
    ["history_sharing_off", "not imported: history sharing was off in the app when the number was connected."],
    [
      "not_permitted",
      "not imported: Meta refused the import for this number. The number receives messages; if sending fails with Meta error 10 or 2593184, the person should check Meta billing for a credit line left by a previous provider.",
    ],
  ])("says why an import was refused as %s, with or without Meta's answer after it", async (reason, copy) => {
    await seedA(refused("waba-1", `unavailable:${reason}`, null), refused("waba-2", null, `unavailable:${reason}|(#100) answer from Meta`));

    expect(await details()).toEqual([
      `Live. Its WhatsApp Business app contacts were ${copy}`,
      `Live. Its WhatsApp Business app chat history was ${copy}`,
    ]);
  });

  it("points at support for a refusal reason it does not know, a longer one included", async () => {
    await seedA(refused("waba-1", "unavailable:something_else", "unavailable:already_synced_twice|(#100) answer from Meta"));

    expect(await details()).toEqual(["Live. Some WhatsApp Business app data was not imported. The person should contact Eccos support."]);
  });

  it("says when a live number cannot send in bulk yet, or Meta refuses its sends", async () => {
    const unverified = activeWaba("waba-1", "acct-a", ["111"]);
    unverified.readiness = "send_unverified";
    unverified.capabilities = { ...unverified.capabilities, send: { status: "unverified", changedAt: null, blockCode: null, suspect: false } };
    const blocked = activeWaba("waba-2", "acct-a", ["222"]);
    blocked.readiness = "send_blocked";
    blocked.capabilities = { ...blocked.capabilities, send: { status: "blocked", changedAt: 5, blockCode: "131042", suspect: false } };
    await seedA(unverified, blocked);
    const client = await connect(await grantToken(owner()));
    const { wabas } = (await call(client, "numbers_list")).structuredContent as { wabas: Record<string, unknown>[] };
    await client.close();

    expect(wabas[0]).toMatchObject({ readiness: "send_unverified", detail: expect.stringMatching(/^Live: it receives messages\. Sending is not verified yet/) });
    expect(wabas[1]).toMatchObject({
      readiness: "send_blocked",
      capabilities: { send: { status: "blocked", blockCode: "131042" } },
      detail: expect.stringContaining("Meta is refusing its messages (error 131042)"),
    });
  });

  it("reaches only the actor's own account", async () => {
    await seedA(activeWaba("waba-a", "acct-a", ["1"]));
    await seedB();
    const client = await connect(await grantToken(owner()));
    const result = await call(client, "numbers_list");
    await client.close();

    await onlyAccountA();
    expect(JSON.stringify(result.structuredContent)).not.toMatch(/acct-b|waba-b|900/);
  });
});

describe("number_recheck", () => {
  it("re-runs provisioning for the only WABA when no id is given", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [wabaIn("pending", "waba-1", "acct-a", ["111"])]),
      reconcile: { "waba-1": { ok: true, status: "pending", error: "Meta has not confirmed subscribed_apps" } },
    });
    const client = await connect(await grantToken(makeActor({ role: "admin", actions: ["view", "configure"] }), ["eccos:view", "eccos:configure"]));
    const result = await call(client, "number_recheck");
    await client.close();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      wabaId: "waba-1",
      status: "pending",
      recheckRan: true,
      provisioningError: "Meta has not confirmed subscribed_apps",
      detail: "Meta has not confirmed the webhook subscription yet. Eccos keeps retrying on its own. Call numbers_list in a few minutes.",
      nextTool: "numbers_list",
    });
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources", "reconcileWaba"]);
  });

  it("asks which WABA when the workspace has several", async () => {
    await seedA(wabaIn("pending", "waba-2", "acct-a"), wabaIn("failed", "waba-1", "acct-a"));
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_recheck"));
    await client.close();

    expect(text).toBe(
      "This workspace has 2 WhatsApp Business accounts: waba-1, waba-2. Call again with wabaId set to one of them. Call numbers_list to see the numbers on each.",
    );
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources"]);
  });

  it("does nothing for a WABA that is already active with its numbers", async () => {
    await seedA(activeWaba("waba-1", "acct-a", ["111"]));
    const client = await connect(await grantToken(owner()));
    const result = await call(client, "number_recheck", { wabaId: "waba-1" });
    await client.close();

    expect(result.structuredContent).toMatchObject({ status: "active", recheckRan: false, nextTool: null });
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources"]);
  });

  it("says what to do when the re-check itself fails", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [wabaIn("failed", "waba-1", "acct-a")]),
      reconcile: { "waba-1": { ok: false, error: "provisioning is already running" } },
    });
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_recheck", { wabaId: "waba-1" }));
    await client.close();

    expect(text).toBe(
      "Eccos could not re-check WABA waba-1 just now (provisioning is already running). It keeps retrying on its own; call number_recheck again in a few minutes, and if it keeps failing the person should contact Eccos support.",
    );
  });

  it("sends a number the plan cannot bring back to billing", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [wabaIn("disconnected", "waba-1", "acct-a")]),
      reconcile: { "waba-1": { ok: false, error: "subscription required", code: "subscription_required" } },
    });
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_recheck", { wabaId: "waba-1" }));
    await client.close();

    expect(text).toBe(
      "Bringing WABA waba-1 back needs an active subscription: another number already uses the free one. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them. Once they have, call billing_get to confirm.",
    );
  });

  it("never asks a connection without eccos:administer to reconnect just to subscribe", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [wabaIn("disconnected", "waba-1", "acct-a")]),
      reconcile: { "waba-1": { ok: false, error: "subscription required", code: "subscription_required" } },
    });
    const actor = makeActor({ role: "admin", actions: ["view", "configure"] });
    const client = await connect(await grantToken(actor, ["eccos:view", "eccos:configure"]));
    const text = errorOf(await call(client, "number_recheck", { wabaId: "waba-1" }));
    await client.close();

    expect(text).toBe(
      "Bringing WABA waba-1 back needs an active subscription: another number already uses the free one. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them.",
    );
  });

  it("is not listed without configure, and challenges a grant without eccos:configure", async () => {
    await seedA(wabaIn("pending", "waba-1", "acct-a"));
    const viewer = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view", "eccos:configure"]));
    expect(await listedTools(viewer)).not.toContain("number_recheck");
    await viewer.close();

    const token = await grantToken(makeActor({ actions: ["view"] }), ["eccos:view"]);
    const response = await postMcp(toolsCall("number_recheck", { wabaId: "waba-1" }), { token });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:configure", resource_metadata="${METADATA_URL}"`,
    );
    expect(await gatewayStub.calls()).toEqual([]);
  });

  it("needs view too, since it reads the account's WABAs: not listed without it, and challenged for eccos:view", async () => {
    await seedA(wabaIn("pending", "waba-a", "acct-a"));
    const actor = makeActor({ role: "admin", actions: ["configure"] });
    const client = await connect(await grantToken(actor, ["eccos:configure"]));
    expect(await listedTools(client)).not.toContain("number_recheck");
    await client.close();

    const response = await postMcp(toolsCall("number_recheck", { wabaId: "waba-a" }), { token: await grantToken(actor, ["eccos:configure"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:view", resource_metadata="${METADATA_URL}"`,
    );
    expect(await gatewayStub.calls()).toEqual([]);
  });

  it("names every scope it lacks among configure and view", async () => {
    const token = await grantToken(makeActor({ actions: ["operate"] }), ["eccos:operate"]);
    const response = await postMcp(toolsCall("number_recheck", { wabaId: "waba-a" }), { token });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:configure eccos:view", resource_metadata="${METADATA_URL}"`,
    );
  });

  it("refuses a WABA of another account and never calls the gateway for it", async () => {
    await seedA(wabaIn("pending", "waba-a", "acct-a"));
    await seedB();
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_recheck", { wabaId: "waba-b" }));
    await client.close();

    expect(text).toBe("WABA waba-b is not connected to this workspace. Its WABAs are: waba-a. Call numbers_list to see them.");
    await onlyAccountA();
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources"]);
  });
});

describe("number_health_get", () => {
  const STATUS = {
    name: "eccos",
    version: "0.1.0",
    health: "degraded" as const,
    connection: { wabaId: "waba-1", phoneNumberId: "111", displayPhone: "+34 600 111", connectedAt: "2026-11-20T10:00:00.000Z" },
    counts: { inbound: 3, inboundByType: { reply: 1, delivered: 2 }, outbound: { sent: 4, failed: 1 }, deliveries: { delivered: 3 } },
  };

  it("returns the health and counters of the only active WABA, with no URL or secret", async () => {
    const health = {
      wabaId: "waba-1",
      health: "unhealthy" as const,
      reason: "batch_failed" as const,
      status: "active" as const,
      target: "account" as const,
      lastForward: { status: "failed", ok: false, queuedAt: Date.UTC(2026, 11, 1), finishedAt: Date.UTC(2026, 11, 1, 0, 7), httpStatus: 503, error: "http_error" as const },
      held: 2,
      sendState: "verified" as const,
      blockCode: null,
      bulkPause: { reason: "quality_red" as const, at: Date.UTC(2026, 11, 2) },
      quality: [{ phoneNumberId: "111", rating: "RED", limit: "TIER_250", updatedAt: Date.UTC(2026, 11, 2) }],
    };
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [{ ...activeWaba("waba-1", "acct-a", ["111"]), callbackUrl: "https://gateway.example.test/webhooks/meta/waba-1" }]),
      status: { "waba-1": STATUS },
      subscriber: { "waba-1": { url: "https://hooks.example.test/eccos", hasSecret: true, lastForward: null } },
      health: { "waba-1": health },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = await call(client, "number_health_get");
    await client.close();

    expect(result.structuredContent).toEqual({
      wabaId: "waba-1",
      health: "unhealthy",
      reason: "batch_failed",
      detail:
        "Unhealthy: an event batch could not be forwarded in the last 24 hours; lastForward says how. Check that the webhook target answers 2xx. Call deliveries_list with status failed to see each failed forward.",
      target: "account",
      lastForward: {
        status: "failed",
        ok: false,
        queuedAt: "2026-12-01T00:00:00.000Z",
        finishedAt: "2026-12-01T00:07:00.000Z",
        httpStatus: 503,
        error: "http_error",
      },
      held: 2,
      sendState: "verified",
      blockCode: null,
      bulkPause: { reason: "quality_red", at: "2026-12-02T00:00:00.000Z" },
      quality: [{ phoneNumberId: "111", rating: "RED", limit: "TIER_250", updatedAt: "2026-12-02T00:00:00.000Z" }],
      phoneNumberId: "111",
      displayPhoneNumber: "+34 600 111",
      connectedAt: "2026-11-20T10:00:00.000Z",
      counts: STATUS.counts,
      nextTool: "deliveries_list",
    });
    expect(JSON.stringify([result.content, result.structuredContent])).not.toMatch(/https?:|secret/i);
    expect((await gatewayStub.calls()).map((entry) => entry.method)).not.toContain("getSubscriberConfig");
  });

  it("writes the connection time on the person's clock", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]),
      status: { "waba-1": STATUS },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"], timeZone: "Europe/Madrid" }), ["eccos:view"]));
    const result = await call(client, "number_health_get");
    await client.close();
    expect(result.structuredContent).toMatchObject({ connectedAt: "2026-11-20T11:00:00.000+01:00" });
  });

  it.each([
    ["batch_failed", "deliveries_list", "Call deliveries_list with status failed to see each failed forward."],
    ["circuit_open", "deliveries_list", "Call deliveries_list to see the forwards waiting on retries and their last error."],
    ["forwarding_delayed", "deliveries_list", "Call deliveries_list to see the forwards waiting on retries and their last error."],
    ["sends_failing", "messages_list", "Call messages_list with direction outbound and status failed to see Meta's errors."],
  ] as const)("points %s at where its evidence lives", async (reason, nextTool, call_) => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]),
      status: { "waba-1": STATUS },
      health: {
        "waba-1": {
          wabaId: "waba-1",
          health: "unhealthy",
          reason,
          status: "active",
          target: "waba",
          lastForward: null,
          held: 0,
          sendState: "verified",
          blockCode: null,
          bulkPause: null,
          quality: null,
        },
      },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = (await call(client, "number_health_get")).structuredContent as { detail: string; nextTool: string | null };
    await client.close();

    expect(result.nextTool).toBe(nextTool);
    expect(result.detail.endsWith(` ${call_}`)).toBe(true);
  });

  it("says a suspended WABA still receives and forwards, and who to contact", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [activeWaba("waba-1", "acct-a", ["111"])]),
      status: { "waba-1": STATUS },
      health: {
        "waba-1": {
          wabaId: "waba-1",
          health: "unhealthy",
          reason: "waba_suspended",
          status: "active",
          target: "account",
          lastForward: null,
          held: 0,
          sendState: "verified",
          blockCode: null,
          bulkPause: null,
          quality: null,
        },
      },
    });
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const result = await call(client, "number_health_get");
    await client.close();

    expect(result.structuredContent).toMatchObject({
      reason: "waba_suspended",
      detail:
        "Unhealthy: Eccos suspended this WhatsApp Business account: nothing is sent from it, while incoming messages still arrive and are forwarded. The workspace's other accounts are not affected. The person should contact Eccos support.",
      nextTool: null,
    });
  });

  it("tells a viewer with no WABA who can connect one", async () => {
    await seedA();
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] }), ["eccos:view"]));
    const text = errorOf(await call(client, "number_health_get"));
    await client.close();

    expect(text).toBe(`No WhatsApp Business account is connected to this workspace yet. ${ADMIN_CONNECTS_IN_CONSOLE}`);
  });

  it("sends a WABA that is not active to numbers_list", async () => {
    await seedA(wabaIn("pending", "waba-1", "acct-a"));
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_health_get", { wabaId: "waba-1" }));
    await client.close();

    expect(text).toBe("WABA waba-1 is pending, not active, so it has no health yet. Call numbers_list to see why and what to do.");
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources"]);
  });

  it("reads a disconnected WABA, which still receives, and says it can no longer send", async () => {
    await gatewayStub.seed("acct-a", {
      resources: accountResources("acct-a", [wabaIn("disconnected", "waba-1", "acct-a", ["111"])]),
      status: { "waba-1": STATUS },
    });
    const client = await connect(await grantToken(owner()));
    const result = await call(client, "number_health_get", { wabaId: "waba-1" });
    await client.close();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      wabaId: "waba-1",
      health: "unhealthy",
      reason: "not_connected",
      detail:
        "Unhealthy: this WABA is disconnected, so Eccos can no longer send from it; messages Meta still delivers keep arriving. Call numbers_list for what to do.",
      counts: STATUS.counts,
    });
  });

  it("refuses a WABA of another account and never calls the gateway for it", async () => {
    await seedA(activeWaba("waba-a", "acct-a", ["1"]));
    await gatewayStub.seed("acct-b", { resources: accountResources("acct-b", [activeWaba("waba-b", "acct-b", ["2"])]) });
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_health_get", { wabaId: "waba-b" }));
    await client.close();

    expect(text).toMatch(/^WABA waba-b is not connected to this workspace\. Its WABAs are: waba-a\./);
    await onlyAccountA();
  });

  it("is not listed and is challenged without view", async () => {
    const operator = await connect(await grantToken(makeActor({ role: "operator", actions: ["operate"] }), ["eccos:operate"]));
    expect(await listedTools(operator)).toEqual([]);
    await operator.close();

    const response = await postMcp(toolsCall("number_health_get"), { token: await grantToken(makeActor({ actions: ["operate"] }), ["eccos:operate"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="eccos:view"');
  });
});

describe("number_reference_set", () => {
  it("fills an empty reference, and the same one again changes nothing", async () => {
    await seedA(activeWaba("waba-1", "acct-a", ["111"]));
    const client = await connect(await grantToken(makeActor({ role: "admin" })));
    const first = await call(client, "number_reference_set", { reference: "customer-42" });
    const again = await call(client, "number_reference_set", { wabaId: "waba-1", reference: "customer-42" });
    const listed = (await call(client, "numbers_list")).structuredContent as { wabas: { reference: unknown }[] };
    await client.close();

    const set = { wabaId: "waba-1", reference: "customer-42", detail: "WABA waba-1 carries reference customer-42.", nextTool: null };
    expect(first.structuredContent).toEqual(set);
    expect(again.structuredContent).toEqual(set);
    expect(listed.wabas[0]?.reference).toBe("customer-42");
  });

  it("keeps another reference: a conflict says which one the WABA has", async () => {
    await seedA({ ...activeWaba("waba-1", "acct-a", ["111"]), reference: "customer-42" });
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_reference_set", { wabaId: "waba-1", reference: "customer-43" }));
    await client.close();

    expect(text).toBe("WABA waba-1 already has another reference (customer-42). A reference is set once and Eccos does not change it.");
  });

  it("passes the gateway's refusal of an invalid reference on", async () => {
    await seedA(activeWaba("waba-1", "acct-a", ["111"]));
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_reference_set", { reference: "  " }));
    await client.close();

    expect(text).toBe("The reference must be 1 to 128 printable ASCII characters. Call number_reference_set again with a valid one.");
  });

  it("is configure: not listed for an operator, and challenged without eccos:configure", async () => {
    await seedA(activeWaba("waba-1", "acct-a", ["111"]));
    const operator = await connect(await grantToken(makeActor({ role: "operator", actions: ["view", "operate", "send"] })));
    expect(await listedTools(operator)).not.toContain("number_reference_set");
    await operator.close();

    const response = await postMcp(toolsCall("number_reference_set", { reference: "customer-42" }), {
      token: await grantToken(makeActor({ actions: ["view"] }), ["eccos:view"]),
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="eccos:configure"');
    expect((await gatewayStub.calls()).map((entry) => entry.method)).not.toContain("setWabaReference");
  });

  it("refuses a WABA of another account and never sets it", async () => {
    await seedA(activeWaba("waba-a", "acct-a", ["1"]));
    await seedB();
    const client = await connect(await grantToken(owner()));
    const text = errorOf(await call(client, "number_reference_set", { wabaId: "waba-b", reference: "customer-42" }));
    await client.close();

    expect(text).toMatch(/^WABA waba-b is not connected to this workspace\. Its WABAs are: waba-a\./);
    expect((await gatewayStub.calls()).map((entry) => entry.method)).toEqual(["listAccountResources"]);
  });
});
