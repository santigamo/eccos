import { afterAll, beforeEach, expect, test } from "bun:test";
import { createMemoryState } from "@chat-adapter/state-memory";
import { parseMetaWebhook } from "@eccos/core/parser";
import { signPayload } from "@eccos/core/signature";
import { Actions, Button, Card, CardText, Chat, ConsoleLogger, type Message, type Thread } from "chat";
import { createEccosAdapter, type EccosAdapterConfig, type WhatsAppStatus } from "../src/index";

const WABA = "102290129340398";
const PHONE = "106540352242922";
const USER = "34600000000";
const THREAD = `eccos:${PHONE}:${USER}`;
const SECRET = "signing-secret";

type Sent = { path: string; auth: string | null; body: Record<string, unknown> };
let sent: Sent[] = [];
let respond: (request: Request) => Response | undefined = () => undefined;

const eccos = Bun.serve({
  port: 0,
  async fetch(request) {
    const body = request.method === "POST" ? ((await request.json()) as Sent["body"]) : {};
    sent.push({ path: new URL(request.url).pathname, auth: request.headers.get("authorization"), body });
    const answer = respond(request);
    if (answer) return answer;
    return Response.json({ ok: true, messages: [{ id: `wamid.out${sent.length}` }], sendState: "verified" });
  },
});
afterAll(() => eccos.stop(true));
beforeEach(() => {
  sent = [];
  respond = () => undefined;
});

function setup(config: EccosAdapterConfig = {}) {
  const adapter = createEccosAdapter({
    apiKey: "key",
    wabaId: WABA,
    phoneNumberId: PHONE,
    webhookSecret: SECRET,
    apiUrl: eccos.url.href,
    logger: new ConsoleLogger("silent"),
    ...config,
  });
  const bot = new Chat({
    userName: "bot",
    adapters: { eccos: adapter },
    state: createMemoryState(),
    logger: "silent",
    // As eve's templates set it: the default drops a message that arrives while another is handled.
    concurrency: "concurrent",
  });
  const messages: Message[] = [];
  const onMessage = async (thread: Thread, message: Message) => {
    await thread.subscribe();
    messages.push(message);
  };
  bot.onNewMention(onMessage);
  bot.onSubscribedMessage(onMessage);
  const deliver = async (payload: unknown, signature?: string) => {
    const body = JSON.stringify(payload);
    const work: Promise<unknown>[] = [];
    const request = new Request("https://bot.example/eve/v1/eccos", {
      method: "POST",
      headers: { "x-eccos-signature": signature ?? (await signPayload(body, SECRET)) },
      body,
    });
    const response = await bot.webhooks.eccos(request, { waitUntil: (task) => work.push(task) });
    await Promise.all(work);
    return response;
  };
  return { adapter, bot, messages, deliver };
}

/** The batch Eccos forwards for Cloud API messages, through the gateway's own parser. */
function batch(...messages: Record<string, unknown>[]) {
  const value = {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "34911111111", phone_number_id: PHONE },
    contacts: [{ profile: { name: "Ana" }, wa_id: USER }],
    messages: messages.map((m, i) => ({ from: USER, id: `wamid.in${i}`, timestamp: "1767225600", ...m })),
  };
  const payload = { object: "whatsapp_business_account", entry: [{ id: WABA, changes: [{ field: "messages", value }] }] };
  return { wabaId: WABA, events: parseMetaWebhook(payload) };
}
const text = (body: string) => ({ type: "text", text: { body } });

test("a customer's text reaches the bot and the reply goes out through Eccos", async () => {
  const { bot, messages, deliver } = setup();
  expect((await deliver(batch(text("Hi")))).status).toBe(200);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ id: "wamid.in0", threadId: THREAD, text: "Hi", author: { fullName: "Ana", userId: USER } });
  expect(messages[0]!.metadata.dateSent.getTime()).toBe(1767225600000);

  const reply = await bot.thread(THREAD).post({ markdown: "**Hello**" });
  expect(reply.id).toBe("wamid.out1");
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    path: `/v1/wabas/${WABA}/phones/${PHONE}/messages`,
    auth: "Bearer key",
    body: { to: USER, type: "text", text: { body: "*Hello*" } },
  });
});

test("a batch Eccos repeats reaches the bot once", async () => {
  const { messages, deliver } = setup();
  await deliver(batch(text("Hi")));
  await deliver(batch(text("Hi")));
  expect(messages).toHaveLength(1);
});

test("a webhook with a wrong or missing signature is refused", async () => {
  const { bot, messages, deliver } = setup();
  expect((await deliver(batch(text("Hi")), `sha256=${"0".repeat(64)}`)).status).toBe(401);
  const unsigned = new Request("https://bot.example", { method: "POST", body: JSON.stringify(batch(text("Hi"))) });
  expect((await bot.webhooks.eccos(unsigned)).status).toBe(401);
  expect(messages).toHaveLength(0);
});

test("a secret that resolves to nothing never verifies a webhook", async () => {
  const { messages, deliver } = setup({ webhookSecret: () => "" });
  const payload = batch(text("Hi"));
  await expect(deliver(payload, `sha256=${"0".repeat(64)}`)).rejects.toThrow("webhookSecret");
  expect(messages).toHaveLength(0);
});

test("messages for the workspace's other numbers and WABAs are left alone", async () => {
  const { messages, deliver } = setup();
  const own = batch(text("Hi"));
  expect((await deliver({ ...own, wabaId: "999" })).status).toBe(200);
  expect((await deliver({ ...own, events: own.events.map((e) => ({ ...e, phoneNumberId: "888" })) })).status).toBe(200);
  expect(messages).toHaveLength(0);
});

test("a customer known only by their business-scoped id is answered by it", async () => {
  const bsuid = "ES.13491208655302741918";
  const { bot, messages, deliver } = setup();
  const [event] = batch(text("Hi")).events;
  await deliver({ wabaId: WABA, events: [{ ...event, from: bsuid, fromUserId: bsuid }] });
  expect(messages[0]!.threadId).toBe(`eccos:${PHONE}:${bsuid}`);
  await bot.thread(messages[0]!.threadId).post("Hello");
  expect(sent[0]!.body).toMatchObject({ recipient: bsuid });
  expect(sent[0]!.body.to).toBeUndefined();
});

test("a tapped card button comes back as the action it was sent with", async () => {
  const { bot, deliver } = setup();
  const actions: unknown[] = [];
  await bot.initialize();
  bot.onAction((event) => void actions.push([event.actionId, event.value, event.threadId, event.messageId]));
  const buttons = Actions([Button({ id: "approve", label: "Approve", value: "42" })]);
  const card = await bot.thread(THREAD).post(Card({ children: [CardText("Refund?"), buttons] }));
  const { interactive } = sent[0]!.body as { interactive: { action: { buttons: { reply: { id: string; title: string } }[] } } };
  const { reply } = interactive.action.buttons[0]!;
  const context = { id: card.id };
  await deliver(batch({ type: "interactive", context, interactive: { type: "button_reply", button_reply: reply } }));
  await deliver(batch({ type: "button", context: { id: "wamid.tpl" }, button: { payload: "optin_yes", text: "Yes" } }));
  expect(actions).toEqual([
    ["approve", "42", THREAD, card.id],
    ["optin_yes", "Yes", THREAD, "wamid.tpl"],
  ]);
});

test("an incoming file is downloaded with the bot's number once Eccos has it", async () => {
  const { messages, deliver } = setup();
  await deliver(batch({ type: "image", image: { id: "1234567890", mime_type: "image/jpeg", sha256: "ab", caption: "Receipt" } }));
  const [attachment] = messages[0]!.attachments;
  expect(messages[0]!.text).toBe("Receipt");
  expect(attachment).toMatchObject({ type: "image", mimeType: "image/jpeg" });
  let calls = 0;
  respond = (request) => {
    const { pathname, search } = new URL(request.url);
    expect(pathname + search).toBe(`/v1/wabas/${WABA}/media/1234567890?phone_number_id=${PHONE}`);
    calls++;
    return calls === 1 ? Response.json({ ok: false, error: "media_not_ready" }, { status: 409 }) : new Response("jpeg");
  };
  expect(String(await attachment!.fetchData!())).toBe("jpeg");
  expect(calls).toBe(2);
});

test("every kind of file, a location and a reaction arrive as Chat SDK sees them", async () => {
  const { bot, messages, deliver } = setup();
  const reactions: unknown[] = [];
  bot.onReaction((event) => void reactions.push([event.rawEmoji, event.added, event.messageId]));
  await deliver(
    batch(
      { type: "audio", audio: { id: "1", mime_type: "audio/ogg", voice: true } },
      { type: "video", video: { id: "2", mime_type: "video/mp4" } },
      { type: "document", document: { id: "3", mime_type: "application/pdf", filename: "a.pdf" } },
      { type: "sticker", sticker: { id: "4", mime_type: "image/webp" } },
      { type: "location", location: { latitude: 41.7, longitude: 1.8, name: "Manresa" } },
      { type: "reaction", reaction: { message_id: "wamid.out1", emoji: "👍" } },
      { type: "reaction", reaction: { message_id: "wamid.out1" } },
      { type: "contacts", contacts: [{ name: { formatted_name: "Bo" } }] },
    ),
  );
  expect(messages.map((m) => m.attachments[0]?.type).sort()).toEqual(["audio", "file", "file", "image", "video"]);
  expect(messages.map((m) => m.text)).toContain("[Location: Manresa]");
  expect(reactions).toEqual([
    ["👍", true, "wamid.out1"],
    ["", false, "wamid.out1"],
  ]);
});

test("delivery statuses reach onStatus, with Meta's error on a failed one", async () => {
  const statuses: WhatsAppStatus[] = [];
  const { deliver } = setup({ onStatus: (status) => void statuses.push(status) });
  const event = { transportMessageId: "wamid.out1", at: 1767225600000, phoneNumberId: PHONE };
  await deliver({
    wabaId: WABA,
    events: [
      { ...event, type: "sent" },
      { ...event, type: "failed", errorCode: "131047", errorMessage: "Re-engagement message" },
    ],
  });
  expect(statuses).toEqual([
    { id: "wamid.out1", status: "sent", timestamp: "1767225600" },
    {
      id: "wamid.out1",
      status: "failed",
      timestamp: "1767225600",
      errors: [{ code: 131047, message: "Re-engagement message" }],
    },
  ]);
});

test("a send Meta refuses carries Meta's code; one Eccos refuses, Eccos's reason", async () => {
  const { adapter } = setup();
  respond = () =>
    Response.json({ ok: false, error: { error: { message: "Unsupported", code: 131051 } } }, { status: 502 });
  await expect(adapter.postMessage(THREAD, "Hi")).rejects.toMatchObject({ status: 502, errorCode: 131051 });
  respond = () => Response.json({ ok: false, error: "rate limited" }, { status: 429 });
  await expect(adapter.postMessage(THREAD, "Hi")).rejects.toMatchObject({ code: "RATE_LIMITED" });
});

test("an API key given as a function is asked for on every call", async () => {
  let n = 0;
  const { adapter } = setup({ apiKey: async () => `key${++n}` });
  await adapter.postMessage(THREAD, "one");
  await adapter.addReaction(THREAD, "wamid.in0", "👍");
  expect(sent.map((s) => s.auth)).toEqual(["Bearer key1", "Bearer key2"]);
});

test("media goes out by public link; a file to upload is refused before any call", async () => {
  const { adapter } = setup();
  const attachments = [{ type: "image" as const, url: "https://example.org/a.png", mimeType: "image/png" }];
  await adapter.postMessage(THREAD, { markdown: "Look", attachments });
  expect(sent[0]!.body).toMatchObject({ type: "image", image: { link: "https://example.org/a.png", caption: "Look" } });
  const files = [{ filename: "a.png", data: Buffer.from("png"), mimeType: "image/png" }];
  await expect(adapter.postMessage(THREAD, { markdown: "", files })).rejects.toThrow("public https url");
  expect(sent).toHaveLength(1);
});

test("typing shows on the customer's last message, which it marks as read", async () => {
  const { adapter, bot, deliver } = setup();
  await deliver(batch(text("Hi"), text("Anyone?")));
  respond = () => Response.json({ ok: true, success: true });
  await bot.thread(THREAD).startTyping();
  await adapter.markAsRead(THREAD, "wamid.in0");
  expect(sent.map((s) => s.body)).toEqual([
    { messaging_product: "whatsapp", status: "read", message_id: "wamid.in1", typing_indicator: { type: "text" } },
    { messaging_product: "whatsapp", status: "read", message_id: "wamid.in0" },
  ]);
});

test("typing after a tapped button shows on the tap, not on the text before it", async () => {
  const { bot, deliver } = setup();
  await deliver(batch({ ...text("Refund"), id: "wamid.text" }));
  await deliver(batch({ type: "button", id: "wamid.tap", context: { id: "wamid.card" }, button: { payload: "yes", text: "Yes" } }));
  await deliver(batch({ type: "reaction", id: "wamid.reaction", reaction: { message_id: "wamid.card", emoji: "👍" } }));
  await bot.thread(THREAD).startTyping();
  expect(sent.map((s) => s.body.message_id)).toEqual(["wamid.tap"]);
});

test("typing on a conversation nobody wrote in calls nothing", async () => {
  const { bot } = setup();
  await bot.initialize();
  await bot.thread(THREAD).startTyping();
  expect(sent).toHaveLength(0);
});

test("editing says it is not implemented, which eve skips instead of logging an error", async () => {
  await expect(setup().adapter.editMessage()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
});

test("a missing setting names its environment variable", () => {
  expect(() => createEccosAdapter({ apiKey: "key", wabaId: WABA, phoneNumberId: PHONE })).toThrow("ECCOS_WEBHOOK_SECRET");
});

test("only an Eccos thread id is accepted", () => {
  const { adapter } = setup();
  expect(adapter.decodeThreadId(THREAD)).toEqual({ phoneNumberId: PHONE, userWaId: USER });
  for (const id of [`whatsapp:${PHONE}:${USER}`, "eccos:", `eccos:${PHONE}`, `${THREAD}:x`]) {
    expect(() => adapter.decodeThreadId(id)).toThrow("Invalid Eccos thread ID");
  }
});
