import { env, exports } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane, RegisterWabaInput } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { EccosGateway } from "../../src/gateway";
import { provisionWaba } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import worker from "../../src/worker";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * `waba_connected` and `waba_disconnected`: queued by the control plane with the change, handed
 * to the WABA's queue as batches of their own, retried by the cron, never billing activity. And a
 * reconnect of an active WABA, which keeps it sending until the new connection is provisioned.
 */

const SECRET = "platform-secret";
const PHONE_2 = { phoneNumberId: "PNID2", displayPhoneNumber: "+34600000002" };

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);

let apiKey = "";
let forwarded: { body: string; signature: string | null }[];
let graphCalls: string[];

/** The notices queued in the WABA's deliveries, oldest first. */
const notices = () =>
  data((i) =>
    i.sql
      .exec("SELECT payload FROM deliveries ORDER BY id")
      .toArray()
      .flatMap((row) => (JSON.parse(String(row.payload)) as { events: { type: string }[] }).events)
      .filter((event) => event.type.startsWith("waba_")),
  );
const handoffs = () => cp((i) => i.sql.exec("SELECT waba_id FROM waba_notice_handoffs").toArray().length);

function reconnect(overrides: Partial<RegisterWabaInput> = {}) {
  return cp((i) =>
    i.beginWabaProvisioning({
      accountId: TEST_ACCOUNT_ID,
      wabaId: TEST_WABA_ID,
      metaAccessToken: "token-v2",
      callbackUrl: "https://gateway.example/webhooks/meta",
      phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }, PHONE_2],
      ...overrides,
    }),
  );
}

function send(): Promise<Response> {
  return exports.default.fetch(`https://gateway.example/v1/wabas/${TEST_WABA_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ to: "34600000011", phoneNumberId: "PNID1", type: "text", text: { body: "still here" } }),
  });
}

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await holdAlarms();
  await rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SECRET }, TEST_ACCOUNT_ID);
  // An active WABA provisioned once, with what that proved about it.
  await cp((i) =>
    i.sql.exec("UPDATE wabas SET provisioned_at = 1000, receive_verified_at = 2000 WHERE waba_id = ?", TEST_WABA_ID),
  );
  forwarded = [];
  graphCalls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === SUBSCRIBER_URL) {
      forwarded.push({ body: String(init?.body), signature: new Headers(init?.headers).get("x-eccos-signature") });
      return new Response("ok");
    }
    graphCalls.push(`${url} ${new Headers(init?.headers).get("authorization")}`);
    if (url.endsWith("/messages")) return Response.json({ contacts: [{ wa_id: "34600000011" }], messages: [{ id: "wamid.SENT" }] });
    return Response.json({ success: true });
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("a reconnect of an active WABA", () => {
  it("keeps it sending on what it had until the new connection is provisioned, then tells the platform once", async () => {
    await reconnect();

    expect((await cp((i) => i.getWabaById(TEST_WABA_ID)))?.status).toBe("active");
    expect((await send()).status).toBe(200);
    expect(graphCalls.at(-1)).toContain("Bearer tenant-token");
    expect(await notices()).toEqual([]);

    expect(await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ waba: { status: "active" }, error: null });

    const waba = await cp((i) => i.getWabaRecord(TEST_ACCOUNT_ID, TEST_WABA_ID));
    expect(waba).toMatchObject({ metaAccessToken: "token-v2", provisionedAt: 1000, sendState: "verified" });
    expect(waba?.phones.map((phone) => phone.phoneNumberId)).toEqual(["PNID1", "PNID2"]);
    expect((await cp((i) => i.getWabaById(TEST_WABA_ID)))?.capabilities.receive.status).toBe("verified");
    expect(await notices()).toEqual([
      {
        type: "waba_connected",
        at: expect.any(Number),
        reference: null,
        phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }, PHONE_2],
      },
    ]);
    expect(await handoffs()).toBe(0);
  });

  it("with what it already has re-provisions nothing, and still tells the platform with its session", async () => {
    await reconnect();
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    const calls = graphCalls.length;

    await reconnect({ session: { id: "cs_again", reference: "cli_42" } });

    expect(await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))).toBeNull();
    expect(graphCalls).toHaveLength(calls);
    expect((await notices()).at(-1)).toMatchObject({ type: "waba_connected", reference: "cli_42", sessionId: "cs_again" });
    expect(await notices()).toHaveLength(2);
  });

  it("that cannot be provisioned leaves the WABA as it was, and can be tried again", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => Response.json({ error: { code: 100 } }, { status: 400 }));
    await reconnect();

    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);

    const waba = await cp((i) => i.getWabaRecord(TEST_ACCOUNT_ID, TEST_WABA_ID));
    expect(waba).toMatchObject({ status: "active", metaAccessToken: "tenant-token", provisioningError: expect.any(String) });
    expect(waba?.phones).toHaveLength(1);
    expect(await notices()).toEqual([]);
    await reconnect();
    expect(await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))).toMatchObject({
      metaAccessToken: "token-v2",
    });
  });

  it("is refused removal while its provisioning holds the lease", async () => {
    await reconnect();
    await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID));

    expect(await cp((i) => i.removeWaba(TEST_ACCOUNT_ID, TEST_WABA_ID, { confirmActiveWabaId: TEST_WABA_ID }))).toBe(
      "provisioning",
    );
  });

  it("never overwrites the reference: a session asking for another is reported as referenceConflict", async () => {
    await cp((i) => i.setWabaReference(TEST_ACCOUNT_ID, TEST_WABA_ID, "cli_1"));

    await reconnect({ session: { id: "cs_other", reference: "cli_2" } });
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);

    expect(await cp((i) => i.getWabaById(TEST_WABA_ID))).toMatchObject({ reference: "cli_1", sessionId: "cs_other" });
    expect(await notices()).toEqual([
      expect.objectContaining({ type: "waba_connected", reference: "cli_1", sessionId: "cs_other", referenceConflict: "cli_2" }),
    ]);
  });
});

describe("platform notices", () => {
  it("reach the account's webhook signed, in the wabaId envelope, and never activate the account", async () => {
    await reconnect();
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);

    await data((i) => alarmOf(i));

    expect(forwarded).toHaveLength(1);
    const body = JSON.parse(forwarded[0]!.body);
    expect(body).toEqual({ wabaId: TEST_WABA_ID, events: [expect.objectContaining({ type: "waba_connected" })] });
    expect(forwarded[0]!.signature).toBe(await signPayload(forwarded[0]!.body, SECRET));
    const activation = () => data((i) => i.sql.exec("SELECT value FROM config WHERE key = '__activation__'").toArray());
    expect(await activation()).toEqual([]);
    expect(await data((i) => i.getCounts().inbound)).toBe(0);

    await data((i) =>
      i.ingest([{ type: "message", from: "34600000009", messageId: "wamid.IN", at: Date.now(), phoneNumberId: "PNID1", messageType: "text", text: "hola" }]),
    );
    await data((i) => alarmOf(i));
    expect(await activation()).toHaveLength(1);
  });

  it("tell the platform when Meta disconnects the WABA, either way, and when it lifts a ban", async () => {
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "account_disabled", Date.now()));
    expect(await notices()).toEqual([{ type: "waba_disconnected", at: expect.any(Number), reason: "account_disabled" }]);

    await cp((i) => i.reinstateDisabledWaba(TEST_WABA_ID, Date.now()));
    expect((await notices()).at(-1)).toEqual({
      type: "waba_connected",
      at: expect.any(Number),
      reference: null,
      phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
    });

    await cp((i) => i.recordWabaMetaCheck(TEST_ACCOUNT_ID, TEST_WABA_ID, "token_invalid"));
    expect(await notices()).toHaveLength(2);
    await cp((i) => i.recordWabaMetaCheck(TEST_ACCOUNT_ID, TEST_WABA_ID, "token_invalid"));
    expect((await notices()).at(-1)).toEqual({ type: "waba_disconnected", at: expect.any(Number), reason: "token_invalid" });
  });

  it("stay queued when the handoff fails, and the cron hands them over once", async () => {
    const accept = vi.spyOn(EccosGateway.prototype, "acceptNotice").mockRejectedValueOnce(new Error("gateway down"));
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));
    expect(await handoffs()).toBe(1);
    expect(await notices()).toEqual([]);
    accept.mockRestore();

    await worker.scheduled!(createScheduledController({ scheduledTime: new Date() }), env, createExecutionContext());

    expect(await handoffs()).toBe(0);
    expect(await notices()).toEqual([expect.objectContaining({ type: "waba_disconnected", reason: "partner_removed" })]);
  });

  it("are queued once however often the same handoff arrives", async () => {
    const notice = { type: "waba_disconnected" as const, at: 1, reason: "not_found" as const };
    expect(await data((i) => i.acceptNotice(7, TEST_ACCOUNT_ID, notice))).toBe(true);
    expect(await data((i) => i.acceptNotice(7, TEST_ACCOUNT_ID, notice))).toBe(true);

    expect(await notices()).toHaveLength(1);
  });

  it("never reach another account's data, and a removal drops the ones not handed over", async () => {
    await data((i) => i.claimOwner(TEST_ACCOUNT_ID, null));
    expect(await data((i) => i.acceptNotice(1, "acc-next", { type: "waba_disconnected", at: 1, reason: "not_found" }))).toBe(false);
    expect(await notices()).toEqual([]);

    vi.spyOn(EccosGateway.prototype, "acceptNotice").mockRejectedValue(new Error("gateway down"));
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));
    expect(await handoffs()).toBe(1);
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);

    expect(await handoffs()).toBe(0);
  });
});
