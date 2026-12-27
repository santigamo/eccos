# Webhook pipeline observability

Meta webhook → parse → ingest/store (the WABA's Durable Object) → forward to the subscriber.
Each stage writes one JSON log line per webhook, batch, or delivery (never one per event) to
Workers Logs. Lines carry business-side ids (`wabaId`, `phoneNumberId`, `deliveryId`,
`accountId`) and counts only: never message content, phone numbers, user ids (BSUIDs), names or
payload values.

Workers Observability indexes every top-level key, so each field below can be filtered on or
grouped by in the Query Builder (Workers & Pages → Observability → Investigate).

## Events

### Worker: `POST /webhooks/meta`

| `event` | When | Fields |
|---|---|---|
| `webhook_ingested` | One per stored batch (WABA + phone) | `wabaId`, `phoneNumberId`, `eventCount`, `received`, `ingestMs` (the Durable Object's `ingest` call as the worker waited for it), one `n_<type>` count per event type: `n_reply`, `n_echo`, `n_status_sent` / `_delivered` / `_read` / `_failed`, `n_message_<messageType>`, `n_message_echo_<messageType>` |
| `webhook_ignored` | A batch was parsed but not stored, or the webhook parsed to no event | `reason`, plus `wabaId`, `phoneNumberId`, `eventCount` for a batch, or `wabaIds`, `bodyBytes`, `shape` for `no_events` and `sync_only` |
| `webhook_dropped` | Messages or echoes of a WABA parsed to no event | `wabaId`, `dropped` (count), `missing` (required fields absent, e.g. `from`; empty when they only carried nothing), `types` (`text+reaction`, `echo_text`), `keys` (their top-level key names) |
| `webhook_held` | A batch of a WABA that is not active (`pending`: provisioning or a re-run Embedded Signup; or `failed`) was held in its Durable Object, to be ingested once it is active; or, with `reason: phone_reconcile`, a batch of a number the active WABA does not register, held while Graph is asked for the WABA's numbers (see `waba_phone_reconcile`) | `wabaId`, `phoneNumberId`, `eventCount`, `heldEvents` (total now held for the WABA), `reason` |
| `webhook_ingest_failed` | The Durable Object write failed (answered 503, Meta retries) | `wabaIds`, `bodyBytes`, `errorType` |
| `webhook_lookup_failed` | Reading a batch's WABA from the control plane failed, before any batch was stored (answered 503, Meta retries) | `wabaId`, `bodyBytes`, `errorType` |
| `webhook_hold_failed` | Holding a batch failed (answered 503, Meta retries) | `wabaIds`, `bodyBytes`, `errorType` |
| `webhook_sync_captured` | A coexistence sync payload was stored | `wabaId`, `fields`, and what was stored |
| `webhook_account_update` | One per `account_update` change, acted on or not (a webhook carrying only these logs no `webhook_ignored`) | `wabaId` (`value.waba_info.waba_id` when present, else the entry id), `metaEvent` (Meta's `value.event`, e.g. `PARTNER_REMOVED`; `?` when absent), `details` (the rest of `value`: key paths, with a value only when it looks like a Meta enum, e.g. `disconnection_info.reason=PRIMARY_INACTIVITY`; `actor` keeps its key names only), `at` (Meta's event time, ms), `action` (`disconnect`, `reinstate`, `check` for a partner event that does not name this app: Graph is read for that WABA at once, or null), `changed` (the WABA's status moved). A failed write is logged with `status` 503 and `errorType`, and Meta retries |
| `waba_disconnected` | An active WABA became `disconnected` | `accountId`, `wabaId`, `reason`, `source` (`webhook`, or `meta_check` from the cron). Not a `logEvent` line: no `status` or `correlationId` |

`webhook_ignored.reason`:

| `reason` | Meaning |
|---|---|
| `no_events` | Nothing in the webhook maps to an event (a field Eccos does not forward, or every message dropped: see `webhook_dropped` and `shape`) |
| `sync_only` | A coexistence sync webhook (`history`, `smb_app_state_sync`): stored (see `webhook_sync_captured`), nothing to forward live. The imported messages go out later (`batch_taken`, `batch_failed`). Expected in bulk while a number imports its history |
| `unknown_waba` | The WABA is not registered in the control plane |
| `hold_full` | The WABA already holds 5000 events (`pending`, `failed`, or an active one's unknown number) |
| `phone_not_registered` | The phone number id is not registered under the WABA, and either the WABA is `disconnected` or Graph was asked for its numbers in the last 15 minutes (`waba_phone_reconcile`) |
| `invalid_waba_id` | The entry id is not a WABA id |

### Worker: `POST /v1/wabas/:wabaId[/phones/:phoneNumberId]/messages`

| `event` | When | Fields |
|---|---|---|
| `outbound_send` | One per send request | `wabaId`, `phoneNumberId`, `messageType`, `ok`; `messageId` on success. On a Meta failure (`status` 502): `httpStatus` (Graph's; `0` when the request never got an answer), `errorCode`, `errorSubcode`, `errorType` (Meta's `error.code` / `error_subcode` / `type`, null when absent). A request refused before Meta is called has `reason = invalid_target` and the requested `wabaId` |
| `read_receipt` | One per read receipt or typing indicator (`status: "read"`) that reaches Meta | `wabaId`, `phoneNumberId`, `ok`; on a Meta failure (`status` 502) the same `httpStatus` and error codes as `outbound_send` |

Meta's error `message` and `error_data` are never logged: they can echo the recipient or content.

### Worker: template writes (`/v1/wabas/:wabaId/templates[/:templateId]`, `/template-samples`)

| `event` | When | Fields |
|---|---|---|
| `template_create`, `template_edit`, `template_delete`, `template_sample` | One per request with a valid key and a well-formed WABA id | `wabaId`. When Meta refused or did not answer (`status` 502, the ownership reads of an edit or delete included): the same `httpStatus` and error codes as `outbound_send`. Refused by Eccos: `reason` (`unknown_waba`, `account_suspended`, `waba_suspended`, `subscription_required`, `invalid_body`, `unsupported_field`, `invalid_file`, `too_large`, `unknown_template`, `rate_limited`, `unconfigured`) |

The template's text, examples, sample handles and id are never logged.

### Worker: `GET /v1/wabas/:wabaId/events`

| `event` | When | Fields |
|---|---|---|
| `events_list` | One per request | `wabaId`; on success (`status` 200) `count` (events returned) and `hasMore` (another page waits). Refused requests carry only `wabaId`: 400 bad query, 404 WABA not owned, 429 `READ_RATE_LIMITER` |

### Worker: `GET /v1/wabas/:wabaId/export`

| `event` | When | Fields |
|---|---|---|
| `export` | Once per request: refused by the cooldown (`status` 429) or when the stream ends (200, or 500 if it failed) | `wabaId`, `claimMs` (the Durable Object's `claimExport` call as the worker waited for it); 429: `retryAfter`; otherwise `inbound`, `outbound`, `deliveries` (rows sent) and `end` unless the stream finished (`cancelled`, `failed`) |

### Durable Object `EccosGateway` and `GatewayRPC`

| `event` | `area` | Fields |
|---|---|---|
| `ingested` | `ingest` | `wabaId`, `eventCount`, `inserted` (new rows; the rest were duplicates). Ties a `$workers.durableObjectId` to its WABA |
| `delivered` | `forward` | `wabaId`, `phoneNumberId`, `deliveryId`, `attempt`, `httpStatus`, `durationMs` (subscriber response time), `lagMs` (time since the webhook was stored) |
| `attempt-failed` / `delivery-failed` | `forward` | Same as `delivered`, plus `error`. `delivery-failed` means it exhausted every retry. A failure at a URL replaced while the attempt was in flight is always `attempt-failed`, and spends no attempt of the batch |
| `drain_yielded` | `forward` | `wabaId`, `reason`, `sent`, `left`: the alarm stopped starting forwards, after its 8 s budget (`reason: "budget"`), because the circuit opened (`"circuit"`) or because the forwarding URL changed (`"url_changed"`); the rows left go out on the next wakes |
| `circuit_open` | `forward` | `wabaId`, `failures` (timeouts, network errors, 5xx or 429 in a row), `openUntil` (epoch ms): forwarding paused until then, then one probe delivery |
| `circuit_closed` | `forward` | `wabaId`, `failures`, `openUntil` (of the pause it ends), `reason`: `answered` (the subscriber answered anything but 5xx or 429), `config` (webhook settings saved) or `retry` (manual retry) |
| `held_released` | `ingest` | `wabaId`, `released`, `discarded` (events of a phone the active WABA does not register). Runs when provisioning activates the WABA (from `pending`, or from `failed` through a retry or re-check), when a phone reconcile ends, or on its next webhook if either raced a hold. While a phone reconcile runs, an unknown number's batches stay held |
| `held_expired` | `ingest` | `wabaId`, `eventCount`: held events older than 3 days, deleted by the retention sweep |
| `held_release_failed` | `ingest` | `wabaId`, `errorType`: a release failed; the events stay held until the next webhook's ingest retries it, or they expire |
| `outbound_send` | `rpc` | A console send: `source` (`send_test` for a template test, `send_text` for the composer), then the same fields as the worker's `outbound_send` (no `invalid_target`) |
| `alarm_step_slow` | `alarm` | `wabaId`, `step`, `ms`: one alarm step took 3 s or more. Logged as the step ends, so an alarm the runtime cancels still leaves the slow steps it completed (not the one still running). Steps: `billingHold`, `drain`, `sweep`, `activation`, `sync`, `scheduled`, `broadcast`, `media`, `history`, `rearm` |
| `alarm_slow` | `alarm` | `wabaId`, `totalMs`, the ms of each step above, `wakeArrived` (work landed during the run), `dueMedia`: an alarm that took 5 s or more, logged at its end |
| `media_batch_start` | `media` | `wabaId`, `dueMedia`: the alarm's media step found this many ids to download. Logged before the token lookup, so also when the token is missing or unavailable |
| `media_download_start` | `media` | `wabaId`, `mediaId` (Meta's id), `attempt`: logged before each download, so an alarm the runtime cancels mid-download still names the ids it was fetching |
| `media_download_slow` | `media` | `wabaId`, `mediaId` (Meta's id), `ms`, `state` (`stored`, `failed` or `gone`), `size` (bytes; null when `failed` or `gone`): one media download took 3 s or more |
| `claim_export` | `export` | `wabaId`, `granted`, `syncMs` (flushing the claim to storage before answering). Compare with the worker's `export.claimMs` |
| `rpc_scope` | `rpc` | `accountId`, `wabaId` of a console RPC call (Workers Logs adds the RPC method) |
| `account_history_set` | `rpc` | `accountId`, `enabled`, `unwoken` (WABAs that could not be started; the call then fails, to be tried again): the forwarding of imported history was turned on or off, or retried |
| `forwarding_resumed` | `rpc` | `accountId`, `wabas`, `unwoken` (as above): a payment or a lifted suspension ended the hold on the account's forwarding, and its WABAs were woken for the imported history that waited. Held rows still wait for the replay |
| `batch_taken`, `batch_failed` | `history` | `wabaId`, `messages`, `httpStatus` (null without an answer), `durationMs`, and when it failed `refused` (batches in a row), `stopped` (no more is sent until a retry) and `error`: one batch of imported history was sent |
| `forward-failed` | `history` | `wabaId`, `error`: the next batch of imported history could not be prepared (the control plane did not answer, for example); tried again in a minute |
| `sync-failed`, `item-skipped`, `history-error`, ... | `history` / `retention` / `media` | `wabaId`, `error` |

### Cron and the WABA registry (`GatewayRPC`, `scheduled`)

These lines carry no `area` or `status`.

| `event` | When | Fields |
|---|---|---|
| `waba_meta_check` | The cron's daily Graph read of an active WABA did not answer 2xx (a good answer logs nothing) | `accountId`, `wabaId`, `verdict` (`transient`, or `not_found` / `token_invalid` / `no_permission`), `failures` (definitive failures in a row, or `disconnected` on the second) |
| `waba_disconnected` | See the webhook table above | `source: meta_check` here (`reason`: Graph refusal or `coexistence_lapsed`) |
| `waba_reinstated` | A `coexistence_lapsed` WABA reactivated after Meta reported a registered number `CONNECTED`/`CLOUD_API` again | `accountId`, `wabaId`, `reason` (`coexistence_lapsed`), `source` (`meta_check`) |
| `waba_removed` | A WABA was removed from its account, or the account did not own it (`changed: false`) | `accountId`, `wabaId`, `by` (`operator` or `console`), `changed`, `phoneNumberIds`, `unsubscribed` (Meta accepted the `DELETE subscribed_apps`), `stopped` (`{ scheduled, broadcasts }` cancelled or stopped; null when that call failed) |
| `waba_remove_refused` | A removal changed nothing | `accountId`, `wabaId`, `by`, `error` (`provisioning`, or the operator guard's message) |
| `waba_phone_drop_held` | A number's drop off the Cloud API was not confirmed because another WABA's began within 6 hours (`level: warn`) | `accountId`, `wabaId` |
| `waba_meta_check_suspended` | Two or more WABAs of one run were refused definitively: none was counted, and one Telegram ops alert goes out at most once a day (`level: warn`) | `refused`, `checked`, `verdicts` |
| `waba_phone_reconcile` | An active WABA got a batch for a number it does not register, so its numbers were read from Graph (at most once per 15 minutes per WABA) | `accountId`, `wabaId`, `phoneNumberId` (the one that started it), `outcome` (`adopted`, or why not: `subscription_required` the plan allows no more numbers, `registered_elsewhere` another WABA has it, `not_listed` Meta does not list it, `failed` the read or the adoption failed; or Graph's list is not used: `waba_inactive` the WABA is no longer the account's and active, `reconnecting` a reconnect waits and its token may replace the stored one, so Graph is not asked and what is held waits for the reconnect's release; in both, the next batch may start another), `released`, `discarded` (held events) |
| `waba_phone_reconcile_failed` | Ending a phone reconcile failed; its held batches wait for the next release or expire (`level: warn`) | `accountId`, `wabaId`, `phoneNumberId`, `outcome` |
| `phone_registered` | A new number was registered with the Cloud API when its WABA connected, or on a recheck | `accountId`, `wabaId`, `phoneNumberId` |
| `phone_registration_failed` | A connected WABA's numbers could not be read, or a new one could not be registered (`level: error`). The WABA stays active; `reconcileWaba` tries again | `accountId`, `wabaId`, `status`, `code`, `subcode`, `errorType`, `fbtraceId` |
| `waba_data_reset` | A WABA's first provisioning by another account deleted the previous owner's data, media and forwarding config | `accountId` (the new owner), `wabaId` |
| `waba_purged` | The data of a removed WABA was deleted: 30 days after the removal, or at once in a relay-only account | `wabaId` |
| `waba_purge_failed` | That purge failed; the next run retries (`level: warn`) | `wabaId`, `errorType` |
| `storage_mode_changed` | An account turned relay-only storage on or off | `accountId`, `mode` (`relay` or `full`), `revision`, `wabas`, `removedWabas` (removed earlier, now due to be purged) |
| `storage_purge` | One batch of a WABA's purge after relay-only was turned on | `accountId`, `wabaId`, `revision`, `state` (`done`, `more` another batch follows, `waiting` the cron tries again), `counts` (rows deleted or cut by table, `scheduledStopped`, `broadcastsStopped`) |
| `storage_purge_failed` | That batch failed; the cron tries again (`level: warn`) | `accountId`, `wabaId`, `revision`, `errorType` |

The console's removal also writes an audit line, `area = audit`, `action = waba_remove` (ids and the phone count).

### Alerts (Telegram HQ, "Eccos ops")

Alerts are for platform problems, not one customer's own systems. A customer's failing or
paused endpoint (`delivery-failed`, `circuit_open`) and held webhooks that expired
(`held_expired`) raise no alert: they appear only in the logs (see the queries below).
All of them are off unless the `OPS_TELEGRAM_*` secrets are set; a post that failed is not retried
and logs an `area = ops-alert` warning (`send-rejected` or `send-error`).

No alert carries an account, WABA, phone number or portfolio id, a name or a number. One about a
WABA ends in `Ref <reference>`, random and new each time, and this line pairs it with the ids (see
[operations.md](operations.md#from-an-ops-alert-to-the-customer)):

| `event` | `area` | Fields |
|---|---|---|
| `alert-reference` | `ops-alert` | `ref`, plus the ids the alert has: `accountId`, `wabaId`, `phoneNumberId`, `entityId`. Written just before the post, so it is there even if the post failed. None while alerts are off |

- **Inbound messages are being dropped:** an active WABA's messages lack a field the parser needs,
  so Meta changed a shape and that customer's messages are neither stored nor forwarded. Fires at
  most once per hour per WABA; drops in between are counted and reported in the next alert.
  Matching logs: `webhook_dropped`.
- **WhatsApp token rejected:** Meta answered a Graph call with error 190, so it revoked our access
  to that WABA (see [operations.md](operations.md#meta-token-expiry)).
- **Bulk sends paused or lifted:** a WABA's broadcasts and scheduled sends stopped or may go on (see
  [operations.md](operations.md#bulk-pause)). Matching logs: `bulk_paused`, `bulk_pause_lifted`.
- **Meta account alert:** Meta sent a `CRITICAL` or `WARNING` `account_alerts` change. Matching logs:
  `webhook_account_alert`.
- **Daily Meta check refused several WABAs at once:** two or more definitive refusals in one cron
  run, so nothing was marked disconnected. At most once a day. Matching logs:
  `waba_meta_check_suspended`. A single WABA disconnected raises no alert. It shares that daily
  limit with the alert for several WABAs' numbers dropping within hours (`waba_phone_drop_held`).
  Neither is about one WABA, so neither carries a reference.
- **A number could not be adopted:** an active WABA gets messages for a number Eccos could not
  adopt (`waba_phone_reconcile` outcome `subscription_required`, `registered_elsewhere`, `not_listed`
  or `failed`), so they are discarded. At most once a
  day per WABA. Matching logs: `waba_phone_reconcile`.
- **A new number could not be registered:** a WABA connected but its number may not send or receive
  ([operations.md](operations.md#registering-a-new-number)). Matching logs: `phone_registration_failed`.

## Queries

1. **Traffic per WABA.** Filter `event = webhook_ingested`; group by `wabaId` (and `phoneNumberId`);
   calculate `sum(eventCount)`, or `sum(n_reply)` / `sum(n_status_read)` for one type.
2. **Drops by reason.** Filter `event = webhook_ignored`; group by `reason`, `wabaId`;
   calculate `count`. Add `sum(eventCount)` for the events lost.
3. **Messages lost to parsing.** Filter `event = webhook_dropped`; group by `wabaId`, `missing`,
   `types`; calculate `sum(dropped)`. `keys` tells you what Meta sent instead.
4. **Delivery success rate and latency per WABA.** Filter `area = forward`; group by `wabaId`,
   `event`; calculate `count`, `p95(durationMs)`, `p95(lagMs)`. Success rate is `delivered`
   over all attempts. Group by `httpStatus` to see how a subscriber fails.
5. **Failed sends by Meta error per WABA.** Filter `event = outbound_send` and `ok = false`; group
   by `wabaId`, `errorCode`, `errorSubcode`; calculate `count`. `131047` is a free-form message
   outside the 24-hour window; `httpStatus = 0` is a network failure, with no Meta codes.
6. **What a customer's console did.** Filter `event = rpc_scope` and `accountId = <id>`; group by
   `$workers.event.rpcMethods`.
7. **Paused subscribers.** Filter `event = circuit_open` (or `event = drain_yielded` and
   `reason = budget` for slow ones); group by `wabaId`; calculate `count`, `max(failures)`.
8. **Held webhooks lost.** Filter `event = held_expired`; group by `wabaId`; calculate
   `sum(eventCount)`.
9. **Whom an ops alert is about.** Filter `ref = <reference>`, the last line of the Telegram message.

To follow one webhook end to end, filter on its `correlationId` (the `cf-ray`) for the worker
lines. Then use `wabaId` and `deliveryId` for the Durable Object lines that follow.
