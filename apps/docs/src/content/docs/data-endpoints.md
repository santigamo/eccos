---
title: Health, media and data endpoints
description: "The health check, media file downloads, the stored events read, the WABA data export (streamed, one every 15 minutes) and the per-customer erasure endpoints of the Eccos Cloud API."
---

## Health

`GET /health` needs no authentication and returns `{"ok":true,...}`.

## Media files

```
GET  /v1/wabas/{wabaId}/media/{mediaId}
```

Events with an image, video, audio, document or sticker carry `media.id`, not the file. Eccos
downloads the file from Meta in the background, usually within seconds, and keeps it as long as
the message that references it. This endpoint returns it:

| Status | Meaning |
|---|---|
| 200 | The file. `content-type` and `content-length` describe it, and `x-media-sha256` is its hex SHA-256 |
| 409 | `{"ok":false,"error":"media_not_ready"}`: the download has not finished. Retry after the `retry-after` seconds |
| 404 | `{"ok":false,"error":"media not found"}`: unknown id, erased, past [retention](#how-long-eccos-keeps-data), or Meta no longer had it |

### Relay-only accounts

A relay-only account keeps no messages or media in Eccos. There, the same endpoint streams the file live
from Meta and stores nothing:

```
GET  /v1/wabas/{wabaId}/media/{mediaId}?phone_number_id={phoneNumberId}
```

`phone_number_id` is the number that received the message, the event's `phoneNumberId`. It is optional
when the WABA has one number and required when it has several. Meta returns the file only if it belongs to
that number.

| Status | Meaning |
|---|---|
| 200 | The file, as Meta sends it. `content-type` and `content-length` describe it, and `x-media-sha256` is the hex SHA-256 Meta gives for it, when it gives one |
| 400 | `phone_number_id` is missing and the WABA has several numbers, or it is not one of the WABA's numbers |
| 404 | `{"ok":false,"error":"media not found"}`: Meta does not have it, or no longer does |
| 413 | `{"ok":false,"error":"media_too_large"}`: the file is over 100 MB |
| 429 | `{"ok":false,"error":"rate limited"}`: back off and retry |
| 502 | `{"ok":false,"error":"media_unavailable"}`: Meta rejected the WABA's token, or the download failed |

- Download the file soon: Meta keeps the media ids it sends in webhooks for about 7 days.
- Check the bytes against `x-media-sha256`. Eccos sends the headers before the file has passed through, so it
  cannot check them for you. A download that fails halfway, or takes over two minutes, is cut short of its
  `content-length`: ask again.
- `Range` is not supported: every request returns the whole file.
- [Erasing a customer](#data-endpoints) does not revoke their media ids. While Meta still serves an id, this
  endpoint returns its file, so delete the ids you stored too.

## Events

```
GET  /v1/wabas/{wabaId}/events?after={id}
```

Returns the events Eccos stored for the WABA, oldest first, each one exactly as a
[webhook](/webhooks) batch carries it. Use it to catch up after your webhook was down, or to read
events without a webhook at all. Every parameter is optional:

| Parameter | Meaning |
|---|---|
| `after` | Only events with a greater `id` |
| `since` | Start at the first event received at or after this time (milliseconds since epoch) |
| `type` | Only one event type, such as `reply` or `delivered` (see the [event reference](/event-reference)) |
| `limit` | Events per page: 100 by default, at most 500 (a larger value is capped) |

```json
{ "ok": true,
  "events": [ { "id": 1042, "receivedAt": 1700000000250,
                "event": { "type": "reply", "from": "34600000000", "messageId": "wamid.HBgM...",
                           "text": "Hi", "at": 1700000000000, "phoneNumberId": "106540352242922" } } ],
  "next": null }
```

`id` grows with every stored event, and `receivedAt` is when Eccos stored it. `event` is the same
object the webhook forwards, so one handler serves both.

To poll, keep the `id` of the last event you processed and pass it as `after`. While `next` is a
number, more events are waiting: ask again right away with `after` set to `next`. When `next` is
`null` you have everything for now; wait a minute or so before asking again. Events are kept for
30 days by default ([retention](#how-long-eccos-keeps-data)), and an `after` older than that starts at the oldest event still held.

The chat history imported with coexistence is not here:
[`history_message`](/webhooks#imported-chat-history) goes to your webhook only, and the
[export](#data-endpoints) has the same messages in `messages`.

A [relay-only](/relay-only) workspace has no events to read: this endpoint answers `409`
`{"ok":false,"error":"relay_only"}`.

Errors: `400` for an invalid parameter, `404` for an unknown WABA, and `429`
`{"ok":false,"error":"rate limited"}` when you poll too often; back off and retry.

## Data endpoints

```
GET  /v1/wabas/{wabaId}/export
POST /v1/wabas/{wabaId}/privacy/erasure     {"phone": "34600000000"}
```

**Export** returns `{ "ok": true, "data": { ... } }` with what Eccos still holds for the
WABA, in one unpaginated response: incoming events (`inbound`), sent messages (`outbound`), delivery
attempts (`deliveries`), conversations (`messages`), `contacts`, webhooks held while the WABA was
not active yet (`held`), phone number and BSUID pairs (`customerIds`) and the connection settings
without secrets (`config`). It leaves out broadcasts, scheduled sends, media files and the raw
import from the WhatsApp Business app. The content of events, sends and forwards is kept for 30 days
by default, and delivery records longer; conversations, contacts and files have no limit unless a
window is set in **Settings** ([how long Eccos keeps data](#how-long-eccos-keeps-data)). A
[relay-only](/relay-only) workspace exports the metadata it keeps and any content still waiting for
your webhook.

The response is streamed while Eccos reads it, so parse it once it has fully arrived; a body that
ends early is a failed export. The collections are read one after another, not as one snapshot: a
message that arrives during the export can be in one collection and missing from another.

The export is for backups and one-off copies, not for polling. A WABA can export once every 15
minutes. A call inside that window gets `429` with a `Retry-After` header (in seconds) and
`{"ok":false,"error":"export rate limited","retryAfter":<seconds>}`. To keep up with new events,
use your [webhook](/webhooks) or read them page by page from [Events](#events). You do not need the
export for the chats imported with coexistence either: up to 180 days of them, subject to what the
business shares and to your workspace's retention, [go to your webhook](/webhooks#imported-chat-history).
Upsert those by `(wabaId, messageId)`, since a message can come twice, and reply to none of them.

**Erasure** deletes or redacts what Eccos stores about one customer, named by phone number or BSUID
in the `phone` field of the JSON body (never in the URL). A phone number is matched on its
digits, so formatting does not matter. In a [relay-only](/relay-only#limits) workspace, use the phone number: a
BSUID finds only what still waits for your webhook. It is safe to repeat:

```json
{ "ok": true, "phone": "34600000000",
  "counts": { "inboundEventsDeleted": 4, "outboundMessagesDeleted": 2, "deliveriesRedacted": 3,
              "deliveriesDeleted": 0, "messagesDeleted": 6, "contactsDeleted": 1 } }
```

Outside [relay-only](/relay-only), Eccos keeps the erased number in a list, so that an import from
the WhatsApp Business app cannot bring it back.

Errors: `400` for a missing or invalid `phone` (at least 5 digits, or a BSUID), `404` for an
unknown WABA, and `503` when the erasure did not finish; repeat the same request.

## How long Eccos keeps data

| What | How long |
|---|---|
| Events, sends, broadcasts and finished scheduled sends, with their content | 30 days. Events still waiting for your webhook, or held by a paused workspace, go with them. A running broadcast or pending scheduled send is kept until it ends |
| Delivery records: each forward to your webhook, its attempts and last error | 90 days. The content they carried goes after 30 |
| Conversations and contacts | No limit, unless a window is set in **Settings**: 30 to 3650 days, and at most 90 in a workspace that handles health data |
| Media files | While a conversation message carries them |
| What Meta delivers for a `pending` or `failed` WABA | Up to 3 days, waiting for the WABA to become `active`, and at most 5,000 events per WABA: a batch from Meta that would go over is dropped whole |
| A removed number | 30 days, so that the same workspace can connect the same WhatsApp Business Account again and find its history; the conversation window still applies meanwhile. If another workspace connects that account first, everything stored for it is deleted then. In relay-only, deleted at once |
| A [relay-only](/relay-only) workspace | No conversations or files. Content goes when your server answers `2xx`, or 72 hours after it arrived. The records without content are kept 30 and 90 days, as above |
