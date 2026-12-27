---
title: Sending messages
description: "Send text, template and media WhatsApp messages with POST /v1/wabas/{wabaId}/messages, and create, edit, delete and list templates."
---

```
POST /v1/wabas/{wabaId}/messages
POST /v1/wabas/{wabaId}/phones/{phoneNumberId}/messages
```

The body is a Meta Cloud API message object, passed through unchanged except that Eccos adds
`"messaging_product": "whatsapp"`. Send `Content-Type: application/json`.

- **Recipient**: `to` is a phone number (5 to 15 digits; a leading `+` and, inside the number, spaces,
  dots, dashes and parentheses are accepted; a leading `(` is rejected) or a business-scoped user id (BSUID, like `US.13491208655302741918`).
  A BSUID can also be given as `recipient` when `to` is absent. Eccos sends BSUIDs to Meta in the
  `recipient` field. See [customers without a visible phone number](#customers-without-a-visible-phone-number).
- **Which number sends**: if the WABA has exactly one number, nothing else is needed. With several
  numbers you must choose one, either in the URL (second form) or with `"phone_number_id"` in the
  body (Eccos removes this field before calling Meta). If both are given they must match. A
  number that is not registered to the WABA returns 404.

Success:

```json
{ "ok": true, "messages": [{ "id": "wamid.HBgL..." }], "sendState": "verified" }
```

Keep the `id`: it is the `transportMessageId` of the status events you will receive.

`sendState` says whether Meta lets this number send, as Eccos last saw it. Every send that reaches Meta
also answers it in the `X-Eccos-Send-State` header, refusals included:

- `unverified`: no message from this number has been delivered yet. Single sends go out as usual;
  [broadcasts](/bulk-sending) and [scheduled sends](/scheduled-sends) wait for this to change.
- `verified`: Meta delivered or read at least one message sent from this number through Eccos.
- `blocked`: Meta refused a send from this number with an account or billing error (`10`,
  `2593184`, `131042`, `131031` or `368`). Single sends still go to Meta, and the first one
  delivered makes the number `verified` again.

A send Meta refuses with one of those codes answers with `X-Eccos-Send-State: blocked` at once.
A refusal about the recipient, the 24-hour window, the template or the rate (`131047`, `131026`,
`131049`, `132000`, `130429`, ...) does not change it.

Start with an approved template. Free-form text only reaches contacts who wrote to you in the
last 24 hours; otherwise Meta accepts the request and then fails it with error `131047`. Use
any template from [`GET /templates`](#templates) (new WABAs usually have Meta's `hello_world`):

```bash
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/messages \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" \
  -d '{"to":"34600000000","type":"template","template":{"name":"hello_world","language":{"code":"en_US"}}}'
```

Text, inside the 24-hour window:

```bash
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/messages \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" \
  -d '{"to":"34600000000","type":"text","text":{"body":"Hello"}}'
```

Approved template with an image header, body parameters and buttons (Meta's
[template message format](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates)):

```json
{
  "to": "34600000000",
  "type": "template",
  "template": {
    "name": "spring_campaign",
    "language": { "code": "es" },
    "components": [
      { "type": "header",
        "parameters": [{ "type": "image", "image": { "link": "https://example.org/banner.jpg" } }] },
      { "type": "body",
        "parameters": [
          { "type": "text", "text": "Ana" },
          { "type": "text", "text": "12 May" }
        ] },
      { "type": "button", "sub_type": "quick_reply", "index": "0",
        "parameters": [{ "type": "payload", "payload": "optin_yes" }] },
      { "type": "button", "sub_type": "url", "index": "1",
        "parameters": [{ "type": "text", "text": "ana-123" }] }
    ]
  }
}
```

Body parameters are positional (`{{1}}`, `{{2}}`) unless the template uses named parameters; for
those, add `"parameter_name"` to each parameter. A quick-reply `payload` comes back in the
incoming [`reply` event](/event-reference) when the customer taps the button, with `replyTo`
set to the template's message id.

**Media.** Eccos has no endpoint to upload media to send (a [header sample](#upload-a-header-sample) is only
for Meta's review), and if you connected through Embedded Signup, Eccos holds the Meta credentials, so
you cannot upload to Meta yourself. Send media by a public HTTPS `link` (as in the header above, or
`{"type":"image","image":{"link":"https://..."}}`); Meta must be able to fetch it without
authentication. Incoming media arrives as a Meta media id; download the file with
[`GET /v1/wabas/{wabaId}/media/{mediaId}`](/data-endpoints#media-files).

## Read receipts and typing

To mark an incoming message as read, post Meta's read body to the same endpoint, with the
`messageId` of its [event](/event-reference). Add `typing_indicator` to show "typing..." too, until
you reply or 25 seconds pass; use it only when you are going to reply:

```bash
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/messages \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"status":"read","message_id":"wamid.HBgM...","typing_indicator":{"type":"text"}}'
```

The answer is `{"ok":true,"success":true}`. It has no recipient and is not a message: Eccos stores
nothing, returns no `X-Eccos-Send-State` and ignores `Idempotency-Key`. These calls have their own
[rate limit](/errors-and-rate-limits#rate-limit).

## Audio and voice notes

WhatsApp shows audio in two ways, and the file and `"voice": true` decide which:

- **Audio file**: an MP3, M4A, AAC or AMR file arrives as an attachment the person taps to play.
- **Voice note**: the bubble with the microphone and the waveform, like one recorded in
  WhatsApp. It needs an Ogg file encoded with the OPUS codec, mono, and `"voice": true`:

```json
{
  "to": "34600000000",
  "type": "audio",
  "audio": { "link": "https://example.com/audio/welcome-es.ogg", "voice": true }
}
```

- An MP3 renamed to `.ogg` is not an Ogg OPUS file: convert it, for example with
  `ffmpeg -i welcome.mp3 -vn -c:a libopus -ac 1 welcome.ogg` (`-vn` drops embedded cover art).
- Serve the file with a `Content-Type` that matches its format (`audio/ogg` here). Meta names a
  type that does not match the file and an Ogg file not encoded with OPUS as the most common
  audio errors. Meta accepts audio up to 16 MB.
- Without `"voice": true` the same Ogg OPUS file is a basic audio message: WhatsApp shows a
  microphone instead of the music icon, but it lacks the voice note's automatic download,
  profile picture and `played` status.
- Eccos passes `voice` to Meta unchanged. A file Meta cannot fetch or play is accepted at
  send time and arrives later as a [`failed` status](/event-reference) with Meta's error code.
- When the person plays a voice note, Meta's `played` status reaches you as `read`.

See Meta's [audio messages reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/audio-messages).

## Customers without a visible phone number

A customer who uses a WhatsApp username can write to you without showing their phone number. Meta
then sends a business-scoped user id (BSUID, like `US.13491208655302741918`), and Eccos puts it in
the event's `from`. To answer, send that value back unchanged as `to`.

If your bot already works with phone numbers, check that it:

- Accepts a `from` that is not a phone number: do not strip its letters or validate it as digits.
- Keeps `fromUserId` with the customer. Meta includes the phone number when that number and yours
  have exchanged messages in the last 30 days, or when the customer is in your Meta contact book, so
  the same person can arrive with either value in `from`.
- Copes with a new BSUID: Meta changes it when the customer changes their phone number, but not when
  they change their username.
- Does not reuse a BSUID in another business portfolio: Meta only accepts it from numbers of the
  portfolio that received it.

Meta refuses one-tap, zero-tap and copy-code authentication templates sent to a BSUID, with error
`131062`. Those need the phone number.

**Ask for the phone number** only when you need it, for example to arrange a visit. Inside the
24-hour window you can ask in the chat, or send Meta's contact request, which shows a button that
shares the customer's number:

```json
{
  "to": "US.13491208655302741918",
  "type": "interactive",
  "interactive": {
    "type": "request_contact_info",
    "body": { "text": "Share your phone number so we can arrange your visit." },
    "action": { "name": "request_contact_info" }
  }
}
```

Outside the window, use an approved utility or marketing template with a `REQUEST_CONTACT_INFO`
button instead.

If the customer taps the button, you receive a [`message` event](/event-reference#message-any-other-incoming-content)
with `messageType` `contacts`. The number is in `contacts[0].phones[0].phone`, and
`contacts[0].origin` is `contact_request`. An `origin` of `other` means the customer shared a contact
on their own, which may be somebody else's. Meta's
[BSUID guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids)
has the full rules.

## Templates

```
GET /v1/wabas/{wabaId}/templates?limit=100
```

Returns Meta's `message_templates` response for the WABA unchanged (`{ "data": [...], "paging": ... }`).
Each template has `id`, `name`, `language`, `status` (only `APPROVED` ones can be sent), `category` and
`components`. `limit` is clamped to 1 to 1000 (default 100). The endpoint does not follow Meta's
paging cursor, so you get at most `limit` templates. If Meta fails, the answer is
`502 {"ok":false,"error":...}`.

### Create a template

```
POST /v1/wabas/{wabaId}/templates
```

The body is Meta's own
[template object](https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates),
so quick replies, Flow buttons and carousels work. Eccos accepts these top-level fields, answers `400`
naming any other, and leaves their content to Meta: `name`, `language`, `category`, `components`,
`parameter_format`, `allow_category_change` and `message_send_ttl_seconds`.

```sh
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/templates \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "visit_reminder",
    "language": "en_US",
    "category": "UTILITY",
    "components": [
      { "type": "BODY", "text": "Hi {{1}}, your visit is on {{2}}.",
        "example": { "body_text": [["Ana", "12 May"]] } },
      { "type": "BUTTONS", "buttons": [
        { "type": "QUICK_REPLY", "text": "Confirm" },
        { "type": "QUICK_REPLY", "text": "Change it" }
      ] }
    ]
  }'
```

The answer is Meta's, unchanged: `id`, `status` and the `category` Meta assigned. Meta reviews the
template before you can send it; a [`template_status` notice](/webhooks#template-status-notices) tells
your webhook the result.

### Edit a template

```
POST /v1/wabas/{wabaId}/templates/{templateId}
```

`templateId` is the `id` from the list. Send `category`, `components`, `parameter_format` or
`message_send_ttl_seconds`; any other field is a `400`, because a template keeps its name and language.
`components` replaces all the components the template had:

```sh
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/templates/$TEMPLATE_ID \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"components":[{"type":"BODY","text":"Your visit is tomorrow."}]}'
```

While Meta is still reviewing the template (`PENDING`), it refuses the edit and you get a `502` with its
error. Wait for the [`template_status` notice](/webhooks#template-status-notices).

### Delete a template

```
DELETE /v1/wabas/{wabaId}/templates/{templateId}
```

Deletes that one translation; the other languages of the same name stay.

```sh
curl -X DELETE https://api.eccos.chat/v1/wabas/$WABA_ID/templates/$TEMPLATE_ID \
  -H "Authorization: Bearer $ECCOS_API_KEY"
```

An id that is not one of this WABA's templates answers `404` to an edit or a delete, and nothing changes.

### Upload a header sample

```
POST /v1/wabas/{wabaId}/template-samples
```

A template with an image, video or document header needs a sample file for Meta's reviewers. Send the
file itself as the body, with its `Content-Type`: `image/jpeg` or `image/png` up to 5 MB, `video/mp4` up
to 16 MB, or `application/pdf` up to 16 MB. Eccos does not download it from a URL.

```sh
curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/template-samples \
  -H "Authorization: Bearer $ECCOS_API_KEY" \
  -H "Content-Type: image/png" \
  --data-binary @banner.png
```

The answer is `{"ok":true,"handle":"4::aW..."}`. Put the handle in the header when you create or edit
the template: `{"type":"HEADER","format":"IMAGE","example":{"header_handle":["4::aW..."]}}`.

### Errors and limits

These four calls follow the same rules as a send: the WABA must be active, and a paused or suspended
workspace gets the same [`402` or `403`](/errors-and-rate-limits#errors). They have their own
[rate limit](/errors-and-rate-limits#rate-limit). A JSON body can be up to 256 KB; a larger one, or a
file over its limit, is a `413`.

If Meta refuses, the answer is `502 {"ok":false,"error":...}` with Meta's error. With
`"outcome":"unknown"` as well, Meta may have applied the change: Eccos does not retry, so list the
templates before you try again. A sample can simply be uploaded again.
