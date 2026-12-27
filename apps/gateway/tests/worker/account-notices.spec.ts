import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { GatewayRPC } from "../../src/rpc";
import { alarmOf, bootstrapAccount, FULL_STORAGE, holdAlarms, setNotices, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

/**
 * Who gets Eccos's notices: every account that has them on (from birth, for a new one) and every
 * platform, except at a number's own target that takes messages only. platform-notices.spec.ts
 * covers how they are queued and handed over.
 */

const SECRET = "account-secret";
const SECOND = "WABA_SECOND";
const TOOL_URL = "https://hook.tool.example/abc";
const KINDS = ["template_status", "waba_disconnected", "waba_connected", "waba_suspended", "waba_unsuspended"];

type Forward = { url: string; wabaId: string; types: string[]; signed: boolean };
let forwarded: Forward[];

const cp = <T>(fn: (instance: EccosControlPlane, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>, wabaId = TEST_WABA_ID) =>
  runInDurableObject(getGatewayStubForWaba(env, wabaId), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const drain = (wabaId = TEST_WABA_ID) => data((i) => alarmOf(i), wabaId);
const typesAt = (wabaId: string) => forwarded.filter((batch) => batch.wabaId === wabaId).flatMap(({ types }) => types);
const messagesOnly = (value: boolean | undefined, url: string | null = TOOL_URL) =>
  rpc().setSubscriberConfig({ url, ...(value === undefined ? {} : { messagesOnly: value }) }, TEST_WABA_ID, TEST_ACCOUNT_ID);

const rejectTemplate = (wabaId = TEST_WABA_ID) =>
  cp((i) =>
    i.queueTemplateStatus(wabaId, { type: "template_status", at: 1, templateId: "1", name: "promo", language: "en", status: "REJECTED" }),
  );

/** One change of each kind, in the order of `KINDS`. */
async function everyKind(wabaId = TEST_WABA_ID): Promise<void> {
  await rejectTemplate(wabaId);
  await cp((i) => i.markWabaDisconnected(wabaId, "account_disabled", Date.now()));
  await cp((i) => i.reinstateDisabledWaba(wabaId, Date.now()));
  await rpc().setWabaSuspension(wabaId, "policy_violation");
  await rpc().setWabaSuspension(wabaId, null);
}

const message = (id: string) =>
  data((i) =>
    i.ingest(
      [{ type: "message", from: "34600000009", messageId: id, at: Date.now(), phoneNumberId: "PNID1", messageType: "text", text: "hola" }],
      FULL_STORAGE,
    ),
  );

beforeEach(async () => {
  await bootstrapAccount();
  await bootstrapAccount(TEST_ACCOUNT_ID, SECOND, [{ phoneNumberId: "PN_SECOND" }]);
  for (const wabaId of [TEST_WABA_ID, SECOND]) await holdAlarms(getGatewayStubForWaba(env, wabaId));
  await rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SECRET }, TEST_ACCOUNT_ID);
  forwarded = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const body = String(init?.body);
    const { wabaId, events } = JSON.parse(body) as { wabaId: string; events: { type: string }[] };
    const signature = new Headers(init?.headers).get("x-eccos-signature");
    forwarded.push({ url: String(input), wabaId, types: events.map(({ type }) => type), signed: signature === (await signPayload(body, SECRET)) });
    return new Response("ok");
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("the account's preference", () => {
  it("is on for a new account, created by the operator or by an organization", async () => {
    const { accountId } = await rpc().ensureOrganizationAccount("org_new", "New");
    for (const id of [TEST_ACCOUNT_ID, accountId]) expect((await rpc().getAccountWebhook(id)).notices, id).toBe(true);
  });

  it("is off for an account that predates it, which gets none", async () => {
    await cp((i, state) => {
      i.sql.exec("ALTER TABLE accounts DROP COLUMN notices_enabled_at");
      // The object starting again on the new version.
      new EccosControlPlane(state, env);
    });
    expect(await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).toMatchObject({ url: SUBSCRIBER_URL, notices: false });

    await everyKind();
    await drain();
    expect(forwarded).toEqual([]);
  });

  it("turned on, sends each kind in its own signed batch, and none activates the account", async () => {
    await setNotices(false);
    await rejectTemplate();
    expect(await rpc().setAccountNotices(TEST_ACCOUNT_ID, true)).toBe(true);
    await everyKind();
    await drain();

    // Only what happened since it was turned on.
    expect(forwarded).toEqual(KINDS.map((type) => ({ url: SUBSCRIBER_URL, wabaId: TEST_WABA_ID, types: [type], signed: true })));
    const activation = () => data((i) => i.sql.exec("SELECT value FROM config WHERE key = '__activation__'").toArray());
    expect(await activation()).toEqual([]);

    await message("wamid.IN");
    await drain();
    expect(await activation()).toHaveLength(1);
  });

  it("turned off, stops them from then on: one already queued still goes out", async () => {
    await rejectTemplate();
    expect(await rpc().setAccountNotices(TEST_ACCOUNT_ID, false)).toBe(false);
    await everyKind();
    await drain();

    expect(typesAt(TEST_WABA_ID)).toEqual(["template_status"]);
    expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).notices).toBe(false);
  });

  it("does not matter to a platform, and makes nobody one", async () => {
    await setNotices(false);
    await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, true);
    await everyKind();
    await drain();
    expect(typesAt(TEST_WABA_ID)).toEqual(KINDS);

    await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, false);
    await setNotices(true);
    expect(await rpc().getPlatform(TEST_ACCOUNT_ID)).toBeNull();
    await expect(rpc().setPlatformReturnOrigin(TEST_ACCOUNT_ID, "https://app.example")).rejects.toThrow("platform_not_enabled");
  });

  it("is a boolean of an account that exists, and leaves the target alone", async () => {
    await expect(rpc().setAccountNotices(TEST_ACCOUNT_ID, "no" as never)).rejects.toThrow(/boolean/);
    await expect(rpc().setAccountNotices("acc-nobody", true)).rejects.toThrow();
    await setNotices(false);
    expect(await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).toEqual({ url: SUBSCRIBER_URL, hasSecret: true, notices: false, history: true });
  });
});

describe("a number's own target that takes messages only", () => {
  it.each([
    ["an account with notices on", false],
    ["a platform", true],
  ])("gets messages and no notice, while the other number of %s gets its own", async (_name, platform) => {
    if (platform) {
      await setNotices(false);
      await rpc().setPlatformEnabled(TEST_ACCOUNT_ID, true);
    }
    await messagesOnly(true);
    for (const wabaId of [TEST_WABA_ID, SECOND]) await everyKind(wabaId);
    await message("wamid.IN");
    for (const wabaId of [TEST_WABA_ID, SECOND]) await drain(wabaId);

    expect(typesAt(TEST_WABA_ID)).toEqual(["message"]);
    expect(typesAt(SECOND)).toEqual(KINDS);
    // Dropped, not left to be handed over again: a refusal would hold the number's later notices.
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM waba_notice_handoffs").one().n)).toBe(0);
  });

  it("does not get the notice that waited for a target, only the messages that did", async () => {
    await rpc().setAccountWebhook({ url: null }, TEST_ACCOUNT_ID);
    await message("wamid.HELD");
    await everyKind();
    await drain();
    expect(forwarded).toEqual([]);

    await messagesOnly(true);
    await drain();
    expect(forwarded).toMatchObject([{ url: TOOL_URL, types: ["message"] }]);
  });

  it("does not get the notice held while the account was paused when the backlog is replayed", async () => {
    await rpc().setAccountWebhook({ url: null }, TEST_ACCOUNT_ID);
    const billing = (billingStatus: "paused" | "active") => cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus }));
    await message("wamid.HELD");
    await rejectTemplate();
    await billing("paused");
    await drain();
    expect(await rpc().getHeldEvents(TEST_ACCOUNT_ID)).toEqual({ events: 2, messages: 1 });

    await billing("active");
    await messagesOnly(true);
    expect(await rpc().replayHeldEvents(TEST_ACCOUNT_ID)).toEqual({ ok: true, replayed: 1 });
    await drain();
    expect(forwarded).toMatchObject([{ url: TOOL_URL, types: ["message"] }]);
  });

  it.each(["failed", "delivered"])("does not get a notice already %s at the previous target when it is retried", async (status) => {
    await message("wamid.OLD");
    await rejectTemplate();
    await drain();
    await data((i) => i.sql.exec("UPDATE deliveries SET status = ?", status));
    forwarded = [];

    await messagesOnly(true);
    const rows = await data((i) => i.sql.exec("SELECT id, phone_number_id FROM deliveries ORDER BY id").toArray());
    const notice = rows.find((row) => row.phone_number_id === null)!;
    expect(rows).toHaveLength(2);
    expect(await rpc().retryDelivery(Number(notice.id), TEST_WABA_ID, TEST_ACCOUNT_ID)).toEqual({ ok: false, previousStatus: status });
    if (status === "failed") {
      const window = { from: 0, to: Date.now() };
      expect(await rpc().retryFailedDeliveries(window, TEST_WABA_ID, TEST_ACCOUNT_ID)).toEqual({ requeued: 1, skippedRedacted: 1 });
    } else {
      const event = rows.find((row) => row.phone_number_id !== null)!;
      expect(await rpc().retryDelivery(Number(event.id), TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
    }
    await drain();
    expect(forwarded).toMatchObject([{ url: TOOL_URL, types: ["message"] }]);
  });

  it.each([
    ["saved again without saying so", () => messagesOnly(undefined), TOOL_URL],
    ["saved again as one that takes everything", () => messagesOnly(false), TOOL_URL],
    ["written by the admin route", () => getGatewayStubForWaba(env, TEST_WABA_ID).saveConfig({ SUBSCRIBER_WEBHOOK_URL: TOOL_URL }), TOOL_URL],
    ["removed", () => messagesOnly(true, null), SUBSCRIBER_URL],
  ])("stops being one when it is %s", async (_name, write, url) => {
    await messagesOnly(true);
    await write();
    await rejectTemplate();
    await drain();
    expect(forwarded).toMatchObject([{ url, types: ["template_status"] }]);
  });

  it("stays one when only its secret changes", async () => {
    await messagesOnly(true);
    await getGatewayStubForWaba(env, TEST_WABA_ID).saveConfig({ SUBSCRIBER_SECRET: "rotated" });
    await rejectTemplate();
    await drain();
    expect(forwarded).toEqual([]);
  });
});
