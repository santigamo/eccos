/** The chat history imported with coexistence, sent to the subscriber as `history_message` batches (`history-forward.ts`). */
import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import eventReferenceMd from "../../../docs/src/content/docs/event-reference.md?raw";
import { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { RELAY_CONTENT_MAX_AGE_MS } from "../../src/relay-storage";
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
let subscriberStatus: number;
/** While set, the subscriber's answer waits for it. Polled: a promise shared with a Durable Object can stay unresolved. */
let gate: { reached: boolean; open: boolean } | null;

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(gatewayStub(), fn);
const rows = (sql: string) => data((i) => i.sql.exec(sql).toArray());
const setTarget = () => rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SUBSCRIBER_SECRET }, TEST_ACCOUNT_ID);
const setHistory = (enabled: boolean) => rpc().setHistoryForwarding(enabled, TEST_ACCOUNT_ID);
const setBilling = (billingStatus: "active" | "paused") => getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
const ingestLive = () =>
  gatewayStub().ingest([{ type: "reply", from: OTHER, messageId: "LIVE", text: "hola", at: Date.now(), phoneNumberId: "PNID1" }], FULL_STORAGE);
const nextAlarm = () => data((_, state) => state.storage.getAlarm());
const sentIds = () => batches.flat().map((event) => event.messageId);
const acknowledged = async () => (await rows("SELECT id FROM messages WHERE history_forwarded_at IS NOT NULL ORDER BY at, rowid")).map((row) => row.id);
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

/** Runs every alarm due now, or almost, as the runtime would. At most one batch of history may hold content after each. */
async function settle(maxRuns = 30): Promise<void> {
  for (let run = 0; run < maxRuns; run++) {
    const due = await nextAlarm();
    if (due === null || due > Date.now() + 1_000) return;
    at(Math.max(due, Date.now()));
    await runAlarm();
    expect((await rows("SELECT id FROM deliveries WHERE payload LIKE '%history_message%'")).length).toBeLessThanOrEqual(1);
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

/** Spends every attempt of the queued batch against a subscriber that fails. */
async function failBatch(): Promise<number> {
  subscriberStatus = 500;
  await settle();
  for (let attempt = 0; attempt < 3; attempt++) {
    at(Date.now() + 10 * 60_000);
    await runAlarm();
  }
  subscriberStatus = 200;
  const [batch] = await queue();
  expect(batch).toMatchObject({ status: "failed", content: 1 });
  batches = [];
  return Number(batch!.id);
}

beforeEach(async () => {
  batches = [];
  bodySizes = [];
  signatures = [];
  subscriberStatus = 200;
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
    if (subscriberStatus !== 200) return new Response(null, { status: subscriberStatus });
    const body = String(init?.body);
    signatures.push([new Headers(init?.headers).get("x-eccos-signature"), await signPayload(body, SUBSCRIBER_SECRET)]);
    bodySizes.push(new TextEncoder().encode(body).byteLength);
    batches.push((JSON.parse(body) as { events: Event[] }).events);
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
    const sizes = [100, 100, 100, 300, 10];
    await importChat(CUSTOMER, sizes.map((kb, n) => text(CUSTOMER, `H${n}`, SENT_AT + n, "é".repeat(kb * 512))));
    await setTarget();
    await settle();
    expect(batches.map((batch) => batch.map((event) => event.messageId))).toEqual([["H0", "H1"], ["H2"], ["H3"], ["H4"]]);
  });

  it("counts the whole body in that size, not only its messages", async () => {
    await importChat(CUSTOMER, [text(CUSTOMER, "H000", SENT_AT, "x")]);
    await setTarget();
    await settle();
    // 100 messages of 2621 bytes fit in 256 KB; with their commas and envelope they do not.
    const body = "x".repeat(1 + 2621 - JSON.stringify(batches[0]![0]).length);
    await importChat(CUSTOMER, Array.from({ length: 100 }, (_, n) => text(CUSTOMER, `H${n + 100}`, SENT_AT + n, body)));
    await settle();
    expect(JSON.stringify(batches[1]![0])).toHaveLength(2621);
    expect(batches.map((batch) => batch.length)).toEqual([1, 99, 1]);
    expect(Math.max(...bodySizes)).toBeLessThanOrEqual(256 * 1024);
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
    expect(await queue()).toEqual([]);

    await setTarget();
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
  });

  it("is on however the account was created", async () => {
    const { accountId } = await rpc().ensureOrganizationAccount("org-history", "Org");
    for (const account of [accountId, TEST_ACCOUNT_ID]) expect((await rpc().getAccountWebhook(account)).historyEnabled).toBe(true);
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
    expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).historyEnabled).toBe(false);
    await setTarget();
    await importTexts(2);
    await settle();
    expect(await queue()).toEqual([]);
    expect(await nextAlarm()).toBeGreaterThan(Date.now() + HOUR / 2);

    expect(await setHistory(true)).toEqual({ ok: true, savedAt: expect.any(Number), changed: true });
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
    expect(await setHistory(true)).toMatchObject({ changed: false });
    expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).historyEnabled).toBe(true);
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
    await expect(rpc().setHistoryForwarding("no" as never, TEST_ACCOUNT_ID)).rejects.toThrow(/true or false/);
    await expect(rpc().setHistoryForwarding(true, "acc-missing")).rejects.toThrow();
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
    await runAlarm();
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

it("does not hold a live message behind a long history", async () => {
  await setTarget();
  await importTexts(200);
  await runAlarm();
  await ingestLive();
  await runAlarm();

  expect(sentIds()).toContain("LIVE");
  expect((await acknowledged()).length).toBeLessThan(200);
  await settle();
  expect(await acknowledged()).toHaveLength(200);
});

describe("a batch that is not acknowledged", () => {
  beforeEach(async () => {
    await setTarget();
    await importTexts(120);
  });

  it("is never marked as acknowledged, neither when it fails nor when it expires", async () => {
    await failBatch();
    expect(await acknowledged()).toEqual([]);

    subscriberStatus = 500;
    at(Date.now() + RELAY_CONTENT_MAX_AGE_MS + 1);
    await runAlarm();

    expect((await queue())[0]).toMatchObject({ status: "failed", content: 0 });
    expect(await acknowledged()).toEqual([]);
  });

  it("stops the history until it is retried from the queue, live messages apart", async () => {
    const id = await failBatch();
    await ingestLive();
    await settle();
    expect(sentIds()).toEqual(["LIVE"]);

    batches = [];
    await expect(rpc().retryDelivery(id, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: true });
    await settle();
    expect(batches.map((batch) => batch.length)).toEqual([100, 20]);
    expect(await acknowledged()).toHaveLength(120);
  });

  it("is chosen again by itself once its content expires", async () => {
    await failBatch();
    const expiry = (await nextAlarm())!;
    expect(expiry).toBeGreaterThan(Date.now() + HOUR);
    expect(expiry).toBeLessThanOrEqual(Date.now() + RELAY_CONTENT_MAX_AGE_MS + 1);

    at(expiry);
    await settle();
    expect(batches.map((batch) => batch.length)).toEqual([100, 20]);
    expect(await acknowledged()).toHaveLength(120);
  });

  it("is not marked by an answer that comes after it expired, and goes again", async () => {
    await runAlarm();
    at(Date.now() + RELAY_CONTENT_MAX_AGE_MS - 1_000);
    const { sending } = await sendUnanswered();
    at(Date.now() + 2_000);
    // Any retry drops the expired content first.
    await rpc().retryDelivery(9_999, TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(await queue()).toEqual([]);
    gate!.open = true;
    await sending;
    expect(await acknowledged()).toEqual([]);

    await settle();
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 20]);
    expect(await acknowledged()).toHaveLength(120);
  });

  it("waits out the forwarding circuit's pause with nothing queued, so turning it off meanwhile sends none", async () => {
    const openUntil = Date.now() + 5 * 60_000;
    await data((i) => void i.sql.exec("INSERT INTO ops_state (key, value) VALUES ('forward_circuit', ?)", JSON.stringify({ failures: 5, trips: 3, openUntil })));
    await settle();
    expect(await queue()).toEqual([]);
    expect(await nextAlarm()).toBe(openUntil);

    await setHistory(false);
    at(openUntil);
    await settle();
    expect(batches).toEqual([]);

    await setHistory(true);
    await settle();
    expect(await acknowledged()).toHaveLength(120);
  });

  it("looks again in a minute when the control plane cannot answer", async () => {
    const down = vi.spyOn(EccosControlPlane.prototype, "forwardingRoute").mockRejectedValue(new Error("control plane down"));
    await runAlarm();
    expect(await queue()).toEqual([]);
    down.mockRestore();
    at(Date.now() + 60_000);
    await runAlarm();
    await settle();
    expect(await acknowledged()).toHaveLength(120);
  });
});

it("turned off, sends the batch already queued and nothing else until it is turned on again", async () => {
  await setTarget();
  await importTexts(150);
  await runAlarm();
  expect(await queue()).toMatchObject([{ status: "pending" }]);

  expect(await setHistory(false)).toMatchObject({ changed: true });
  await settle();
  expect(batches.map((batch) => batch.length)).toEqual([100]);
  expect((await rpc().getAccountWebhook(TEST_ACCOUNT_ID)).historyEnabled).toBe(false);

  await setHistory(true);
  await settle();
  expect(batches.map((batch) => batch.length)).toEqual([100, 50]);
});

describe("an account pause", () => {
  beforeEach(setTarget);

  it("holds the queued batch until it is replayed, and the rest follows", async () => {
    await importTexts(150);
    await runAlarm();
    await setBilling("paused");
    await settle();
    expect(await queue()).toMatchObject([{ status: "held" }]);

    await setBilling("active");
    await runAlarm();
    expect(batches).toEqual([]);

    await expect(rpc().replayHeldEvents(TEST_ACCOUNT_ID)).resolves.toEqual({ ok: true, replayed: 100 });
    await settle();
    expect(batches.map((batch) => batch.length)).toEqual([100, 50]);
  });

  it.each([
    [
      "the account pays",
      (held: boolean) => rpc().setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: held ? "paused" : "active" }),
    ],
    ["its suspension is lifted", (held: boolean) => rpc().setAccountSuspension(TEST_ACCOUNT_ID, held ? "policy_violation" : null)],
  ])("queues nothing meanwhile, and starts by itself when %s, with the rows held still held", async (_, hold) => {
    await hold(true);
    await importTexts(2);
    await settle();
    expect(await queue()).toEqual([]);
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

  it("queues nothing meanwhile, and a replay with nothing held starts it", async () => {
    await setBilling("paused");
    await importTexts(2);
    await settle();
    expect(await queue()).toEqual([]);

    await setBilling("active");
    await expect(rpc().replayHeldEvents(TEST_ACCOUNT_ID)).resolves.toEqual({ ok: true, replayed: 0 });
    await settle();
    expect(sentIds()).toEqual(["H0", "H1"]);
  });
});

describe("a customer erased while their messages are queued", () => {
  it.each([
    ["phone number", CUSTOMER],
    ["BSUID", BSUID],
  ])("is taken out of the batch, named by %s", async (_, customer) => {
    await setTarget();
    await importChat(customer, [text(customer, "GONE_IN", SENT_AT), text(BUSINESS, "GONE_ECHO", SENT_AT + 1)]);
    await importChat(OTHER, [text(OTHER, "KEPT", SENT_AT + 2)]);
    await runAlarm();
    expect((await rows("SELECT payload FROM deliveries"))[0]!.payload).toContain(customer);

    await expect(rpc().eraseByPhone(customer, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: true, counts: { deliveriesRedacted: 1 } });
    await settle();
    expect(sentIds()).toEqual(["KEPT"]);
    expect(JSON.stringify(batches)).not.toContain(customer);
  });

  it.each([
    ["the number Meta answered a send with", META_ID],
    ["a BSUID known to be that number's", BSUID],
  ])("is taken out by the number typed in that send, when the batch names %s", async (_, named) => {
    await setTarget();
    await importChat(named, [text(named, "GONE", SENT_AT)]);
    await importChat(OTHER, [text(OTHER, "KEPT", SENT_AT + 1)]);
    await runAlarm();
    await capture("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { phone_number: META_ID, user_id: BSUID } }] });
    await data((i) => (i as unknown as { processSyncBatch(now: number): Promise<unknown> }).processSyncBatch(Date.now()).then(() => undefined));
    const request = JSON.stringify({ messaging_product: "whatsapp", to: TYPED, type: "text", text: { body: "ola" } });
    await data((i) => void i.logOutbound("SENT", TYPED, request, "sent", null, "api", "PNID1", META_ID));

    await expect(rpc().eraseByPhone(TYPED, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: true, counts: { deliveriesRedacted: 1 } });
    await settle();
    expect(sentIds()).toEqual(["KEPT"]);
    expect(await rows("SELECT user_id FROM customer_ids")).toEqual([]);
  });
});

describe("a change to relay-only", () => {
  beforeEach(setTarget);

  it.each([
    ["pending", async () => undefined],
    [
      "held",
      async () => {
        await setBilling("paused");
        await settle();
        await setBilling("active");
      },
    ],
  ])("drops the %s batch of history, and still sends the live events queued", async (status, prepare) => {
    await importTexts(150);
    await runAlarm();
    await prepare();
    expect(await queue()).toMatchObject([{ status }]);
    await ingestLive();

    await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
    await settle();
    expect(sentIds()).toEqual(["LIVE"]);
    expect(await rows("SELECT id FROM messages")).toEqual([]);
    expect(await rows("SELECT id FROM deliveries WHERE payload != ''")).toEqual([]);
  });

  it("drops it too when an alarm learns the mode before the purge comes", async () => {
    await importTexts(2);
    await runAlarm();
    await getControlPlaneStub(env).changeStorageMode(TEST_ACCOUNT_ID, "relay");
    await settle();
    expect(batches).toEqual([]);
    expect(await queue()).toEqual([]);
  });

  it("empties a failed batch, so a customer it named only by BSUID is not sent after being erased by phone", async () => {
    await importChat(BSUID, [text(BSUID, "GONE", SENT_AT)]);
    const id = await failBatch();
    await capture("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { phone_number: CUSTOMER, user_id: BSUID } }] });
    await settle();
    expect(await rows("SELECT wa_id FROM customer_ids")).toEqual([{ wa_id: CUSTOMER }]);

    await rpc().setStorageMode(TEST_ACCOUNT_ID, "relay");
    await expect(rpc().eraseByPhone(CUSTOMER, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: true });
    await expect(rpc().retryDelivery(id, TEST_WABA_ID, TEST_ACCOUNT_ID)).resolves.toMatchObject({ ok: false });
    await settle();
    expect(batches).toEqual([]);
  });
});

it("a new owner gets none of the previous one's history", async () => {
  await setTarget();
  await importTexts(150);
  await runAlarm();
  await rpc().removeAccountWaba(TEST_WABA_ID, TEST_ACCOUNT_ID);
  await bootstrapAccount("next-account");
  await rpc().setAccountWebhook({ url: SUBSCRIBER_URL, secret: SUBSCRIBER_SECRET }, "next-account");
  await runAlarm();
  await settle();

  expect(batches).toEqual([]);
  expect(await rows("SELECT id FROM messages")).toEqual([]);
  expect(await queue()).toEqual([]);
});

it("does not activate billing, add an inbound event or leave content behind", async () => {
  await setTarget();
  await importTexts(150);
  await settle();

  expect(await queue()).toEqual([
    { id: 1, status: "delivered", content: 0 },
    { id: 2, status: "delivered", content: 0 },
  ]);
  expect(await rows("SELECT id FROM inbound_events")).toEqual([]);
  expect((await cp((i) => i.listAccountResources(TEST_ACCOUNT_ID))).account!.funnel.activatedAt).toBeNull();
});
