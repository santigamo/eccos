/**
 * eccos-sqtv.8: a number added to an active WABA after onboarding. Its messages are held while
 * the gateway asks Meta, at most once per window, and adopts it when the plan allows.
 */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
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

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  await new GatewayRPC(createExecutionContext(), env).setAccountWebhook({ url: SUBSCRIBER_URL, secret: "s" }, TEST_ACCOUNT_ID);
  await new GatewayRPC(createExecutionContext(), env).setPlatformReturnOrigin(TEST_ACCOUNT_ID, "https://platform.example");
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  forwarded = [];
  graphCalls = 0;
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
      return Response.json({ data: listed });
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
    await post("PNID2", "wamid.LATE");

    expect(lines("webhook_held")).toEqual([expect.objectContaining({ phoneNumberId: "PNID2", reason: "phone_reconcile" })]);
    expect(lines("webhook_ignored")).toEqual([]);
    await reconciled();
    expect(lines("waba_phone_reconcile")[0]).toMatchObject({ phoneNumberId: "PNID2", outcome: "adopted", released: 1, discarded: 0 });
    expect(await phonesOf()).toEqual(["PNID1", "PNID2"]);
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
    expect(await data((i) => i.holdUnknownPhone("PNID2", []))).toMatchObject({ reconcile: true });
    expect(await data((i) => i.holdUnknownPhone("PNID2", []))).toMatchObject({ held: true, reconcile: false });
    expect(await data((i) => i.releaseHeld(["PNID1"]))).toEqual({ released: 0, discarded: 0 });
    expect(await heldRows()).toBe(2);
    expect(await data((i) => i.endPhoneReconcile(["PNID1", "PNID2"]))).toEqual({ released: 0, discarded: 0 });
    expect(await heldRows()).toBe(0);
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
