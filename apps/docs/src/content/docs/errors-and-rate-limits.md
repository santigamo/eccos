---
title: Errors and rate limits
description: "Error statuses and bodies returned by the Eccos Cloud API, the 60 messages per minute per WABA send limit and the export cooldown."
---

## Errors

Every error body has `"ok": false` and an `error` field.

| Status | When | `error` |
|---|---|---|
| 400 | Body is not valid JSON | `"invalid body"` |
| 400 | Bad recipient | `"invalid to: expected a phone number (5-15 digits) or a BSUID"` |
| 400 | [Read receipt](/sending-messages#read-receipts-and-typing) without a message | `"invalid message_id: expected the id of an incoming message"` |
| 400 | Several numbers and none chosen | `"phoneNumberId is required when a WABA has more than one phone"` |
| 400 | URL and body name different numbers | `"phone selector mismatch"` |
| 400 | Malformed `Idempotency-Key` | `"Idempotency-Key must be 1-255 printable ASCII characters"` |
| 400 | [Template](/sending-messages#create-a-template) field the call does not take | `"unsupported field \"<field>\": expected <the fields it takes>"` |
| 400 | [Header sample](/sending-messages#upload-a-header-sample) of another type | `"unsupported Content-Type: expected image/jpeg, image/png, video/mp4, application/pdf"` |
| 401 | Missing, unknown or revoked key | `"unauthorized"` |
| 402 | Workspace whose sending is paused | `"this workspace has no active subscription, so it cannot send messages"`, with `"code": "subscription_required"` |
| 403 | Workspace suspended by Eccos | `"this account is suspended, so it cannot send messages"`, with `"code": "account_suspended"` |
| 403 | WABA suspended by Eccos | `"this WABA is suspended, so it cannot send messages"`, with `"code": "waba_suspended"` |
| 404 | WABA unknown, malformed, not yours, or not active | `"WABA is not configured"` |
| 404 | Number not in this WABA | `"phone number is not registered to this WABA"` |
| 404 | Template not in this WABA | `"template not found"` |
| 409 | Idempotency key in progress or unknown outcome | see [Idempotency](/idempotency) |
| 413 | Template body or header sample too large | `"request body is too large"` |
| 422 | Idempotency key reused with a different body | `"idempotency_key_reused"` |
| 429 | Rate limit | `"rate limited"` |
| 429 | Export repeated within its cooldown | `"export rate limited"`, see [Export cooldown](#export-cooldown) |
| 502 | Meta did not accept the message | Meta's whole JSON error body under `error`, see below |

A synchronous rejection from Meta (for example an unknown template or a bad parameter) looks like
this; `error` is Meta's body unchanged, hence the doubled `error`
([error codes](https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes)):

```json
{ "ok": false,
  "error": { "error": { "message": "(#132001) Template name does not exist in the translation",
                        "type": "OAuthException", "code": 132001, "fbtrace_id": "A1b2..." } } }
```

When the outcome is unknown the body also has `"outcome": "unknown"`, and `error` may be Meta's
JSON, a string (network error or timeout), or `null` (a non-JSON 5xx). Unknown also covers a
Meta 2xx that carries no message id. [Template writes](/sending-messages#errors-and-limits) answer the
same way, except that a Meta 2xx is unknown only when its body is not JSON.

A `402` answers every send of a workspace whose sending is paused because its subscription ended
or it was paused: messages, [broadcasts](/bulk-sending) and [scheduled sends](/scheduled-sends). It
also answers [template writes](/sending-messages#create-a-template). Nothing reaches Meta. A failed
payment that is still being retried never pauses sending. Incoming messages are still received, and
sending works again as soon as the subscription is active. Events that Eccos held while it was paused
are not forwarded to your webhook until an owner or admin [replays them](/webhooks#a-paused-workspace).

A `403` with `account_suspended` answers every send of a workspace Eccos suspended for a policy
reason, whatever its subscription: messages, broadcasts, scheduled sends and template writes. Nothing
reaches Meta, events are kept but not pushed to your webhook, and no number can be connected. Contact
support ([support@eccos.chat](mailto:support@eccos.chat)).

A `403` with `waba_suspended` answers every send of one WABA that Eccos suspended for a policy reason:
messages, read receipts, broadcasts, scheduled sends and template writes. Nothing reaches Meta. The
WABA still receives, its events still reach your webhook, and your other WABAs keep sending. Removing
it or connecting it again does not lift the suspension. Contact support
([support@eccos.chat](mailto:support@eccos.chat)).

Eccos does not validate the message itself (template name, parameters, media). Meta does, and
its verdict comes back as a `502`.

## Rate limit

Sending is limited to **60 messages per minute per WABA** by default; higher limits are available
on request. The limit is shared by every number and API key of the WABA and by sends from the
console (the conversation composer and "Send test"). It counts every send that passes
validation, including idempotent replays and sends Meta rejects; requests rejected with
`400` or `404` do not count. It is enforced at Cloudflare's edge, per location, so
it is approximate rather than an exact global counter. Over the limit you get `429`
`{"ok":false,"error":"rate limited"}`. No `Retry-After` header is sent: back off and retry.

[Read receipts and typing indicators](/sending-messages#read-receipts-and-typing) have a limit of the
same size, counted apart, so they never use up the messages you can send.

Some reads have their own limit: **120 requests per minute per account and WABA**, shared by the
[events read](/data-endpoints#events), a WABA's [health](/wabas#health-of-a-waba) and, in a
[relay-only](/relay-only) workspace only, [media downloads](/data-endpoints#relay-only-accounts).
It is approximate too, and over it you get the same `429` body.

[Template writes](/sending-messages#create-a-template) (create, edit, delete and sample upload) share
another limit, of the same size as the one for messages and counted apart from it. An edit or delete of a
template that is not in the WABA counts, and so does a sample refused for its size; a request refused
with any other `400`, `404` or `413` does not.

## Export cooldown

A WABA can call the [data export](/data-endpoints#data-endpoints) once every **15 minutes**. A call
inside that window gets `429` with a `Retry-After` header giving the seconds left, and the same
number in the body: `{"ok":false,"error":"export rate limited","retryAfter":<seconds>}`. The
cooldown starts when an export is accepted, and refused calls do not extend it.
