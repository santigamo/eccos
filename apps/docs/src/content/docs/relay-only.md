---
title: Relay-only storage
description: "Use Eccos as a relay: messages are forwarded to your webhook and their content is deleted once your server confirms them. What is kept and for how long, what stops working, and the limits."
---

By default Eccos keeps your conversations, so the console can show them. A **relay-only** workspace
forwards every message to your webhook and does not keep the conversation. It is for platforms that
already store their customers' messages and do not want a second copy in Eccos.

A workspace **owner** turns it on and off in the console, under **Settings**, confirming with their
two-factor code if they set one up. It applies to every WABA of the workspace. No API call or
[AI agent](/mcp) can change it.

## What happens to a message

1. Meta delivers it to Eccos, and Eccos forwards it to your [webhook](/webhooks).
2. When your server answers `2xx`, Eccos deletes the content.
3. When it does not, Eccos [retries](/webhooks#acknowledging-and-retrying) as in any workspace: 6
   attempts in about 65 minutes. After that the batch is `failed`, and you can retry it from the
   console's **Forwarding queue**.
4. Content that is still undelivered **72 hours** after it arrived is deleted, whatever it was waiting for:
   a failing server, a webhook you have not set, or a paused workspace.

Store the batch before you answer `2xx`: Eccos cannot send it again.

A message you send goes to Meta as usual, and Eccos records it without its recipient or its content.

## What is kept

| Record | What it holds | For |
|---|---|---|
| Events and sends | Message id, type of event, status, times, your phone number id and Meta's error codes | 30 days |
| Forwards to your webhook | Status, attempts, times and the last error | 90 days |

Your numbers, webhook, API keys and templates are not affected.

## What stops working

These answer `409` in a relay-only workspace:

| Request | Answer |
|---|---|
| `GET /v1/wabas/{wabaId}/events` | `{"ok":false,"error":"relay_only"}` |
| `POST /v1/wabas/{wabaId}/broadcasts` | `{"ok":false,"error":"relay_only"}` |
| `PUT /v1/wabas/{wabaId}/scheduled/{key}` | `{"ok":false,"error":"relay_only"}` |

So there is no [events read](/data-endpoints#events) to catch up from, and no new
[broadcasts](/bulk-sending) or [scheduled sends](/scheduled-sends). The console shows no conversations.
When a customer connects a WhatsApp Business app number, Meta still sends Eccos the chat history and contacts
the app shares, once. Eccos discards them without storing them.

[Sending messages](/sending-messages), webhooks, statuses and
[connecting numbers](/connect-sessions) work the same.

**Media** is fetched live from Meta through the same endpoint: see [Relay-only accounts](/data-endpoints#relay-only-accounts).

## Turning it on

New messages are relay-only at once. What Eccos had stored is deleted in the background:

- **Deleted:** conversations, contacts, media files, imported history, broadcasts and scheduled sends,
  and the content of stored events, sends and delivered forwards. Numbers you removed in the last 30 days
  lose what was kept for a reconnection.
- **Stopped:** pending scheduled sends are cancelled and running broadcasts stop. A message already on its
  way to Meta still goes out.
- **Still delivered:** what was waiting for your webhook, until it is delivered or 72 hours old. The exception is
  [imported chat history](/webhooks#imported-chat-history), which is dropped from the queue.

## Turning it off

Eccos stores conversations again from that moment. Nothing that was deleted comes back, and messages
that arrived while it was on do not appear in the console's conversations. The chat history of a WhatsApp
Business app number connected while it was on cannot be imported later: Meta sends it only once.

A workspace whose owner said in **Settings** that it handles health data keeps conversations for 90 days at
most. If its **Conversation history** window is longer, choose 90 days or less before you turn relay-only off.

## Limits

- **Message ids can reveal the customer.** Meta's message ids (`wamid...`) can contain the customer's
  phone number in encoded form, and Eccos keeps those ids with its events and sends for 30 days.
- **Erasing one customer.** The [erasure endpoint](/data-endpoints#data-endpoints) removes what still waits for
  your webhook, and the records of messages already delivered whose id contains the customer's phone number. Erase
  by phone number: with only a BSUID, or when Meta's id has no number, those records stay until the 30 days pass.
- **Recovery copies.** Eccos's infrastructure can restore its database to any point in the last 30 days, so
  what was deleted stays recoverable there until those days pass.
- **Meta's own copy.** Meta keeps messages on its side for up to 30 days
  ([Meta's data privacy page](https://developers.facebook.com/documentation/business-messaging/whatsapp/data-privacy-and-security/)).
  Relay-only does not change that.
