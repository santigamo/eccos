---
title: Building a platform on Eccos
description: "For a SaaS that offers WhatsApp to its own customers: connect each customer's number from your site, route every webhook batch to the right customer, react to Eccos's notices and diagnose a customer with the health endpoint."
---

This guide is for a platform: a product whose customers each connect their own WhatsApp number
through you. All of them live in one Eccos account. Each customer's number belongs to a WhatsApp
Business Account (WABA), and you tag each WABA with your own id for the customer.

## What you get

- One link per customer that runs Meta's Embedded Signup and returns to your site
  ([connect sessions](/connect-sessions)).
- One webhook for every customer: each batch names its `wabaId`, and each WABA carries your
  `reference` ([WABAs and references](/wabas)).
- Notices when a customer's WABA connects, disconnects or is suspended by Eccos, and when Meta
  changes one of their templates.
- A health read per WABA that says what is wrong and whose move it is
  ([health](/wabas#health-of-a-waba)).

If you store your customers' messages yourself, [relay-only storage](/relay-only) forwards them without
keeping the conversations in Eccos. It turns off broadcasts, scheduled sends and the events read.

Everything else (sending, [broadcasts](/bulk-sending), [events](/event-reference)) works per WABA
as for any other account. An AI agent working on your account can do the same through the
[Eccos MCP server](/mcp): `numbers_list` filters by `reference` and `status`, `number_health_get`
is the health read, `number_reference_set` tags a WABA, and `connect_session_create` starts a
session. The webhook, the return origin and removing a number stay in the console for agents too.

## 1. Ask for platform permission

Connect sessions are enabled per account by Eccos: ask support ([support@eccos.chat](mailto:support@eccos.chat))
to enable your account as a platform. The [notices](/webhooks#notices) do not need it, but a platform always
gets them. Until then, `POST /v1/connect-sessions` answers `403` `{"ok":false,"error":"platform_not_enabled"}`.

## 2. Set your webhook and return origin once, in the console

Under **Webhooks**, set the **Forwarding URL** and **Signing secret**. The target belongs to the
workspace: every WABA forwards to it, including those your customers connect later, so you set it
once, before your first customer. The exception is a WABA with
[a target of its own](/webhooks#setup), which replaces the workspace's URL and secret. Verify the
signature on every request ([Webhooks](/webhooks#verifying-the-signature)).

Once your account is a platform, the same screen shows **Return origin**: the one `https` origin
your customers come back to, such as `https://app.example.com`, with no path. Until you set it,
`POST /v1/connect-sessions` answers `400` `{"ok":false,"error":"return_origin_not_set"}`; the
notices arrive either way.

## 3. Connect each customer

When a customer clicks to connect WhatsApp on your site, create a session with your id for them and
send their browser to `url` at once:

```
POST /v1/connect-sessions     {"reference": "customer-42", "returnUrl": "https://app.example.com/whatsapp/done"}
```

```json
{ "ok": true, "url": "https://api.eccos.chat/connect?state=6d1f...", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f",
  "expiresAt": 1767232800000 }
```

Keep `sessionId` against the customer. Do not store or log `url`: it works once, for 2 hours, and
whoever holds it can connect a number to your account.

When the signup ends, the browser lands on
`https://app.example.com/whatsapp/done?session=cs_8f2c...`, with `connectError=<code>` added when
no number was connected ([codes](/connect-sessions#coming-back)). Use the query only to choose what
to show. The proof is the [`waba_connected`](#waba_connected) notice, or a WABA in
`GET /v1/wabas?reference=customer-42` whose `sessionId` is the one you kept:

```json
{ "ok": true,
  "wabas": [ { "wabaId": "102290129340398", "reference": "customer-42", "status": "active",
               "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f",
               "phones": [ { "phoneNumberId": "106540352242922", "displayPhoneNumber": "+34 600 00 00 00" } ] } ] }
```

A WABA that is `pending` with `reason` `awaiting_phone_number` was connected without a business
phone number. Tell the customer to add one in WhatsApp Manager: Eccos keeps checking, takes the
number when it appears, and sends `waba_connected` then. For any other `status` and `reason`, see
[the table](/wabas#listing-wabas); a `failed` WABA needs a new session, except after
`coexistence_expired` or `coexistence_unconfirmed`: write to support
([support@eccos.chat](mailto:support@eccos.chat)) before the customer connects again.

A WABA connected some other way, such as from the console, has no reference: tag it with
[`PATCH /v1/wabas/{wabaId}`](/wabas#tagging-a-waba-with-your-reference). A reference is set once
and never changed.

## 4. Route every batch

Every request to your webhook is one batch for one WABA:

```json
{ "wabaId": "102290129340398", "events": [ { "type": "reply", "from": "34600000000", "messageId": "wamid.HBgM...",
  "text": "Yes, count me in", "at": 1767225600000, "phoneNumberId": "106540352242922" } ] }
```

Look up the customer by `wabaId` (kept from `GET /v1/wabas`, or from the `waba_connected` notice)
and hand the events to them. Answer `2xx` within 5 seconds, and do the work afterwards: a slow
answer holds up the batches queued behind it. Deduplicate per event
([rules](/webhooks#the-request)), since Meta repeats events and Eccos retries batches.

## 5. React to the notices

On a platform account, your webhook always receives five notices from Eccos too, each in a batch of
its own, never mixed with WhatsApp events: route each batch by the `type` of its event. They are not stored: the
[events read](/data-endpoints#events) does not return them. Deduplicate by `(wabaId, type, at)` for
the WABA notices and by `(wabaId, templateId, language, status, at)` for `template_status`. Batches
can arrive out of order. For `waba_connected` and `waba_disconnected`, keep the `at` of the last
one you applied per WABA and ignore an older one; do the same, apart, for `waba_suspended` and
`waba_unsuspended`, since a WABA can be connected and suspended at once. When unsure,
`GET /v1/wabas` is the state of both. Track
`template_status` per `(wabaId, templateId, language)`; when unsure,
`GET /v1/wabas/{wabaId}/templates` is the state.

### `waba_connected`

```json
{ "type": "waba_connected", "at": 1767225600000, "reference": "customer-42", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f",
  "phones": [ { "phoneNumberId": "106540352242922", "displayPhoneNumber": "+34 600 00 00 00" } ] }
```

The WABA can send and receive. It arrives after a connect session, a connection from the console,
a reconnection, when Meta lifts a ban, or when the customer adds another number to the WABA in
WhatsApp Manager (Eccos adopts it on its first message if the plan allows), so treat it as an
upsert: link `wabaId` to the customer
named by `reference`, store `phones`, mark them live. `reference` is `null` for a WABA with none;
tag it. `referenceConflict` means the session asked for a reference the WABA did not take, because
it already had another: the number is already linked to that other customer, so check before you
move it. `sessionId` is present only when a connect session made the connection. One exception to
"can send": a WABA that Eccos suspended is still suspended after it connects again, with no new
`waba_suspended`; `suspended` in `GET /v1/wabas` says so.

### `waba_disconnected`

```json
{ "type": "waba_disconnected", "at": 1767225600000, "reason": "partner_removed" }
```

Meta removed Eccos's access: Eccos refuses sends for that WABA (`404`), though any events Meta
still delivers for its numbers keep arriving. Stop sending from it, show
the customer that WhatsApp is disconnected, and offer to reconnect with a new connect session
(same `reference`). `reason` is Meta's cause ([codes](/connect-sessions#waba_disconnected));
`account_disabled` means Meta disabled the customer's account: reconnecting will not help, and when
Meta lifts the ban Eccos reactivates the WABA by itself and sends `waba_connected`. Do not ask the
customer to reconnect meanwhile. `coexistence_lapsed` means every registered number dropped off the
Cloud API (likely because the WhatsApp Business app went unopened): ask the customer to open the
WhatsApp Business app first, or offer to reconnect. Eccos re-checks for 7 days and reactivates the
WABA automatically (sending `waba_connected`) once a number reports `CONNECTED`/`CLOUD_API` again.

### `waba_suspended` and `waba_unsuspended`

```json
{ "type": "waba_suspended", "at": 1767225600000 }
```

Eccos suspended this one customer's WABA for a policy reason. Its sends answer `403 waba_suspended`,
running broadcasts and pending scheduled sends wait (a scheduled send still expires at its
`expiresAt`), and its incoming messages keep reaching you. Your other customers are not affected.
Stop sending for that customer and contact support
([support@eccos.chat](mailto:support@eccos.chat)): connecting again does not lift it.
`waba_unsuspended`, with the same fields, says it can send again and that what waited goes on.

### `template_status`

```json
{ "type": "template_status", "at": 1751247548000, "templateId": "1689556908129835",
  "name": "abandoned_cart", "language": "en", "status": "REJECTED", "reason": "INVALID_FORMAT" }
```

Meta approved, rejected, paused, disabled or flagged one of the customer's templates
([details](/webhooks#template-status-notices)). Update the template's state in your product. On
`REJECTED`, show the customer `reason`; on `PAUSED` or `DISABLED`, stop using it, since Meta refuses
its sends; on `FLAGGED`, warn them that its quality is low and Meta may pause it. Eccos does not pause anything
for one template.

## 6. Diagnose a customer

When a customer says WhatsApp is not working, read their WABA's health:

```
GET  /v1/wabas/102290129340398/health
```

```json
{ "ok": true, "wabaId": "102290129340398", "health": "degraded", "reason": "bulk_paused",
  "status": "active", "target": "account",
  "lastForward": { "status": "delivered", "ok": true, "queuedAt": 1765540000000,
                   "finishedAt": 1765540001000, "httpStatus": null, "error": null },
  "held": 0, "sendState": "verified", "blockCode": null,
  "bulkPause": { "reason": "quality_red", "at": 1765540000000 },
  "quality": [ { "phoneNumberId": "106540352242922", "rating": "RED", "limit": "TIER_250",
                 "updatedAt": 1765540000000 } ] }
```

It makes no call to Meta, so you can poll it within the rate limit. What each `reason` means for
you, and what to tell the customer:

| `reason` | Whose move | What to do |
|---|---|---|
| `not_connected` | Customer | The WABA is `failed` or `disconnected`. Check `reason` in `GET /v1/wabas` first: for `account_disabled` or `account_deleted` a reconnect will not help; for `coexistence_lapsed` ask them to open the WhatsApp Business app first (Eccos re-checks for 7 days) or reconnect; for `coexistence_expired` or `coexistence_unconfirmed` write to support ([support@eccos.chat](mailto:support@eccos.chat)) before they connect again; otherwise ask them to reconnect through a new connect session |
| `setting_up` | Wait | Still being set up. If `GET /v1/wabas` shows `awaiting_phone_number`, they must add a number in WhatsApp Manager |
| `circuit_open`, `batch_failed`, `forwarding_delayed` | You | Your webhook is failing or slow. Fix it, then retry failed batches from the console's **Forwarding queue** or catch up with the [events read](/data-endpoints#events). Nothing to tell the customer beyond a delay |
| `sends_failing` | Check | Several sends failed in the last hour for a transport or Meta-side reason. Check the `502` answers to your send calls and the console's **Messages** log before you tell the customer anything |
| `bulk_paused` | Customer | Meta rated a number `RED`, or refused a send with error `368`. New broadcasts and scheduled sends answer `409 bulk_paused`; running broadcasts and pending scheduled sends wait (a scheduled send still expires at its `expiresAt`), while messages to one person still go out. Tell them their recipients are blocking or reporting them and to send less, and only to people who opted in. `quality_red` lifts at the next daily read with no `RED` number; `meta_368` only when Eccos support clears it and a send to one person is delivered again ([details](/bulk-sending#paused-for-reputation)) |
| `account_suspended` | Eccos | Eccos suspended your whole account for a policy reason: sends and connect sessions answer `403 account_suspended`, events are kept but not pushed, and no number can be connected. Contact support ([support@eccos.chat](mailto:support@eccos.chat)). Once lifted, replay held events from the console or catch up with the [events read](/data-endpoints#events) |
| `waba_suspended` | Eccos | Eccos suspended this WABA alone for a policy reason: its sends answer `403 waba_suspended`, while its incoming messages and your other customers go on. Reconnecting does not lift it. Contact support ([support@eccos.chat](mailto:support@eccos.chat)) |
| `forwarding_held` | You | Your Eccos account is paused or closed for billing: events are kept, not pushed, and sends answer `402`. Resume the subscription, then replay held events from the console or catch up with the [events read](/data-endpoints#events) |
| `no_target` | You | No webhook is set. Set it in the console |

Also look at `sendState`: `blocked` with a `blockCode` such as `131042` (payment) or `131031`
(account locked) is a problem the customer fixes in Meta's WhatsApp Manager
([send state](/sending-messages)). `quality` is `null` until Eccos's first daily read from Meta (at least a day after connecting),
then shows each number's rating and messaging limit tier as last read. Eccos sends no notice when
quality drops, so read `/health` on a schedule: a `YELLOW` rating is the moment to warn the
customer, before a pause, though a burst of complaints can still reach `RED` or error `368` between
reads.

## What stays in the console

Four operations have no API, by design:

- **Changing or removing the webhook.** It receives every customer's messages. It is set in the
  console only, so a leaked API key cannot redirect them; a user with two-factor authentication
  confirms the change with their code.
- **Changing or removing the return origin.** It decides where your customers land after
  connecting. It is console-only too, so a leaked API key cannot send them elsewhere, and a user with
  two-factor confirms it with their code.
- **Removing a customer's number.** **Remove number** on the Numbers page removes the whole WABA:
  Eccos stops sending and receiving for it, including scheduled sends and broadcasts, and keeps
  its conversations for [30 days](/data-endpoints#how-long-eccos-keeps-data) in case this workspace connects the same WABA again. If another
  workspace connects it first, everything stored for it is deleted then. The workspace's history
  window still applies during those days (a [relay-only](/relay-only) workspace deletes everything at once). It needs an owner or
  admin (and their two-factor code if they set one up), and sends no notice to your webhook. The number stays in the
  customer's WhatsApp Business Account in Meta.
- **Turning [relay-only storage](/relay-only) on or off.** Turning it on deletes stored conversations for
  good, so only an owner can do it, in **Settings** (with their two-factor code if they set one up).

When a customer leaves your platform, stop sending for them right away, then remove their number in
the console.

## WhatsApp Business policy

Your customers send through your Eccos account, so you are responsible for how they use it. Make
them accept Meta's [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy) and
the [WhatsApp Business Terms of Service](https://www.whatsapp.com/legal/business-terms), collect
opt-in before they message anyone, and act on `bulk_paused` and low quality ratings. A policy
breach by one customer can get your whole account suspended, and with it every other customer's
sending.
