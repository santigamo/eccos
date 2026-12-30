---
title: WABAs, references and health
description: "List the WhatsApp Business Accounts your Eccos account holds, in every state, tag each one with your own reference, and read each one's health."
---

## Listing WABAs

```
GET  /v1/wabas?reference={reference}&phoneNumberId={phoneNumberId}
```

Returns every WABA your account holds, whatever its state, including one still being set up or
one with no number yet. Both parameters are optional: `reference` keeps the WABAs tagged with
that reference, and `phoneNumberId` keeps the WABA that holds that number.

```json
{ "ok": true,
  "wabas": [ { "wabaId": "102290129340398", "reference": "customer-42", "status": "active",
               "phones": [ { "phoneNumberId": "106540352242922", "displayPhoneNumber": "+34 600 00 00 00" } ] },
             { "wabaId": "108340923411209", "reference": "customer-43", "status": "failed",
               "reason": "setup_failed", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f", "phones": [] } ] }
```

| `status` | Meaning |
|---|---|
| `pending` | Being set up; Eccos keeps trying on its own |
| `active` | Connected: sends and receives |
| `failed` | Setup stopped; `reason` says why. Connect the number again, except after `coexistence_expired` or `coexistence_unconfirmed`: write to support first |
| `disconnected` | Meta removed access; `reason` gives Meta's cause. Connect the number again, except for `account_disabled` or `account_deleted`, where that does not help |

`reason` is present only when there is one, as a code:

| `reason` | Status | Meaning |
|---|---|---|
| `awaiting_phone_number` | `pending` | Connected with no business phone number yet; add one in WhatsApp Manager |
| `meta_subscription_failed` | `pending`, `failed` | Meta refused to subscribe Eccos to the WABA's webhooks |
| `coexistence_failed` | `pending`, `failed` | The WhatsApp Business app sync could not be started |
| `coexistence_expired` | `failed` | The 24-hour history sync window closed; write to support ([support@eccos.chat](mailto:support@eccos.chat)) before connecting again |
| `coexistence_unconfirmed` | `failed` | Meta never confirmed a sync that can only be asked once; write to support ([support@eccos.chat](mailto:support@eccos.chat)), who can finish the connection. Do not connect the number again, here or in another workspace |
| `reconnect_required` | `failed` | Connect the number again |
| `setup_failed` | `pending`, `failed` | Any other setup failure |
| `account_deleted`, `partner_removed`, `app_uninstalled`, `account_disabled`, `not_found`, `token_invalid`, `no_permission` | `disconnected` | Meta's cause |
| `coexistence_lapsed` | `disconnected` | Every number dropped off the Cloud API, likely because the WhatsApp Business app went unopened; ask the customer to open it, or to connect again |

New codes may be added; treat an unknown one as `setup_failed`.

`suspended` is `true` while Eccos suspends the WABA for a policy reason, and absent otherwise. It is
apart from `status`: an `active` WABA that is suspended still receives, but its sends answer
[`403 waba_suspended`](/errors-and-rate-limits#errors). Only Eccos lifts it: it stays through a
removal and a new connection.

`sessionId` names the [connect session](/connect-sessions) of the WABA's last connection, when it
came through one: use it to find what became of a session whose notice you did not get.

## Tagging a WABA with your reference

```
PATCH /v1/wabas/{wabaId}     {"reference": "customer-42"}
```

Stores your own id for the WABA, such as the customer it belongs to on your platform, so you can
find it with `GET /v1/wabas?reference=`. A [connect session](/connect-sessions) sets it for you.
The reference is 1 to 128 printable ASCII characters; spaces around it are trimmed. Several WABAs
may share one reference.

A reference is set once. Sending the same reference again answers `200` and changes nothing; a
different one answers `409` `{"ok":false,"error":"reference_conflict"}`. A success answers
`{ "ok": true, "waba": { ... } }` with the WABA as `GET /v1/wabas` lists it.

Errors: `400` for a missing or invalid `reference`, `404` for an unknown WABA, and `409` when the
WABA already has another reference.

Every [webhook](/webhooks) batch carries its `wabaId`, so one URL can serve all your WABAs.

## Health of a WABA

```
GET  /v1/wabas/{wabaId}/health
```

One WABA's health, from what Eccos already holds: it makes no call to Meta, so you can poll it.

```json
{ "ok": true, "wabaId": "102290129340398", "health": "unhealthy", "reason": "batch_failed",
  "status": "active", "target": "account",
  "lastForward": { "status": "failed", "ok": false, "queuedAt": 1765540000000,
                   "finishedAt": 1765540420000, "httpStatus": 503, "error": "http_error" },
  "held": 0, "sendState": "verified", "blockCode": null, "bulkPause": null,
  "quality": [ { "phoneNumberId": "106540352242922", "rating": "GREEN", "limit": "TIER_250",
                 "updatedAt": 1765540000000 } ] }
```

| Field | Meaning |
|---|---|
| `health` | `healthy`, `degraded` or `unhealthy`. Never `healthy` without a forwarding target |
| `reason` | Why it is not `healthy`, else null (table below) |
| `status` | The WABA's status, as `GET /v1/wabas` gives it |
| `target` | Where its events go: `waba` (its own webhook), `account` (the account webhook) or null |
| `lastForward` | The newest forwarded batch, or null before the first one |
| `held` | Events held while the account is paused, waiting for you to release them |
| `sendState` | `verified` once Meta delivered one of its sends, `unverified` before, `blocked` after an account or billing refusal |
| `blockCode` | Meta's error code that blocked sending, else null |
| `bulkPause` | `{ "reason", "at" }` while broadcasts and scheduled sends are [paused for reputation](/bulk-sending#paused-for-reputation), else null. `reason` is `quality_red` or `meta_368` |
| `quality` | Each number as Eccos last read it from Meta, once a day: `rating` is Meta's quality rating (`GREEN`, `YELLOW`, `RED` or `UNKNOWN`), `limit` the business portfolio's messaging limit tier as Meta names it (`TIER_250`...), either null when Meta gave none, `updatedAt` the read in Unix ms. `status` (`CONNECTED`, `DISCONNECTED`...), `platformType` (`CLOUD_API`, `ON_PREMISE`...) and `isOnBizApp` are Meta's own values for the number, absent until Meta gives them. Null until the first read |

`lastForward.status` is `pending` (queued or between retries), `delivered`, `failed` (retries
spent) or `held`; `ok` is true only when `delivered`. `queuedAt` is when the batch arrived and
`finishedAt` when it was delivered or failed for good (null until then), both in Unix ms. After a
failed attempt `error` says why: `http_error` (your endpoint answered `httpStatus`), `timeout`, or
`unreachable`. Both are null otherwise.

| `reason` | `health` | Meaning |
|---|---|---|
| `not_connected` | `unhealthy` | `status` is `failed` or `disconnected`: nothing is sent. A `disconnected` WABA still stores and forwards what Meta delivers; a `failed` one holds it for up to 3 days and [5,000 events](/data-endpoints#how-long-eccos-keeps-data), and delivers what it holds if the WABA becomes `active` in time |
| `setting_up` | `degraded` | `status` is `pending`, or the number is still being handed over from an account that removed it |
| `circuit_open` | `unhealthy` | Your endpoint kept failing; Eccos paused forwarding and retries soon |
| `batch_failed` | `unhealthy` | A batch failed for good in the last 24 hours |
| `forwarding_delayed` | `degraded` | Batches are waiting on retries |
| `sends_failing` | `degraded` | Several sends failed in the last hour for a transport or Meta-side reason |
| `account_suspended` | `unhealthy` | Eccos suspended the account: nothing is sent, and events are kept, not pushed |
| `waba_suspended` | `unhealthy` | Eccos suspended this WABA: nothing is sent from it, but it still receives and its events are pushed |
| `forwarding_held` | `unhealthy` | The account is paused or closed for billing: events are kept, not pushed, until it is resumed |
| `bulk_paused` | `degraded` | Broadcasts and scheduled sends are paused (`bulkPause`); messages to one person still go out |
| `no_target` | `degraded` | No webhook: events are stored and readable through the [events read](/data-endpoints), but none are pushed |

Errors: `404` for an unknown WABA or another account's, and `429`
`{"ok":false,"error":"rate limited"}` when you poll too often (the limit is shared with the
[events read](/data-endpoints)); back off and retry.
