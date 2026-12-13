import { PLAYBOOKS } from "@eccos/copilot-playbooks";
import type { CopilotActor } from "@eccos/console-contract";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountFixture } from "../stubs/gateway";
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

describe("copilot_context_get", () => {
  it("gives the account's numbers, diagnosis, approved templates and signals, and no personal data", async () => {
    const blocked = activeWaba("waba-a", "acct-a", ["111"]);
    blocked.capabilities.send = { status: "blocked", changedAt: 3, blockCode: "131042", suspect: false };
    await seed([blocked, wabaIn("pending", "waba-b", "acct-a")], {
      diagnosis: {
        "waba-a": diagnosis({
          send: { state: "blocked", blockCode: "131042", recentErrors: [{ code: 131005, subcode: null, createdAt: 1, fbtraceId: "trace" }] },
          coexistence: { ...diagnosis().coexistence, contacts: "already_synced", history: "accepted" },
        }),
        "waba-b": diagnosis({
          waba: { ...diagnosis().waba, health: { value: [{ entityType: "WABA", canSendMessage: "BLOCKED", errors: [{ code: 141006, subcode: 2593184 }] }] } },
        }),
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
    const result = await run(copilotActor({ role: "viewer" }), "copilot_context_get");

    expect(result.structuredContent).toEqual({
      signals: ["131005", "131042", "141006", "2593184", "already_synced"],
      context: {
        wabas: [
          {
            wabaId: "waba-a",
            status: "active",
            readiness: "ready",
            phones: [{ phoneNumberId: "111" }],
            diagnosis: expect.objectContaining({ send: expect.objectContaining({ blockCode: "131042" }) }),
            templates: [{ name: "order_update", language: "es", category: "UTILITY" }],
          },
          expect.objectContaining({ wabaId: "waba-b", status: "pending", templates: [] }),
        ],
      },
    });
    const text = JSON.stringify(result);
    for (const leak of ["+34 600", "SECRET_BODY", "REJECTED_BODY", "displayPhoneNumber", "keys"]) expect(text).not.toContain(leak);
  });

  it("keeps going with a null diagnosis when the gateway cannot read one", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    const result = await run(copilotActor(), "copilot_context_get");
    expect(result.structuredContent).toMatchObject({ signals: [], context: { wabas: [{ wabaId: "waba-a", diagnosis: null }] } });
  });
});

describe("copilot_playbook_get", () => {
  it("returns the playbook as @eccos/copilot-playbooks ships it", async () => {
    const result = await run(copilotActor({ role: "viewer" }), "copilot_playbook_get");
    expect(result.structuredContent).toEqual({ entries: JSON.parse(JSON.stringify(PLAYBOOKS)) });
  });
});

describe("copilot_verify", () => {
  it("answers each check from Eccos's own state", async () => {
    const blocked = activeWaba("waba-c", "acct-a", ["113"]);
    blocked.capabilities.send = { status: "blocked", changedAt: 3, blockCode: "131042", suspect: false };
    await seed([activeWaba("waba-a", "acct-a", ["111"]), wabaIn("pending", "waba-b", "acct-a"), blocked], {
      diagnosis: {
        "waba-a": diagnosis(),
        "waba-c": diagnosis({ subscribedApps: { value: { eccosSubscribed: false, otherApps: 1 } } }),
      },
    });
    const actor = copilotActor();
    const verdicts = await Promise.all(
      [
        ["waba-connected", "waba-a"],
        ["waba-connected", "waba-b"],
        ["send-ok", "waba-a"],
        ["send-ok", "waba-c"],
        ["webhook-ok", "waba-a"],
        ["webhook-ok", "waba-c"],
      ].map(async ([check, target]) => (await run(actor, "copilot_verify", { check, target })).structuredContent),
    );
    expect(verdicts).toEqual([
      { ok: true },
      { ok: false, code: "pending" },
      { ok: true },
      { ok: false, code: "131042" },
      { ok: true },
      { ok: false, code: "not_subscribed" },
    ]);
  });

  it("needs a target among several WABAs, refuses another account's, and says when there is none", async () => {
    await seed([]);
    expect((await run(copilotActor(), "copilot_verify", { check: "waba-connected" })).structuredContent).toEqual({ ok: false, code: "no_waba" });
    await seed([activeWaba("waba-a", "acct-a", ["111"]), activeWaba("waba-b", "acct-a", ["112"])]);
    expect(codeOf(await run(copilotActor(), "copilot_verify", { check: "send-ok" }))).toBe("invalid_arguments");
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

  it("deliveries_retry_failed refuses a reversed window, held_events_replay needs an admin", async () => {
    await seed([activeWaba("waba-a", "acct-a", ["111"])]);
    const window = { from: "2026-12-02T00:00:00Z", to: "2026-12-01T00:00:00Z" };
    expect(codeOf(await run(copilotActor(), "deliveries_retry_failed", window))).toBe("invalid_arguments");
    expect(codeOf(await run(copilotActor({ role: "operator" }), "held_events_replay"))).toBe("forbidden");
    expect((await run(copilotActor(), "held_events_replay")).structuredContent).toEqual({ status: "queued", replayed: 0 });
  });
});
