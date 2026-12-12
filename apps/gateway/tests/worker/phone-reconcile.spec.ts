/**
 * eccos-sqtv.8: a number added to an active WABA after onboarding. Its messages are held while
 * the gateway asks Meta, at most once per window, and adopts it when the plan allows.
 */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import type { EccosGateway } from "../../src/gateway";
import { PHONE_RECONCILE_EVERY_MS } from "../../src/phone-reconcile";
import { GatewayRPC } from "../../src/rpc";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);

let log: ReturnType<typeof vi.spyOn>;
let forwarded: string[];
let graphCalls: number;
let listed: { id: string; display_phone_number: string }[];
let onGraph: () => Promise<Response | undefined>;

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  await new GatewayRPC(createExecutionContext(), env).setAccountWebhook({ url: SUBSCRIBER_URL, secret: "s" }, TEST_ACCOUNT_ID);
  await new GatewayRPC(createExecutionContext(), env).setPlatformReturnOrigin(TEST_ACCOUNT_ID, "https://platform.example");
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  forwarded = [];
  graphCalls = 0;
  onGraph = async () => undefined;
  listed = [
    { id: "PNID1", display_phone_number: "+34600000000" },
    { id: "PNID2", display_phone_number: "+34600000002" },
  ];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === SUBSCRIBER_URL) {
      forwarded.push(String(init?.body));
      return new Response("ok");
    }
    if (url.includes(`/${TEST_WABA_ID}/phone_numbers`)) {
      graphCalls += 1;
      return (await onGraph()) ?? Response.json({ data: listed });
    }
    return Response.json({ success: true });
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const lines = (event: string) =>
  log.mock.calls
    .map(([arg]) => (typeof arg === "string" && arg.startsWith("{") ? JSON.parse(arg) : null))
    .filter((line) => line?.event === event);

async function post(phoneNumberId: string, messageId: string, wabaId = TEST_WABA_ID) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: wabaId,
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: phoneNumberId },
          messages: [{ from: "34600000000", id: messageId, timestamp: "1700000000", type: "text", text: { body: "hi" } }],
        },
      }],
    }],
  });
  const response = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  expect(response.status).toBe(200);
}

const reconciled = () => vi.waitFor(() => expect(lines("waba_phone_reconcile")).toHaveLength(1));
const phonesOf = () => cp((i) => i.getWabaById(TEST_WABA_ID)?.phones.map((p) => p.phoneNumberId));
const inbound = () => data((i) => i.getCounts().inbound);
const reply = (messageId: string): WhatsAppCallbackEvent[] => [{ type: "reply", from: "34600000000", messageId, text: "hi", at: 1_700_000_000_000 }];
const heldRows = () => data((i) => Number(i.sql.exec("SELECT COUNT(*) AS n FROM held_webhooks").one().n));
const notices = () =>
  data((i) =>
    i.sql
      .exec("SELECT payload FROM deliveries ORDER BY id")
      .toArray()
      .flatMap((row) => (JSON.parse(String(row.payload)) as { events: { type: string }[] }).events)
      .filter((event) => event.type === "waba_connected"),
  );

describe("a number added after onboarding", () => {
  it("is adopted from Meta, its held message delivered and the platform told with waba_connected", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET provisioning_fingerprint = 'before' WHERE waba_id = ?", TEST_WABA_ID));
    await post("PNID2", "wamid.LATE");

    expect(lines("webhook_held")).toEqual([expect.objectContaining({ phoneNumberId: "PNID2", reason: "phone_reconcile" })]);
    expect(lines("webhook_ignored")).toEqual([]);
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ phoneNumberId: "PNID2", outcome: "adopted", released: 1, discarded: 0 });
    expect(await phonesOf()).toEqual(["PNID1", "PNID2"]);
    // A reconnect on the same token is no longer taken for the list before this one.
    expect(await cp((i) => i.sql.exec("SELECT provisioning_fingerprint AS f FROM wabas WHERE waba_id = ?", TEST_WABA_ID).one().f)).toBeNull();
    expect(await heldRows()).toBe(0);
    expect(await inbound()).toBe(1);
    const [notice] = await notices();
    expect(notice).toMatchObject({ type: "waba_connected", phones: [{ phoneNumberId: "PNID1" }, { phoneNumberId: "PNID2", displayPhoneNumber: "+34600000002" }] });
    expect(notice).not.toHaveProperty("sessionId");

    await post("PNID2", "wamid.NEXT");
    expect(await inbound()).toBe(2);
    await data((i) => alarmOf(i));
    expect(forwarded.filter((body) => body.includes("wamid.LATE"))).toHaveLength(1);
    expect(forwarded.filter((body) => body.includes("wamid.NEXT"))).toHaveLength(1);
    expect(graphCalls).toBe(1);
  });

  it("is not adopted past the plan: the hold is discarded and nothing is told", async () => {
    await cp((i) => i.sql.exec("UPDATE accounts SET connect_policy = 'setup' WHERE account_id = ?", TEST_ACCOUNT_ID));
    await post("PNID2", "wamid.LATE");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "subscription_required", released: 0, discarded: 1 });
    expect(await phonesOf()).toEqual(["PNID1"]);
    expect(await heldRows()).toBe(0);
    expect(await notices()).toEqual([]);
  });

  it("that Meta does not list is discarded, and Graph is asked once per window however many arrive", async () => {
    listed.pop();
    await post("PNID9", "wamid.1");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "not_listed", discarded: 1 });
    for (const id of ["wamid.2", "wamid.3", "wamid.4"]) await post("PNID9", id);

    expect(graphCalls).toBe(1);
    expect(lines("webhook_ignored").map((line) => line.reason)).toEqual(["phone_not_registered", "phone_not_registered", "phone_not_registered"]);
    expect(await heldRows()).toBe(0);
    expect(await data((i) => i.claimPhoneAlert())).toBe(false);

    // The window over, the next one asks again.
    await data((i) => i.saveConfig({ __phone_reconcile_started_at__: String(Date.now() - PHONE_RECONCILE_EVERY_MS) }));
    listed.push({ id: "PNID9", display_phone_number: "+34600000009" });
    await post("PNID9", "wamid.5");
    await vi.waitFor(() => expect(lines("waba_phone_reconcile")).toHaveLength(2));
    expect(graphCalls).toBe(2);
    expect(await phonesOf()).toEqual(["PNID1", "PNID9"]);
  });

  it("keeps an unknown number's hold while the reconcile runs, whatever else releases", async () => {
    const run = await data((i) => i.holdUnknownPhone("PNID2", reply("wamid.1")));
    expect(run).toMatchObject({ startedAt: expect.any(Number) });
    expect(await data((i) => i.holdUnknownPhone("PNID2", reply("wamid.2")))).toMatchObject({ held: true, startedAt: null });
    expect(await data((i) => i.releaseHeld(["PNID1"]))).toEqual({ released: 0, discarded: 0 });
    expect(await heldRows()).toBe(2);
    const { startedAt } = run as { startedAt: number };
    expect(await data((i) => i.endPhoneReconcile(startedAt, ["PNID1", "PNID2"]))).toEqual({ released: 2, discarded: 0 });
    expect(await heldRows()).toBe(0);
  });

  it("is not stolen from another WABA or account: the hold is discarded and nothing is told", async () => {
    await bootstrapAccount(TEST_ACCOUNT_ID, "WABA_TWO", [{ phoneNumberId: "PNID2" }]);
    await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PNID3" }]);
    listed.push({ id: "PNID3", display_phone_number: "+34600000003" });
    await post("PNID2", "wamid.A");
    await reconciled();
    await data((i) => i.saveConfig({ __phone_reconcile_started_at__: String(Date.now() - PHONE_RECONCILE_EVERY_MS) }));
    await post("PNID3", "wamid.B");
    await vi.waitFor(() => expect(lines("waba_phone_reconcile")).toHaveLength(2));

    expect(lines("waba_phone_reconcile").map(({ phoneNumberId, outcome, discarded }) => ({ phoneNumberId, outcome, discarded }))).toEqual([
      { phoneNumberId: "PNID2", outcome: "registered_elsewhere", discarded: 1 },
      { phoneNumberId: "PNID3", outcome: "registered_elsewhere", discarded: 1 },
    ]);
    expect(await phonesOf()).toEqual(["PNID1"]);
    expect(await cp((i) => i.getWabaById("WABA_TWO")?.phones.map((p) => p.phoneNumberId))).toEqual(["PNID2"]);
    expect(await cp((i) => i.getWabaById("WABA_OTHER")?.phones.map((p) => p.phoneNumberId))).toEqual(["PNID3"]);
    expect(await heldRows()).toBe(0);
    expect(await notices()).toEqual([]);
  });

  it("is adopted for an account that is no platform, with no notice", async () => {
    await new GatewayRPC(createExecutionContext(), env).setPlatformReturnOrigin(TEST_ACCOUNT_ID, null);
    await post("PNID2", "wamid.LATE");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "adopted", released: 1 });
    expect(await phonesOf()).toEqual(["PNID1", "PNID2"]);
    expect(await notices()).toEqual([]);
  });

  it("is refused while billing is paused", async () => {
    await cp((i) => i.sql.exec("UPDATE accounts SET connect_policy = 'paused' WHERE account_id = ?", TEST_ACCOUNT_ID));
    await post("PNID2", "wamid.LATE");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "subscription_required", discarded: 1 });
    expect(await phonesOf()).toEqual(["PNID1"]);
  });

  it("fails when Graph does, keeping the hold for the next release and alerting once", async () => {
    onGraph = async () => Response.json({ error: { message: "boom", code: 1 } }, { status: 500 });
    await post("PNID2", "wamid.LATE");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "failed", released: 0, discarded: 0 });
    expect(await heldRows()).toBe(1);
    expect(await data((i) => i.claimPhoneAlert())).toBe(false);
  });

  it.each(["disconnected", "pending"])("leaves the hold alone when the WABA turns %s while Graph is read", async (status) => {
    onGraph = async () => {
      await cp((i) => i.sql.exec("UPDATE wabas SET status = ? WHERE waba_id = ?", status, TEST_WABA_ID));
      return undefined;
    };
    await post("PNID2", "wamid.LATE");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "waba_inactive", released: 0, discarded: 0 });
    expect(await phonesOf()).toEqual(["PNID1"]);
    expect(await heldRows()).toBe(1);
    expect(await notices()).toEqual([]);
    expect(await data((i) => i.claimPhoneAlert())).toBe(true);
  });

  it("does not ask Graph with the old token while a reconnect waits, and leaves the window open", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET reprovision = '{}' WHERE waba_id = ?", TEST_WABA_ID));
    await post("PNID2", "wamid.A");
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ outcome: "reconnecting", released: 0, discarded: 0 });
    await post("PNID2", "wamid.B");
    await vi.waitFor(() => expect(lines("waba_phone_reconcile")).toHaveLength(2));

    expect(graphCalls).toBe(0);
    expect(lines("webhook_ignored")).toEqual([]);
    expect(await heldRows()).toBe(2);
    expect(await data((i) => i.claimPhoneAlert())).toBe(true);

    // The registered number's traffic releases nothing of the number the reconnect may bring...
    await post("PNID1", "wamid.KNOWN");
    expect(await heldRows()).toBe(2);
    // ...and the reconnect's own release delivers it.
    expect(await data((i) => i.releaseHeld(["PNID1", "PNID2"]))).toMatchObject({ released: 2, discarded: 0 });
  });

  it("ignores the end of a run a newer one replaced", async () => {
    const first = (await data((i) => i.holdUnknownPhone("PNID2", reply("wamid.1")))) as { startedAt: number };
    // Its lease and window over, a newer run starts.
    await data((i) => i.saveConfig({ __phone_reconcile_started_at__: String(first.startedAt - PHONE_RECONCILE_EVERY_MS) }));
    const second = (await data((i) => i.holdUnknownPhone("PNID2", reply("wamid.2")))) as { startedAt: number };
    expect(second.startedAt).toEqual(expect.any(Number));

    expect(await data((i) => i.endPhoneReconcile(first.startedAt, ["PNID1"]))).toEqual({ released: 0, discarded: 0 });
    expect(await heldRows()).toBe(2);
    expect(await data((i) => i.holdUnknownPhone("PNID2", reply("wamid.3")))).toMatchObject({ held: true, startedAt: null });
    await data((i) => i.endPhoneReconcile(second.startedAt, ["PNID1", "PNID2"]));
    expect(await heldRows()).toBe(0);
  });

  it("is ingested when a reconcile adopted it after the batch was routed, re-reading the registry only then", async () => {
    // Routing reads the registry before PNID2 is adopted; the reconcile ends after.
    const read = EccosControlPlane.prototype.getWabaById;
    const lookups = vi.spyOn(EccosControlPlane.prototype, "getWabaById");
    const beforeAdoption = function (this: EccosControlPlane, wabaId: string) {
      const waba = read.call(this, wabaId);
      return waba && { ...waba, phones: waba.phones.filter((p) => p.phoneNumberId !== "PNID2") };
    };
    lookups.mockImplementationOnce(beforeAdoption);
    await cp((i) => i.sql.exec("INSERT INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, 'PNID2', '')", TEST_WABA_ID));
    const now = Date.now();
    await data((i) => i.saveConfig({ __phone_reconcile_started_at__: String(now - 1000), __phone_reconcile_ended_at__: String(now + 60_000) }));
    await post("PNID2", "wamid.LATE");
    expect(await inbound()).toBe(1);
    expect(lookups).toHaveBeenCalledTimes(2);

    // A reconcile that ended before routing: the routed read already saw it.
    await data((i) => i.saveConfig({ __phone_reconcile_ended_at__: String(now - 500) }));
    lookups.mockClear();
    lookups.mockImplementationOnce(beforeAdoption);
    await post("PNID2", "wamid.NEXT");
    expect(lookups).toHaveBeenCalledTimes(1);
    expect(lines("webhook_ignored").map((line) => line.reason)).toEqual(["phone_not_registered"]);
    expect(graphCalls).toBe(0);
  });
});

describe("what stays ignored", () => {
  it("an unknown WABA, and an unknown number on a disconnected one, without asking Graph", async () => {
    await post("PNX", "wamid.X", "999");
    await cp((i) => i.sql.exec("UPDATE wabas SET status = 'disconnected' WHERE waba_id = ?", TEST_WABA_ID));
    await post("PNID2", "wamid.Y");
    expect(lines("webhook_ignored").map(({ reason, wabaId }) => ({ reason, wabaId }))).toEqual([
      { reason: "unknown_waba", wabaId: "999" },
      { reason: "phone_not_registered", wabaId: TEST_WABA_ID },
    ]);
    expect(graphCalls).toBe(0);
    expect(await heldRows()).toBe(0);
  });
});
