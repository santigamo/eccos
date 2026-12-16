import { PLAYBOOKS } from "@eccos/copilot-playbooks";
import type { CopilotActor } from "@eccos/console-contract";
import type { AccountWabaResource, InboundRow } from "@eccos/gateway-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountFixture } from "../stubs/gateway";
import { ACTION_TOOLS } from "../../src/copilot/actions";
import { CopilotError } from "../../src/copilot/tool";
import { TOOLS } from "../../src/tools";
import { connectCopilot, copilotActor, copilotToken, diagnosis } from "./copilot";
import { accountResources, activeWaba, call, consoleStub, gatewayStub, resetStubs, wabaIn } from "./helpers";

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

const audits = () =>
  logLines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((line) => line.area === "audit");

const seed = (wabas: AccountWabaResource[], fixture: Omit<AccountFixture, "resources"> = {}) =>
  gatewayStub.seed("acct-a", { resources: accountResources("acct-a", wabas), ...fixture });

async function run(actor: CopilotActor, name: string, args: Record<string, unknown> = {}) {
  const client = await connectCopilot(await copilotToken(actor));
  const result = await call(client, name, args);
  await client.close();
  return result;
}

/** An error result is the closed code and nothing else, in both blocks. */
function codeOf(result: Awaited<ReturnType<typeof run>>): string {
  expect(result.isError).toBe(true);
  expect(Object.keys(result.structuredContent ?? {})).toEqual(["code"]);
  return (result.structuredContent as { code: string }).code;
}

const fresh = () => copilotActor({ stepUpUntil: Date.now() + 600_000 });
const writes = async (method: string) => (await gatewayStub.calls()).filter((entry) => entry.method === method);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const sendError = (code: number, ago: number) => ({ code, subcode: null, createdAt: Date.now() - ago, fbtraceId: "trace" });
/** One stored event, as the webhook left it; only its time matters here. */
const eventAt = (id: number, receivedAt: number) => ({ id, received_at: receivedAt }) as unknown as InboundRow;

describe("copilot_context_get", () => {
  it("gives the account's numbers, diagnosis, approved templates and live signals, and no personal data", async () => {
    const blocked = activeWaba("waba-a", "acct-a", ["111"]);
    blocked.capabilities.send = { status: "blocked", changedAt: 3, blockCode: "131042", suspect: false };
    const verified = activeWaba("waba-c", "acct-a", ["113"]);
    verified.capabilities.send = { status: "verified", changedAt: Date.now() - 10 * MINUTE, blockCode: null, suspect: false };
    await seed([blocked, wabaIn("pending", "waba-b", "acct-a"), verified], {
      diagnosis: {
        "waba-a": diagnosis({
          send: { state: "blocked", blockCode: "131042", recentErrors: [sendError(131005, MINUTE), sendError(368, 3 * DAY)], lastDeliveredAt: null },
          coexistence: { ...diagnosis().coexistence, contacts: "already_synced", history: "accepted" },
        }),
        "waba-b": diagnosis({
          send: { state: "unverified", blockCode: null, recentErrors: [sendError(131026, MINUTE)], lastDeliveredAt: null },
          waba: { ...diagnosis().waba, health: { value: [{ entityType: "WABA", canSendMessage: "BLOCKED", errors: [{ code: 141006, subcode: 2593184 }] }] } },
        }),
        // Meta accepted a send after it.
        "waba-c": diagnosis({ send: { state: "verified", blockCode: null, recentErrors: [sendError(131047, 20 * MINUTE)], lastDeliveredAt: Date.now() - 10 * MINUTE } }),
      },
      templates: {
        "waba-a": {
          ok: true,
          data: {
            data: [
              { name: "order_update", language: "es", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "Hola SECRET_BODY {{1}}" }] },
              { name: "promo", language: "es", status: "REJECTED", category: "MARKETING", components: [{ type: "BODY", text: "REJECTED_BODY" }] },
            ],
          },
        },
      },
    });
    const result = await run(copilotActor({ role: "viewer", timeZone: "Europe/Madrid" }), "copilot_context_get");

    expect(result.structuredContent).toEqual({
      signals: ["131005", "131042", "141006", "2593184"],
      context: {
        timeZone: "Europe/Madrid",
        wabas: [
          {
            wabaId: "waba-a",
            status: "active",
            readiness: "ready",
            phones: [{ phoneNumberId: "111" }],
            diagnosis: expect.objectContaining({ send: expect.objectContaining({ blockCode: "131042", recentErrors: expect.arrayContaining([expect.objectContaining({ code: 368 })]) }) }),
            templates: [{ name: "order_update", language: "es", category: "UTILITY" }],
          },
          expect.objectContaining({ wabaId: "waba-b", status: "pending", templates: [] }),
          expect.objectContaining({ wabaId: "waba-c", templates: [] }),
        ],
      },
    });
    const text = JSON.stringify(result);
    for (const leak of ["+34 600", "SECRET_BODY", "REJECTED_BODY", "displayPhoneNumber", "keys"]) expect(text).not.toContain(leak);
  });

  it("keeps going with a null diagnosis or null templates when the gateway cannot read them", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    await gatewayStub.fail("listTemplates", "Meta is down");
    const result = await run(copilotActor(), "copilot_context_get");
    expect(result.structuredContent).toMatchObject({ signals: [], context: { wabas: [{ wabaId: "waba-a", diagnosis: null, templates: null }] } });
  });
});

describe("copilot_playbook_get", () => {
  it("returns the playbook as @eccos/copilot-playbooks ships it", async () => {
    const result = await run(copilotActor({ role: "viewer" }), "copilot_playbook_get");
    expect(result.structuredContent).toEqual({ entries: JSON.parse(JSON.stringify(PLAYBOOKS)) });
  });
});

describe("copilot_verify", () => {
  const verify = async (check: string, target?: string) =>
    (await run(copilotActor(), "copilot_verify", { check, ...(target ? { target } : {}) })).structuredContent;

  it("answers each check for one WABA from Eccos's own state", async () => {
    const blocked = activeWaba("waba-c", "acct-a", ["113"]);
    blocked.capabilities.send = { status: "blocked", changedAt: 3, blockCode: "131042", suspect: false };
    // Active WABAs reconnected: provisionedAt keeps their first connection.
    const reconnected = { ...activeWaba("waba-d", "acct-a", ["114"]), lastConnectedAt: Date.now() - MINUTE };
    const reconnectedHeard = { ...activeWaba("waba-f", "acct-a", ["116"]), lastConnectedAt: Date.now() - 10 * MINUTE };
    await seed([activeWaba("waba-a", "acct-a", ["111"]), wabaIn("pending", "waba-b", "acct-a"), blocked, reconnected, activeWaba("waba-e", "acct-a", ["115"]), reconnectedHeard], {
      diagnosis: {
        "waba-a": diagnosis(),
        "waba-c": diagnosis({ subscribedApps: { value: { eccosSubscribed: false, otherApps: 1 } } }),
        "waba-d": diagnosis(),
        "waba-f": diagnosis(),
        // Verified long ago (changedAt 3), then Meta denied access a minute ago.
        "waba-e": diagnosis({ send: { state: "verified", blockCode: null, recentErrors: [sendError(131005, MINUTE)], lastDeliveredAt: Date.now() - DAY } }),
      },
      inbound: {
        "waba-a": [eventAt(1, Date.now() - 5 * MINUTE)],
        // Before its reconnect: webhooks have not arrived since.
        "waba-d": [eventAt(2, Date.now() - 5 * MINUTE)],
        "waba-e": [eventAt(3, Date.now() - 2 * DAY)],
        "waba-f": [eventAt(4, Date.now() - MINUTE)],
      },
    });
    expect(await verify("waba-connected", "waba-a")).toEqual({ ok: true });
    expect(await verify("waba-connected", "waba-b")).toEqual({ ok: false, code: "pending" });
    expect(await verify("send-ok", "waba-a")).toEqual({ ok: true });
    expect(await verify("send-ok", "waba-c")).toEqual({ ok: false, code: "131042" });
    expect(await verify("send-ok", "waba-e")).toEqual({ ok: false, code: "131005" });
    expect(await verify("webhook-ok", "waba-a")).toEqual({ ok: true });
    expect(await verify("webhook-ok", "waba-c")).toEqual({ ok: false, code: "not_subscribed" });
    expect(await verify("webhook-ok", "waba-d")).toEqual({ ok: false, code: "no_recent_event" });
    expect(await verify("webhook-ok", "waba-e")).toEqual({ ok: false, code: "no_recent_event" });
    expect(await verify("webhook-ok", "waba-f")).toEqual({ ok: true });
  });

  it("keeps 131005 until a later send is delivered, then drops it from send-ok and the signals", async () => {
    const verified = activeWaba("waba-a", "acct-a", ["111"]);
    verified.capabilities.send = { status: "verified", changedAt: Date.now() - 2 * DAY, blockCode: null, suspect: false };
    const denied = { state: "verified" as const, blockCode: null, recentErrors: [sendError(131005, 10 * MINUTE)], lastDeliveredAt: Date.now() - 2 * DAY };
    await seed([verified], { diagnosis: { "waba-a": diagnosis({ send: denied }) } });
    expect(await verify("send-ok")).toEqual({ ok: false, code: "131005" });
    expect((await run(copilotActor(), "copilot_context_get")).structuredContent).toMatchObject({ signals: ["131005"] });

    await seed([verified], { diagnosis: { "waba-a": diagnosis({ send: { ...denied, lastDeliveredAt: Date.now() - MINUTE } }) } });
    expect(await verify("send-ok")).toEqual({ ok: true });
    expect((await run(copilotActor(), "copilot_context_get")).structuredContent).toMatchObject({ signals: [] });
  });

  it("without a target, webhook-ok checks the newest (re)connection only, so a quiet number does not fail it", async () => {
    // Connected after waba-b first was, but waba-b was reconnected since.
    const quiet = { ...activeWaba("waba-a", "acct-a", ["111"]), provisionedAt: Date.now() - 2 * DAY, lastConnectedAt: Date.now() - 2 * DAY };
    const reconnected = { ...activeWaba("waba-b", "acct-a", ["112"]), provisionedAt: 2, lastConnectedAt: Date.now() - 30 * MINUTE };
    await seed([quiet, reconnected], {
      diagnosis: { "waba-a": diagnosis(), "waba-b": diagnosis() },
      inbound: { "waba-b": [eventAt(1, Date.now() - MINUTE)] },
    });
    expect(await verify("webhook-ok")).toEqual({ ok: true });
    expect(await verify("webhook-ok", "waba-a")).toEqual({ ok: false, code: "no_recent_event" });
  });

  it("without a target, checks every WABA of the account and answers its first failure", async () => {
    const blocked = activeWaba("waba-b", "acct-a", ["112"]);
    blocked.capabilities.send = { status: "blocked", changedAt: 3, blockCode: "131042", suspect: false };
    await seed([activeWaba("waba-a", "acct-a", ["111"]), blocked], { diagnosis: { "waba-a": diagnosis(), "waba-b": diagnosis() } });
    expect(await verify("waba-connected")).toEqual({ ok: true });
    expect(await verify("send-ok")).toEqual({ ok: false, code: "131042" });

    await seed([activeWaba("waba-a", "acct-a", ["111"]), wabaIn("failed", "waba-b", "acct-a")], { diagnosis: { "waba-a": diagnosis() } });
    expect(await verify("waba-connected")).toEqual({ ok: false, code: "failed" });
    expect(await verify("send-ok")).toEqual({ ok: true });
  });

  it("refuses another account's WABA and an unknown check, and says when there is none", async () => {
    await seed([]);
    expect(await verify("waba-connected")).toEqual({ ok: false, code: "no_waba" });
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    expect(codeOf(await run(copilotActor(), "copilot_verify", { check: "send-ok", target: "waba-other" }))).toBe("not_found");
    expect(codeOf(await run(copilotActor(), "copilot_verify", { check: "anything" }))).toBe("invalid_arguments");
  });
});

describe("webhook_resubscribe", () => {
  it("needs the session's own fresh step-up, and never opens an approval request", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    const stale = await run(copilotActor({ stepUpUntil: null }), "webhook_resubscribe");
    const lapsed = await run(copilotActor({ stepUpUntil: Date.now() - 1 }), "webhook_resubscribe");
    expect(codeOf(stale)).toBe("step_up_required");
    expect(codeOf(lapsed)).toBe("step_up_required");
    expect(await writes("resubscribe")).toEqual([]);
    expect(await consoleStub.elevationCalls()).toEqual([]);

    const done = await run(fresh(), "webhook_resubscribe");
    expect(done.structuredContent).toEqual({ status: "resubscribed", wabaId: "waba-a" });
    expect(audits().at(-1)).toMatchObject({ action: "webhook_resubscribe", outcome: "success", clientId: "copilot", resource: { wabaId: "waba-a" } });
  });

  it("is forbidden to a role that cannot configure, before step-up is asked for", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    expect(codeOf(await run(copilotActor({ role: "operator" }), "webhook_resubscribe"))).toBe("forbidden");
    expect(audits().at(-1)).toMatchObject({ outcome: "denied", detail: "forbidden" });
  });

  it("turns Meta's refusal into upstream_error, with none of its text", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])], { resubscribe: { "waba-a": { ok: false, error: "(#100) Meta said something private" } } });
    const result = await run(fresh(), "webhook_resubscribe");
    expect(codeOf(result)).toBe("upstream_error");
    expect(JSON.stringify(result)).not.toContain("Meta said");
  });
});

describe("action tools", () => {
  it("asks for the session's step-up on exactly the actions /mcp puts behind step-up", async () => {
    // A gateway that refuses every call: an action without step-up gets past the guard and reaches it.
    const gateway = new Proxy({}, { get: () => () => Promise.reject(new Error("reached gateway")) });
    const input = { from: "2026-12-01T00:00:00.000Z", to: "2026-12-02T00:00:00.000Z" };
    for (const tool of ACTION_TOOLS) {
      const call = { actor: copilotActor({ stepUpUntil: null }), clients: { gateway, console: {} } as never, consoleOrigin: "https://console.example.test", trail: {} };
      const outcome = await tool.run(input, call).then(
        () => "ran",
        (error: unknown) => (error instanceof CopilotError ? error.code : error instanceof Error ? error.message : "other"),
      );
      const stepUp = TOOLS.find((candidate) => candidate.name === tool.name)?.stepUp;
      expect(outcome, tool.name).toBe(stepUp ? "step_up_required" : "reached gateway");
    }
  });

  it("audits a denied call with the resource it was about", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    expect(codeOf(await run(copilotActor({ role: "operator" }), "webhook_resubscribe", { wabaId: "waba-a" }))).toBe("forbidden");
    expect(audits().at(-1)).toMatchObject({ outcome: "denied", detail: "forbidden", resource: { wabaId: "waba-a" } });
    expect(codeOf(await run(copilotActor(), "webhook_resubscribe", { wabaId: "waba-a" }))).toBe("step_up_required");
    expect(audits().at(-1)).toMatchObject({ outcome: "denied", detail: "step_up_required", resource: { wabaId: "waba-a" } });
  });

  it("number_recheck returns identifiers only, and a code for a WABA it cannot resolve", async () => {
    await seed([wabaIn("pending", "waba-a", "acct-a"), activeWaba("waba-b", "acct-a", ["112"])], {
      reconcile: { "waba-a": { ok: true, status: "pending", error: "subscribe failed: secret detail" } },
    });
    const ran = await run(copilotActor(), "number_recheck", { wabaId: "waba-a" });
    expect(ran.structuredContent).toEqual({ wabaId: "waba-a", status: "pending", recheckRan: true });
    expect(codeOf(await run(copilotActor(), "number_recheck"))).toBe("invalid_arguments");
    expect(codeOf(await run(copilotActor(), "number_recheck", { wabaId: "waba-z" }))).toBe("not_found");
    expect(codeOf(await run(copilotActor(), "number_recheck", { wabaId: 42 }))).toBe("invalid_arguments");
  });

  it("template_send_test sends, and Meta's refusal is a code without its message", async () => {
    const templates = {
      "waba-a": { ok: true as const, data: { data: [{ name: "order_update", language: "en_US", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "Your order shipped." }] }] } },
    };
    await seed([activeWaba("waba-a", "acct-a", ["111"])], { templates });
    const args = { to: "34600000011", name: "order_update", language: "en_US" };
    expect((await run(copilotActor({ role: "operator" }), "template_send_test", args)).structuredContent).toEqual({
      status: "accepted",
      messageId: "wamid.STUB1",
      wabaId: "waba-a",
      phoneNumberId: "111",
      name: "order_update",
      language: "en_US",
    });
    await seed([activeWaba("waba-a", "acct-a", ["111"])], { templates, results: { sendTemplateTest: { ok: false, code: "graph", detail: "(#131026) Message undeliverable" } } });
    const refused = await run(copilotActor(), "template_send_test", args);
    expect(codeOf(refused)).toBe("upstream_error");
    expect(JSON.stringify(refused)).not.toContain("undeliverable");
    expect(codeOf(await run(copilotActor({ role: "viewer" }), "template_send_test", args))).toBe("forbidden");
  });

  it("template_send_test answers each refusal with its closed code", async () => {
    const templates = {
      "waba-a": { ok: true as const, data: { data: [{ name: "order_update", language: "en_US", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "Hi {{1}}" }] }] } },
    };
    await seed([activeWaba("waba-a", "acct-a", ["111", "112"])], { templates });
    const args = { to: "34600000011", name: "order_update", language: "en_US", phoneNumberId: "111", bodyParams: ["Ana"] };
    const code = async (change: Record<string, unknown>) => codeOf(await run(copilotActor(), "template_send_test", { ...args, ...change }));
    expect(await code({ to: "12" })).toBe("invalid_arguments");
    expect(await code({ bodyParams: [] })).toBe("invalid_arguments");
    expect(await code({ name: "missing_one" })).toBe("not_found");
    expect(await code({ phoneNumberId: "999" })).toBe("not_found");
    expect(await code({ wabaId: "waba-a", phoneNumberId: undefined })).toBe("invalid_arguments");
    await seed([activeWaba("waba-a", "acct-a", ["111"])], { templates, results: { sendTemplateTest: { ok: false, code: "rate_limited", detail: null } } });
    expect(await code({})).toBe("upstream_error");
  });

  it("deliveries_retry_failed refuses a reversed window, held_events_replay needs an admin", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    const window = { from: "2026-12-02T00:00:00Z", to: "2026-12-01T00:00:00Z" };
    expect(codeOf(await run(copilotActor(), "deliveries_retry_failed", window))).toBe("invalid_arguments");
    expect(codeOf(await run(copilotActor({ role: "operator" }), "held_events_replay"))).toBe("forbidden");
    expect((await run(copilotActor(), "held_events_replay")).structuredContent).toEqual({ status: "queued", replayed: 0 });
  });
});
