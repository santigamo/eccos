---
title: Webhooks
description: "Receive WhatsApp messages and delivery statuses on your own HTTPS webhook: setup, request format, retries and HMAC signature verification."
---

## Setup

Set the **Forwarding URL** and **Signing secret** in the console under **Webhooks**. The URL must
be `https`, with a full domain, without credentials, and not a private or local host. Until a URL is set, events are
queued, not attempted, and go out when you save one; queued events expire with the
[retention window](/data-endpoints#how-long-eccos-keeps-data) (30 days by default, 72 hours in a [relay-only](/relay-only) workspace). The target belongs to the workspace: every WABA you connect forwards
to it, including ones connected after you set it, unless that WABA has a target of its own. You can
set it before your first number. If you set up two-factor authentication, changing or removing it
asks for your code. It is set in the console only; the API cannot read or change it.

A WABA's own target replaces the workspace's URL and signing secret together: it never signs with
the workspace's secret. The setup wizard's **Connect it to my tool** saves a URL as the own target
of the WABA you are setting up, for every number on it. It saves no signing secret: one the WABA
already had of its own is kept, and without one its requests carry no `x-eccos-signature`. To see
the target, open **Webhooks** with one of its numbers selected:
it shows as **This number's own target**, and **Use the workspace target** removes it and its
secret. In the API, [`GET /v1/wabas/{wabaId}/health`](/wabas#health-of-a-waba) answers
`"target": "waba"` for such a WABA.

## The request

Each forward is:

```
POST <your URL>
content-type: application/json
accept: */*
user-agent: Eccos-Webhooks/1.0 (+https://eccos.chat)
x-eccos-signature: sha256=<hex>
x-webhook-event: <type of the first event in the batch>
x-idempotency-key: <the batch's key>

{ "wabaId": "<WABA id>", "events": [ { ... }, { ... } ] }
```

- `wabaId` is the WABA the events belong to, so one URL can serve every WABA you connect (see
  [WABAs and references](/wabas)). New top-level keys may be added: ignore the ones you do not
  know rather than rejecting the request.
- While your workspace has [notices](#notices) on, a batch can also hold one notice from Eccos,
  never mixed with WhatsApp [events](/event-reference). Filter by `type`: act on the ones you
  handle, and answer `2xx` to the rest.
- The body is a **batch** of one or more events, and batches can arrive out of order. `at` is
  Meta's timestamp (whole seconds, times 1000), so statuses often tie; do not sort by it. Handle
  statuses forward-only: `sent`, then `delivered`, then `read`, ignoring anything older; `failed`
  is final. A status can arrive before the send call has returned its message `id`, so be ready
  to store statuses for ids you do not know yet.
- `x-eccos-signature` is only sent while a signing secret is set. It is `sha256=` followed by the
  lowercase hex **HMAC-SHA256 of the raw request body**, keyed with the signing secret you saved
  in the console (as a UTF-8 string). Verify it against the raw bytes before parsing the JSON.
- `x-idempotency-key` is an opaque key, identical on every retry of the same batch, but it
  identifies a batch only. A new batch can re-include events you already received (Meta repeats
  events in its callbacks), and an erasure rewrites queued batches, which changes their key.
  Deduplicate per event: by `messageId` for incoming messages and echoes (for `history_message`,
  [replace what you stored](#imported-chat-history) instead of skipping it), and by
  `(transportMessageId, type)` for statuses, by `(scheduleKey, at)` for `scheduled_failed`, by
  `(wabaId, type, at)` for the `waba_*` notices, and by
  `(wabaId, templateId, language, status, at)` for `template_status`.

## Notices

Besides messages and statuses, Eccos can tell your webhook that something changed in a WABA:
[`template_status`](#template-status-notices), when Meta reviews or limits one of its templates, and
[`waba_connected`, `waba_disconnected`, `waba_suspended` and
`waba_unsuspended`](/connect-sessions#notices). Each is signed and retried like any batch, and comes
in a batch of its own.

Who gets them:

- **New workspaces** have them on. A workspace created before this setting existed has them off
  until an owner or admin turns on **Template and number notices** in the console, under
  **Webhooks**. One switch covers the five types, and it applies from then on: notices already
  queued still go out, and earlier changes are not sent. If you set up two-factor authentication,
  moving it asks for your code.
- **[Platforms](/platforms)** always get them.
- **A number whose address for Make, n8n or Zapier you saved in the setup wizard since this setting
  exists** gets WhatsApp events only, whatever the switch says and on a platform too, because those
  flows usually treat every request as a customer's message. Saving it also discards that number's
  earlier notices: the queued ones are not sent, and the failed ones cannot be retried. Your other
  numbers are not affected. If you paste such an address as the workspace's Forwarding URL instead,
  turn the switch off or filter by `type` in the flow.

**Numbers connected before this setting existed.** Eccos does not know which of them send to Make, n8n
or Zapier, so those flows get the notices too when the workspace has them on. Before you turn the switch
on, or now if it is already on, save each address again: select the number in the console, open `/setup`,
choose **Connect it to my tool**, pick the tool and paste the same address. If `/setup` shows the
subscription screen instead, turn the switch off until you subscribe.

## Template status notices

When Meta approves, rejects, pauses, disables or flags one of a WABA's templates, your
webhook, with [notices](#notices) on, receives a `template_status` notice, signed and in its own batch:

```json
{ "type": "template_status", "at": 1751247548000, "templateId": "1689556908129835",
  "name": "abandoned_cart", "language": "en", "status": "REJECTED", "reason": "INVALID_FORMAT" }
```

`status` is Meta's event for the template, as Meta sends it: `APPROVED`, `REJECTED`, `PAUSED`,
`DISABLED`, `FLAGGED`, `REINSTATED`, `PENDING_DELETION` and others Meta may add. `reason` is Meta's
reason code (`INVALID_FORMAT`, `PROMOTIONAL`, `NONE`...), absent when Meta gives none. `at` is when
Meta sent it. Meta already refuses sends of a paused or disabled template; Eccos pauses nothing on
its own for one template. Like the other notices, `template_status` is not stored as an event:
[`GET /v1/wabas/{wabaId}/events`](/data-endpoints#events) does not return it.

## Imported chat history

When you connect a WhatsApp Business app number with coexistence, Meta sends its past one-to-one
chats once, and Eccos forwards them to your webhook without any API call from you. Each message is
a [`history_message`](/event-reference#history_message-chats-from-before-the-number-was-connected)
event, in signed batches that hold nothing else.

- **What comes.** Up to 180 days of chats, subject to what the business chose to share when it
  connected and to your workspace's conversation history window: a message older than the window is
  neither stored nor sent. Contacts without messages are not sent; the
  [export](/data-endpoints#data-endpoints) has them.
- **Do not reply to them.** They are old conversations. Their own event type keeps them apart from
  the `reply` and `message` events a bot answers.
- **Upsert by `(wabaId, messageId)`.** A message can come twice. A file often comes first as
  `media_placeholder` and again, complete, once Meta sends its details, so let the later one
  replace the earlier.
- **Pace.** One batch at a time, of up to 100 messages or 64 KB (a larger message goes alone),
  oldest first among what has been imported so far. Meta sends the import in several phases, so a
  later batch can hold older messages. New messages go first, in batches of their own.
- **Failures.** They never hold up your new messages, and imported chats are not in the Forwarding
  queue. If your server is not there (no answer, `408`, `429`, `502`, `503` or `504`), Eccos tries the
  same batch again, up to an hour apart, for 72 hours. If it refuses a batch (any other `3xx` or `4xx`, or
  another `5xx` six times), Eccos leaves that batch aside and goes on with the next one. After three refused in a
  row, or those 72 hours, the history stops.
- **Send it again.** The console's **Webhooks** page says how many messages of the selected number
  did not arrive. **Send again** there, or saving your forwarding target, sends them.
- **Paused workspace.** No history is sent while your workspace is paused. It goes on by itself when
  the pause ends.

An owner or admin turns it on or off in the console, under **Webhooks**, with **Imported history**. It
is on in new workspaces and off in the ones that existed before this feature. Turned on later, the
history already stored is sent too. History imported before you set a Forwarding URL is sent once you
set it. A number whose address for Make, n8n or Zapier you saved in the setup wizard gets none, as with
[notices](#notices). A [relay-only](/relay-only) workspace stores no history, so it receives none.

## Acknowledging and retrying

Answer with any `2xx` within **5 seconds**. Anything else (non-2xx, timeout, connection error)
is retried. **Redirects are not followed**: a `3xx` counts as a failure, so configure the final
URL.

Aim to answer in **under 2 seconds**: store the batch, answer `2xx`, and do the work afterwards
(a queue or a background job). A slow answer holds up the batches queued behind it.

Every live event is also stored, so [`GET /v1/wabas/{wabaId}/events`](/data-endpoints#events) can
catch you up after your endpoint was down, or replace the webhook if you would rather poll. A
[relay-only](/relay-only) workspace has no such copy: a batch is gone once you answer `2xx`, or 72 hours after
it arrived.

There are 6 attempts in total. After failed attempt n, the next one waits 5 s x 5^(n-1), capped
at 1 hour, with +/-10% jitter:

| Attempt | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Runs | when the event arrives | ~5 s later | ~25 s later | ~2 min later | ~10 min later | ~52 min later |

After the 6th failure (about 65 minutes after the first attempt) the batch is marked failed and
is not retried automatically. The console's **Forwarding queue** page (opened from links on the
Webhooks page; it is not in the sidebar) lists each batch with its status and last error, and has
a **Retry** action to send a failed batch again.

Changing the **Forwarding URL** starts the waiting batches again: each is due at once at the new
URL, with all 6 attempts. If an attempt at the old URL is still in flight when you save, its failure
does not count; a `2xx` does, and that batch is not sent again. Saving the same URL, or only the
signing secret, changes neither the attempts nor the time of the next one. Batches already marked
failed stay failed: send them again with **Retry**.

A slow or failing receiver is paused, never dropped. Each round of forwarding stops starting new
requests after about 8 seconds and picks up the rest straight after. After 5 timeouts, connection
errors, `5xx` or `429` answers in a row, forwarding pauses for 30 seconds, then 1, 2, 5 and up to
10 minutes while the failures continue; during a pause no attempt is spent and events wait in the
queue. When a pause ends a single batch goes out as a test, using one of its attempts. Any other
answer (a `2xx`, a `3xx`, or a `4xx` other than `429`) resumes normal forwarding, as do changing
the webhook settings and **Retry**. A `3xx` or a `4xx` other than `429` never pauses forwarding.

## A paused workspace

While the workspace's sending is paused (the [`402`](/errors-and-rate-limits#errors) case), Eccos
still receives from Meta. When it comes to forward a batch and finds the workspace paused, it holds
the batch instead. A held batch does not go out by itself when you subscribe again. Once the
workspace is active, the console's **Numbers** page shows **While you were paused**, where an owner
or admin presses **Replay N stored events**. A batch not held yet when you subscribe, such as one
that arrived moments before, is forwarded as usual, like new events. Held content is kept for 30
days after it arrived, or 72 hours in relay-only, and then deleted.

## Verifying the signature

Node:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyEccos(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = header.slice("sha256=".length);
  return /^[0-9a-f]{64}$/.test(given) &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
```

WebCrypto (Cloudflare Workers, Deno, Bun, browsers):

```ts
export async function verifyEccos(rawBody: string, header: string | null, secret: string): Promise<boolean> {
  const hex = header?.startsWith("sha256=") ? header.slice(7) : "";
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(rawBody));
}
```

Pass the body exactly as received (`await request.text()`, or a raw-body capture in Express), not
a re-serialized `JSON.parse` result.
