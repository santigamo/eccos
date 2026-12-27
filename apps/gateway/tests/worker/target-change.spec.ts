/**
 * What saving a webhook target does to the batches waiting to go out: a new URL starts them
 * again, an unchanged one leaves them alone. The subscriber is a fetch mock the test answers by
 * hand, so a save can land while an attempt is in flight.
 */
import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { alarmOf, bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const OLD_URL = "https://old.example/hook";
const NEW_URL = "https://new.example/hook";
const MAX_ATTEMPTS = Number(env.FORWARD_MAX_ATTEMPTS);
const LATER = 50 * 60_000;

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const own = (input: { url: string | null; secret?: string | null }) =>
  rpc().setSubscriberConfig(input, TEST_WABA_ID, TEST_ACCOUNT_ID);
const account = (input: { url: string | null; secret?: string | null }) => rpc().setAccountWebhook(input, TEST_ACCOUNT_ID);
/** The account's URL as saved, before its WABAs hear of it (or when one never does). */
const accountUnheard = (url: string) => getControlPlaneStub(env).setAccountWebhook(TEST_ACCOUNT_ID, { url });
const register = (url: string) => gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: url });

const TARGETS = [
  ["the WABA's own target", own],
  ["the account's target", account],
] as const;

let calls: string[];
let answer: (url: string) => Response | Promise<Response>;
let logs: MockInstance[];
let setAlarm: MockInstance;

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
  calls = [];
  answer = () => new Response("ok");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    calls.push(String(input));
    return answer(String(input));
  });
  logs = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
  await runInDurableObject(gatewayStub(), (_i: EccosGateway, state: DurableObjectState) => {
    setAlarm = vi.spyOn(state.storage, "setAlarm");
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const events = () =>
  logs
    .flatMap((spy) => spy.mock.calls)
    .map(([line]) => JSON.parse(String(line)) as { event: string; reason?: string; left?: number });

/** Batches that have spent `attempts`, the next one due at `dueAt`. */
async function seed(attempts: number, dueAt = Date.now(), { count = 1, status = "pending" } = {}): Promise<void> {
  await runInDurableObject(gatewayStub(), (i: EccosGateway) => {
    for (let n = 0; n < count; n++) {
      i.sql.exec(
        `INSERT INTO deliveries (payload, status, attempts, last_error, next_attempt_at, created_at, retry_started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        JSON.stringify({ events: [{ type: "delivered", transportMessageId: `wamid.T${n}`, at: 1 }] }),
        status,
        attempts,
        attempts > 0 ? "subscriber returned 503" : null,
        dueAt,
        Date.now(),
        attempts > 0 ? 1 : null,
      );
    }
  });
}

async function batches() {
  return runInDurableObject(gatewayStub(), (i: EccosGateway) =>
    i.sql.exec("SELECT status, attempts, last_error, next_attempt_at, retry_started_at FROM deliveries ORDER BY id").toArray(),
  );
}

/** The last alarm armed is due now. Read off setAlarm: one due fires (held, so a no-op) at once. */
function expectWakeNow() {
  const at = setAlarm.mock.calls.at(-1)?.[0];
  expect(at).toBeTypeOf("number");
  expect(at).toBeLessThanOrEqual(Date.now());
}

/** Runs the alarm and calls `save` once its first forward is in flight; that forward then gets `status`. */
async function saveInFlight(status: number, save: () => Promise<unknown>): Promise<void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer = async (url) => {
    if (url === OLD_URL) await released;
    return new Response("x", { status: url === OLD_URL ? status : 200 });
  };
  const running = runAlarm();
  try {
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await save();
  } finally {
    release();
    await running;
  }
}

describe("a new URL saved while the last attempt at the old one is in flight", () => {
  it.each(TARGETS)("%s: its failure neither fails the batch nor spends an attempt of the new URL", async (_name, save) => {
    await save({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);

    await saveInFlight(503, () => save({ url: NEW_URL }));

    expect(await batches()).toMatchObject([{ status: "pending", attempts: 0, last_error: null, retry_started_at: null }]);
    expect(events().map(({ event }) => event)).not.toContain("delivery-failed");
    expectWakeNow();

    // Every attempt is the new URL's.
    answer = () => new Response("down", { status: 400 });
    calls = [];
    for (let n = 1; n <= MAX_ATTEMPTS; n++) {
      expect(await batches()).toMatchObject([{ status: "pending", attempts: n - 1 }]);
      await runInDurableObject(gatewayStub(), (i: EccosGateway) => i.sql.exec("UPDATE deliveries SET next_attempt_at = 0").toArray());
      await runAlarm();
    }
    expect(calls).toEqual(Array(MAX_ATTEMPTS).fill(NEW_URL));
    expect(await batches()).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS }]);
  });

  it("a 2xx still marks the batch delivered, and it is not sent again", async () => {
    await own({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);

    await saveInFlight(200, () => own({ url: NEW_URL }));
    expect(await batches()).toMatchObject([{ status: "delivered" }]);

    await runAlarm();
    expect(calls).toEqual([OLD_URL]);
  });

  it("starts no more batches at the old URL, and sends every one to the new one next", async () => {
    await own({ url: OLD_URL });
    await seed(0, Date.now(), { count: 10 });

    await saveInFlight(503, () => own({ url: NEW_URL }));

    const started = calls.length;
    expect(started).toBeLessThan(10);
    expect(events()).toContainEqual(expect.objectContaining({ event: "drain_yielded", reason: "url_changed", left: 10 - started }));

    calls = [];
    await runAlarm();
    expect(calls).toEqual(Array(10).fill(NEW_URL));
  });

  it("counts when the save lands before the first forward, while the drain is still looking up its target", async () => {
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);
    answer = () => new Response("down", { status: 503 });

    await runInDurableObject(gatewayStub(), async (i: EccosGateway) => {
      const step = i as unknown as { drainTarget: () => Promise<unknown> };
      const drainTarget = step.drainTarget.bind(i);
      step.drainTarget = async () => {
        const target = await drainTarget();
        await accountUnheard(NEW_URL);
        i.accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, OLD_URL);
        return target;
      };
      await alarmOf(i);
    });

    expect(calls).toEqual([]);
    expect(await batches()).toMatchObject([{ status: "pending", attempts: 0 }]);
  });

  it.each([
    ["the same URL", { url: OLD_URL }],
    ["only the secret", { url: OLD_URL, secret: "rotated-secret" }],
  ])("%s saved instead: the failure spends the attempt as always", async (_name, input) => {
    await own({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);

    await saveInFlight(503, () => own(input));

    expect(await batches()).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS }]);
    expect(events().map(({ event }) => event)).toContain("delivery-failed");
  });
});

describe("a batch waiting for a later retry", () => {
  const waiting = async () => {
    const dueAt = Date.now() + LATER;
    await seed(MAX_ATTEMPTS - 1, dueAt);
    return dueAt;
  };

  async function expectFreshStart() {
    const [batch] = await batches();
    expect(batch).toMatchObject({ status: "pending", attempts: 0, last_error: null, retry_started_at: null });
    expect(batch!.next_attempt_at).toBeLessThanOrEqual(Date.now());
    expectWakeNow();
    calls = [];
    await runAlarm();
    expect(calls).toEqual([NEW_URL]);
  }

  it.each([...TARGETS, ["the operator's registration", ({ url }: { url: string }) => register(url)] as const])(
    "%s: is due at once when the URL changes",
    async (_name, save) => {
      await save({ url: OLD_URL });
      await waiting();
      await save({ url: NEW_URL });
      await expectFreshStart();
    },
  );

  it.each([
    ["the WABA's own target, same URL", own, { url: OLD_URL }],
    ["the WABA's own target, only the secret", own, { url: OLD_URL, secret: "rotated-secret" }],
    ["the account's target, same URL", account, { url: OLD_URL }],
    ["the account's target, only the secret", account, { url: OLD_URL, secret: "rotated-secret" }],
    ["the operator's registration, same URL", ({ url }: { url: string }) => register(url), { url: OLD_URL }],
  ] as const)("%s: keeps its attempts and its time", async (_name, save, input) => {
    await save({ url: OLD_URL });
    const dueAt = await waiting();
    await save(input);
    expect(await batches()).toMatchObject([
      { status: "pending", attempts: MAX_ATTEMPTS - 1, last_error: "subscriber returned 503", next_attempt_at: dueAt, retry_started_at: 1 },
    ]);
  });

  it("starts again when clearing the WABA's own target moves it to another URL, the account's", async () => {
    await account({ url: NEW_URL });
    await own({ url: OLD_URL });
    await waiting();
    await own({ url: null, secret: null });
    await expectFreshStart();
  });

  it("keeps its attempts and its time when the own target set or cleared is the account's URL", async () => {
    await account({ url: OLD_URL });
    const dueAt = await waiting();
    await own({ url: OLD_URL });
    await own({ url: null, secret: null });
    expect(await batches()).toMatchObject([{ attempts: MAX_ATTEMPTS - 1, next_attempt_at: dueAt }]);
  });

  it("keeps its attempts and its time when the operator registers the account's URL as the WABA's own", async () => {
    await account({ url: OLD_URL });
    const dueAt = await waiting();
    await register(OLD_URL);
    expect(await batches()).toMatchObject([{ attempts: MAX_ATTEMPTS - 1, next_attempt_at: dueAt }]);
  });

  it("starts again on the alarm when clearing the own target crossed with a new URL of the account", async () => {
    await account({ url: OLD_URL });
    await own({ url: OLD_URL });
    await waiting();
    await account({ url: NEW_URL });
    await runInDurableObject(gatewayStub(), (i: EccosGateway) =>
      i.setSubscriberConfig({ url: null }, { accountId: TEST_ACCOUNT_ID, operational: true }, OLD_URL),
    );
    expectWakeNow();
    await runAlarm();
    await expectFreshStart();
  });

  it("keeps its attempts and its time when the account's URL changes but the WABA has its own", async () => {
    await own({ url: OLD_URL });
    const dueAt = await waiting();
    await account({ url: NEW_URL });
    expect(await batches()).toMatchObject([{ attempts: MAX_ATTEMPTS - 1, next_attempt_at: dueAt }]);
  });
});

describe("a new account URL the WABA has not heard of", () => {
  it("is noticed by the alarm, which starts the batch again before trying it there", async () => {
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);
    await accountUnheard(NEW_URL);
    answer = () => new Response("down", { status: 503 });

    await runAlarm();
    expect(calls).toEqual([]);
    expect(await batches()).toMatchObject([{ status: "pending", attempts: 0, last_error: null, retry_started_at: null }]);
    expectWakeNow();

    await runAlarm();
    expect(calls).toEqual([NEW_URL]);
    // The notice, late: the attempt at the new URL stands.
    await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, OLD_URL);
    expect(await batches()).toMatchObject([{ status: "pending", attempts: 1 }]);
  });

  it("settles on the current URL when the notices of two quick saves arrive in the wrong order", async () => {
    const between = "https://between.example/hook";
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);
    await accountUnheard(between);
    await accountUnheard(NEW_URL);
    await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, between);
    await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, between, OLD_URL);
    await runAlarm();
    expectWakeNow();
    await runAlarm();
    expect(calls).toEqual([NEW_URL]);
    expect(await batches()).toMatchObject([{ status: "delivered", attempts: 1 }]);
  });

  it("does not wait out the pause the old one caused", async () => {
    await account({ url: OLD_URL });
    await seed(1);
    const circuit = JSON.stringify({ failures: 5, trips: 5, openUntil: Date.now() + LATER });
    await runInDurableObject(gatewayStub(), (i: EccosGateway) =>
      i.sql.exec("INSERT OR REPLACE INTO ops_state (key, value) VALUES ('forward_circuit', ?)", circuit).toArray(),
    );
    await accountUnheard(NEW_URL);
    await runAlarm();
    expectWakeNow();
    await runAlarm();
    expect(calls).toEqual([NEW_URL]);
  });

  it("is not undone by a lookup that read the old one before the notice came", async () => {
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);
    const real = EccosControlPlane.prototype.forwardingRoute;
    const read = vi.spyOn(EccosControlPlane.prototype, "forwardingRoute").mockImplementationOnce(async function (this: EccosControlPlane, wabaId) {
      const route = await real.call(this, wabaId);
      await accountUnheard(NEW_URL);
      await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, OLD_URL);
      return route;
    });
    await runAlarm();
    expect(read).toHaveBeenCalled();
    expect(calls).toEqual([]);

    await runAlarm();
    expect(calls).toEqual([NEW_URL]);
  });
});

describe("an object from before the URL was noted", () => {
  const forgetUrl = () =>
    runInDurableObject(gatewayStub(), (i: EccosGateway) => i.sql.exec("DELETE FROM ops_state WHERE key = 'forward_url'").toArray());

  it("starts again when the notice of a new URL arrives after that of a later secret", async () => {
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1, Date.now() + LATER);
    await forgetUrl();
    await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, NEW_URL);
    await gatewayStub().accountTargetChanged(TEST_ACCOUNT_ID, NEW_URL, OLD_URL);
    expect(await batches()).toMatchObject([{ status: "pending", attempts: 0, last_error: null }]);
    expectWakeNow();
  });

  it("keeps its attempts on the first alarm", async () => {
    await account({ url: OLD_URL });
    await seed(MAX_ATTEMPTS - 1);
    await forgetUrl();
    answer = () => new Response("down", { status: 503 });
    await runAlarm();
    expect(calls).toEqual([OLD_URL]);
    expect(await batches()).toMatchObject([{ status: "failed", attempts: MAX_ATTEMPTS }]);
  });

  it.each([
    ["the WABA's own target", own, { url: OLD_URL, secret: "rotated-secret" }],
    ["the account's target", account, { url: OLD_URL, secret: "rotated-secret" }],
    ["the operator's registration", ({ url }: { url: string }) => register(url), { url: OLD_URL }],
  ] as const)("%s: a first save with the same URL keeps them too, and one with another starts again", async (_name, save, input) => {
    await save({ url: OLD_URL });
    const dueAt = Date.now() + LATER;
    await seed(MAX_ATTEMPTS - 1, dueAt);
    await forgetUrl();
    await save(input);
    expect(await batches()).toMatchObject([{ attempts: MAX_ATTEMPTS - 1, next_attempt_at: dueAt }]);

    await forgetUrl();
    await save({ url: NEW_URL });
    expect(await batches()).toMatchObject([{ status: "pending", attempts: 0, last_error: null }]);
  });
});

it.each(["failed", "held"])("a new URL leaves a %s batch as it is", async (status) => {
  await own({ url: OLD_URL });
  await seed(MAX_ATTEMPTS, 1, { status });
  await own({ url: NEW_URL });
  expect(await batches()).toMatchObject([{ status, attempts: MAX_ATTEMPTS, last_error: "subscriber returned 503", next_attempt_at: 1 }]);
});
