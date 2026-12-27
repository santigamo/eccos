import { env } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FunnelMailInput } from "@eccos/gateway-contract/funnel-mail";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { addRetryCycle, type EccosGateway } from "../../src/gateway";
import { scanProactiveAlerts } from "../../src/proactive-alert-scan";
import { CONNECT_FAILURES_MAX, ECHO_BURST_MIN, hasBurst } from "../../src/proactive-alerts";
import { GatewayRPC } from "../../src/rpc";
import worker from "../../src/worker";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, setSendState, SUBSCRIBER_SECRET, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const ORG = "org_alerts";

type Env = { PROACTIVE_ALERTS_ENABLED?: string; CONNECT_POLICY_DEFAULT?: string; FUNNEL_MAIL?: unknown };
const flags = env as Env;

let mail: ReturnType<typeof vi.fn>;

function cp<T>(fn: (instance: EccosControlPlane) => T | Promise<T>): Promise<T> {
  return runInDurableObject(getControlPlaneStub(env), fn);
}

function dp<T>(fn: (instance: EccosGateway) => T | Promise<T>): Promise<T> {
  return runInDurableObject(gatewayStub(), fn);
}

const at = (ms: number) => vi.setSystemTime(ms);

/** One cron pass of the alerts, then the outbox, as the scheduled handler runs them. */
async function scan(now = Date.now()): Promise<void> {
  at(now);
  await scanProactiveAlerts(env);
  await cp((i) => i.sendFunnelMail());
}

const alerts = (): Promise<ProactiveAlert[]> => cp((i) => i.listProactiveAlerts(TEST_ACCOUNT_ID));
const alertMails = () =>
  mail.mock.calls.map(([input]) => input as FunnelMailInput).filter((input) => input.kind === "proactive_alert");

async function failedSend(code: string, createdAt: number): Promise<void> {
  await dp((i) => {
    i.sql.exec(
      "INSERT INTO outbound_messages (recipient, request, status, error, created_at) VALUES ('34600000001', '{}', 'failed', ?, ?)",
      JSON.stringify({ error: { code: Number(code), message: "Access denied" } }),
      createdAt,
    );
  });
}

/** A connect attempt the gateway started for the account, as `startConnect` makes one. */
const start = () => cp((i) => i.startConnectState(crypto.randomUUID(), TEST_ACCOUNT_ID, Date.now() + 2 * HOUR));
const fail = (code: string, session: string | null = null) => cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, code, session));

async function echoes(count: number, before: number): Promise<void> {
  await dp((i) => {
    for (let n = 0; n < count; n++) {
      i.sql.exec("INSERT INTO inbound_events (type, payload, received_at) VALUES ('message_echo', '{}', ?)", before - (n + 1) * MINUTE);
    }
  });
}

async function finishedDeliveries(statuses: ("failed" | "delivered")[], finishedAt: number): Promise<void> {
  await dp((i) => {
    statuses.forEach((status, n) => {
      i.sql.exec(
        "INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at, finished_at) VALUES ('{}', ?, 6, 0, ?, ?)",
        status,
        finishedAt - HOUR,
        finishedAt + n,
      );
    });
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(T0);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
  flags.CONNECT_POLICY_DEFAULT = "closed";
  flags.PROACTIVE_ALERTS_ENABLED = "true";
  mail = vi.fn(async () => ({ status: "sent", recipients: 1 }));
  flags.FUNNEL_MAIL = { sendFunnelEmail: mail };
  await bootstrapAccount();
  await holdAlarms();
  await cp((i) => {
    // A paying account, so the funnel's own timers and emails stay out of the way.
    i.sql.exec("UPDATE accounts SET connect_policy = 'active'");
    i.sql.exec(
      "INSERT INTO organization_accounts (organization_id, account_id, status, created_at) VALUES (?, ?, 'active', ?)",
      ORG,
      TEST_ACCOUNT_ID,
      T0,
    );
  });
});

afterEach(async () => {
  delete flags.CONNECT_POLICY_DEFAULT;
  delete flags.PROACTIVE_ALERTS_ENABLED;
  delete flags.FUNNEL_MAIL;
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("the flag", () => {
  it("off, nothing is raised, listed, kept or mailed", async () => {
    flags.PROACTIVE_ALERTS_ENABLED = "false";
    await setSendState("blocked", "10");
    await start();
    await start();
    expect([await fail("3441067"), await fail("3441067")]).toEqual([false, false]);
    await scan();
    expect(await alerts()).toEqual([]);
    expect(alertMails()).toEqual([]);
    const rows = await cp((i) => [
      i.sql.exec("SELECT COUNT(*) AS n FROM proactive_alerts").one().n,
      i.sql.exec("SELECT COUNT(*) AS n FROM connect_failures").one().n,
    ]);
    expect(rows).toEqual([0, 0]);
  });
});

describe("send blocked by Meta", () => {
  it("names the portfolio that owns the WABA, for the banner and the email", async () => {
    const owner = { id: "700800900", name: "Example Group" };
    await cp((i) => i.recordWabaOwner(TEST_ACCOUNT_ID, TEST_WABA_ID, owner));
    await setSendState("blocked", "10");
    await scan();
    expect((await alerts()).map((a) => a.ownerBusiness)).toEqual([owner]);
    await scan(T0 + 5 * MINUTE);
    expect(alertMails().map((mail) => (mail.kind === "proactive_alert" ? mail.alert.ownerBusiness : undefined))).toEqual([owner]);
  });

  it("raises once with its code and number, mails once, and clears when a send is delivered", async () => {
    await setSendState("blocked", "10");
    await scan();
    expect(await alerts()).toEqual([
      { category: "send_blocked", wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000", code: "10", raisedAt: T0, ownerBusiness: null },
    ]);
    await scan(T0 + 5 * MINUTE);
    await scan(T0 + 10 * MINUTE);
    expect(alertMails()).toEqual([
      { kind: "proactive_alert", organizationId: ORG, accountId: TEST_ACCOUNT_ID, alert: (await alerts())[0] },
    ]);

    await setSendState("verified");
    await scan(T0 + HOUR);
    expect(await alerts()).toEqual([]);
  });

  it("ignores #131005, which the block list leaves out", async () => {
    await setSendState("blocked", "131005");
    await scan();
    expect(await alerts()).toEqual([]);
  });
});

describe("one alert per WABA and category every 7 days", () => {
  it("a blocker back within the week reopens the same alert without a second email; a week on, it is raised again", async () => {
    await setSendState("blocked", "131042");
    await scan();
    await setSendState("verified");
    await scan(T0 + HOUR);
    await setSendState("blocked", "131042");
    await scan(T0 + DAY);
    expect((await alerts()).map((a) => a.raisedAt)).toEqual([T0]);
    expect(alertMails()).toHaveLength(1);

    await scan(T0 + 7 * DAY);
    expect((await alerts()).map((a) => a.raisedAt)).toEqual([T0 + 7 * DAY]);
    expect(alertMails()).toHaveLength(2);
  });

  it("a dismissed alert stays hidden for the week, even when it clears and comes back, then shows again", async () => {
    await setSendState("blocked", "10");
    await scan();
    const ref = { category: "send_blocked" as const, wabaId: TEST_WABA_ID, raisedAt: T0 };
    expect(await cp((i) => i.dismissProactiveAlert(TEST_ACCOUNT_ID, ref))).toBe(true);
    expect(await cp((i) => i.dismissProactiveAlert(TEST_ACCOUNT_ID, ref))).toBe(false);
    expect(await alerts()).toEqual([]);

    await setSendState("verified");
    await scan(T0 + HOUR);
    await setSendState("blocked", "10");
    await scan(T0 + 2 * DAY);
    expect(await alerts()).toEqual([]);

    await scan(T0 + 7 * DAY);
    expect(await alerts()).toMatchObject([{ category: "send_blocked", raisedAt: T0 + 7 * DAY }]);
  });

  it("another account cannot dismiss it", async () => {
    await setSendState("blocked", "10");
    await scan();
    await cp((i) => i.createAccount({ accountId: "acc_other" }));
    const ref = { category: "send_blocked" as const, wabaId: TEST_WABA_ID, raisedAt: T0 };
    expect(await cp((i) => i.dismissProactiveAlert("acc_other", ref))).toBe(false);
    expect(await alerts()).toHaveLength(1);
  });
});

describe("#131005", () => {
  it("without an echo burst before it, alerts at once and points to billing", async () => {
    await failedSend("131005", T0 - MINUTE);
    await scan();
    expect(await alerts()).toMatchObject([{ category: "access_denied", code: "131005" }]);
  });

  it("after an echo burst, waits out the 24 h restriction and alerts only when a refusal outlives it", async () => {
    await echoes(ECHO_BURST_MIN, T0 - 2 * MINUTE);
    await failedSend("131005", T0 - MINUTE);
    await scan();
    expect(await alerts()).toEqual([]);

    await failedSend("131005", T0 + 20 * HOUR);
    await scan(T0 + 20 * HOUR + MINUTE);
    expect(await alerts()).toEqual([]);

    await failedSend("131005", T0 + 25 * HOUR);
    await scan(T0 + 25 * HOUR + MINUTE);
    expect(await alerts()).toMatchObject([{ category: "access_denied" }]);
  });

  it("a burst hours before the first refusal still counts: the first API send can come much later", async () => {
    await echoes(ECHO_BURST_MIN, T0 - 10 * HOUR);
    await failedSend("131005", T0 - MINUTE);
    await scan();
    expect(await alerts()).toEqual([]);
  });

  it("a burst is so many echoes within one hour, not across the day", () => {
    const spread = Array.from({ length: ECHO_BURST_MIN }, (_, n) => n * HOUR);
    expect(hasBurst(spread)).toBe(false);
    expect(hasBurst([...spread.slice(1), ...Array.from({ length: ECHO_BURST_MIN }, (_, n) => 30 * HOUR + n * MINUTE)])).toBe(true);
  });

  it("other failed sends do not count", async () => {
    await failedSend("131026", T0 - MINUTE);
    await scan();
    expect(await alerts()).toEqual([]);
  });

  it("a few echoes are not a burst", async () => {
    await echoes(ECHO_BURST_MIN - 1, T0 - 2 * MINUTE);
    await failedSend("131005", T0 - MINUTE);
    await scan();
    expect(await alerts()).toMatchObject([{ category: "access_denied" }]);
  });

  it("clears once a later send is delivered", async () => {
    await failedSend("131005", T0 - MINUTE);
    await scan();
    await dp((i) => {
      i.sql.exec(
        "INSERT INTO outbound_messages (transport_message_id, recipient, request, status, created_at) VALUES ('wamid.OK', '34600000001', '{}', 'accepted', ?)",
        T0 + HOUR,
      );
      i.sql.exec(
        "INSERT INTO messages (id, wa_id, direction, origin, type, at, status, created_at) VALUES ('wamid.OK', '34600000001', 'outbound', 'api', 'text', ?, 'delivered', ?)",
        T0 + HOUR,
        T0 + HOUR,
      );
    });
    await scan(T0 + 2 * HOUR);
    expect(await alerts()).toEqual([]);
  });

  it("a WABA whose data plane was not read keeps its alert until it is", async () => {
    await failedSend("131005", T0 - MINUTE);
    await scan();
    await cp((i) => i.runProactiveAlerts({}, T0 + HOUR));
    expect(await alerts()).toMatchObject([{ category: "access_denied" }]);
  });
});

describe("sustained webhook failure", () => {
  beforeEach(() => gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL, SUBSCRIBER_SECRET }));

  it("three dead letters in a row, the latest within a day, alert; a delivery after them clears it", async () => {
    await finishedDeliveries(["failed", "failed"], T0 - HOUR);
    await scan();
    expect(await alerts()).toEqual([]);

    await finishedDeliveries(["failed"], T0 - 30 * MINUTE);
    await scan();
    expect(await alerts()).toMatchObject([{ category: "webhook_failing", wabaId: TEST_WABA_ID }]);

    await finishedDeliveries(["delivered"], T0 + MINUTE);
    await scan(T0 + 5 * MINUTE);
    expect(await alerts()).toEqual([]);
  });

  it("a run of dead letters older than a day says nothing about today", async () => {
    await finishedDeliveries(["failed", "failed", "failed"], T0 - 2 * DAY);
    await scan();
    expect(await alerts()).toEqual([]);
  });

  const retrying = (arrivedAt: number, retryStartedAt: number) =>
    dp((i) => {
      i.sql.exec(
        "INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at, retry_started_at) VALUES ('{}', 'pending', 3, ?, ?, ?)",
        T0 + HOUR,
        arrivedAt,
        retryStartedAt,
      );
    });

  it("a batch whose retry cycle started over 6 hours ago alerts", async () => {
    await retrying(T0 - 7 * HOUR, T0 - 7 * HOUR);
    await scan();
    expect(await alerts()).toMatchObject([{ category: "webhook_failing" }]);
  });

  it("the retry cycle starts at a batch's first failed attempt, and later ones keep it", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response("down", { status: 500 }));
    await dp((i) => {
      i.sql.exec("INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('{\"events\":[]}', 'pending', 0, ?, ?)", T0, T0 - 3 * DAY);
    });
    const cycle = () => dp((i) => i.sql.exec("SELECT attempts, retry_started_at FROM deliveries").one());
    await runAlarm();
    expect(await cycle()).toEqual({ attempts: 1, retry_started_at: T0 });
    at(T0 + HOUR);
    await runAlarm();
    expect(await cycle()).toEqual({ attempts: 2, retry_started_at: T0 });
  });

  it("a batch already retrying with no cycle recorded gets one at its next failure", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response("down", { status: 500 }));
    await dp((i) => {
      i.sql.exec("INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('{\"events\":[]}', 'pending', 1, ?, ?)", T0, T0 - 3 * DAY);
    });
    await runAlarm();
    expect(await dp((i) => i.sql.exec("SELECT attempts, retry_started_at FROM deliveries").one())).toEqual({ attempts: 2, retry_started_at: T0 });
  });

  it("the migration starts the cycle of batches already retrying now, not at their arrival", async () => {
    const rows = await dp((i) => {
      i.sql.exec("ALTER TABLE deliveries DROP COLUMN retry_started_at");
      i.sql.exec("INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('{}', 'pending', 2, 0, ?)", T0 - 3 * DAY);
      i.sql.exec("INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('{}', 'pending', 0, 0, ?)", T0 - 3 * DAY);
      addRetryCycle(i.sql, T0);
      return i.sql.exec("SELECT attempts, retry_started_at FROM deliveries ORDER BY id").toArray();
    });
    expect(rows).toEqual([
      { attempts: 2, retry_started_at: T0 },
      { attempts: 0, retry_started_at: null },
    ]);
  });

  it("a new target, or a requeue, starts the cycle afresh: days failing against the old one do not count", async () => {
    await retrying(T0 - 3 * DAY, T0 - 3 * DAY);
    const cycle = () => dp((i) => i.sql.exec("SELECT retry_started_at FROM deliveries").one().retry_started_at);
    const caller = { accountId: TEST_ACCOUNT_ID, operational: true };
    await dp((i) => i.setSubscriberConfig({ url: "https://new.example.com/hook" }, caller, null));
    expect(await cycle()).toBeNull();
    await scan();
    expect(await alerts()).toEqual([]);

    await dp((i) => i.sql.exec("UPDATE deliveries SET retry_started_at = ?", T0 - 3 * DAY));
    await dp((i) => i.setSubscriberConfig({ url: "https://new.example.com/hook" }, caller, null));
    expect(await cycle()).toBe(T0 - 3 * DAY);

    const id = await dp((i) => Number(i.sql.exec("SELECT id FROM deliveries").one().id));
    await dp((i) => i.sql.exec("UPDATE deliveries SET status = 'failed'"));
    await dp((i) => i.retryDelivery(id));
    expect(await cycle()).toBeNull();
  });

  it("the account's target changing starts the cycle afresh for a WABA without its own", async () => {
    await dp((i) => i.setSubscriberConfig({ url: null }, { accountId: TEST_ACCOUNT_ID, operational: true }, null));
    await retrying(T0 - 3 * DAY, T0 - 3 * DAY);
    await new GatewayRPC(createExecutionContext(), env).setAccountWebhook({ url: "https://new.example.com/hook" }, TEST_ACCOUNT_ID);
    expect(await dp((i) => i.sql.exec("SELECT retry_started_at FROM deliveries").one().retry_started_at)).toBeNull();
  });

  it("a batch held for days that failed once after its release does not", async () => {
    await retrying(T0 - 3 * DAY, T0 - 10 * MINUTE);
    await scan();
    expect(await alerts()).toEqual([]);
  });
});

it("without a forwarding target, old dead letters are not a webhook failure", async () => {
  await finishedDeliveries(["failed", "failed", "failed"], T0 - HOUR);
  await scan();
  expect(await alerts()).toEqual([]);
});

describe("WABA disconnected or failed", () => {
  it("raises with the reason and clears once it is active again", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET status = 'disconnected', disconnect_reason = 'partner_removed'"));
    await scan();
    expect(await alerts()).toMatchObject([{ category: "waba_disconnected", code: "partner_removed", displayPhoneNumber: "+34600000000" }]);

    await cp((i) => i.sql.exec("UPDATE wabas SET status = 'active', disconnect_reason = NULL"));
    await scan(T0 + HOUR);
    expect(await alerts()).toEqual([]);
  });

  it("a failed provisioning alerts too", async () => {
    await cp((i) => i.sql.exec("UPDATE wabas SET status = 'failed'"));
    await scan();
    expect(await alerts()).toMatchObject([{ category: "waba_disconnected", code: null }]);
  });

  it("alerts coexistence_lapsed only once a phone reaches 2 dropped reads, naming the dropped phone on a multi-phone WABA", async () => {
    await cp((i) => i.sql.exec("INSERT INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, 'PNID2', '+34600000002')", TEST_WABA_ID));
    // Healthy phone and a single unconfirmed drop raise no alert.
    await cp((i) => i.sql.exec("UPDATE phones SET phone_status = 'CONNECTED', platform_type = 'CLOUD_API', phone_disconnected_streak = 0 WHERE phone_number_id = 'PNID1'"));
    await cp((i) => i.sql.exec("UPDATE phones SET phone_status = 'DISCONNECTED', platform_type = 'ON_PREMISE', phone_disconnected_streak = 1 WHERE phone_number_id = 'PNID2'"));
    await scan();
    expect(await alerts()).toEqual([]);

    // Confirmed drop on PNID2 raises waba_disconnected (coexistence_lapsed) even while the WABA stays active.
    await cp((i) => i.sql.exec("UPDATE phones SET phone_disconnected_streak = 2 WHERE phone_number_id = 'PNID2'"));
    await scan(T0 + MINUTE);
    expect(await alerts()).toMatchObject([
      { category: "waba_disconnected", code: "coexistence_lapsed", phoneNumberId: "PNID2", displayPhoneNumber: "+34600000002" },
    ]);

    // Recovery clears the alert.
    await cp((i) => i.sql.exec("UPDATE phones SET phone_status = 'CONNECTED', platform_type = 'CLOUD_API', phone_disconnected_streak = 0 WHERE phone_number_id = 'PNID2'"));
    await scan(T0 + HOUR);
    expect(await alerts()).toEqual([]);
  });
});

describe("two failed connect attempts", () => {
  it("alerts on the second Meta error with its latest code, account-wide, and clears on the next connection", async () => {
    await start();
    await fail("2655123", "session-1");
    await scan(T0 + MINUTE);
    expect(await alerts()).toEqual([]);

    at(T0 + 2 * MINUTE);
    await start();
    await fail("3441067", "session-2");
    await scan(T0 + 3 * MINUTE);
    expect(await alerts()).toEqual([
      { category: "connect_failed", wabaId: null, phoneNumberId: null, displayPhoneNumber: null, code: "3441067", raisedAt: T0 + 3 * MINUTE, ownerBusiness: null },
    ]);

    await cp((i) => i.sql.exec("UPDATE wabas SET last_connected_at = ?", T0 + HOUR));
    await scan(T0 + 2 * HOUR);
    expect(await alerts()).toEqual([]);
  });

  it("refuses a code that is not Meta's numeric one", async () => {
    await expect(fail("../etc")).rejects.toThrow("invalid code");
  });

  it("errors more than a week apart do not add up", async () => {
    await start();
    await fail("2655123");
    at(T0 + 8 * DAY);
    await start();
    await fail("2655123");
    await scan();
    expect(await alerts()).toEqual([]);
  });

  it("forged reports count no more than the attempts the gateway started", async () => {
    expect(await fail("3441067")).toBe(false);
    await start();
    expect([await fail("3441067"), await fail("3441067"), await fail("2655123")]).toEqual([true, false, false]);
    await scan();
    expect(await alerts()).toEqual([]);
  });

  it("one Meta session counts once, however many errors it reports", async () => {
    await start();
    await start();
    expect([await fail("3441067", "session-1"), await fail("3441067", "session-1")]).toEqual([true, false]);
    await scan();
    expect(await alerts()).toEqual([]);
  });

  it("keeps at most a handful per account", async () => {
    for (let n = 0; n <= CONNECT_FAILURES_MAX; n++) await start();
    for (let n = 0; n <= CONNECT_FAILURES_MAX; n++) await fail("3441067", `session-${n}`);
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM connect_failures").one().n)).toBe(CONNECT_FAILURES_MAX);
  });

  it("a successful connection forgets the failures, so removing that WABA later does not bring them back", async () => {
    await start();
    await fail("3441067", "session-1");
    await cp(async (i) => {
      await i.beginWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId: "WABA_NEW",
        metaAccessToken: "token",
        callbackUrl: "https://gateway.test/webhooks/meta",
        phones: [{ phoneNumberId: "PN_NEW" }],
      });
      const claim = (await i.claimWabaProvisioning(TEST_ACCOUNT_ID, "WABA_NEW"))!;
      await i.completeWabaProvisioning({ accountId: TEST_ACCOUNT_ID, wabaId: "WABA_NEW", revision: claim.revision, attempt: claim.attempt, success: true });
    });
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM connect_failures").one().n)).toBe(0);
  });
});

describe("accounts alerts make no sense for", () => {
  it.each([
    ["billing off", () => void delete flags.CONNECT_POLICY_DEFAULT],
    ["a never-connected account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connected_at = NULL"))],
    ["a paused account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connect_policy = 'paused'"))],
    ["a closed account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connect_policy = 'closed'"))],
    ["an account with no organization", () => cp((i) => void i.sql.exec("DELETE FROM organization_accounts"))],
    ["a suspended account", () => cp((i) => void i.setAccountSuspension(TEST_ACCOUNT_ID, "abuse"))],
  ])("%s gets none", async (_name, arrange) => {
    await setSendState("blocked", "10");
    await arrange();
    await scan();
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM proactive_alerts").one().n)).toBe(0);
    expect(alertMails()).toEqual([]);
  });

  it("an account that connected before the funnel is alerted like any other", async () => {
    await cp((i) => i.sql.exec("UPDATE accounts SET connected_at = 0"));
    await setSendState("blocked", "10");
    await scan();
    expect(alertMails()).toMatchObject([{ alert: { category: "send_blocked" } }]);
  });

  it("an account that pauses has its alert cleared", async () => {
    await setSendState("blocked", "10");
    await scan();
    await cp((i) => i.sql.exec("UPDATE accounts SET connect_policy = 'paused'"));
    await scan(T0 + HOUR);
    expect(await cp((i) => i.sql.exec("SELECT cleared_at FROM proactive_alerts").one().cleared_at)).toBe(T0 + HOUR);
  });
});

describe("the email", () => {
  it("an alert that clears before its email went out is not mailed", async () => {
    mail.mockRejectedValue(new Error("console down"));
    await setSendState("blocked", "10");
    await scan();
    await setSendState("verified");
    mail.mockResolvedValue({ status: "sent", recipients: 1 });
    mail.mockClear();
    await scan(T0 + 5 * MINUTE);
    expect(alertMails()).toEqual([]);
  });

  it("clears an alert of a WABA id as long as Meta's, dropping only that WABA's email", async () => {
    const [gone, other] = ["28196069916754770", "28196069916754771"];
    const queued = (wabaId: string) => `proactive_alert:waba_disconnected:${wabaId}:${T0}`;
    await cp((i) => {
      i.sql.exec("INSERT INTO proactive_alerts (account_id, waba_id, category, raised_at) VALUES (?, ?, 'waba_disconnected', ?)", TEST_ACCOUNT_ID, gone, T0);
      for (const kind of [queued(gone), queued(other)]) {
        i.sql.exec("INSERT INTO funnel_mail (account_id, kind, input, queued_at) VALUES (?, ?, '{}', ?)", TEST_ACCOUNT_ID, kind, T0);
      }
    });
    at(T0 + HOUR);
    await scanProactiveAlerts(env);
    expect(await cp((i) => i.sql.exec("SELECT cleared_at FROM proactive_alerts").one().cleared_at)).toBe(T0 + HOUR);
    expect(await cp((i) => i.sql.exec("SELECT kind FROM funnel_mail WHERE sent_at IS NULL").toArray())).toEqual([{ kind: queued(other) }]);
  });

  it("is retried by later ticks, and dropped after a day", async () => {
    mail.mockRejectedValue(new Error("console down"));
    await setSendState("blocked", "10");
    await scan();
    await scan(T0 + 5 * MINUTE);
    expect(alertMails()).toHaveLength(2);
    mail.mockClear();
    await scan(T0 + DAY + MINUTE);
    expect(alertMails()).toEqual([]);
  });

  it("waits while the flag is off: it is the email's kill switch too", async () => {
    mail.mockRejectedValue(new Error("console down"));
    await setSendState("blocked", "10");
    await scan();
    mail.mockReset();
    mail.mockResolvedValue({ status: "sent", recipients: 1 });
    flags.PROACTIVE_ALERTS_ENABLED = "false";
    await cp((i) => i.sendFunnelMail());
    expect(alertMails()).toEqual([]);
    flags.PROACTIVE_ALERTS_ENABLED = "true";
    await cp((i) => i.sendFunnelMail());
    expect(alertMails()).toHaveLength(1);
  });

  it("goes out only from the cron's full pass, never from one account's send right after an activation", async () => {
    mail.mockRejectedValue(new Error("console down"));
    await setSendState("blocked", "10");
    await scan();
    mail.mockReset();
    mail.mockResolvedValue({ status: "sent", recipients: 1 });
    await cp((i) => i.sendFunnelMail(TEST_ACCOUNT_ID));
    expect(alertMails()).toEqual([]);
    await cp((i) => i.sendFunnelMail());
    expect(alertMails()).toHaveLength(1);
  });

  it("is queued with its raise, in one step", async () => {
    await setSendState("blocked", "10");
    const queued = await cp((i) => {
      i.runProactiveAlerts({}, T0);
      return i.sql.exec("SELECT COUNT(*) AS n FROM funnel_mail WHERE kind LIKE 'proactive_alert:%' AND sent_at IS NULL").one().n;
    });
    expect(queued).toBe(1);
  });

  it("goes out from the scheduled handler on the tick that raised it", async () => {
    await setSendState("blocked", "368");
    await worker.scheduled!(createScheduledController({ scheduledTime: new Date(T0) }), env, createExecutionContext());
    expect(alertMails()).toMatchObject([{ alert: { category: "send_blocked", code: "368" } }]);
  });
});

it("cron steps that fail say why, and the rest still run", async () => {
  vi.spyOn(EccosControlPlane.prototype, "claimPendingWabaProvisioning").mockImplementation(() => {
    throw new Error("claim failed");
  });
  vi.spyOn(EccosControlPlane.prototype, "runProactiveAlerts").mockImplementation(() => {
    throw new Error("pattern too complex for +34600000001");
  });
  const mailed = vi.spyOn(EccosControlPlane.prototype, "sendFunnelMail");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await worker.scheduled!(createScheduledController({ scheduledTime: new Date(T0) }), env, createExecutionContext());
  const logged = warn.mock.calls.map(([line]) => JSON.parse(String(line))).filter((line) => /^(?:provisioning|alerts)$/.test(line.area));
  expect(logged).toEqual([
    { level: "warn", area: "provisioning", event: "reconcile-error", error: "Error", message: "claim failed" },
    { level: "warn", area: "alerts", event: "scan-error", error: "Error", message: "pattern too complex for +[redacted]" },
  ]);
  expect(mailed).toHaveBeenCalled();
});

describe("the console's read", () => {
  it("rides on the organization context the root loader already reads, and is empty while off", async () => {
    await setSendState("blocked", "10");
    await scan();
    expect((await cp((i) => i.resolveOrganizationContext(ORG, true))).alerts).toMatchObject([{ category: "send_blocked" }]);
    expect((await cp((i) => i.resolveOrganizationContext(ORG))).alerts).toBeUndefined();
    flags.PROACTIVE_ALERTS_ENABLED = "false";
    expect((await cp((i) => i.resolveOrganizationContext(ORG, true))).alerts).toEqual([]);
  });
});
