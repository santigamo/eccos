/** The chat history imported with coexistence, sent to the subscriber as `history_message` batches (`history-forward.ts`). */
import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import eventReferenceMd from "../../../docs/src/content/docs/event-reference.md?raw";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { jsonFences } from "../docs-md";
import { bootstrapAccount, FULL_STORAGE, gatewayStub, holdAlarms, runAlarm, SUBSCRIBER_SECRET, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const BUSINESS = "34600000000";
const CUSTOMER = "34600000001";
const OTHER = "34600000002";
const BSUID = "US.13491208655302741918";
/** A Brazilian number as typed, and the form Meta answers a send with. */
const TYPED = "5511900000001";
const META_ID = "551100000001";
const HOUR = 3_600_000;
const SENT_AT = 1_700_000_000;

type Event = Record<string, unknown> & { type: string; messageId: string; messageType: string };

let batches: Event[][];
let bodySizes: number[];
let signatures: Array<[given: string | null, expected: string]>;
/** The subscriber's answer to each POST; 0 is none. */
let answer: (events: Event[]) => number;
/** While set, the subscriber's answer waits for it. Polled: a promise shared with a Durable Object can stay unresolved. */
let gate: { reached: boolean; open: boolean } | null;

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rows = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const setTarget = () => rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SUBSCRIBER_SECRET }, TEST_ACCOUNT_ID);
const setHistory = (enabled: boolean) => rpc().setAccountHistory(TEST_ACCOUNT_ID, enabled);
const undelivered = async () => (await rpc().getSubscriberConfig(TEST_WABA_ID, TEST_ACCOUNT_ID)).undeliveredHistory;
const setBilling = (billingStatus: "active" | "paused") => getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
const ingestLive = () =>
  gatewayStub().ingest([{ type: "reply", from: OTHER, messageId: "LIVE", text: "hola", at: Date.now(), phoneNumberId: "PNID1" }], FULL_STORAGE);
const nextAlarm = () => data((_, state) => state.storage.getAlarm());
const sentIds = () => batches.flat().map((event) => event.messageId);
const acknowledged = async () => (await rows("SELECT id FROM messages WHERE history_forwarded_at > 0 ORDER BY at, rowid")).map((row) => row.id);
const queue = () => rows("SELECT id, status, payload != '' AS content FROM deliveries ORDER BY id");

function at(now: number): void {
  vi.useFakeTimers({ now, toFake: ["Date"] });
}

const text = (from: string, id: string, timestamp: number, body = id) => ({
  from,
  id,
  timestamp: String(timestamp),
  type: "text",
  text: { body },
  history_context: { status: "READ" },
});
const placeholder = (id: string) => ({ from: CUSTOMER, id, timestamp: String(SENT_AT), type: "media_placeholder" });
const photo = (id: string) => ({ from: CUSTOMER, id, timestamp: String(SENT_AT), type: "image", image: { id: "9001", mime_type: "image/jpeg", caption: "Photo" } });

/** Stores a sync webhook as the route does; the alarm applies it. */
async function capture(field: "history" | "smb_app_state_sync", value: Record<string, unknown>): Promise<void> {
  const change = { field, value: { metadata: { display_phone_number: BUSINESS, phone_number_id: "PNID1" }, ...value } };
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: TEST_WABA_ID, changes: [change] }] });
  await data((i) => i.captureSyncPayload([field], body).then(() => undefined));
}
const importChat = (customer: string, messages: unknown[]) => capture("history", { history: [{ threads: [{ id: customer, messages }] }] });
const importMedia = (message: unknown) => capture("history", { messages: [message] });
const importTexts = (count: number, prefix = "H", from = SENT_AT) =>
  importChat(CUSTOMER, Array.from({ length: count }, (_, n) => text(CUSTOMER, `${prefix}${n}`, from + n)));

/** Runs every alarm due now, or almost, as the runtime would. */
async function settle(maxRuns = 30): Promise<void> {
  for (let run = 0; run < maxRuns; run++) {
    const due = await nextAlarm();
    if (due === null || due > Date.now() + 1_000) return;
    at(Math.max(due, Date.now()));
    await runAlarm();
  }
  throw new Error("the alarm never came to rest");
}

/** Starts an alarm whose POST stays unanswered until `gate.open`. */
async function sendUnanswered(): Promise<{ sending: Promise<unknown> }> {
  gate = { reached: false, open: false };
  const sending = runAlarm();
  await vi.waitFor(() => expect(gate?.reached).toBe(true));
  return { sending };
}

/** Runs `count` alarms, each when it is due. */
async function wake(count: number): Promise<void> {
  for (let run = 0; run < count; run++) {
    at(Math.max((await nextAlarm())!, Date.now()));
    await runAlarm();
  }
}

beforeEach(async () => {
  batches = [];
  bodySizes = [];
  signatures = [];
  answer = () => 200;
  gate = null;
  // Ahead of the real clock, so the pool never fires, and clears, an alarm that settle() is to run.
  at(Date.now() + 24 * HOUR);
  await bootstrapAccount();
  await holdAlarms();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) !== SUBSCRIBER_URL) return new Response("not found", { status: 404 });
    if (gate) {
      gate.reached = true;
      while (!gate.open) await scheduler.wait(5);
    }
    const body = String(init?.body);
    const { events } = JSON.parse(body) as { events: Event[] };
    const status = answer(events);
    if (status === 0) throw new TypeError("connection refused");
    if (status !== 200) return new Response(null, { status });
    signatures.push([new Headers(init?.headers).get("x-eccos-signature"), await signPayload(body, SUBSCRIBER_SECRET)]);
    bodySizes.push(new TextEncoder().encode(body).byteLength);
    batches.push(events);
    return new Response("ok");
  });
  for (const method of ["log", "warn"] as const) vi.spyOn(console, method).mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("a new account", () => {
  it("gets its history in signed batches, oldest first and one at a time, and later phases as they arrive", async () => {
    await setTarget();
    // Three messages share each second, so a page ends between two of the same one.
    await importChat(CUSTOMER, Array.from({ length: 250 }, (_, n) => text(CUSTOMER, `H${n}`, SENT_AT + Math.floor(n / 3))));
    await settle();

    expect(batches.map((batch) => batch.length).every((size) => size <= 100)).toBe(true);
    expect(batches.length).toBeGreaterThanOrEqual(3);
    expect(sentIds()).toHaveLength(250);
    expect(new Set(sentIds()).size).toBe(250);
    expect(batches.flat().every((event) => event.type === "history_message")).toBe(true);
    for (const [given, expected] of signatures) expect(given).toBe(expected);

    batches = [];
    await importTexts(2, "OLDER", SENT_AT - 90 * 86_400);
    await settle();
    expect(sentIds()).toEqual(["OLDER0", "OLDER1"]);
    // Nothing left: no timer looks for more.
    expect(await nextAlarm()).toBeGreaterThan(Date.now() + HOUR / 2);
  });

  it("orders each page by time, whatever order Meta sent the messages in", async () => {
    await importChat(CUSTOMER, [text(CUSTOMER, "LAST", SENT_AT + 9), text(CUSTOMER, "TIE_A", SENT_AT), text(BUSINESS, "TIE_B", SENT_AT)]);
    await setTarget();
    await settle();
    expect(sentIds()).toEqual(["TIE_A", "TIE_B", "LAST"]);
  });

  it("keeps a batch within its size, and sends a larger message alone", async () => {
    const sizes = [30, 30, 30, 90, 10];
    await importChat(CUSTOMER, sizes.map((kb, n) => text(CUSTOMER, `H${n}`, SENT_AT + n, "é".repeat(kb * 512))));
    await setTarget();
    await settle();
    expect(batches.map((batch) => batch.map((event) => event.messageId))).toEqual([["H0", "H1"], ["H2"], ["H3"], ["H4"]]);
  });

  it("counts the whole body in that size, not only its messages", async () => {
    await importChat(CUSTOMER, [text(CUSTOMER, "H000", SENT_AT, "x")]);
    await setTarget();
    await settle();
    // 100 messages of 655 bytes fit in 64 KB; with their commas and envelope they do not.
    const body = "x".repeat(1 + 655 - JSON.stringify(batches[0]![0]).length);
    await importChat(CUSTOMER, Array.from({ length: 100 }, (_, n) => text(CUSTOMER, `H${n + 100}`, SENT_AT + n, body)));
    await settle();
    expect(JSON.stringify(batches[1]![0])).toHaveLength(655);
    expect(batches.map((batch) => batch.length)).toEqual([1, 99, 1]);
    expect(Math.max(...bodySizes)).toBeLessThanOrEqual(64 * 1024);
  });

  it("sends nothing older than the workspace's window, though the sweep has yet to delete it", async () => {
    const days = (count: number) => Math.floor(Date.now() / 1000) - count * 86_400;
    await importChat(CUSTOMER, [text(CUSTOMER, "OUTSIDE", days(120)), text(CUSTOMER, "INSIDE", days(30))]);
    await settle();
    await rpc().setConversationRetention(TEST_ACCOUNT_ID, 90);
    await setTarget();
    await settle();

    expect(await rows("SELECT id FROM messages ORDER BY at")).toEqual([{ id: "OUTSIDE" }, { id: "INSIDE" }]);
    expect(sentIds()).toEqual(["INSIDE"]);
    expect(await acknowledged()).toEqual(["INSIDE"]);
  });

  it("waits for a target, and starts when there is one", async () => {
    await importTexts(2);
    await settle();
    expect(await acknowledged()).toEqual([]);

    await setTarget();
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
  });

  it("is on however the account was created", async () => {
    const { accountId } = await rpc().ensureOrganizationAccount("org-history", "Org");
    for (const account of [accountId, TEST_ACCOUNT_ID]) expect((await rpc().getAccountWebhook(account)).history).toBe(true);
  });
});

describe("an account from before the preference", () => {
  beforeEach(async () => {
    await getControlPlaneStub(env).accountWebhook(TEST_ACCOUNT_ID);
    await runInDurableObject(getControlPlaneStub(env), async (i, state) => {
      i.sql.exec("ALTER TABLE accounts DROP COLUMN history_enabled_at");
      new EccosControlPlane(state, env);
    });
  });

  it("gets none until it is turned on, and then what was already stored", async () => {
    expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).history).toBe(false);
    await setTarget();
    await importTexts(2);
    await settle();
    expect(batches).toEqual([]);
    expect(await nextAlarm()).toBeGreaterThan(Date.now() + HOUR / 2);

    expect(await setHistory(true)).toBe(true);
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
    expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).history).toBe(true);
  });

  it("asks for the route once per live batch while it is off", async () => {
    await setTarget();
    await importTexts(2);
    await settle();
    await ingestLive();
    const read = vi.spyOn(EccosControlPlane.prototype, "forwardingRoute");
    await runAlarm();
    expect(sentIds()).toEqual(["LIVE"]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("refuses a value that is not a boolean, and an account that does not exist", async () => {
    await expect(setHistory("no" as never)).rejects.toThrow(/boolean/);
    await expect(rpc().setAccountHistory("acc-missing", true)).rejects.toThrow();
  });
});

describe("the event", () => {
  it("is as event-reference.md documents it", async () => {
    const examples = jsonFences(eventReferenceMd).filter((event) => event.type === "history_message") as Event[];
    expect(examples.map((event) => event.direction)).toEqual(["in", "echo"]);
    const [inbound, echo] = examples as [Event, Event];
    const media = inbound.media as Record<string, string>;
    await capture("smb_app_state_sync", {
      state_sync: [{ type: "contact", action: "add", contact: { full_name: inbound.contactName, phone_number: inbound.from } }],
    });
    const phone = { metadata: { display_phone_number: BUSINESS, phone_number_id: inbound.phoneNumberId } };
    const seconds = (event: Event) => String(Number(event.at) / 1000);
    await capture("history", {
      ...phone,
      history: [
        {
          threads: [
            {
              id: inbound.from,
              messages: [
                {
                  from: inbound.from,
                  id: inbound.messageId,
                  timestamp: seconds(inbound),
                  type: "image",
                  image: { id: media.id, mime_type: media.mimeType, sha256: media.sha256, caption: media.caption },
                },
                {
                  from: "15550555555",
                  id: echo.messageId,
                  timestamp: seconds(echo),
                  type: "text",
                  text: { body: echo.text },
                  history_context: { status: String(echo.status).toUpperCase() },
                },
              ],
            },
          ],
        },
      ],
    });
    await setTarget();
    await settle();
    expect(batches).toEqual([[inbound, echo]]);
  });

  it("names a reply's message in replyTo, and the target of a reaction or a deletion in its own field", async () => {
    const message = (id: string, content: Record<string, unknown>) => ({ from: CUSTOMER, id, timestamp: String(SENT_AT), ...content });
    await importChat(CUSTOMER, [
      message("REPLY", { type: "text", text: { body: "yes" }, context: { id: "TARGET" } }),
      message("REACTION", { type: "reaction", reaction: { message_id: "TARGET", emoji: "👍" } }),
      message("REVOKE", { type: "revoke", revoke: { original_message_id: "TARGET" } }),
    ]);
    await setTarget();
    await settle();

    const common = { type: "history_message", direction: "in", from: CUSTOMER, at: SENT_AT * 1000, phoneNumberId: "PNID1" };
    expect(batches).toEqual([
      [
        { ...common, messageId: "REPLY", messageType: "text", text: "yes", replyTo: "TARGET" },
        { ...common, messageId: "REACTION", messageType: "reaction", reaction: { messageId: "TARGET", emoji: "👍" } },
        { ...common, messageId: "REVOKE", messageType: "revoke", originalMessageId: "TARGET" },
      ],
    ]);
  });
});

describe("media", () => {
  const complete = { messageId: "M1", messageType: "image", media: { id: "9001", mimeType: "image/jpeg", caption: "Photo" } };

  beforeEach(setTarget);

  it("goes once, complete, when the file's details came first", async () => {
    await importMedia(photo("M1"));
    await importChat(CUSTOMER, [placeholder("M1")]);
    await settle();
    expect(batches).toEqual([[expect.objectContaining(complete)]]);
  });

  it("goes again, complete, when its placeholder was already acknowledged", async () => {
    await importChat(CUSTOMER, [placeholder("M1")]);
    await settle();
    expect(batches).toEqual([[expect.objectContaining({ messageId: "M1", messageType: "media_placeholder" })]]);
    expect(await acknowledged()).toEqual(["M1"]);

    await importMedia(photo("M1"));
    await settle();
    expect(batches.slice(1)).toEqual([[expect.objectContaining(complete)]]);
    expect(await acknowledged()).toEqual(["M1"]);
  });

  it.each([
    ["a webhook naming the customer", (message: ReturnType<typeof photo>) => importMedia(message)],
    // Sent by the business it names no customer, and completes the placeholder by its id alone.
    ["a webhook naming nobody", (message: ReturnType<typeof photo>) => importMedia({ ...message, from: BUSINESS })],
  ])("goes again, complete, when %s arrives while the placeholder's batch is in flight", async (_, arrive) => {
    await importChat(CUSTOMER, [placeholder("M1")]);
    const { sending } = await sendUnanswered();
    await arrive(photo("M1"));
    // Applied before the answer, the narrowest case for the mark.
    await data((i) => (i as unknown as { processSyncBatch(now: number): Promise<unknown> }).processSyncBatch(Date.now()).then(() => undefined));
    gate!.open = true;
    await sending;

    expect(await acknowledged()).toEqual([]);
    await settle();
    expect(batches.map(([event]) => event!.messageType)).toEqual(["media_placeholder", "image"]);
    expect(batches[1]).toEqual([expect.objectContaining(complete)]);
    expect(await acknowledged()).toEqual(["M1"]);
  });
});

it("sends a live message before the next batch of a long history", async () => {
  await setTarget();
  await importTexts(200);
  await runAlarm();
  await ingestLive();
  await runAlarm();
  expect(batches.map((batch) => batch[0]!.messageId)).toEqual(["H0", "LIVE", "H100"]);
});

describe("a subscriber that fails", () => {
  /** What of the forwarding of live events a failed batch of history must leave alone. */
  const liveState = async () => {
    const { lastForward, latency, consecutiveFailures, circuitOpenUntil } = await rpc().getSubscriberConfig(TEST_WABA_ID, TEST_ACCOUNT_ID);
    return { lastForward, latency, consecutiveFailures, circuitOpenUntil };
  };
  const starting = (id: string, status: number) => (events: Event[]) => (events[0]!.messageId === id ? status : 200);

  beforeEach(async () => {
    await setTarget();
    await importTexts(520);
  });

  it.each([400, 404, 413, 302])("refuses a batch with %i: it is set aside at once, and the next one goes on", async (status) => {
    answer = starting("H0", status);
    await settle();
    expect(sentIds()).toHaveLength(420);
    expect(sentIds()[0]).toBe("H100");
    expect(await undelivered()).toBe(100);
  });

  it("answers 500: the batch is set aside once its attempts are spent, and the next one goes on", async () => {
    const limit = Number(env.FORWARD_MAX_ATTEMPTS);
    let attempts = 0;
    answer = (events) => (events[0]!.messageId === "H0" && ++attempts ? 500 : 200);
    while (attempts < limit - 1) await wake(1);
    expect([attempts, batches.length, await undelivered()]).toEqual([limit - 1, 0, 0]);
    await wake(1);
    await settle();
    expect(attempts).toBe(limit);
    expect(sentIds()).toHaveLength(420);
    expect(await undelivered()).toBe(100);
  });

  it("answers 500 after a while away: the batch still has all its attempts", async () => {
    answer = () => 503;
    await wake(5);
    answer = () => 500;
    await wake(Number(env.FORWARD_MAX_ATTEMPTS) - 1);
    expect(await undelivered()).toBe(0);
    await wake(1);
    expect(await undelivered()).toBe(100);
  });

  it.each([
    ["the account's secret is replaced", () => rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: "a new secret" }, TEST_ACCOUNT_ID)],
    ["it is sent again", () => setHistory(true)],
  ])("refuses a batch while %s: nothing is set aside", async (_, change) => {
    answer = () => 401;
    const { sending } = await sendUnanswered();
    await change();
    gate!.open = true;
    await sending;
    expect(await undelivered()).toBe(0);
    answer = () => 200;
    await settle();
    expect(await acknowledged()).toHaveLength(520);
  });

  it("refuses three batches in a row: the history stops, and turning it on again sends everything", async () => {
    let posts = 0;
    answer = ([event]) => {
      if (event!.type !== "history_message") return 200;
      posts++;
      return 400;
    };
    const before = await liveState();
    await settle();
    expect(posts).toBe(3);
    expect(await undelivered()).toBe(520);
    expect(await liveState()).toEqual(before);

    await ingestLive();
    await settle();
    expect(sentIds()).toEqual(["LIVE"]);
    expect(posts).toBe(3);
    expect((await rpc().getStatus(TEST_WABA_ID, TEST_ACCOUNT_ID)).health).toBe("healthy");

    batches = [];
    answer = () => 200;
    await setHistory(true);
    await settle();
    expect(await acknowledged()).toHaveLength(520);
    expect(await undelivered()).toBe(0);
  });

  it("refuses three that are not in a row: the history goes on", async () => {
    answer = ([event]) => (["H0", "H200", "H400"].includes(event!.messageId) ? 400 : 200);
    await settle();
    expect(await acknowledged()).toHaveLength(220);
    expect(await undelivered()).toBe(300);
  });

  it.each([0, 408, 429, 502, 503, 504])("is not there (%i): the same batch waits for it, an hour apart at most, and nothing is set aside", async (status) => {
    answer = () => status;
    const before = await liveState();
    await wake(20);
    expect((await nextAlarm())! - Date.now()).toBeLessThanOrEqual(1.2 * HOUR);
    expect(await undelivered()).toBe(0);
    expect(await liveState()).toEqual(before);

    answer = () => 200;
    await wake(1);
    await settle();
    expect(await acknowledged()).toHaveLength(520);
  });

  it("is not there for 72 hours: the history stops until the target is saved again", async () => {
    answer = () => 0;
    await wake(3);
    at(Date.now() + 72 * HOUR);
    await runAlarm();
    expect(await undelivered()).toBe(520);

    answer = () => 200;
    await settle();
    expect(batches).toEqual([]);
    // Saved as it was: the server may be what was fixed.
    await expect(rpc().setAccountWebhook({ url: SUBSCRIBER_URL }, TEST_ACCOUNT_ID)).resolves.toMatchObject({ changed: false });
    await settle();
    expect(await acknowledged()).toHaveLength(520);
  });

  it("has its circuit open for live events: no history goes until the pause ends", async () => {
    const openUntil = Date.now() + 5 * 60_000;
    await data((i) => void i.sql.exec("INSERT INTO ops_state (key, value) VALUES ('forward_circuit', ?)", JSON.stringify({ failures: 5, trips: 3, openUntil })));
    await settle();
    expect(batches).toEqual([]);
    expect(await nextAlarm()).toBe(openUntil);
    at(openUntil);
    await settle();
    expect(await acknowledged()).toHaveLength(520);
  });
});

it("looks again in a minute when the control plane cannot answer", async () => {
  await setTarget();
  await importTexts(2);
  const down = vi.spyOn(EccosControlPlane.prototype, "forwardingRoute").mockRejectedValue(new Error("control plane down"));
  await runAlarm();
  expect(batches).toEqual([]);
  down.mockRestore();
  at(Date.now() + 60_000);
  await settle();
  expect(sentIds()).toEqual(["H0", "H1"]);
});

it("turned off, sends nothing else until it is turned on again", async () => {
  await setTarget();
  await importTexts(150);
  await runAlarm();
  expect(await setHistory(false)).toBe(false);
  await settle();
  expect(batches.map((batch) => batch.length)).toEqual([100]);
  expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).history).toBe(false);

  await setHistory(true);
  await settle();
  expect(batches.map((batch) => batch.length)).toEqual([100, 50]);
});

it("sends none to a number's own target for messages only, and starts when that target is removed", async () => {
  await setTarget();
  await rpc().setSubscriberConfig({ url: SUBSCRIBER_URL, messagesOnly: true }, TEST_WABA_ID, TEST_ACCOUNT_ID);
  await importTexts(2);
  await ingestLive();
  await settle();
  expect(sentIds()).toEqual(["LIVE"]);

  await rpc().setSubscriberConfig({ url: null }, TEST_WABA_ID, TEST_ACCOUNT_ID);
  await settle();
  expect(sentIds()).toEqual(["LIVE", "H0", "H1"]);
});

it("sends no batch to a target that was replaced while it was being signed", async () => {
  await setTarget();
  await importTexts(2);
  const sign = crypto.subtle.sign.bind(crypto.subtle);
  const signing = vi.spyOn(crypto.subtle, "sign").mockImplementation(async (...input: Parameters<typeof sign>) => {
    signing.mockRestore();
    await data((i) => i.setSubscriberConfig({ url: SUBSCRIBER_URL, messagesOnly: true }, { accountId: TEST_ACCOUNT_ID, operational: true }, SUBSCRIBER_URL));
    return sign(...input);
  });
  await settle();
  expect(batches).toEqual([]);
});

it.each([false, true])("fails when a WABA cannot be started, stays as it was (%s), and starts it when asked again", async (before) => {
  await setTarget();
  await setHistory(before);
  await importTexts(2);
  const start = await data((i) => vi.spyOn(Object.getPrototypeOf(i) as EccosGateway, "startHistory").mockImplementationOnce(() => { throw new Error("unreachable"); }));
  await expect(setHistory(true)).rejects.toThrow("try again");
  expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).history).toBe(before);
  start.mockRestore();
  await setHistory(true);
  await settle();
  expect(sentIds()).toEqual(["H0", "H1"]);
});

it("starts again when the WABA is registered with the same URL and a new secret", async () => {
  await rpc().setSubscriberConfig({ url: SUBSCRIBER_URL, secret: "an old secret" }, TEST_WABA_ID, TEST_ACCOUNT_ID);
  await importTexts(1);
  answer = () => 401;
  await settle();
  expect(await undelivered()).toBe(1);
  answer = () => 200;
  await data((i) => i.saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL, SUBSCRIBER_SECRET }));
  await settle();
  expect(sentIds()).toEqual(["H0"]);
});

it("another account cannot start it", async () => {
  await setTarget();
  await importTexts(1);
  answer = () => 400;
  await settle();
  await data((i) => i.startHistory("other-account"));
  expect(await undelivered()).toBe(1);
});

it("starts over when the history is rebuilt from what Meta sent", async () => {
  await setTarget();
  await importTexts(300);
  answer = () => 400;
  await settle();
  expect(await undelivered()).toBe(300);
  answer = () => 200;
  await data((i) => void i.reprocessSyncPayloads());
  await settle();
  expect(await acknowledged()).toHaveLength(300);
});

describe("an account pause", () => {
  beforeEach(setTarget);

  it("is no time the subscriber was away", async () => {
    await importTexts(2);
    answer = () => 503;
    await wake(3);
    await setBilling("paused");
    await wake(1);
    at(Date.now() + 100 * HOUR);
    await setBilling("active");
    await wake(1);
    expect(await undelivered()).toBe(0);
    answer = () => 200;
    await wake(1);
    expect(sentIds()).toEqual(["H0", "H1"]);
  });

  it.each([
    [
      "the account pays",
      (held: boolean) => rpc().setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: held ? "paused" : "active" }),
    ],
    ["its suspension is lifted", (held: boolean) => rpc().setAccountSuspension(TEST_ACCOUNT_ID, held ? "policy_violation" : null)],
  ])("sends nothing meanwhile, and starts by itself when %s, with the rows held still held", async (_, hold) => {
    await hold(true);
    await importTexts(2);
    await settle();
    expect(batches).toEqual([]);
    await hold(false);
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);

    await ingestLive();
    await hold(true);
    await settle();
    await hold(false);
    await settle();
    expect((await queue()).at(-1)).toMatchObject({ status: "held" });
    expect(sentIds()).toEqual(["H0", "H1"]);
  });

  it("sends nothing meanwhile, and a replay with nothing held starts it", async () => {
    await setBilling("paused");
    await importTexts(2);
    await settle();
    expect(batches).toEqual([]);

    await setBilling("active");
    await expect(rpc().replayHeldEvents(TEST_ACCOUNT_ID)).resolves.toEqual({ ok: true, replayed: 0 });
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
  });
});

describe("a customer erased", () => {
  it("is not in a batch that was being signed", async () => {
    await setTarget();
    await importChat(CUSTOMER, [text(CUSTOMER, "GONE", SENT_AT)]);
    await importChat(OTHER, [text(OTHER, "KEPT", SENT_AT + 1)]);
    const sign = crypto.subtle.sign.bind(crypto.subtle);
    const signing = vi.spyOn(crypto.subtle, "sign").mockImplementation(async (...input: Parameters<typeof sign>) => {
      signing.mockRestore();
      await data((i) => void i.sql.exec("DELETE FROM messages WHERE wa_id = ?", CUSTOMER));
      return sign(...input);
    });
    await settle();
    expect(sentIds()).toEqual(["KEPT"]);
  });

  it.each([
    ["the number Meta answered a send with", META_ID],
    ["a BSUID known to be that number's", BSUID],
  ])("by the number typed in a send is taken out of the queue when the event names %s", async (_, named) => {
    const event = (from: string, messageId: string) => ({ type: "reply" as const, from, messageId, text: "x", at: Date.now(), phoneNumberId: "PNID1" });
    await gatewayStub().ingest([event(named, "GONE"), event(OTHER, "KEPT")], FULL_STORAGE);
    await capture("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { phone_number: META_ID, user_id: BSUID } }] });
    await data((i) => (i as unknown as { processSyncBatch(now: number): Promise<unknown> }).processSyncBatch(Date.now()).then(() => undefined));
    const request = JSON.stringify({ messaging_product: "whatsapp", to: TYPED, type: "text", text: { body: "ola" } });
    await data((i) => void i.logOutbound("SENT", TYPED, request, "sent", null, "api", "PNID1", META_ID));

    await expect(rpc().eraseByPhone(TYPED, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: true, counts: { deliveriesRedacted: 1 } });
    await setTarget();
    await settle();
    expect(sentIds()).toEqual(["KEPT"]);
    expect(await rows("SELECT user_id FROM customer_ids")).toEqual([]);
  });
});

it("sends none once the workspace is relay-only, the live events queued apart", async () => {
  await setTarget();
  await importTexts(150);
  await runAlarm();
  await ingestLive();
  await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
  await settle();
  expect(batches.map((batch) => batch[0]!.messageId)).toEqual(["H0", "LIVE"]);
});

it("a new owner gets none of the previous one's history", async () => {
  await setTarget();
  await importTexts(150);
  await runAlarm();
  batches = [];
  await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
  await bootstrapAccount("next-account");
  await rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SUBSCRIBER_SECRET }, "next-account");
  await runAlarm();
  await settle();

  expect(batches).toEqual([]);
  expect(await rows("SELECT id FROM messages")).toEqual([]);
});

it("does not activate billing, nor add an inbound event or a delivery", async () => {
  await setTarget();
  await importTexts(150);
  await settle();

  expect(sentIds()).toHaveLength(150);
  expect(await queue()).toEqual([]);
  expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
  expect((await cp((i) => i.listAccountResources(TEST_ACCOUNT_ID))).account!.funnel.activatedAt).toBeNull();
});
