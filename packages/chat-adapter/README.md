# @eccos/chat-adapter

[Eccos](https://eccos.chat) adapter for [Chat SDK](https://chat-sdk.dev): put a bot or an
[eve](https://eve.dev) agent on a WhatsApp number connected to Eccos. Eccos holds the Meta
credentials; the bot needs an Eccos API key and a webhook.

It extends Chat SDK's official WhatsApp adapter, so cards, buttons, formatting and templates work
the same way.

## Install

```bash
npm install @eccos/chat-adapter chat @chat-adapter/state-memory
```

## Use it with eve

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

Then, in the [Eccos console](https://app.eccos.chat), open **Webhooks**, set the forwarding URL to
`https://<your agent>/eve/v1/eccos` and save a signing secret.

With Chat SDK alone, pass the adapter to `new Chat({ adapters: { eccos: createEccosAdapter() } })`
and serve `bot.webhooks.eccos`. Keep `eccos` as the key: thread ids start with it.

## Configuration

| Option | Environment variable | |
| --- | --- | --- |
| `apiKey` | `ECCOS_API_KEY` | Required. An API key from the console |
| `wabaId` | `ECCOS_WABA_ID` | Required. The WhatsApp Business account the number belongs to |
| `phoneNumberId` | `ECCOS_PHONE_NUMBER_ID` | Required. The number the bot answers on |
| `webhookSecret` | `ECCOS_WEBHOOK_SECRET` | Required. The signing secret saved under **Webhooks** |
| `apiUrl` | `ECCOS_API_URL` | Your gateway, if you host Eccos yourself. Default: `https://api.eccos.chat` |
| `onStatus` | | Called with each `sent`, `delivered`, `read` and `failed` status |

`apiKey` and `webhookSecret` also take a function that returns the value, called on every use, for
credentials that rotate.

## What works

| | |
| --- | --- |
| Text, links | Yes |
| Cards with buttons | Up to three buttons. WhatsApp shows no more, and the rest are left out without an error |
| Button taps, list choices, reactions | Yes |
| Incoming images, video, audio, documents, stickers, locations | Yes |
| Outgoing media | By public `https` URL. Eccos has no file upload, so `files` are refused |
| Templates | `adapter.sendTemplate(threadId, { name, language, components })` |
| Typing indicator | Yes. It also marks the customer's last message as read |
| Read receipts | `adapter.markAsRead(threadId, messageId)` |
| Editing or deleting a sent message, message history | No |
| Incoming contacts, orders, Flow responses, edits and deletions | Ignored |

## Good to know

- **The forwarding URL is the workspace's.** The one you save under **Webhooks** receives the events of
  every number in the workspace. The adapter ignores the numbers that are not its own, so if another
  system already uses that URL, connect the agent's number in a separate workspace.
- **The 24-hour window.** Free-form text only reaches customers who wrote in the last 24 hours. Meta
  accepts a later one and then fails it with `131047`, which only `onStatus` reports. Start those
  conversations with a template.
- **A refused send** throws `WhatsAppApiError`, with Meta's code in `errorCode` when Meta refused it.

## License

MIT
