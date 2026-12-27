---
title: Event reference
description: "Reference for every webhook event Eccos forwards: statuses, reply, message, echo, message_echo, scheduled_failed and history_message, with example payloads."
---

Each element of `events` has a `type`. Common fields: `at` (ms since epoch) and, when known,
`phoneNumberId` (the number the event belongs to). Absent values are omitted, never `null`. New event types can be added; ignore the ones you do not handle. While your workspace has [notices](/webhooks#notices) on, as new
ones do and platforms always do, Eccos's [`waba_connected`, `waba_disconnected`, `waba_suspended` and
`waba_unsuspended` notices](/connect-sessions#notices) and
[`template_status` notices](/webhooks#template-status-notices) arrive on the same webhook: filter by
`type`.

## Statuses of messages you sent

`type` is `sent`, `delivered`, `read` or `failed`. `transportMessageId` is the `id` returned by
the send call. Status events do not name the recipient, so match on that id. Meta's `played`
status (voice messages) arrives as `read`.

With coexistence you also get statuses for messages sent from the WhatsApp Business app: their
`transportMessageId` is the `messageId` of the matching [`echo`](#echo-and-message_echo-messages-sent-from-the-whatsapp-business-app)
event, not an id the send call returned. Ignore ids you don't know if you only track API sends.

```json
{ "type": "delivered", "transportMessageId": "wamid.HBgL...", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

```json
{ "type": "failed", "transportMessageId": "wamid.HBgL...", "at": 1767225600000,
  "errorCode": "131026", "errorMessage": "Message undeliverable", "phoneNumberId": "1098765432" }
```

`errorCode` and `errorMessage` come from Meta's first error; `errorMessage` prefers
`error_data.details` over `message` ([error codes](https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes)).

`broadcastId` names the [broadcast](/bulk-sending) that sent the message, and `scheduleKey` the
[scheduled send](/scheduled-sends) that sent it, the same way. Both are absent for other
sends, and once the message has left the [retention window](/data-endpoints#how-long-eccos-keeps-data).

## `reply`: incoming text, button taps and list choices

Plain text messages, template quick-reply taps, and interactive button or list replies all arrive
as `reply`. `text` is the message text, or the button or list-row title. `payload` is present
only for button and list replies: the quick-reply `payload` you set on the template, or the `id`
of the interactive button or list row.

```json
{ "type": "reply", "from": "34600000000", "messageId": "wamid.HBgM...", "text": "Yes, count me in",
  "payload": "optin_yes", "replyTo": "wamid.HBgL...", "profileName": "Ana", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

`from` is the customer's phone number, or their BSUID when Meta withholds the number; `fromUserId`
carries the BSUID whenever Meta sends one. Treat `from` as text, not as a number, and
[answer a BSUID](/sending-messages#customers-without-a-visible-phone-number) like a phone number.
`profileName` is the WhatsApp profile name, if any.

`replyTo` is the id of the message the customer replied to: the template or interactive
message whose button they tapped, the message they quoted, or the product message they asked about. It is absent otherwise. When `replyTo` is a message a
[broadcast](/bulk-sending) sent, `broadcastId` or `scheduleKey` names that broadcast or scheduled send.

`referral` is present when the customer wrote from a click-to-WhatsApp ad: Meta's `referral`
object, camel-cased, with only the fields Meta sent.

| Field | Meaning |
|---|---|
| `sourceType` | `ad` (older payloads: `post`) |
| `sourceId` | The ad's id |
| `sourceUrl` | The ad's URL |
| `headline`, `body` | The ad's headline and primary text |
| `mediaType` | `image` or `video` |
| `imageUrl` | Image ads only |
| `videoUrl`, `thumbnailUrl` | Video ads only |
| `ctwaClid` | The ad click id the Conversions API needs to attribute the conversation to the ad. Absent for ads shown in WhatsApp Status |
| `welcomeMessage.text` | The ad's greeting, shown to the customer before they wrote |

`imageUrl`, `videoUrl` and `thumbnailUrl` are Meta CDN links that expire. Eccos never fetches
them, so copy the media soon if you need it.

```json
{ "type": "reply", "from": "34600000000", "messageId": "wamid.HBgM...", "text": "Hi, I'd like to know more",
  "referral": { "sourceType": "ad", "sourceId": "120200000000000001", "sourceUrl": "https://fb.me/abc",
    "headline": "Spring sale", "ctwaClid": "ARAkLkA8rmlFeiCk...", "welcomeMessage": { "text": "Hi! How can we help?" } },
  "profileName": "Ana", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

## `message`: any other incoming content

Everything that is not text or a button/list reply. `messageType` is Meta's message type; the
extra fields depend on it. Unknown future types are forwarded with `messageType` only.

| `messageType` | Extra fields |
|---|---|
| `image`, `video`, `audio`, `document`, `sticker` | `media: { id, mimeType?, sha256?, caption?, filename? }` |
| `location` | `location: { latitude, longitude, name?, address?, url? }` |
| `contacts` | `contacts`: Meta's contacts array, unchanged |
| `reaction` | `reaction: { messageId, emoji? }` (`emoji` is absent when the reaction is removed) |
| `interactive` (not a button/list reply, for example a Flow response) | `interactive: { type, body?, responseJson? }` |
| `order`, `system` | `order` / `system`: Meta's object unchanged; `system` also sets `text` |
| `edit` | the edited content's fields, plus `originalMessageId` |
| `revoke` | `originalMessageId` |
| `unsupported` and others | `errorCode?`, `errorMessage?` when Meta sends them |

```json
{ "type": "message", "from": "34600000000", "messageId": "wamid.HBgM...", "messageType": "image",
  "media": { "id": "1234567890", "mimeType": "image/jpeg", "sha256": "ab12...", "caption": "My receipt" },
  "profileName": "Ana", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

`media.id` is a Meta media id. Eccos does not put the file in the event: download it with
[`GET /v1/wabas/{wabaId}/media/{mediaId}`](/data-endpoints#media-files). Media in echoes works
the same way.

`message` carries `replyTo` too when the customer quoted a message (for example an image
sent as a reply) or answered a Flow, and `broadcastId`, `scheduleKey` and `referral` the same way as on `reply`.

## `echo` and `message_echo`: messages sent from the WhatsApp Business app

For numbers connected with coexistence, messages you send from the phone app are forwarded too.
They mirror `reply` and `message` but name the recipient with `to` (and `toUserId` for a BSUID)
instead of `from`. Text is `echo`; anything else is `message_echo`, with the same content fields
as `message`. A button tapped in the app (a quick-reply button on a template, or an interactive
button or list row) is also a `message_echo`, with `payload`: the quick-reply `payload`, or the
reply `id` for an interactive message. A quick-reply tap has `messageType` `button` and the button
title in `text`; an interactive one has `messageType` `interactive` and the title in
`interactive.body`. Buttons your customers tap arrive as [`reply`](#reply-incoming-text-button-taps-and-list-choices) instead.

```json
{ "type": "echo", "to": "34600000000", "messageId": "wamid.HBgM...", "text": "Thanks!", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

## `scheduled_failed`: a scheduled send that will not go out

Eccos emits this event, not Meta, when a [scheduled send](/scheduled-sends) ends without being
sent. `reason` is `rejected` (Meta refused it), `expired` (not sent before `expiresAt`) or
`unknown` (Meta may have sent it; Eccos never retries it).

```json
{ "type": "scheduled_failed", "scheduleKey": "appt-8812", "to": "34600000001", "reason": "rejected",
  "errorCode": "131026", "errorMessage": "Message undeliverable", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

`at` is Eccos's time in milliseconds, not Meta's whole seconds. Deduplicate by
`(scheduleKey, at)`. `errorCode` and `errorMessage` appear only when Meta answered.

## `history_message`: chats from before the number was connected

When a WhatsApp Business app number is connected with coexistence, Meta sends its past one-to-one
chats once: up to 180 days, if the business chose to share them. Eccos forwards them as
`history_message`, in [batches of their own](/webhooks#imported-chat-history).

**Reply to none of them.** They are old messages, and a type of their own so that a bot that
answers `reply` and `message` ignores them.

```json
{ "type": "history_message", "direction": "in", "from": "34600000000", "messageId": "wamid.HBgM...", "messageType": "image",
  "media": { "id": "1234567890", "mimeType": "image/jpeg", "sha256": "ab12...", "caption": "My receipt" },
  "contactName": "Ana", "at": 1767225600000, "phoneNumberId": "1098765432" }
```

```json
{ "type": "history_message", "direction": "echo", "to": "34600000000", "messageId": "wamid.HBgN...", "messageType": "text",
  "text": "Got it, thanks!", "status": "read", "contactName": "Ana", "at": 1767225660000, "phoneNumberId": "1098765432" }
```

| Field | Meaning |
|---|---|
| `direction` | `in`: the customer sent it, and `from` names them. `echo`: the business sent it from its app, and `to` names the customer. Either can be a BSUID |
| `messageId` | The message's id. The same message can come twice: upsert by `(wabaId, messageId)`, with the `wabaId` of the batch |
| `messageType` | `text`, any [`message` type](#message-any-other-incoming-content), or `media_placeholder`: a file whose details Meta sends later. When they arrive the message comes again with its real type and `media` |
| `at` | When the message was sent, not when it was imported |
| `text` | The message's text. A file's caption is in `media.caption` |
| `status` | `echo` only: `sent`, `delivered`, `read` or `failed`, as it was when Eccos sent the batch |
| `replyTo` | The id of the message it replies to, when Meta says so |
| `contactName` | The contact's name in the business's address book or, without one there, their WhatsApp profile name |

The other content fields are those of [`message`](#message-any-other-incoming-content): `media`,
`location`, `reaction`, `originalMessageId` and the rest. Download a file with
[`GET /v1/wabas/{wabaId}/media/{mediaId}`](/data-endpoints#media-files).

## Opt-out

Eccos does not interpret or act on opt-outs. A customer who writes STOP produces an ordinary
`reply` (or a `reply` with your quick-reply button's `payload`, if you offer an opt-out button).
Recording the opt-out and not messaging that customer again is your responsibility.
