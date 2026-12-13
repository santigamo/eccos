import { env } from "cloudflare:workers";
import { createExecutionContext, createScheduledController, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FunnelMailInput } from "@eccos/gateway-contract/funnel-mail";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { scanProactiveAlerts } from "../../src/proactive-alert-scan";
import { ECHO_BURST_MIN } from "../../src/proactive-alerts";
import worker from "../../src/worker";
import { bootstrapAccount, gatewayStub, holdAlarms, setSendState, SUBSCRIBER_SECRET, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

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
    await cp((i) => {
      i.recordConnectFailure(TEST_ACCOUNT_ID, "3441067");
      i.recordConnectFailure(TEST_ACCOUNT_ID, "3441067");
    });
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
  it("raises once with its code and number, mails once, and clears when a send is delivered", async () => {
    await setSendState("blocked", "10");
    await scan();
    expect(await alerts()).toEqual([
      { category: "send_blocked", wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000", code: "10", raisedAt: T0 },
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

  it("a batch still retrying after 6 hours alerts", async () => {
    await dp((i) => {
      i.sql.exec(
        "INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at) VALUES ('{}', 'pending', 3, ?, ?)",
        T0 + HOUR,
        T0 - 7 * HOUR,
      );
    });
    await scan();
    expect(await alerts()).toMatchObject([{ category: "webhook_failing" }]);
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
});

describe("two failed connect attempts", () => {
  it("alerts on the second Meta error with its latest code, account-wide, and clears on the next connection", async () => {
    await cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, "2655123"));
    await scan(T0 + MINUTE);
    expect(await alerts()).toEqual([]);

    at(T0 + 2 * MINUTE);
    await cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, "3441067"));
    await scan(T0 + 3 * MINUTE);
    expect(await alerts()).toEqual([
      { category: "connect_failed", wabaId: null, phoneNumberId: null, displayPhoneNumber: null, code: "3441067", raisedAt: T0 + 3 * MINUTE },
    ]);

    await cp((i) => i.sql.exec("UPDATE wabas SET last_connected_at = ?", T0 + HOUR));
    await scan(T0 + 2 * HOUR);
    expect(await alerts()).toEqual([]);
  });

  it("refuses a code that is not Meta's numeric one", async () => {
    await expect(cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, "../etc"))).rejects.toThrow("invalid code");
  });

  it("errors more than a week apart do not add up", async () => {
    await cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, "2655123"));
    at(T0 + 8 * DAY);
    await cp((i) => i.recordConnectFailure(TEST_ACCOUNT_ID, "2655123"));
    await scan();
    expect(await alerts()).toEqual([]);
  });
});

describe("accounts alerts make no sense for", () => {
  it.each([
    ["billing off", () => void delete flags.CONNECT_POLICY_DEFAULT],
    ["a legacy account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connected_at = 0"))],
    ["a paused account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connect_policy = 'paused'"))],
    ["a closed account", () => cp((i) => void i.sql.exec("UPDATE accounts SET connect_policy = 'closed'"))],
    ["an account with no organization", () => cp((i) => void i.sql.exec("DELETE FROM organization_accounts"))],
  ])("%s gets none", async (_name, arrange) => {
    await setSendState("blocked", "10");
    await arrange();
    await scan();
    expect(await cp((i) => i.sql.exec("SELECT COUNT(*) AS n FROM proactive_alerts").one().n)).toBe(0);
    expect(alertMails()).toEqual([]);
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

  it("goes out from the scheduled handler on the tick that raised it", async () => {
    await setSendState("blocked", "368");
    await worker.scheduled!(createScheduledController({ scheduledTime: new Date(T0) }), env, createExecutionContext());
    expect(alertMails()).toMatchObject([{ alert: { category: "send_blocked", code: "368" } }]);
  });
});
