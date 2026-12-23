import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { provisionWaba } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import { purgeRemovedWabas } from "../../src/waba-purge";
import { alarmOf, bootstrapAccount, holdAlarms, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * The operator's suspension of one WABA (`waba-suspension.ts`): its sends answer 403
 * `waba_suspended` and its bulk sends wait, while it receives and the account's other WABA sends.
 */

const OTHER_WABA = "WABA_OTHER";
const NEXT_ACCOUNT = "next-account";
const GUEST = "34600000001";
const HOUR = 3600_000;
const template = { name: "promo", language: { code: "es" } };
const REFUSED = { ok: false, error: "this WABA is suspended, so it cannot send messages", code: "waba_suspended" };

let apiKey = "";
let nextKey = "";
let forwarded: { wabaId: string; events: { type: string }[] }[];
/** Graph's `/messages` calls, by sending number. */
let sends: string[];
let logged: Record<string, unknown>[];

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const suspend = (reason: string | null, wabaId = TEST_WABA_ID) => rpc().setWabaSuspension(wabaId, reason);

function call(method: string, path: string, body?: unknown, key = apiKey): Promise<Response> {
  return exports.default.fetch(`https://gateway.example${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const sendOne = (wabaId = TEST_WABA_ID, key = apiKey) =>
  call("POST", `/v1/wabas/${wabaId}/messages`, { to: GUEST, type: "text", text: { body: "hola" } }, key);
const health = async (key = apiKey) => (await call("GET", `/v1/wabas/${TEST_WABA_ID}/health`, undefined, key)).json();
const codeOf = async (res: Response) => [res.status, ((await res.json()) as { code?: string }).code];
const broadcast = (wabaId = TEST_WABA_ID) =>
  call("POST", `/v1/wabas/${wabaId}/broadcasts`, { template, recipients: [{ to: GUEST }] });
const schedule = (key: string, wabaId = TEST_WABA_ID) =>
  call("PUT", `/v1/wabas/${wabaId}/scheduled/${key}`, { to: GUEST, template, sendAt: Date.now() + HOUR });
const listed = async (key = apiKey) => ((await (await call("GET", "/v1/wabas", undefined, key)).json()) as { wabas: Record<string, unknown>[] }).wabas;
const statusOf = (table: "broadcasts" | "scheduled_sends") => data((i) => i.sql.exec(`SELECT status FROM ${table}`).one().status);
const runAlarm = () => data((i) => alarmOf(i));
const notices = () =>
  data((i) =>
    i.sql
      .exec("SELECT payload FROM deliveries ORDER BY id")
      .toArray()
      .flatMap((row) => (JSON.parse(String(row.payload)) as { events: { type: string; at: number }[] }).events)
      .filter((event) => event.type.endsWith("suspended")),
  );
const suspensionLogs = () => logged.filter((line) => line.area === "suspension").map(({ event, wabaId, reason }) => ({ event, wabaId, reason }));

/** The same WABA, connected by `accountId` as Embedded Signup does. */
async function connect(accountId: string): Promise<void> {
  await cp((i) =>
    i.beginWabaProvisioning({
      accountId,
      wabaId: TEST_WABA_ID,
      metaAccessToken: "token-v2",
      callbackUrl: "https://gateway.example/webhooks/meta",
      phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
    }),
  );
  await provisionWaba(env, accountId, TEST_WABA_ID);
}

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await bootstrapAccount(TEST_ACCOUNT_ID, OTHER_WABA, [{ phoneNumberId: "PN_OTHER" }]);
  ({ apiKey: nextKey } = await bootstrapAccount(NEXT_ACCOUNT, "WABA_NEXT", [{ phoneNumberId: "PN_NEXT" }]));
  for (const wabaId of [TEST_WABA_ID, OTHER_WABA]) await holdAlarms(getGatewayStubForWaba(env, wabaId));
  await rpc().setAccountWebhook({ url: SUBSCRIBER_URL }, TEST_ACCOUNT_ID);
  forwarded = [];
  sends = [];
  logged = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === SUBSCRIBER_URL) {
      forwarded.push(JSON.parse(String(init?.body)));
      return new Response("ok");
    }
    if (url.includes("/message_templates")) {
      return Response.json({
        data: [{ name: "promo", language: "es", status: "APPROVED", id: "1", category: "MARKETING", components: [{ type: "BODY", text: "Hola" }] }],
      });
    }
    if (url.endsWith("/messages")) {
      sends.push(url.split("/").at(-2)!);
      return Response.json({ success: true, contacts: [{ wa_id: GUEST }], messages: [{ id: `wamid.${sends.length}` }] });
    }
    return Response.json({ success: true, data: [] });
  });
  vi.spyOn(console, "log").mockImplementation((line) => {
    if (typeof line === "string" && line.startsWith("{")) logged.push(JSON.parse(line));
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("a suspended WABA", () => {
  const http: [string, (wabaId: string) => Promise<Response>][] = [
    ["a message", (wabaId) => sendOne(wabaId)],
    ["a read receipt", (wabaId) => call("POST", `/v1/wabas/${wabaId}/messages`, { status: "read", message_id: "wamid.IN" })],
    ["a broadcast", (wabaId) => broadcast(wabaId)],
    ["a scheduled send", (wabaId) => schedule("k1", wabaId)],
  ];
  it.each(http)("refuses %s over HTTP with 403 waba_suspended, and the account's other WABA takes it", async (_name, request) => {
    await suspend("policy_violation");

    const refused = await request(TEST_WABA_ID);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual(REFUSED);
    expect(sends).toEqual([]);

    expect((await request(OTHER_WABA)).ok).toBe(true);
  });

  type Target = { wabaId: string; phoneNumberId: string };
  const templateSend = { to: GUEST, templateName: "promo", languageCode: "es" };
  const binding: [string, (target: Target) => Promise<unknown>][] = [
    ["a text", (t) => rpc().sendText({ ...t, to: GUEST, text: "hola" }, TEST_ACCOUNT_ID)],
    ["a reaction", (t) => rpc().sendReaction({ ...t, to: GUEST, messageId: "wamid.IN", emoji: "👍" }, TEST_ACCOUNT_ID)],
    ["a template test", (t) => rpc().sendTemplateTest({ ...t, ...templateSend }, TEST_ACCOUNT_ID)],
    ["an MCP or copilot template test", (t) => rpc().sendTemplateTest({ ...t, ...templateSend, source: "mcp" }, TEST_ACCOUNT_ID)],
    [
      "a broadcast",
      (t) =>
        rpc().createBroadcast(
          { ...t, templateName: "promo", languageCode: "es", columns: [], recipients: [{ to: GUEST, values: [] }], idempotencyKey: "b1" },
          TEST_ACCOUNT_ID,
        ),
    ],
    [
      "a scheduled send",
      (t) => rpc().scheduleSend({ ...t, ...templateSend, key: "k1", sendAt: Date.now() + HOUR, expiresAt: Date.now() + 2 * HOUR }, TEST_ACCOUNT_ID),
    ],
  ];
  it.each(binding)("refuses %s from the binding, and the account's other WABA takes it", async (_name, request) => {
    await suspend("policy_violation");

    expect(await request({ wabaId: TEST_WABA_ID, phoneNumberId: "PNID1" })).toEqual({ ok: false, code: "waba_suspended", detail: null });
    expect(sends).toEqual([]);

    expect(await request({ wabaId: OTHER_WABA, phoneNumberId: "PN_OTHER" })).toMatchObject({ ok: true });
  });

  it("keeps a running broadcast and a due scheduled send waiting, and both go out once it is lifted", async () => {
    expect((await broadcast()).status).toBe(202);
    expect((await schedule("due")).status).toBe(201);
    await suspend("policy_violation");
    const due = () =>
      data((i) => {
        i.sql.exec("UPDATE broadcasts SET next_send_at = 0");
        i.sql.exec("UPDATE scheduled_sends SET next_attempt_at = 0");
      });

    await due();
    await runAlarm();
    expect(sends).toEqual([]);
    expect(await statusOf("broadcasts")).toBe("running");
    expect(await statusOf("scheduled_sends")).toBe("pending");

    await suspend(null);
    // The scheduled send goes first and takes its share of the tick.
    for (let tick = 0; tick < 2; tick++) {
      await due();
      await runAlarm();
    }
    expect(sends).toEqual(["PNID1", "PNID1"]);
    expect(await statusOf("broadcasts")).toBe("completed");
    expect(await statusOf("scheduled_sends")).toBe("sent");
  });

  it("stops the broadcasts whose turn comes after the suspension, even in a tick already sending", async () => {
    await broadcast();
    await broadcast();
    await data((i) => i.sql.exec("UPDATE broadcasts SET next_send_at = 0"));
    const graph = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith("/messages")) await suspend("policy_violation");
      return graph(input, init);
    });

    await runAlarm();

    expect(sends).toEqual(["PNID1"]);
    expect(await data((i) => i.sql.exec("SELECT status FROM broadcast_recipients ORDER BY status").toArray())).toEqual([
      { status: "queued" },
      { status: "sent" },
    ]);
  });

  it("claims no recipient before it may send, so a cancel meanwhile leaves none behind", async () => {
    const { broadcast: running } = (await (await broadcast()).json()) as { broadcast: { id: string } };
    const statuses = () => data((i) => i.sql.exec("SELECT status FROM broadcast_recipients").toArray().map((row) => row.status));
    await data(async (i) => {
      i.sql.exec("UPDATE broadcasts SET next_send_at = 0");
      vi.spyOn(i as unknown as { sendToken(): Promise<string> }, "sendToken").mockImplementation(async () => {
        expect(i.sql.exec("SELECT status FROM broadcast_recipients").toArray()).toEqual([{ status: "queued" }]);
        await i.cancelBroadcast(TEST_ACCOUNT_ID, running.id);
        return "token";
      });
      await alarmOf(i);
    });
    expect(sends).toEqual([]);
    expect(await statuses()).toEqual(["cancelled"]);
  });

  it("still expires a scheduled send past its expiresAt, and lets both kinds be cancelled", async () => {
    const { broadcast: running } = (await (await broadcast()).json()) as { broadcast: { id: string } };
    await schedule("late");
    await suspend("policy_violation");

    await data((i) => i.sql.exec("UPDATE scheduled_sends SET expires_at = 1, next_attempt_at = 0"));
    await runAlarm();
    expect(await data((i) => i.sql.exec("SELECT status, reason FROM scheduled_sends").one())).toEqual({ status: "failed", reason: "expired" });

    await suspend(null);
    await schedule("later");
    await suspend("policy_violation");
    expect((await call("DELETE", `/v1/wabas/${TEST_WABA_ID}/scheduled/later`)).status).toBe(200);
    expect((await call("POST", `/v1/wabas/${TEST_WABA_ID}/broadcasts/${running.id}/cancel`)).status).toBe(200);
    expect(await statusOf("broadcasts")).toBe("cancelled");
    expect(sends).toEqual([]);
  });

  it("still ingests and forwards what arrives, with its status unchanged", async () => {
    await sendOne();
    await suspend("policy_violation");
    const timestamp = String(Math.floor(Date.now() / 1000));
    const value = {
      messaging_product: "whatsapp",
      metadata: { phone_number_id: "PNID1" },
      messages: [{ id: "wamid.IN", from: GUEST, timestamp, type: "text", text: { body: "hola" } }],
      statuses: [{ id: "wamid.1", status: "delivered", timestamp, recipient_id: GUEST }],
    };
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: TEST_WABA_ID, changes: [{ field: "messages", value }] }],
    });
    const res = await exports.default.fetch("https://gateway.example/webhooks/meta", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
      body,
    });
    expect(res.status).toBe(200);
    await runAlarm();

    expect(forwarded.map(({ wabaId }) => wabaId)).toEqual([TEST_WABA_ID]);
    expect(forwarded[0]!.events.map(({ type }) => type).sort()).toEqual(["delivered", "reply"]);
    expect((await listed()).find((waba) => waba.wabaId === TEST_WABA_ID)).toMatchObject({ status: "active", suspended: true });
  });

  it.each([
    ["the same account", TEST_ACCOUNT_ID, () => apiKey],
    ["another account", NEXT_ACCOUNT, () => nextKey],
  ])("stays suspended when it is removed, and when %s connects it again", async (_name, accountId, key) => {
    await suspend("policy_violation");
    expect(await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
    await connect(accountId);

    expect(await codeOf(await sendOne(TEST_WABA_ID, key()))).toEqual([403, "waba_suspended"]);
    const waba = (await listed(key())).find((row) => row.wabaId === TEST_WABA_ID);
    expect(waba).toMatchObject({ status: "active", suspended: true });
    expect(await health(key())).toMatchObject({ health: "unhealthy", reason: "waba_suspended" });
    if (accountId !== TEST_ACCOUNT_ID) expect(JSON.stringify(waba)).not.toContain(TEST_ACCOUNT_ID);
  });

  it("stays suspended when the removed WABA's data is purged and when a bulk pause is lifted", async () => {
    await suspend("policy_violation");
    await cp((i) => i.recordBulkPause368(TEST_WABA_ID, Date.now()));
    expect(await rpc().liftBulkPause(TEST_WABA_ID)).toMatchObject({ lifted: "meta_368" });
    expect(await codeOf(await sendOne())).toEqual([403, "waba_suspended"]);
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    await cp((i) => i.sql.exec("UPDATE waba_removals SET removed_at = 1"));
    await purgeRemovedWabas(env);
    expect(await cp((i) => i.removedOwnerOfWaba(TEST_WABA_ID))).toBeNull();

    await connect(NEXT_ACCOUNT);
    expect(await codeOf(await sendOne(TEST_WABA_ID, nextKey))).toEqual([403, "waba_suspended"]);
  });

  it("answers the account's suspension first and billing last, each lifted on its own", async () => {
    const billing = (billingStatus: "active" | "paused") => getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
    const bulkToken = () => cp((i) => i.getBulkSendTokenForWaba(TEST_WABA_ID));
    await billing("paused");
    await suspend("policy_violation");
    await rpc().setAccountSuspension(TEST_ACCOUNT_ID, "meta_request");
    expect(await codeOf(await sendOne())).toEqual([403, "account_suspended"]);
    expect(await bulkToken()).toBe("account_suspended");
    expect(await health()).toMatchObject({ reason: "account_suspended" });

    await rpc().setAccountSuspension(TEST_ACCOUNT_ID, null);
    expect(await codeOf(await sendOne())).toEqual([403, "waba_suspended"]);
    expect(await bulkToken()).toBe("waba_suspended");
    expect(await health()).toMatchObject({ reason: "waba_suspended" });

    await suspend(null);
    expect(await codeOf(await sendOne())).toEqual([402, "subscription_required"]);
    expect(await bulkToken()).toBe("subscription_required");

    await suspend("policy_violation");
    await billing("active");
    expect(await codeOf(await sendOne())).toEqual([403, "waba_suspended"]);
    await suspend(null);
    expect((await sendOne()).status).toBe(200);
  });
});

describe("GatewayRPC.setWabaSuspension", () => {
  beforeEach(() => rpc().setPlatformEnabled(TEST_ACCOUNT_ID, true));

  it("logs and tells the platform once per change: a repeat does nothing, another reason keeps the date and is only logged", async () => {
    expect(await suspend(null)).toBeNull();
    const first = await suspend("policy_violation");
    expect(first).toEqual({ reason: "policy_violation", at: expect.any(Number) });
    await cp((i) => i.sql.exec("UPDATE waba_suspensions SET suspended_at = 1000"));
    expect(await suspend("policy_violation")).toEqual({ reason: "policy_violation", at: 1000 });
    expect(await suspend("meta_request")).toEqual({ reason: "meta_request", at: 1000 });
    expect(await suspend(null)).toBeNull();
    expect(await suspend(null)).toBeNull();

    expect(suspensionLogs()).toEqual([
      { event: "waba_suspended", wabaId: TEST_WABA_ID, reason: "policy_violation" },
      { event: "waba_suspended", wabaId: TEST_WABA_ID, reason: "meta_request" },
      { event: "waba_unsuspended", wabaId: TEST_WABA_ID, reason: "meta_request" },
    ]);
    expect(await notices()).toEqual([
      { type: "waba_suspended", at: first!.at },
      { type: "waba_unsuspended", at: expect.any(Number) },
    ]);
  });

  it("takes a WABA nobody has connected, tells no one, and holds once it is connected", async () => {
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(await suspend("policy_violation")).toMatchObject({ reason: "policy_violation" });
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM waba_notice_handoffs").one().n)).toBe(0);

    await connect(TEST_ACCOUNT_ID);
    expect(await codeOf(await sendOne())).toEqual([403, "waba_suspended"]);
    expect(await notices()).toEqual([]);
  });

  it("refuses a reason that is not a snake_case code and an invalid WABA id", async () => {
    await expect(suspend("Breaks the rules!")).rejects.toThrow(/invalid reason/);
    await expect(suspend("policy_violation", "bad id")).rejects.toThrow(/invalid wabaId/);
    expect((await sendOne()).status).toBe(200);
  });

  it("never exposes the reason to the account", async () => {
    await suspend("secret_reason_code");
    await runAlarm();
    const seen = [await listed(), await health(), await (await sendOne()).json(), await rpc().listAccountResources(TEST_ACCOUNT_ID), forwarded];

    expect(forwarded).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toContain("secret_reason_code");
  });
});
