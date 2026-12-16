/**
 * eccos-lhbg.1: Meta adding this app to a WABA no account registers is recorded, and the
 * cron alerts the operator once if it is still unregistered 30 minutes later.
 */
import { env, exports } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { ORPHAN_ALERT_DELAY_MS, ORPHAN_KEEP_MS, alertOrphanPartners } from "../../src/orphan-partners";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const ORPHAN = "1235944884682705";
const alerting = { ...env, OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };

let log: ReturnType<typeof vi.spyOn>;
let fetchMock: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await bootstrapAccount();
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(JSON.stringify({ ok: true, result: { message_thread_id: 7 } }), { status: 200 }));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const cp = <T>(fn: (i: EccosControlPlane) => T) => runInDurableObject(getControlPlaneStub(env), fn);
const rows = () => cp((i) => i.sql.exec("SELECT waba_id, last_event, candidates, alerted_at FROM orphan_partners").toArray());
const telegram = () => fetchMock.mock.calls.filter(([input]) => String(input).includes("api.telegram.org"));

function lines(event: string): Record<string, unknown>[] {
  return log.mock.calls
    .map(([arg]) => (typeof arg === "string" && arg.startsWith("{") ? JSON.parse(arg) : null))
    .filter((line) => line?.event === event);
}

async function partnerEvent(wabaId: string, event = "PARTNER_ADDED", partnerAppId?: string) {
  const wabaInfo = { waba_id: wabaId, owner_business_id: "1", ...(partnerAppId ? { partner_app_id: partnerAppId } : {}) };
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "2949482758682047", changes: [{ field: "account_update", value: { event, waba_info: wabaInfo } }] }],
  });
  const response = await exports.default.fetch("http://example.com/webhooks/meta", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
    body,
  });
  expect(response.status).toBe(200);
}

describe("orphan partner events", () => {
  it("records an unknown WABA once, with the accounts that had an open connect attempt", async () => {
    await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PN_OTHER" }]);
    await cp((i) => {
      i.startConnectState("STATE_OPEN", TEST_ACCOUNT_ID, Date.now() + 60_000);
      i.startConnectState("STATE_USED", "other-account", Date.now() + 60_000);
      i.consumeConnectState("STATE_USED");
    });
    await partnerEvent(ORPHAN);
    await partnerEvent(ORPHAN, "PARTNER_APP_INSTALLED", env.META_APP_ID);

    expect(await rows()).toEqual([
      { waba_id: ORPHAN, last_event: "PARTNER_APP_INSTALLED", candidates: JSON.stringify([TEST_ACCOUNT_ID]), alerted_at: null },
    ]);
    expect(lines("orphan_partner_recorded")).toEqual([
      expect.objectContaining({ wabaId: ORPHAN, metaEvent: "PARTNER_ADDED" }),
      expect.objectContaining({ wabaId: ORPHAN, metaEvent: "PARTNER_APP_INSTALLED" }),
    ]);
  });

  it("ignores a WABA an account registers, and an event about another partner app", async () => {
    await partnerEvent(TEST_WABA_ID);
    await partnerEvent(ORPHAN, "PARTNER_APP_INSTALLED", "someone-else");
    expect(await rows()).toEqual([]);
    expect(lines("orphan_partner_recorded")).toEqual([]);
  });

  it("is cleared when the WABA gets registered", async () => {
    await partnerEvent(ORPHAN);
    await cp((i) =>
      i.beginWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId: ORPHAN,
        metaAccessToken: "token",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [{ phoneNumberId: "PN_ORPHAN", displayPhoneNumber: "+34 600 000 009" }],
      }),
    );
    expect(await rows()).toEqual([]);
  });

  it("alerts once, only 30 minutes after first seen, and purges the row after 7 days", async () => {
    await partnerEvent(ORPHAN);
    const now = Date.now();

    await alertOrphanPartners(alerting, now + ORPHAN_ALERT_DELAY_MS - 1_000);
    expect(telegram()).toHaveLength(0);

    await alertOrphanPartners(alerting, now + ORPHAN_ALERT_DELAY_MS + 1_000);
    await alertOrphanPartners(alerting, now + ORPHAN_ALERT_DELAY_MS + 60_000);
    expect(telegram()).toHaveLength(1);
    const text = String(JSON.parse(String(telegram()[0]?.[1]?.body)).text);
    expect(text).toContain(ORPHAN);
    expect(text).toContain("PARTNER_ADDED");
    expect(lines("orphan_partner_alert")).toEqual([expect.objectContaining({ wabaId: ORPHAN, metaEvent: "PARTNER_ADDED", result: "sent" })]);
    expect((await rows())[0]?.alerted_at).toEqual(expect.any(Number));

    await alertOrphanPartners(alerting, now + ORPHAN_KEEP_MS + 1_000);
    expect(await rows()).toEqual([]);
    expect(telegram()).toHaveLength(1);
  });
});
