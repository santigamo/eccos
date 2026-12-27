import { env, exports } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane, RegisterWabaInput } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { EccosGateway } from "../../src/gateway";
import { NOTICE_RETENTION_MS } from "../../src/platform-notices";
import { provisionWaba, runClaim } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import worker from "../../src/worker";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, setNotices, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * `waba_connected`, `waba_disconnected`, `waba_suspended` and `waba_unsuspended`: queued by the control plane with the change, handed
 * to the WABA's queue as batches of their own, retried by the cron, never billing activity. And a
 * reconnect of an active WABA, which keeps it sending until the new connection is provisioned.
 */

const SECRET = "platform-secret";
const original = EccosGateway.prototype.acceptNotice;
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
const wabaRow = () =>
  cp((i) =>
    i.sql
      .exec("SELECT status, reprovision, provisioning_next_attempt_at, provisioning_lease_until FROM wabas WHERE waba_id = ?", TEST_WABA_ID)
      .toArray()[0],
  );
const gatewayConfig = (key: string) =>
  data((i) => (i.sql.exec("SELECT value FROM config WHERE key = ?", key).toArray()[0]?.value as string | undefined) ?? null);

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
  // The permission alone: a platform's notices need no return origin, nor the account's preference.
  await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, true);
  await setNotices(false);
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

    const reconnectedAt = Date.now();
    expect(await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ waba: { status: "active" }, error: null });

    const waba = await cp((i) => i.getWabaRecord(TEST_ACCOUNT_ID, TEST_WABA_ID));
    expect(waba).toMatchObject({ metaAccessToken: "token-v2", provisionedAt: 1000, sendState: "verified" });
    // provisionedAt keeps the first connection; lastConnectedAt moves with every successful one.
    expect((await cp((i) => i.getWabaById(TEST_WABA_ID)))?.lastConnectedAt).toBeGreaterThanOrEqual(reconnectedAt);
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

  it("is refused removal while its provisioning holds the lease, even when reconnected again meanwhile", async () => {
    await reconnect();
    const first = await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID));
    const lease = (await wabaRow())?.provisioning_lease_until;

    await reconnect({ metaAccessToken: "token-v3" });

    expect((await wabaRow())?.provisioning_lease_until).toBe(lease);
    expect(await cp((i) => i.removeWaba(TEST_ACCOUNT_ID, TEST_WABA_ID, { confirmActiveWabaId: TEST_WABA_ID }))).toBe(
      "provisioning",
    );
    expect(await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))).toBeNull();
    // The earlier claim lost: it changes nothing, its gateway's configuration included.
    expect(await runClaim(env, first!)).toMatchObject({ waba: { status: "active", metaAccessToken: "tenant-token" } });
    expect(await gatewayConfig("META_WEBHOOK_CALLBACK_URL")).toBeNull();
  });

  it("keeps the connection's CONNECTED_AT and configures its gateway only once it succeeds", async () => {
    await gatewayStub().saveConfig({ CONNECTED_AT: "1000", META_PHONE_NUMBER_ID: "PNID1" });
    await reconnect({ phones: [PHONE_2] });

    const claim = await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID));
    expect(claim).toMatchObject({ reprovision: true, phones: [PHONE_2] });
    await runClaim(env, claim!);

    expect(await gatewayConfig("CONNECTED_AT")).toBe("1000");
    expect(await gatewayConfig("META_PHONE_NUMBER_ID")).toBe("PNID2");
    expect(await gatewayConfig("META_WEBHOOK_CALLBACK_URL")).toBe("https://gateway.example/webhooks/meta");
  });

  it("keeps a number a phone reconcile adopted while it was in flight", async () => {
    await reconnect({ phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }] });
    const claim = await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID));
    // Added in WhatsApp Manager after the reconnect read the WABA's numbers.
    await cp((i) =>
      i.adoptLatePhones(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }, PHONE_2]),
    );
    await runClaim(env, claim!);

    const phones = await cp((i) => i.getWabaById(TEST_WABA_ID)?.phones.map((p) => p.phoneNumberId));
    expect(phones?.sort()).toEqual(["PNID1", "PNID2"]);
  });

  it("records its session, on GET /v1/wabas too, only once it succeeds", async () => {
    const listed = async () =>
      (
        (await (
          await exports.default.fetch("https://gateway.example/v1/wabas", { headers: { authorization: `Bearer ${apiKey}` } })
        ).json()) as { wabas: { sessionId?: string; reference: string | null }[] }
      ).wabas[0];
    await reconnect({ session: { id: "cs_new", reference: "cli_7" } });
    // Asked again before it ran: the latest session is the one that counts.
    await reconnect({ session: { id: "cs_newer", reference: "cli_7" } });

    expect(await listed()).not.toHaveProperty("sessionId");
    expect(await listed()).toMatchObject({ reference: null });

    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    expect(await listed()).toMatchObject({ sessionId: "cs_newer", reference: "cli_7" });
  });

  it("never takes a number another WABA registered while it waited", async () => {
    await reconnect();
    await cp((i) =>
      i.registerWaba({
        accountId: TEST_ACCOUNT_ID,
        wabaId: "WABA_OTHER",
        metaAccessToken: "other-token",
        provisioningStatus: "active",
        phones: [PHONE_2],
      }),
    );

    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);

    expect((await cp((i) => i.getWabaRecord(TEST_ACCOUNT_ID, TEST_WABA_ID)))?.phones.map((p) => p.phoneNumberId)).toEqual(["PNID1"]);
    expect((await cp((i) => i.getWabaRecord(TEST_ACCOUNT_ID, "WABA_OTHER")))?.phones.map((p) => p.phoneNumberId)).toEqual(["PNID2"]);
  });

  it("is dropped when the WABA disconnects meanwhile: a retry or a reinstatement uses what it had", async () => {
    await reconnect();
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "account_disabled", Date.now()));
    expect(await wabaRow()).toMatchObject({ status: "disconnected", reprovision: null, provisioning_next_attempt_at: 0, provisioning_lease_until: null });

    await cp((i) => i.reinstateDisabledWaba(TEST_WABA_ID, Date.now()));
    expect(await wabaRow()).toMatchObject({ status: "active", reprovision: null, provisioning_next_attempt_at: 0 });
    expect(await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))).toBeNull();

    await reconnect();
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));
    await cp((i) => i.retryWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID));
    expect(await cp((i) => i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))).toMatchObject({
      metaAccessToken: "tenant-token",
      phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
      reprovision: false,
    });
  });

  it("is never read by the daily Meta check, and dropped when the check disconnects the WABA", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET meta_check_next_at = 0 WHERE waba_id = ?", TEST_WABA_ID));
    await reconnect();
    expect(await cp((i) => i.claimWabaMetaChecks(10))).toEqual([]);

    await cp((i) => i.recordWabaMetaCheck(TEST_ACCOUNT_ID, TEST_WABA_ID, "token_invalid"));
    await cp((i) => i.recordWabaMetaCheck(TEST_ACCOUNT_ID, TEST_WABA_ID, "token_invalid"));
    expect(await wabaRow()).toMatchObject({ status: "disconnected", reprovision: null, provisioning_next_attempt_at: 0 });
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
  it("are not queued for an account that is neither a platform nor has them on", async () => {
    await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, false);

    await reconnect({ session: { id: "cs_quiet", reference: "cli_1" } });
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "account_disabled", Date.now()));
    await cp((i) => i.reinstateDisabledWaba(TEST_WABA_ID, Date.now()));
    await rpc().setWabaSuspension(TEST_WABA_ID, "policy_violation");

    expect(await handoffs()).toBe(0);
    expect(await notices()).toEqual([]);
  });

  it("of one WABA arrive in order: a disconnection waits behind a connection still backing off", async () => {
    const accept = vi.spyOn(EccosGateway.prototype, "acceptNotice").mockRejectedValueOnce(new Error("gateway down"));
    await reconnect();
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));

    expect(await notices()).toEqual([]);
    expect(await handoffs()).toBe(2);

    // Both due, and the first fails again: the second still waits.
    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET next_attempt_at = 0"));
    accept.mockRejectedValueOnce(new Error("gateway down"));
    await cp((i) => i.deliverWabaNotices());
    expect(await notices()).toEqual([]);

    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET next_attempt_at = 0"));
    await cp((i) => i.deliverWabaNotices());
    expect((await notices()).map((notice) => notice.type)).toEqual(["waba_connected", "waba_disconnected"]);
  });

  it("stuck for one WABA never hold up another's, and are dropped after the retention", async () => {
    const stuck = await cp((i) =>
      [1, 2, 3].map((n) =>
        Number(
          i.sql
            .exec(
              "INSERT INTO waba_notice_handoffs (account_id, waba_id, notice, created_at) VALUES (?, 'WABA_STUCK', ?, ?) RETURNING id",
              TEST_ACCOUNT_ID,
              JSON.stringify({ type: "waba_disconnected", at: n, reason: "not_found" }),
              Date.now(),
            )
            .one().id,
        ),
      ),
    );
    let down = true;
    vi.spyOn(EccosGateway.prototype, "acceptNotice").mockImplementation(function (this: EccosGateway, ...args) {
      if (stuck.includes(args[0]) || down) throw new Error("gateway down");
      return original.apply(this, args);
    });
    // Its handoff right after the change fails too: it is left to the cron's sweep.
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));
    down = false;
    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET next_attempt_at = 0 WHERE waba_id = ?", TEST_WABA_ID));

    // The first pass reaches only the stuck WABA's oldest, which backs off; the next one passes it.
    await cp((i) => i.deliverWabaNotices(null, 2));
    expect(await notices()).toEqual([]);
    await cp((i) => i.deliverWabaNotices(null, 2));
    expect(await notices()).toEqual([expect.objectContaining({ type: "waba_disconnected", reason: "partner_removed" })]);

    const warn = vi.mocked(console.warn);
    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET created_at = ?", Date.now() - NOTICE_RETENTION_MS));
    await cp((i) => i.deliverWabaNotices());
    expect(await handoffs()).toBe(0);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line))).filter((line) => line.event === "notice-dropped")).toHaveLength(3);
  });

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

  it("tell the platform of a suspension and its lifting, forwarded while suspended, and neither activates the account", async () => {
    await rpc().setWabaSuspension(TEST_WABA_ID, "policy_violation");
    await data((i) => alarmOf(i));
    await rpc().setWabaSuspension(TEST_WABA_ID, null);
    await data((i) => alarmOf(i));

    expect(forwarded.map(({ body }) => JSON.parse(body))).toEqual([
      { wabaId: TEST_WABA_ID, events: [{ type: "waba_suspended", at: expect.any(Number) }] },
      { wabaId: TEST_WABA_ID, events: [{ type: "waba_unsuspended", at: expect.any(Number) }] },
    ]);
    expect(await data((i) => i.sql.exec("SELECT DISTINCT status FROM deliveries").toArray())).toEqual([{ status: "delivered" }]);
    expect(await data((i) => i.sql.exec("SELECT value FROM config WHERE key = '__activation__'").toArray())).toEqual([]);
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
    const cron = () => worker.scheduled!(createScheduledController({ scheduledTime: new Date() }), env, createExecutionContext());

    // It backs off first.
    await cron();
    expect(await handoffs()).toBe(1);
    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET next_attempt_at = ?", Date.now()));
    await cron();

    expect(await handoffs()).toBe(0);
    expect(await notices()).toEqual([expect.objectContaining({ type: "waba_disconnected", reason: "partner_removed" })]);
  });

  it("wait while the WABA's data is still its previous owner's, and reach the new platform in order", async () => {
    await data((i) => i.claimOwner(TEST_ACCOUNT_ID, null));
    await bootstrapAccount("acc-next", "WABA_NEXT", [{ phoneNumberId: "PN_NEXT" }]);
    await rpc().setPlatformEnabled("acc-next", true);
    await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
    await reconnect({ accountId: "acc-next" });

    await rpc().setWabaSuspension(TEST_WABA_ID, "policy_violation");
    expect(await handoffs()).toBe(1);
    expect(await notices()).toEqual([]);

    await provisionWaba(env, "acc-next", TEST_WABA_ID);
    await cp((i) => i.sql.exec("UPDATE waba_notice_handoffs SET next_attempt_at = 0"));
    await cp((i) => i.deliverWabaNotices());

    expect((await notices()).map((notice) => notice.type)).toEqual(["waba_suspended", "waba_connected"]);
    expect(await handoffs()).toBe(0);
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
