---
title: WhatsApp agents with eve and Chat SDK
description: "Put an eve agent or a Chat SDK bot on your WhatsApp number with @eccos/chat-adapter: setup, configuration, what works on WhatsApp and what to know before production."
---

[eve](https://eve.dev) is Vercel's framework for AI agents, and [Chat SDK](https://chat-sdk.dev) the
library it uses to talk on messaging apps. `@eccos/chat-adapter` connects both to a WhatsApp number
you have in Eccos: customers write to the number, your agent answers. Eccos holds the Meta
credentials, so the agent only needs an Eccos API key and a signing secret.

This is for an agent that talks to your customers. To let an assistant such as Claude set up and
check your Eccos account, see [AI agents (MCP)](/mcp).

## Before you start

- A number connected in the [console](https://app.eccos.chat), under **Numbers**. Copy its **Phone
  number ID** and **WABA** id from there.
- An API key, from **API keys**.
- An eve project (`npx eve@latest init my-agent`), or any app that uses Chat SDK.

## 1. Install the adapter

```bash
npm install @eccos/chat-adapter chat @chat-adapter/state-memory
```

## 2. Add the channel

Create `agent/channels/eccos.ts`:

```ts
import { createEccosAdapter } from "@eccos/chat-adapter";
import { createMemoryState } from "@chat-adapter/state-memory";
import type { Message, Thread } from "chat";
import { chatSdkChannel, messageContentOf } from "eve/channels/chat-sdk";

export const { bot, channel, send } = chatSdkChannel({
  userName: "My Agent",
  adapters: { eccos: createEccosAdapter() },
  // For local development. Use a persistent state adapter, such as Redis, in production.
  state: createMemoryState(),
  // Hand every message to eve, even mid-reply, so eve can steer the running turn.
  concurrency: "concurrent",
  // WhatsApp can't edit sent messages, so send each reply whole.
  streaming: false,
  // eve shows typing when a turn starts; these also show it after someone taps an approval button.
  events: {
    "call.started": (_event, ctx) => ctx.channel.thread?.startTyping(),
    "model.started": (_event, ctx) => ctx.channel.thread?.startTyping(),
  },
});

bot.onNewMention(async (thread: Thread, message: Message) => {
  await thread.subscribe();
  await send(messageContentOf(message), { thread, idempotencyKey: message.id });
});

bot.onSubscribedMessage(async (thread: Thread, message: Message) => {
  await send(messageContentOf(message), { thread, idempotencyKey: message.id });
});

export default channel;
```

eve serves the channel at `/eve/v1/eccos`. With Chat SDK alone, pass the adapter to
`new Chat({ adapters: { eccos: createEccosAdapter() } })` and serve `bot.webhooks.eccos`. Keep `eccos`
as the key: conversation ids start with it.

## 3. Set the environment variables

| Variable | Value |
|---|---|
| `ECCOS_API_KEY` | The API key |
| `ECCOS_WABA_ID` | The WABA id |
| `ECCOS_PHONE_NUMBER_ID` | The number the agent answers on |
| `ECCOS_WEBHOOK_SECRET` | The signing secret you save in the next step |
| `ECCOS_API_URL` | Only if you host Eccos yourself: your gateway's URL |

Each one is also an option of `createEccosAdapter` (`apiKey`, `wabaId`, `phoneNumberId`,
`webhookSecret`, `apiUrl`). `apiKey` and `webhookSecret` take a function too, called on every use, for
credentials that rotate.

## 4. Point Eccos at your agent

Deploy the agent. Then, in the console under **Webhooks**, set the **Forwarding URL** to
`https://<your agent>/eve/v1/eccos`, press **Generate** for the **Signing secret**, copy it to
`ECCOS_WEBHOOK_SECRET` before you save, and press **Save**.

Write to the number from your phone. The agent answers in the same conversation.

## What works

| | |
|---|---|
| Text, with bold, italics and lists | Yes |
| Cards with buttons, and eve's approvals and questions | Yes, with up to three buttons. WhatsApp shows no more, and the rest are left out without an error |
| Button taps, list choices and reactions | Yes |
| Incoming images, video, audio, documents, stickers and locations | Yes |
| Typing indicator | Yes. It also marks the customer's last message as read |
| Outgoing media | By public `https` URL. Eccos has no file upload, so `files` are refused |
| Templates | `adapter.sendTemplate(threadId, { name, language, components })` |
| Editing or deleting a sent message, message history | No |
| Incoming contacts, orders, Flow responses, edits and deletions | Ignored |

## Before production

- **Use a persistent state adapter**, such as Redis. In-memory state is lost on every restart, and with
  it which conversations the agent follows and which messages it has already seen.
- **The forwarding URL is the workspace's.** It receives the events of every number in the workspace,
  and the adapter ignores the ones that are not its own. If another system already uses it, connect the
  agent's number in a separate workspace.
- **Mind the 24-hour window.** Free-form text only reaches customers who wrote in the last 24 hours. Meta
  accepts a later one and then fails it with `131047`. Pass `onStatus` to `createEccosAdapter` to hear
  about it, and start those conversations with a [template](/sending-messages#templates).
- **Limits.** Messages, and separately typing and read receipts, are limited
  [per WABA](/errors-and-rate-limits#rate-limit). With the channel above, a turn that uses one tool asks
  for typing about five times; past the limit typing stops showing and replies still go out.
- **Errors.** A refused send throws `WhatsAppApiError`, with Meta's code in `errorCode` when it was Meta
  who refused it.
