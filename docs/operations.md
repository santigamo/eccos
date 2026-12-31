# Operations (Cloudflare Workers target)

Day-2 operations for `apps/gateway/` running as a Cloudflare Worker: what "healthy" means,
what gets logged, how to look at it, and what to do when something breaks. Written for the
account-scoped Workers product — these are practical targets to notice and react to problems, not
contractual multi-tenant SLAs. The Bun target remains a separate single-tenant deployment. For
deploy/rollback mechanics and the environment-variable matrix, see
[docs/deployment.md](./deployment.md); for retention/backup, see
[docs/data-lifecycle.md](./data-lifecycle.md).

## SLOs

| SLO | Target | Why it's set there |
|---|---|---|
| **Webhook ack latency** (`POST /webhooks/meta` response time) | p99 < 500 ms | The handler only verifies the signature, parses the payload, and writes to the Durable Object (`ingest()`) — it never waits on the downstream subscriber forward, which happens later via the DO alarm. Meta expects a fast response and will eventually disable a webhook subscription that times out or errors repeatedly, so this is the one latency budget that really matters. |
| **Forwarding success rate** (`deliveries` reaching `delivered`, not `failed`) | > 99% over a rolling day | A `deliveries` row only reaches `failed` after `FORWARD_MAX_ATTEMPTS` (default 6) exponential-backoff attempts (5s, ×5 per attempt, capped at 1h — see `backoffMs()` in `apps/gateway/src/gateway.ts`). Sustained failures almost always mean the *subscriber* endpoint (`SUBSCRIBER_WEBHOOK_URL`) is down or rejecting requests, not Eccos itself. |
| **Outbound send success rate** (`POST /v1/wabas/<WABA_ID>/messages` → `outbound_messages.status`) | > 99% "sent" | A "failed" row means the Meta Graph API call itself failed (bad token, invalid template/number, rate limit) — check `outbound_messages.error` via the dashboard's Messages page. |
| **Readiness** (`GET /ready`) | 200 except during active incidents | Unlike liveness, a 503 here means "don't route real traffic here" — see below. |

There is no SLA and no automated alerting shipped in this repo (see Follow-ups). These numbers
are what to eyeball in `wrangler tail` / the dashboard, and thresholds worth an operator's
attention if they slip.

Each alarm invocation selects at most 40 pending deliveries and forwards them through a pool of
at most six concurrent subscriber requests per Durable Object. Each request has a 5-second
timeout. Delivery rows do not have a FIFO guarantee across the pool; event order within one
forwarded batch is preserved, and subscribers must deduplicate retries with
`x-idempotency-key`.

Two limits keep one slow or dead subscriber from tying up its WABA's alarm (`FORWARD_BUDGET_MS`,
`CIRCUIT_*` in `apps/gateway/src/gateway.ts`):

- **Time budget.** After 8 s of forwarding no new request starts; the ones in flight finish, the
  rest of the alarm (retention, scheduled sends, broadcasts, media) runs, and the alarm re-arms at
  once for the rows left. A fast subscriber drains its 40 rows well inside it. Logged as
  `drain_yielded` with `reason: "budget"`. A new forwarding URL saved meanwhile stops the round the
  same way (`reason: "url_changed"`), and the rows left go to the new URL.
- **Circuit breaker.** Five timeouts, network errors, 5xx or 429 answers in a row open the circuit:
  forwarding pauses for 30 s, then 1, 2, 5 and 10 minutes (the cap) for each trip in a row. While
  open nothing is sent, no attempt is spent and rows stay `pending`. When the pause ends one
  delivery goes out as a probe and spends a normal attempt, so a dead subscriber still ends in
  `failed`. Any other answer (a 2xx, a 3xx, or a 4xx
  rejecting one payload) closes it and never counts toward opening it. Any save of the webhook
  settings and a manual retry also close it, and forwards still in flight at that moment do not
  count against it. Its
  state is one `forward_circuit` row in the Durable Object's `ops_state` table; it is logged as
  `circuit_open` / `circuit_closed` (never alerted: it is the customer's endpoint), and returned on
  `getSubscriberConfig` (`circuitOpenUntil`, `consecutiveFailures`), with the subscriber's p50/p95
  answer time over the newest 50 deliveries (`latency`, from `deliveries.last_duration_ms`).

## Status health

`GatewayRPC.getStatus()` returns one `health` word per WABA, derived from live signals in
`apps/gateway/src/health.ts`, never from lifetime totals. The first rule that matches wins; anything
else is `healthy`.

| Health | When |
|---|---|
| `unhealthy` | A forwarding target is set and the circuit is open now, or the latest finished delivery (within 24 h) is `failed`, so nothing has delivered since. |
| `degraded` | A target is set and the circuit has 3+ failures in a row or a `pending` delivery has failed an attempt and is older than 5 minutes; or, in the last hour, 3+ sends failed for a transient reason and they are at least 25% of that hour's sends. |
| `healthy` | Everything else: held events with no target, rows just queued again by a retry, a release or a new forwarding URL, a retried forward that then succeeded, recipient failures, and dead letters once a later batch delivered. |

A transient send failure has no Meta code (a timeout, a network error, a 5xx without a Graph body)
or code `1`, `2`, `4`, `80007`, `130429`, `131000` or `131016` (`isTransientSendError` in
`apps/gateway/src/meta/graph-error.ts`). Recipient, window and template errors never count, and
account blocks show on the number's readiness instead (see "Number capabilities"). The stored error
keeps no HTTP status, so any failure without a Graph code counts, a misconfigured number included.

`getStatus()` also returns `signals`: the `reason` behind a non-healthy word, the failed batch's
`failedBatchAt`, `transientFailedLastHour`, and `retryableFailed` (dead letters whose payload is
still kept). The console turns them into one banner each, a neutral line for retryable dead letters
while healthy, and a link to `/numbers` when the number is `send_blocked` or `disconnected`. The
reads touch only live rows through indexes (`idx_deliveries_finished`, `idx_deliveries_retryable`,
`idx_deliveries_pending`, `idx_outbound_failed`), and count the hour's sends only once 3 have
failed.

## Health vs. readiness

Two endpoints, deliberately different in cost and meaning:

### `GET /health` — liveness

```json
{ "ok": true, "name": "eccos", "version": "0.1.0" }
```

Always 200 while the Worker process is alive. No I/O, no config check, no Durable Object call —
this is what a load balancer / uptime pinger should hit at a tight interval. It tells you "the
Worker is running," nothing more; it will happily return `ok:true` even with a missing secret or
an unreachable Durable Object.

### `GET /ready` — readiness

```json
// 200 — ready (app secrets present and the control plane reachable)
{
  "ok": true,
  "config": {
    "META_APP_SECRET": true,
    "META_WEBHOOK_VERIFY_TOKEN": true
  },
  "durableObject": { "ok": true, "error": null }
}

// 503 — not ready (example: a secret is missing)
{
  "ok": false,
  "config": { "META_APP_SECRET": false, "META_WEBHOOK_VERIFY_TOKEN": true },
  "durableObject": { "ok": true, "error": null }
}
```

Checks two things, and reports **booleans and key names only — never secret values**:

1. **Config presence** — the two app-level webhook secrets (`META_APP_SECRET` and
   `META_WEBHOOK_VERIFY_TOKEN`) are non-empty in the Worker's environment. The bootstrap key is
   not part of this probe because an empty account registry is a valid freshly deployed state;
   without `ECCOS_ADMIN_API_KEY`, provisioning endpoints remain unusable until it is configured.
2. **Durable Object reachability** — a cheap control-plane health RPC is called against the active
   `EccosControlPlane` instance, bounded by a 2s timeout, so a stuck/unreachable DO fails the
   check instead of hanging the probe.

Returns `200` only when both pass, `503` otherwise. Use this for post-deploy verification, and as
the "can it actually serve traffic" signal in any external uptime/synthetic check — `/health`
alone can't tell you that.

## Structured logs

Route handlers in `apps/gateway/src/worker.ts` emit one JSON line per notable outcome via
`console.log`, which Cloudflare Workers Logs (`observability.enabled: true` in
`apps/gateway/wrangler.jsonc`) captures automatically — no extra shipping/agent needed.

Every line has the same envelope:

```json
{ "time": "2026-07-01T12:00:00.000Z", "level": "info", "event": "webhook_ingested", "correlationId": "8f2...", "status": 200, "eventCount": 1, "received": 1 }
```

- **`correlationId`** — the incoming `cf-ray` header (ties the line back to the same edge
  request Cloudflare's own dashboards use), or a generated UUID for local/dev requests where
  that header is absent.
- **`level`** — derived from `status` (`>=500` → `error`, `>=400` → `warn`, else `info`).
- **`event`** — one of:

  | Event | Route | Meaning |
  |---|---|---|
  | `webhook_verify` | `GET /webhooks/meta` | Meta's subscription-verify challenge, accepted (200) or rejected (403) |
   | `webhook_signature_invalid` | `POST /webhooks/meta` | `X-Hub-Signature-256` failed to verify (401) |
   | `webhook_too_large` | `POST /webhooks/meta` | Body over 20 MB, refused before the signature check (413). Meta's own limit is 3 MB |
   | `webhook_invalid_json` | `POST /webhooks/meta` | Body didn't parse as JSON (400) |
   | `webhook_misconfigured` | `POST /webhooks/meta` | Required webhook configuration was unavailable; payload acknowledged without ingestion (200) |
   | `webhook_ignored` | `POST /webhooks/meta` | A batch not stored, or a payload with no event, with its `reason` (200) |
   | `webhook_dropped` | `POST /webhooks/meta` | Messages or echoes of a WABA that parsed to no event (200) |
   | `webhook_ingested` | `POST /webhooks/meta` | One per batch parsed and written to the DO, with `wabaId` and counts by type (200) |
   | `unhandled_error` | Any route | Unexpected route failure; webhook requests are acknowledged (200), other requests fail (500) |
   | `v1_unauthorized` | `/v1/*` | Missing/invalid account or admin key (401) |
   | `v1_rate_limited` | `POST /v1/wabas/<WABA_ID>/messages` | Cloudflare Rate Limiting rejected the request (429) |
   | `outbound_send` | `POST /v1/wabas/<WABA_ID>/messages` | Result of a Graph API send (200/400/502) |
   | `templates_list` | `GET /v1/wabas/<WABA_ID>/templates` | Result of listing templates (200/502) |
   | `template_create`, `template_edit`, `template_delete`, `template_sample` | `POST /v1/wabas/<WABA_ID>/templates`, `POST` and `DELETE` on `/templates/<TEMPLATE_ID>`, `POST /v1/wabas/<WABA_ID>/template-samples` | Result of a template write by API, its own 429 included (200/400/402/403/404/413/429/502/503) |
   | `account_created` | `POST /v1/accounts` | Admin-created account (201) |
   | `key_issued` | `POST /v1/accounts/<accountId>/keys` | Account API key issued (201); only key metadata is logged |
   | `key_revoke` | `POST /v1/accounts/<accountId>/keys/<keyId>/revoke` | Account API key revoked (200/404) |
   | `waba_provisioning_started` | `POST /v1/accounts/<accountId>/wabas` | WABA registration queued for provisioning (202) |
   | `waba_reconcile` | `POST /v1/accounts/<accountId>/wabas/<WABA_ID>/reconcile` | Provisioning reconciliation result (200/404/502) |
   | `privacy_erasure` | `POST /v1/wabas/<WABA_ID>/privacy/erasure` | Phone erasure result (200/400) |
   | `events_list` | `GET /v1/wabas/<WABA_ID>/events` | One page of the events read: `wabaId`, and `count`, `hasMore` on success (200/400/404/429) |
   | `export` | `GET /v1/wabas/<WABA_ID>/export` | Account-scoped data export, with `wabaId` and row counts: streamed to the end (200), refused by the cooldown with `retryAfter` (429), a failed read (500), or `end: "cancelled"` when the client left |
   | `readiness_check` | `GET /ready` | Result of the readiness probe (200/503) |

- Everything else in a line is **safe metadata only** — ids (`messageId`), counts
  (`eventCount`, `received`, `count`), booleans (`configOk`, `doOk`), and enum-like strings
  (`messageType`, `path`, key names in `missingConfig`). Message bodies, full phone numbers,
  tokens, API keys, and signatures are never logged — see CLAUDE.md's "never log or write
  secrets" rule.

The webhook pipeline's events, fields, alerts, and ready-made Observability queries are in
[observability.md](observability.md).

One customer's delivery problems (failed deliveries, an open circuit, held events) are never
alerted: they are visible only in the logs (see the [queries](observability.md#queries)).

### Meta token expiry

Each WABA sends with the Embedded Signup business token stored encrypted in the control plane. Two
Embedded Signup configs exist at Meta:

- `974691108868341` (legacy): the token expires after 60 days.
- `2132668137322605` (`Eccos ES v4 - Cloud API`, system user): the token never expires.

`META_ES_CONFIG_ID` selects the config. Tokens issued under the legacy one keep their 60-day expiry,
so each token's expiry is read at connect rather than assumed.

- **Connect** reads Meta's `debug_token` once (the same call that discovers the WABAs) and stores
  `expires_at` on each WABA row in the same write as the token (`token_expires_at`, Unix ms; `0`
  means it never expires, `NULL` means unknown or never read). Registering a WABA again with a new
  token replaces the stored values.
- Nothing warns before a stored expiry passes: the stored value is returned with the WABA
  (`tokenExpiresAt`), and an expired token shows up as the Graph error 190 alert below.
- **Graph error 190 on a send, a template call or a media download** (including scheduled sends and
  broadcasts): the first one gives the operator one alert, reported off the request path. Calls
  that do not go through the WABA's watched `fetch` (provisioning, diagnostics, discovery, phone
  number reads) are not watched. A bare 401 on a media download does not count. Nothing is
  claimed while ops alerts are off. The post is one attempt, never retried: if it failed, only the
  `area = ops-alert` warning in the logs says so. An alerted token stays quiet until the WABA is
  reconnected through Embedded Signup. The alert names no WABA: see
  [From an ops alert to the customer](#from-an-ops-alert-to-the-customer).

To renew an expiring token, reconnect the number through Embedded Signup under the current config.

### Viewing logs

```bash
# live tail, from apps/gateway/
wrangler tail                       # human-readable
wrangler tail --format=json | jq .  # one JSON object per line, pipeable

# filter to one request's story
wrangler tail --format=json | jq 'select(.correlationId=="<id>")'
```

Or: Cloudflare dashboard → Workers & Pages → `eccos` → Logs (Real-time Logs / Workers Logs).
`head_sampling_rate: 1` in `wrangler.jsonc` means 100% of invocations are captured — appropriate
for the current early volume; revisit if traffic grows enough to make log volume/cost a concern.

### From an ops alert to the customer

An ops alert on Telegram never names the customer: it carries the kind of problem, codes, counts and,
when it is about one WABA, a last line `Ref <8 hex characters>`. The reference is random and means
nothing outside the logs, where `sendOpsAlert` (`apps/gateway/src/ops-alert.ts`) writes it beside the
ids just before it posts:

1. In Workers & Pages → `eccos` → Observability, filter `ref = <reference>` over the time of the
   alert. One line answers, `event = alert-reference`, with the ids that alert has: `wabaId`, and
   `accountId`, `phoneNumberId` or `entityId` (Meta's business portfolio or phone number id).
2. Filter on that `wabaId` for what happened around it (events in
   [observability.md](observability.md#alerts-telegram-hq-eccos-ops)).
3. For the customer, find that `wabaId` in `bun run ops:usage` ([Usage](#usage)): it lists each
   active WABA with its organization's name, or its account id when no organization is linked. It
   leaves out a WABA that is not active: for one, go by the `accountId` in its log lines.

The line lives only as long as Workers Logs keeps it, so look the reference up while the alert is
recent: nothing else stores it. An alert about the platform rather than one WABA (the daily Meta
check's) has no reference; its text names the log event to look for.

## Incident + rollback runbook

If personal data may be affected, follow [data-breach.md](./data-breach.md) as well.

1. **Detect.** `/health` failing means the Worker itself is down (rare — Cloudflare's platform,
   not your code, usually). `/ready` returning 503, a run of `level:"error"`/`"warn"` lines in
   `wrangler tail`, or the dashboard home page showing `health: "degraded"`/`"unhealthy"`
   (from `GatewayRPC.getStatus()`, see [Status health](#status-health)) are the realistic
   signals.
2. **Triage.**
   - `curl <worker>/ready` — tells you immediately whether it's a **config** problem (a
     `config.*` key is `false`) or a **Durable Object** problem (`durableObject.ok: false`,
     with `durableObject.error` giving the timeout/exception message).
   - `wrangler tail --format=json`, filtered by `event`/`status`/`correlationId`, to see which
     route and how often.
   - Dashboard "Deliveries" page, filtered to `status=failed`, to see `last_error` per row if
     forwarding is the symptom.
3. **Common causes & fixes.**
   - Expired/rotated per-WABA Meta access token → `outbound_send`/`templates_list` lines at 502.
     Fix: re-register the WABA through the admin bootstrap API (or reconnect it through
     `/connect`) so the control-plane credential is replaced; no Worker redeploy is needed.
   - Wrong or down per-WABA subscriber URL → deliveries piling up in `pending`/`failed`, and
     usually a `circuit_open` log line: while the circuit is open the backlog
     advances one probe per pause. Fix: change it on the dashboard's Webhooks page
     (`setAccountWebhook`; `setSubscriberConfig` for a WABA's own target), without a deploy. That
     closes the circuit and, when the URL the WABA forwards to really changes, starts every
     `pending` row again (`attempts=0`, due now), so the backlog drains at once. A failure still in
     flight to the old URL is logged as `attempt-failed` and leaves its row untouched; a 2xx still
     marks it `delivered`. Saving only the secret closes the circuit but keeps each row's attempts and
     `next_attempt_at`; so does saving a WABA's own target unchanged. Saving the account's unchanged
     does nothing: the circuit closes when its pause ends and the probe is answered. Registering the WABA again through the admin API with
     another `subscriberUrl` counts as a change too. Rows already `failed` stay so: replay them (below).
   - **No** subscriber URL configured at all → deliveries piling up in `pending` only, with the
     console's held banner and health still `healthy`. This is not a fault: the alarm HOLDS the drain while no
     forwarding target exists rather than spending each row's attempts on a destination that does
     not exist, so nothing turns `failed`. The hold is bounded by the content window, though —
     a held row past `CONTENT_RETENTION_DAYS` (default 30) is deleted like any other expired
     content ([docs/data-lifecycle.md](./data-lifecycle.md#retention-split-content--delivery-windows)),
     so this is a backlog waiting for a receiver, not an archive. Fix: configure the target on the
     dashboard's Webhooks page; saving it re-arms the alarm and the held backlog drains immediately.
   - Meta silently unsubscribed the webhook (e.g. after too many slow/erroring responses) →
     inbound events stop arriving with no error on the Eccos side. Fix: use the dashboard's
     "Resubscribe" action (`GatewayRPC.resubscribe()`), or re-subscribe manually in Meta's App
     Dashboard.
4. **Roll back** if a recent deploy is the cause:
   ```bash
   cd apps/gateway
   wrangler deployments list
   wrangler rollback [deployment-id]   # omit to roll back to the previous deployment
   ```
   Full mechanics and caveats in [docs/deployment.md#rollback](./deployment.md#rollback) — code
   only, the Durable Object's stored state (config, deliveries, inbound/outbound logs) is
   untouched by a rollback.
5. **Confirm recovery.** Re-run `./scripts/smoke.sh <url>`, check `GET /ready` is back to 200,
   and watch the forwarding queue drain (`waiting` count falling, `failed` count not growing).

## DLQ / manual replay

There is no separate dead-letter queue. A delivery that exhausts `FORWARD_MAX_ATTEMPTS` (default
6) just sits as a `deliveries` row with `status='failed'` in the same Durable Object SQLite table
— alongside `delivered` and still-retrying `pending` rows. Past the content retention window
(`CONTENT_RETENTION_DAYS`, default 30) its `payload` is redacted — metadata (`attempts`,
`last_error`, timestamps) survives but the row can no longer be replayed — and past the delivery
window (`DELIVERY_RETENTION_DAYS`, default 90) the row is hard-deleted with no archive; see
[docs/data-lifecycle.md](./data-lifecycle.md#retention-split-content--delivery-windows).

**Inspect today:** the dashboard's forwarding queue (`apps/dashboard`, route `/deliveries`) lists
rows with server-side status filtering and pagination, showing `attempts`, `last_error`, and the
stored `payload` per row.

**Replay today:** click "Retry" on a row. `retryDelivery` itself accepts a `failed` *or* an
already-`delivered` row (so it doubles as a manual re-send), but **the console only offers the
button on a failed one**: replaying a delivered batch lands a second copy in the customer's
system, and a duplicate-maker is not a one-click row action. A deliberate re-send of a
delivered batch is an RPC call, not a click. That calls `GatewayRPC.retryDelivery(id)` →
`EccosGateway.retryDelivery(id)`, which resets `status='pending'`, `attempts=0`, clears
`last_error`, `finished_at` and `last_duration_ms`, closes the circuit breaker, and re-arms the alarm — the next alarm tick attempts the forward again. This is a
one-row-at-a-time operator action; there is no "retry all failed" bulk action.

**Caveat:** replay only works while the row still holds its payload. Once the content window
(`CONTENT_RETENTION_DAYS`) redacts it — or an erasure request empties it — `retryDelivery`
refuses the row, and once it's deleted past `DELIVERY_RETENTION_DAYS` there's nothing left at
all to replay from inside the running system — the closest thing is
an application-level RPC export as described in
[docs/data-lifecycle.md#backup--restore](./data-lifecycle.md#backup--restore), which this repo
does not ship today.

**Why this is proportionate for now, and where it stops scaling:** each WABA owns its query-and-
retry loop in a separate Durable Object. This removes cross-tenant contention, while the per-WABA
10 GB storage ceiling and bounded six-request retry pool remain. Follow the export and deployment guidance
in [docs/deployment.md](./deployment.md) before adding a WABA with existing data.

## A connected account with no phone number

Embedded Signup v4 lets a customer finish the flow with a verified number, an unverified one, or
**none at all**. A WABA that arrives with none is connected and subscribed but has nothing to send
from, so it stays `pending` with:

    connected, but this WhatsApp Business account has no business phone number yet; add one in
    WhatsApp Manager and Eccos will pick it up

This is not a fault and there is nothing for an operator to fix. Each provisioning attempt re-reads
`GET /<WABA_ID>/phone_numbers` and adopts a number the moment one exists, so the customer adding it
is enough.

**This one state is exempt from the six-attempt cap.** Every other retryable failure gives up after
six tries (~65 minutes) and goes `failed`; this one keeps polling at the capped one-hour backoff for
as long as the WABA is `pending`, because a customer who finishes the flow in the evening and adds
their number the next morning is the expected path, not an edge case — and there would be no way
back if it stopped, since the cron only claims `pending` rows and **Re-check** is a per-row button
while rows are built from phone numbers. A WABA with no numbers has no row and so no button.

The cost, so it is on the record: an onboarding that is abandoned for good keeps costing one
`subscribed_apps` call (idempotent) and one `phone_numbers` read per hour until the WABA is removed.
The cron's batch is ordered by due time, so an hourly row cannot starve a fresh one.

The console shows the account under **"Waiting on a phone number"** — it has no rows in the numbers
table, because the table is built from phone numbers. A zero-phone WABA that failed for some *other*
reason (Meta refusing the subscription, say) appears under **"Connection failed"**
instead, and that one does need reconnecting.

An **unverified** number is different: it registers and provisions normally, and only fails when
something tries to send. Eccos registers only a verified number, so one the customer never verified
surfaces as an error on the outbound message.

## Registering a new number

Embedded Signup verifies a new number but leaves it `PENDING` on no platform (`NOT_APPLICABLE`): it
neither sends nor receives until `POST /<phone_number_id>/register`. Eccos does that once the WABA
is active (`apps/gateway/src/phone-registration.ts`), only for a number Meta reports exactly so and
not on the WhatsApp Business app.

- The PIN Meta asks for becomes the number's two-step verification PIN. Eccos makes one per number
  and keeps it sealed in the control plane (`phone_pins`), since registering again needs the same.
- Meta blocks a number for 72 hours after 10 registrations in 72 hours. Eccos stops at 5.
- A failure leaves the WABA active, logs `phone_registration_failed` and raises an ops alert. After
  fixing the cause, retry with `GatewayRPC.reconcileWaba(wabaId, accountId)`.
- `#133005` means the number already has another PIN: its owner turns two-step verification off in
  WhatsApp Manager, then the retry works.

## Billing status

An operator sets an account's billing status by hand (a managed client to `open`, say) with
`scripts/ops-billing.ts`. It reaches `GatewayRPC` over a wrangler remote binding to the deployed
`eccos` Worker (`scripts/ops.wrangler.jsonc`, never deployed), so it needs `wrangler login`:

```bash
bun run ops:billing <organizationId|accountId>               # read-only
bun run ops:billing <organizationId|accountId> --set open    # any BillingStatus
```

It prints the organization link, the billing state, and after `--set` the stored result. Stored
customer and subscription ids are kept. The script runs under Node; Bun hangs on the remote proxy.
Call the other operator RPCs below the same way: `getPlatformProxy` with that config.

## Ending early access

Accounts that connected before the funnel (`connected_at = 0`) have no clock. To end their early
access on a date, schedule a pause over a remote binding (operator-only, outside `GatewayApi`; see
[Billing status](#billing-status) for the tool). The same schedule gives a funnel account a
deadline in place of its clock, say after its first payment was declined: no warning, nudge or
timer pause runs while it is set, and clearing it hands the account back to its clock (which pauses
it on the next tick if it was warned and its window has passed). Only a `setup` account can be
scheduled: set an `open` account to `setup` and schedule it in one run, so no tick falls between
the two.

- `GatewayRPC.setEarlyAccessEnd(accountId, endsAt)`: `endsAt` in Unix ms, or `null` to clear it.
  It refuses any status but `setup` (an operator-`open` reseller, a payer, a paused account).

From then on the account's `funnel` reads `pausesAt: endsAt, pauseReason: "early_access_ended"`,
and the console shows "Early access ends in N days" on the strip and `/billing`. The first cron tick
at or after `endsAt` sets the account to `paused` with that reason if it is still `setup` (a payment
before the date wins), and clears the schedule either way. Billing off, nothing happens. No funnel email is sent: the operator announces it.

## Platform permission

A platform connects its own customers' numbers with `POST /v1/connect-sessions`
(`apps/docs/src/content/docs/connect-sessions.md`) and always gets the [notices](#notices), which
another account turns on or off itself. The operator
decides which accounts are platforms, after reviewing the use case, with one call over the same
remote binding (operator-only, outside `GatewayApi`; see [Billing status](#billing-status) for the
tool):

- `GatewayRPC.setPlatformEnabled(accountId, enabled)`: `true` enables it and returns when it was
  first enabled; `false` disables it and returns `null`.

The platform then sets its return origin itself, in the console's Webhooks screen (owners and
admins; changing or removing one asks for their two-factor code when they set one up). Until it does, notices flow but
`POST /v1/connect-sessions` answers `400 return_origin_not_set`. The origin is checked when a
session is created and again when the customer's browser comes back: after a change, a removal or
a disable, a session's browser stays on the gateway's own result page instead of returning (no open
redirect). Disabling keeps the stored origin for a later enable. Sessions and their notices are
covered in the threat model, 3.3.

## Notices

An account gets Eccos's notices (`template_status`, `waba_connected`, `waba_disconnected`,
`waba_suspended`, `waba_unsuspended`) when it is a platform (`accounts.platform_enabled_at`) or has
them on (`accounts.notices_enabled_at`). Accounts created since that column exists start with them on;
the earlier ones have `NULL`, off. Owners and admins move the switch in the console's Webhooks screen
(`GatewayRPC.setAccountNotices`), and the console audits it as `account_notices_write`. The preference
grants nothing else: connect sessions and the return origin need the platform permission.

A WABA whose own target was saved in the setup wizard for Make, n8n or Zapier holds
`SUBSCRIBER_MESSAGES_ONLY` in its object's `config`, beside `SUBSCRIBER_WEBHOOK_URL`, and gets no
notice, on a platform either. Saving that target also discards the notices its object already had
(`discardNotices`): the pending ones, such as the `waba_connected` of a number that had no target yet, and
the ones held for billing are deleted, and the delivered and failed ones lose their payload, so neither a
replay of the held backlog nor a retry sends them. Every write of the WABA's own target
sets the mark or clears it, and removing the target clears it. Targets saved before the mark existed do
not have it. If a customer says their flow answers notices as if they were messages, have them save the
address again in the wizard, or turn the switch off.

A gateway ahead of its console, between the two deploys or after rolling back the console alone, leaves
unmarked targets on workspaces that have the notices on: a workspace created then is born with them, and
the older console neither sends `messagesOnly` nor shows the switch. Keep that gap short. Once the new
console is up, have the workspaces created or set up during it save their Make, n8n or Zapier address again. One that
is not subscribed yet, or is paused, sees the subscription screen in `/setup` instead of the wizard: have it
turn the switch off in `/webhooks` until it subscribes.

## Suspending an account

A policy suspension stops an account whatever its billing status, and no billing update lifts it.
Set it over the remote binding (operator-only, outside `GatewayApi`; see
[Billing status](#billing-status) for the tool):

- `GatewayRPC.setAccountSuspension(accountId, reason)`: `reason` is a snake_case code you choose
  (`policy_violation`, `meta_request`...), never prose; `null` lifts the suspension.

While suspended: every send, broadcast, scheduled send and template write by API answers `403` with
`code: account_suspended` (the console says the workspace is suspended); running broadcasts and
scheduled sends wait; forwarding is held as for a paused account (events kept, `held` in health);
and no number can be connected: `POST /v1/connect-sessions` and `POST /connect/start` answer
`403 account_suspended`, as does `POST /connect/exchange` before it reaches Meta; `GET /connect`
with the account key shows the failed result page; a link already handed out lands on its return
URL (or the result page) with `connectError=failed` without reaching Meta; the console's Embedded
Signup answers `failed` before exchanging Meta's code; and every registration path is refused. `GET /v1/wabas/{wabaId}/health` reports
`reason: account_suspended`. Each change logs `account_suspended` or `account_unsuspended` with the
account id and the code. After lifting it, held events go out once released from the console, as
after a billing pause.

## Relay-only storage

An account in relay-only mode forwards events and sends messages but keeps no conversation, contact or media
([data-lifecycle.md](./data-lifecycle.md#relay-only-storage) has what is deleted and what is kept). It is changed over
the gateway binding, for one account, whatever its billing status or suspension:

- `GatewayApi.previewStorageMode(accountId)`: `{ scheduledSends, runningBroadcasts }`, what turning it on would stop now.
- `GatewayApi.setStorageMode(accountId, "relay" | "full")`: changes the mode and answers as `getStorageMode`. Setting
  the mode it already has changes nothing. Turning it off throws `health_data_retention_limit` in an account that
  [handles health data](#health-data) with a conversation window over 90 days: shorten the window first.
- `GatewayApi.getStorageMode(accountId)`: `{ mode, purge }`. `purge` is `pending` until every WABA has deleted what it
  stored before.

**Turning it on deletes data and cannot be undone**: turning it off only stores content again from then on. The
coexistence history does not come back either, because Meta sends it once. Cloudflare's point-in-time recovery still
covers the Durable Objects' last 30 days, so for 30 days the deletion is not final at the provider.

`storage_mode_changed` logs the change, and `storage_purge` each batch of each WABA with its counts. If `purge` stays
`pending`, look for the WABA's last line: `storage_purge_failed` (the call failed), or `storage_purge` with
`state: waiting` (a media download in flight, R2 refused a delete, which also logs `purge-failed`, or the WABA's
connection has not yet wiped a previous owner's data: finish it or remove the WABA). The cron tries
again every five to ten minutes, so nothing needs doing unless it repeats. A WABA removed earlier is purged as a
removal, and logs `waba_purged` or `waba_purge_failed`. One that another account registered but never finished
connecting keeps the first account `pending` with no log line: finish that connection or remove the WABA.

Before rolling the gateway back to a release without `setStorageMode`, let every `pending` purge finish: the older
release has no cron step to go on with it. That release also goes by the account's mode alone, so in an account turned
back to `full` it keeps what relay-only received and had not delivered yet.

## Health data

An owner answers in Settings whether the workspace handles health data regularly. The gateway suggests who to ask:
the daily Meta check reads `GET /<phoneNumberId>/whatsapp_business_profile?fields=vertical` for each registered number
of an active WABA, after its quality read, and keeps only whether the category is `HEALTH` (`phones.health_category`).
So a new number is known about a day after it connects, and a reconnect forgets it until the next daily read. A failed
read changes nothing and never counts toward a disconnect; it logs `waba_profile_read_failed` with how many numbers
of the WABA failed. An answer without the field changes nothing either; any other category turns it off. A number
confirmed off the Cloud API (two dropped readings in a row) does not count, though its WABA stays active with others.

- `GatewayApi.getHealthData(accountId)`: `{ healthNumber, answer, needsWindow }`.
- `GatewayApi.setHealthData(accountId, { handles, userId, retentionDays })`: stores the answer and, for a yes, a
  window shorter than the stored one. While it is yes, `setConversationRetention` over 90 days (or null) throws
  `health_data_retention_limit`, whoever calls.

Messages, the API and forwarding do not depend on the answer.

Deploy the gateway before the console: with an older gateway the console asks nobody and shows no row. A gateway
rolled back to a release without `setHealthData` stops applying the limit, though it keeps the answers: after
rolling forward again, an account may hold a yes with a longer window, set in between, until its owner shortens it.

## Suspending one WABA

When one WABA of an account breaks the policy, such as one store of a platform, suspend that WABA and
leave the rest of the account working. Set it over the same remote binding (operator-only, outside
`GatewayApi`; see [Billing status](#billing-status) for the tool):

- `GatewayRPC.setWabaSuspension(wabaId, reason)`: `reason` follows the account suspension's rules;
  `null` lifts it. It returns `{ reason, at }`, or `null` when the WABA is not suspended.

It takes any well-formed WABA id, connected or not, so a mistyped one is stored without an error:
for a connected one, check that
`GatewayRPC.getWabaHealth(wabaId, accountId)` reports `waba_suspended`. Repeating the same call changes
nothing; another reason replaces the code and keeps the date.

While suspended: every send of that WABA (messages, read receipts, template tests, new broadcasts and
scheduled sends, from the API, the console, the MCP or the copilot) and every template write by API answers `waba_suspended`, `403`
over HTTP. Running broadcasts and pending scheduled sends wait, can be cancelled, and go on once it is
lifted; a scheduled send still expires. Everything else goes on: incoming messages, forwarding
(nothing is held), statuses, listing templates, writing them from the console or the MCP, export and
erasure. `wabas.status` does not change. An
account suspension answers first, and billing after; lifting one leaves the others in force.

Only this call lifts it. It lives in its own table (`waba_suspensions`), so it stays through a
removal, the purge, a reconnection, a move to another account, a billing change or a lifted bulk
pause. The account sees that the WABA is suspended (`suspended: true` in `GET /v1/wabas`, the health
reason), never the reason code. An account that gets [notices](#notices) receives `waba_suspended` or
`waba_unsuspended` when the state changes, not when the reason does nor when a suspended WABA
connects again. Each change logs
`waba_suspended` or `waba_unsuspended` with the WABA id and the code (the lifted one, for a lift).

**A new WABA id is not covered.** The suspension is on the WABA id, and a store can move its number to
a new WABA. Nothing detects that: check by hand whether the account, or another one, connected the
same number or business under another WABA id, and suspend that one too.

Do not suspend a WABA until the console and the MCP server know `waba_suspended`, nor roll either back
below it while one is suspended: older ones break on the code. Both work with an older gateway, so on
this release deploy them before it.

A rollback to a gateway older than this feature ignores the table, so suspended WABAs send again until
the newer version is back. Suspending its account stops it meanwhile, with the account's other WABAs,
but only while that account keeps the WABA: a suspended account can still remove it, and once another
account connects it, it sends again. If it must stay stopped whoever connects it, do not roll back
below this feature: ship the fix on a version that keeps the block by WABA id.

## Restoring a WABA's data

Puts one WABA's messages, contacts and events back as they were at a point of the last 30 days, after a
bug or a mistake damaged them. **Everything that arrived after that point is lost from Eccos**, and Meta
does not send it again: weigh that first, and export what matters. Media deleted since does not come
back. A relay-only account has nothing to restore.

1. Look up the point. A time gives the state at that time or up to a few minutes before:
   ```bash
   bun run ops:restore <accountId> <wabaId> 2026-12-31T10:00:00Z
   ```
2. Run it again with `--apply`. Write down the `undo` it prints: restoring to that bookmark brings
   the later data back. It is a restore too, so what the list below cancels stays cancelled.
3. Check the conversations in the console.

The object restarts to restore itself, and finishes the restore before it answers anyone
(`waba-restore.ts`), so nobody reads or changes data not settled yet. Calls made during those seconds fail
or wait; a webhook that fails is sent again by Meta. On that start:

- every erasure of a person made since is repeated, so nobody erased comes back. A person erased twice
  before this existed (2027-01) keeps the first date: repeat that erasure by hand if the point is between the two;
- the scheduled sends and broadcasts pending then are cancelled, as they may have gone out since. The
  customer creates again the ones still wanted. A send's `Idempotency-Key` used since is still known;
- the platform notices waiting to be forwarded then (a template's status, a number connected or
  suspended) are dropped, as they are old news;
- today's settings, forwarding target and retention window apply, and a new row never takes the id of a
  lost one;
- media received after the point is deleted 7 days later, so an undo within them finds it;
- it undoes itself, with the reason, when the data was not this account's (`other_owner`), was deleted
  for good since (`purged_since`) or was stored under another mode (`storage_mode_changed`). Then nothing
  changes, as when it fails or does not finish in three tries (`settle_failed`).

A batch or an imported history that was waiting then is forwarded again. A batch keeps its
`x-idempotency-key`; the history may be grouped differently, so its key may change.

**If it is cut short**, nothing is left halfway: the control plane keeps what the restore needs
(`waba_restores`), and the object goes on where it was the next time it starts. The first command shows how
the last restore ended (`last`, whose `outcome` is null while it is under way), with its `undo`. While the
object cannot finish one, it answers nobody. That includes every start while the control plane does not
answer, as only it knows whether a restore is under way: Meta sends those webhooks again, and the
object's alarm (forwarding, scheduled sends, retention) tries again every minute.

The control plane (accounts, keys, numbers) has no such call: going back there would revive revoked keys
for every customer.

## Bulk pause

A WABA's broadcasts and scheduled sends pause, apart from its `send_state`, when Meta signals damage
to its reputation (`bulk-pause.ts`); messages to one person still go out:

- `quality_red`: the daily Meta check reads `GET /{waba_id}/phone_numbers?fields=id,quality_rating,whatsapp_business_manager_messaging_limit`
  (every page) after its WABA read and finds a registered number rated `RED`. The next daily read
  that finds the WABA's numbers and none `RED` lifts it. A failed read, any page, is logged as
  `waba_quality_read_failed`, lifts nothing and never counts toward a disconnect.
- `meta_368`: Meta refused one of the WABA's own sends with error `368`, at once or on a `failed`
  status. Only the operator lifts it.

New broadcasts and scheduled sends answer `409 bulk_paused`; running ones wait instead of ending.
A delivered status never lifts a pause. Each change logs `bulk_paused` or `bulk_pause_lifted` (ids,
`reason`, `source`) and posts the change, without the ids, to the Telegram ops topic
([find the customer](#from-an-ops-alert-to-the-customer)). To lift either reason over the remote
binding, once the customer has dealt with the cause:

- `GatewayRPC.liftBulkPause(wabaId)`: returns `{ lifted, sendState }`, `lifted` being the reason
  lifted or `null` when there was none; `null` when no WABA has that id.

Broadcasts and scheduled sends go on only once `sendState` is `verified`. After lifting `meta_368`
it is usually still `blocked` with `368`: ask the customer for one message to one person (API or
the console's Test sending); once Meta delivers it, the number is verified again and bulk resumes.
A newer `368` pauses again, even after `quality_red` was lifted meanwhile; one older than the last
`meta_368` lift pauses nothing, and never turns `quality_red` into `meta_368`.

Meta's `account_alerts` webhook (messaging limit eligibility, identity verification, official
business account, profile photo) is logged as `webhook_account_alert` with ids and enums only; a
`CRITICAL` or `WARNING` one also posts its enums, without the ids, to the Telegram ops topic
([find the customer](#from-an-ops-alert-to-the-customer)). Meta's free-text description, which can
name the business portfolio, is never logged or sent.

## Coexistence sync failures (eccos-vss)

A number connected through `/connect` is *recorded as* a **coexistence** onboarding: it is meant to
stay on the customer's WhatsApp Business app. Meta requires the Tech Provider to initiate contacts
synchronisation and — **within 24 hours of the handoff** — message-history synchronisation, and
allows **each of them exactly once per phone number**. Both rules have the same remedy when broken,
and it is not a retry: the customer must be offboarded and complete Embedded Signup again.

> **The recorded type is a request, not a fact.** `/connect` asks Meta for the WhatsApp Business app
> flow by putting `featureType` in `extras` on the OAuth dialog URL, and `extras` is documented only
> as an `FB.login()` option — verified on 2026-09-01 that the dialog ignores it and runs the
> ordinary Cloud API flow instead. So before spending either once-only sync, the saga reads back
> what Meta actually did with `GET /<PHONE_NUMBER_ID>?fields=is_on_biz_app,platform_type` and issues
> only when both `is_on_biz_app` is `true` and `platform_type` is `CLOUD_API`, for **every** number
> the handoff registered. Anything else — including a field Meta did not return — declines the sync,
> because the one thing that must never happen is spending a once-only call on a number that did not
> need it.

Eccos runs this as a step of the provisioning saga, so a WABA that has not had it done never reads
as `active`. Each sync is independent: contacts goes first and history (the one on the clock)
second, and history is issued whatever contacts got back. Meta's answer to each sync is one of:

| Meta's answer | Recorded as | WABA |
| --- | --- | --- |
| 2xx | Meta's `request_id` (or `accepted`) | `active`, coexistence `initiated` once both are answered |
| `2593107` (already synced) | `unavailable:already_synced` | `active`, coexistence `unavailable` |
| `2593109` (sharing off), on either sync | `unavailable:history_sharing_off` | `active`, coexistence `unavailable` |
| A permission refusal: `#10` ("Application does not have permission for this action") or `#200`-`#299` | `unavailable:not_permitted\|Meta #10: <message>`; `coexistence.error` repeats Meta's code and message | `active`, coexistence `unavailable` |
| Anything else: throttling (`#4`, `#80007`, `#130429`, `#131048`, `#131056`, `#133016`, HTTP 408/425/429), Meta's own errors (`#1`, `#2`, `#131000`, `#131016`), token errors (`#190`, 401), `2593108` (window closed), a 5xx, a timeout, a dropped connection | nothing: issued and unconfirmed | `failed`, `coexistence_unconfirmed` (below) |
| `#100`, `#131008`, `#131009` (Meta rejected the request's shape) | same as above, and logged with `level: "error"`, `suspect: "eccos_request"`: most likely an Eccos bug | `failed`, `coexistence_unconfirmed` |

The list of settling answers is an allowlist (`classifyGraphError` in
`apps/gateway/src/meta/graph-error.ts`), because a settled sync is never issued again and no RPC
undoes it. A refused sync is settled, not failed: Meta said no, so the data is not coming. The WABA
goes `active`, its held webhooks are released, and a re-check sends nothing (the request id is set,
so the sync is never re-issued; Meta's answer stays in it). The number receives messages, but a
`#10` on the syncs often comes with sends failing with `#10` / `2593184` until a previous provider's
credit line is removed: see the troubleshooting page ("Sending fails with #10 or 2593184").

Two failures are terminal by design and need a human:

| `provisioningError` on the WABA | What happened | What to do |
| --- | --- | --- |
| `coexistence message-history sync window expired (24h); …` | The 24-hour window closed with the sync not initiated. Meta would answer `2593108`, so Eccos does not even send it. | Offboard the customer and re-run Embedded Signup. The reconnect starts a fresh window automatically. |
| `coexistence sync was issued but not confirmed by Meta …` | A sync request was sent and no answer came back. It may well have been processed, so Eccos will **not** send it again — a duplicate is Meta's `2593107`, which the saga would record as already synced, hiding whether it ever ran. The other sync was still issued. | Offboard the customer and re-run Embedded Signup. The console has no retry button, deliberately; see the narrow recovery below. |

The sentences above are for operators and stay in the API and the logs. The console never shows
them: it builds customer wording from the structured state (`status`, `coexistence.status` and the
sync request ids) in `apps/dashboard/src/lib/provisioning-copy.ts`, says plainly what happened and
what the customer keeps, and sends the customer to Eccos support (and not to a second workspace)
only when an operator has to act.

Pressing "re-check" on such a WABA is safe — it re-runs the saga, which refuses to re-issue a spent
sync and lands back on the same message. It does issue a sync that was never started, if the window
allows: a WABA that failed on a contacts `#10` before this behaviour shipped gets its history sync
from a plain re-check inside the 24-hour window. Outside the narrow recovery below, only a genuinely
new Embedded Signup handoff clears it.

Each non-2xx answer is logged as `coexistence_sync_failed` with Meta's status, code, subcode,
message and `fbtraceId` (Meta support asks for it). In narrow cases an operator can recover without offboarding, with these RPCs over a remote
binding (each call, including a refused reset, is logged with its ids). Both act only on a `failed`
WABA with a sync issued and unconfirmed. Since the saga settles explicit refusals itself, that is
a sync Meta did not answer, or a WABA that failed on a `#10` before this behaviour shipped
(2026-11, e.g. WABAs `559514547225729` and `746820942515229`):

- `GatewayRPC.resetUnconfirmedCoexistenceSync(wabaId, accountId, syncKind)`, then `reconcileWaba`.
  Only when the log shows an explicit 4xx refusal from Meta (the pre-2026-11 rows). Never after a
  timeout, a lost answer or a 5xx, where the first request may have landed. Refused (it throws) on a
  WABA with more than one phone: Meta's once-only rule is per phone and the log does not record
  which phone accepted.
- `GatewayRPC.settleCoexistenceSyncNotPermitted(wabaId, accountId, syncKind)` records the sync as
  `unavailable:not_permitted` (the console words it like a refusal), and the next `reconcileWaba`
  moves on to the other sync, or activates the WABA when the other one is already answered. It
  cannot be undone: afterwards neither settle nor reset applies, and the sync can only be re-issued
  through a new Embedded Signup. On a WABA that failed on `#10` before history was issued, run it
  for `contacts` and `reconcileWaba` **inside the 24-hour window**, so history still goes out (a
  re-check alone already issues history; the settle is what lets the WABA become `active`). On a
  multi-phone WABA it marks the whole sync unavailable even if another phone accepted.
- **Outside the 24-hour window, a row whose history sync never started can only be recovered by a
  new Embedded Signup.** `settleCoexistenceSyncNotPermitted(…, "history")` returns `false` there,
  because nothing was issued to settle, and the WABA reads `expired`.
- `GatewayRPC.diagnoseWaba(wabaId, accountId)` returns Meta's read-only view of the token, WABA and number.
- `GatewayRPC.getCopilotDiagnosis(wabaId, accountId)` is the same view reduced to codes and booleans (no
  Meta text, user or asset ids, phone number or recipients), plus the send block code, the last failed
  sends' codes and the coexistence syncs. It is what the support copilot reads, and the quicker read for a first look.
- `GatewayRPC.resetWabaSubscription(wabaId, accountId)` deletes and re-creates the app's `subscribed_apps`
  entry. Use it when `diagnoseWaba` lists the subscription but the app's `health_status` says it is "not
  subscribed to the message webhook" and no webhooks arrive; the console's Re-subscribe only POSTs.
- `GatewayRPC.removeWaba(wabaId, accountId, options)` removes a WABA and its phones from the account;
  see [Removing a WABA](#removing-a-waba).

While a WABA is `failed`, Meta's webhooks for it are held (up to 5000 events, 3 days), not dropped. They
are ingested and forwarded when the WABA becomes `active`, after a `reconcileWaba` or a new Embedded
Signup. Past 3 days they are deleted.

### A number that turned out not to be a coexistence number

A third outcome is **not** a failure and needs no remedy. When the verification above says the
number is an ordinary Cloud API number, no sync is issued, the WABA provisions **`active`**, and its
coexistence status becomes `not_coexistence`. The console says so under the numbers table ("No
WhatsApp Business app history"). The number sends and receives normally; what it does not have is
the customer's existing WhatsApp Business app chats and contacts, and it never will without a fresh
onboarding that Meta actually runs as coexistence. Nothing here should be retried or offboarded —
tell the customer, and do not leave anyone waiting for history that is not coming.

A WABA in this state never ages into `expired`: it owes nothing, so the 24-hour clock has nothing
to run out on.

Where the state lives, on the control plane's `wabas` row: `onboarding_type` (what was requested),
`coexistence_verified_type` (what Meta reported, null until it has been read),
`coexistence_sync_status` (`not_applicable` / `pending` / `initiated` / `unconfirmed` /
`unavailable` / `not_coexistence` / `expired`), `coexistence_sync_error` (operator text, with
Meta's code and message for a refusal), `coexistence_sync_deadline_at`, `contacts_sync_started_at` +
`contacts_sync_request_id`, and `history_sync_started_at` + `history_sync_request_id`. The `*_started_at` columns are written
*before* each request goes out — that is what makes the once-only rule safe — and the request ids
are Meta's support references, worth quoting in a support ticket (Question Topic "WABiz: Cloud API",
Request Type "Coexistence Data Synchronization APIs and Webhooks").

Note that a 200 on the history sync means Meta *accepted* the request, not that history will
arrive: a business that turned history sharing off surfaces later as `2593109` on the `history`
webhook.

### The same customer connecting from a second workspace

Embedded Signup for a WABA another account already holds ends in `owned`, and nothing is
registered. The gateway's RPC answer carries the holding organizations (`ownerOrganizationIds`);
the console server keeps only one the signed-in user is a member of, tells them the number is
already in "their workspace <name>" with a button to open it, and drops the ids before the
browser sees them. A user who is not a member is told only that another workspace holds it.
The new workspace stays, empty. Nothing in it needs cleaning up.

## Removing a WABA

Workspace owners and admins remove a number themselves: on the console's Numbers page, the row's
menu → **Remove number**, or **Remove** on a disconnected WABA. A user who set up two-factor confirms a fresh
code (step-up row `remove-number`). That calls `GatewayApi.removeAccountWaba(wabaId, accountId)`, which
runs the same removal as the operator call below; the console's confirmation stands in for
`confirmActiveWabaId`, so an active WABA is removed too. It removes the whole WABA, every number on
it. The console logs an audit line (`action = waba_remove`, ids and the phone count), also when it
is refused or fails.

When a customer has to onboard the same number into a new WABA (for example, the old one is stuck
with a previous provider's credit line, Meta `#10` / `2593184`), the old WABA blocks it: it still
counts toward `mayAddNumber`, so a `setup` account cannot add the number, and the phone ownership
check refuses a `phone_number_id` registered to another WABA. Such a WABA usually provisioned
`active` (receiving works, sends fail), so confirm the id in the error, then call
`GatewayRPC.removeWaba(wabaId, accountId, { confirmActiveWabaId: wabaId })` remotely.

Remove it **right before** the customer runs Embedded Signup again: from the removal on, Meta's
webhooks for the old WABA are dropped (answered 200 and ignored), not held.

- **Removed:** the control plane's `wabas` row and its `phones` rows. The console stops listing the
  WABA, `mayAddNumber` and billing stop counting its numbers, and the `/v1/wabas/<id>`
  routes and console RPCs answer as for a WABA the account does not own (export and erasure
  included). Pending subscriber-secret claims for it are cancelled.
- **Stopped:** its pending scheduled sends are cancelled and its running broadcasts stopped, in its
  Durable Object (`waba_removed.stopped` has the counts; null when that call failed, and then they
  wait for a token that never comes and expire).
- **Kept for 30 days, then purged** (at once in a [relay-only](#relay-only-storage) account): the WABA's Durable Object (history, contacts, deliveries,
  forwarding URL and secret) and its R2 media under `waba/<wabaId>/media/`. The removal leaves a
  tombstone in the control plane (`waba_removals`: WABA id, account id, `removed_at`). If the **same
  account** registers the same WABA again within 30 days, the tombstone goes and everything still kept
  comes back. After 30 days with nobody registering it, the cron deletes the Durable Object's storage and
  the media (`waba_purged`). If **another account** provisions the same WABA, at any time, its first
  provisioning attempt deletes all of it first, forwarding config included, before anything is
  configured (`waba_data_reset`). The data plane stamps its owner (`ops_state.owner_account`) at
  provisioning, so this holds for later removals too. One provisioned before this existed carries no
  stamp: with no tombstone either, its data is deleted when an account connects the WABA for the first
  time, and kept when an account that has it connected, or had it within the 30 days, reconnects. Until the purge, the conversation window of the
  account that removed it goes on running, for every account that has one, and so do the terms of the forwarding
  buffer and the sync payloads. The first daily pass after deploying this deletes what WABAs already removed hold past
  their account's window; rolling back stops it but brings nothing back.
- **Removed before removals were recorded:** nothing deletes that data, as the control plane does not know it. The
  object logs `owner-mismatch` every hour or so while it has a queue; one without a queue logs nothing, so compare the
  objects of the `EccosGateway` namespace with the `wabas` and `waba_removals` rows. Then call
  `GatewayRPC.recordWabaRemoval(wabaId, accountId, removedAt)` remotely, with the account that had it and the date in
  milliseconds. Check the WABA and the account twice. It leaves the tombstone the removal would have, so the cron deletes everything 30 days after that date:
  **within minutes, and for good, if they have passed, or if the account is relay-only, whatever the date**. It refuses a registered WABA, answers `false` when a removal
  is recorded already, and logs `waba_removal_recorded`.
- **Unsubscribed, best effort:** after the rows are gone, the gateway sends
  `DELETE /<wabaId>/subscribed_apps` with the token the WABA held, so Meta stops sending its
  webhooks. A refusal (Meta already removed the access, the WABA is deleted) or a timeout is
  ignored and the removal stands; `waba_removed.unsubscribed` says which. A later Embedded Signup of
  the same WABA subscribes again.
- **Not touched:** the account's connect links, and the funnel clock (`connected_at`, `activated_at`). On a `setup`
  account, read `listAccountResources(accountId).account.funnel` afterwards: inbound traffic on the
  stuck WABA may have started the activation window while sends never worked, and that is settled
  with the billing tooling, not by removing WABAs.
- **Guards:** a WABA the account does not own returns `false` and changes nothing. An `active` WABA
  with phones is refused (it throws) unless `confirmActiveWabaId` repeats its id, so a typo or an
  edited command cannot cut off a live number. A `pending` WABA whose provisioning attempt still
  holds its lease is refused (the operator call throws, the console's answers `provisioning`); retry
  after a minute. Every call is logged as `waba_removed` (with the removed `phoneNumberIds`, `by`,
  `unsubscribed` and `stopped`) or `waba_remove_refused` (with the error).

## Disconnected WABAs

A WABA is `disconnected` when it was `active` and Meta stopped letting Eccos use it. Two sources
mark it, both only on an `active` row:

- **Meta's `account_update` webhook**, at once
  ([reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/account_update)):
  `ACCOUNT_DELETED` → `account_deleted` and `DISABLED_UPDATE` with `ban_info.waba_ban_state =
  DISABLE` → `account_disabled`, both naming the WABA in the entry id. `PARTNER_APP_UNINSTALLED` →
  `app_uninstalled` and `PARTNER_REMOVED` → `partner_removed` name it in `value.waba_info.waba_id`,
  and mark it only when `waba_info.partner_app_id` is this deployment's `META_APP_ID`: otherwise the
  event may be about another partner, so the gateway reads Graph for that WABA at once instead
  (`action: check`). Meta's examples of `PARTNER_REMOVED` carry no `partner_app_id`, so in practice
  it always goes through Graph. An event older than the WABA's last provisioning (`provisioned_at`)
  is about an earlier onboarding and is ignored. A `DISABLED_UPDATE` with `REINSTATE` makes a WABA
  disconnected for `account_disabled` active again and records the lift's time (`reinstated_at`); a
  `DISABLE` older than that, delivered late, changes nothing. Every other event
  (`ACCOUNT_VIOLATION`, `ACCOUNT_RESTRICTION`, `PARTNER_ADDED`, `ACCOUNT_OFFBOARDED`, ...) changes
  nothing, and every one is logged as `webhook_account_update`.
- **The daily Graph read**, in the five-minute cron after the funnel's timers and mail: up to 20
  active WABAs per run, each read with `GET /<wabaId>?fields=id` and its own token, about once a day
  (a day plus up to six hours, so WABAs connected together drift apart; skipped in the day after it
  was provisioned). Errors are read through the shared `classifyGraphError`
  (`apps/gateway/src/meta/graph-error.ts`): its `token` class (`#190` or HTTP 401) →
  `token_invalid` and `permission` (`#10`, `#200`-`#299`) → `no_permission` are definitive, and so is
  `#100` with subcode `33` → `not_found`; the WABA is read again an hour later and the second
  definitive failure in a row disconnects it. Anything the classifier calls transient (5xx,
  timeouts, throttling, Meta's own errors) and any other request error counts for nothing (read
  again in an hour), and a 2xx resets the count.
  Logged as `waba_meta_check`.
- **Phone status (`coexistence_lapsed`).** After `GET /<wabaId>?fields=id` returns 200, the same
  `GET /<wabaId>/phone_numbers?fields=id,quality_rating,whatsapp_business_manager_messaging_limit,status,platform_type,is_on_biz_app`
  read stores each registered number's Cloud API status (`apps/gateway/src/phone-status.ts`, no extra
  Graph call). `DISCONNECTED`, `ON_PREMISE` and `is_on_biz_app: true` together are a drop; the first
  schedules a re-check in an hour and the second in a row (under 6 hours apart) confirms it. Any
  other whole reading ends the drop, and one with a field missing changes nothing. The WABA becomes
  `disconnected` (`coexistence_lapsed`) only when every registered number is confirmed dropped; with
  another one connected it stays `active` and the proactive alert names the dropped number. For
  7 days the cron reads a lapsed WABA every hour and reactivates it (`waba_reinstated`, and
  `waba_connected` for accounts that get [notices](#notices)) once a number answers `CONNECTED`/`CLOUD_API`, if the plan
  allows it. After that only **Re-check**, which reads Meta and never revives a number still
  dropped, or **Reconnect** brings it back. A ban, a removal or a refusal from Meta replaces the
  lapse as its reason.
- **Several drops at once.** When numbers of two or more WABAs start dropping within 6 hours, that
  is more likely Meta than the customers: none is confirmed, nor emailed, until its drop has lasted
  6 hours. Logged as `waba_phone_drop_held`, with one Telegram ops alert a day (shared with the next).
- **Mass-failure guard.** When two or more active WABAs of one run are refused definitively, that is a
  platform problem (the app, its secret, a Meta incident), not customers leaving: none of them is
  counted, all are read again in an hour, the run logs `waba_meta_check_suspended`, and one Telegram
  ops alert goes out at most once a day. A single disconnect raises no alert; its log line is the
  record.

While disconnected: **only sends are refused** (the API, the console, scheduled sends, which wait
and expire, and broadcasts, which halt as "no longer connected"). Inbound webhooks are ingested and
forwarded exactly as for an active WABA, because Meta may still deliver (an expired token, for
example), and history, logs and export stay readable. The console shows it on Numbers with the
reason, the time, **Re-check**, **Reconnect** (the add-number fork) and **Remove**. The row keeps
`disconnected_at` and `disconnect_reason`.

**Billing and `mayAddNumber`.** A disconnected WABA stays billed, like an active one, until it is
removed: billing would otherwise prorate it down on the disconnect and charge it again on a
reconnect in the same period (`billing/creem.ts`). `mayAddNumber` counts every number registered to
the account, whatever its status, until it is removed. Reconnecting the same WABA never needs a free
slot (a registration always keeps the WABAs and phones the account already has); a `setup` account
that wants a different number removes the disconnected one first, which frees the slot.

**Recovery.** **Re-check** (the console, or `reconcileWaba`) re-runs provisioning from
`disconnected` just as from `failed`: for a false positive (Meta still serves the WABA) it ends
`active`, and if Meta refuses it ends `failed`. A new Embedded Signup of the same WABA (Reconnect)
re-registers it as `pending` and clears the disconnection.

**Notices.** On an account that gets [notices](#notices), both sources,
a lifted ban, and a `coexistence_lapsed` reactivation queue one (`waba_disconnected`,
or `waba_connected` after `REINSTATE` or `coexistence_lapsed` recovery) in the same control-plane
transaction, in `waba_notice_handoffs`; other accounts get
none. It is handed to the WABA's Durable Object at once and, when that fails (`handoff-failed`
logs), by the five-minute cron, backing off from 5 minutes up to 6 hours. A WABA's later notices
wait behind its failing one, so they arrive in order, while other WABAs' go on. One not handed over
within 7 days is dropped (`notice-dropped` warns, with `accountId`, `wabaId` and `type`). Removing
the WABA drops the ones not handed over and sends nothing.

**A number added after onboarding.** Meta delivers a number added in WhatsApp Manager to an active
WABA before Eccos registers it. The webhook holds its batches in the WABA's Durable Object and, at
most once per 15 minutes per WABA, reads `GET /<waba_id>/phone_numbers` with the WABA's token off the
response (`phone-reconcile.ts`). `adoptLatePhones` registers each listed number the registry lacks
while `mayAddNumber` allows one more (a `setup`, `paused`, `closed` or `cancelled` account gets
none), never one another WABA has, and queues `waba_connected` with the new phones. The held batches
of adopted numbers are then ingested and the rest discarded; until the next window, an unknown
number's batches are ignored as `phone_not_registered`. A read that failed or found nothing to adopt
alerts ops at most once a day per WABA ([find it](#from-an-ops-alert-to-the-customer)). A WABA that
left `active` meanwhile, or one with a reconnect waiting in `wabas.reprovision` (Graph is not asked
with the token it may replace), keeps what is held and lets the next batch start another read: the reconnect's completion releases with its phones.
Only the run that started a reconcile ends it. The daily billing reconcile bills the new number. A
`disconnected` WABA's unknown numbers are ignored, as before.

**Reconnecting an active WABA.** A new Embedded Signup of a WABA that is `active` leaves it `active`
and sending on its current token and phones: the new ones wait, sealed, in `wabas.reprovision`, and
`provisioning_next_attempt_at > 0` marks the re-provisioning work that the cron and the callback's
kick claim like a pending one. On success the WABA switches to them and keeps `provisioned_at`, its
capabilities and its coexistence state; on a terminal failure it keeps what it had and shows the
error. Its gateway's configuration (primary number, callback) is written only once the switch commits,
keeping `CONNECTED_AT` (`reconnect-config-failed` warns when that write fails), and its connect
session is recorded then too. A number another WABA registered meanwhile stays with that WABA
(`reconnect-phone-taken`); one `adoptLatePhones` registered on this WABA after the reconnect was
recorded joins its phones, so the switch keeps it. A second reconnect while a claim holds the lease
waits for it, so removal stays refused; so does a new Embedded Signup of a `pending` WABA. A
disconnection drops the pending reconnect, and the daily Meta check skips a WABA being reconnected. The same token, callback and phones again provision nothing and only queue
`waba_connected`.

**Right after deploy.** Every active WABA is due for its first read, at 20 per run. WABAs whose
token Meta no longer accepts (a 60-day token from before System User tokens, for example) will be
disconnected about an hour after their first read: their sends already fail, and their inbound keeps
flowing. To see them beforehand, read `listAccountResources(accountId).wabas[].tokenExpiresAt` over
the service binding, the way `scripts/ops-billing.ts` reaches `GATEWAY` (`getPlatformProxy` with
`scripts/ops.wrangler.jsonc`), for each account (`listBilledAccounts` lists the billed ones; a
`setup` account is reached through its organization id with `getOrganizationAccountLink`). A value
in the past is at risk; `0` means it never expires and `null` that it was never read.

## Number capabilities

`waba.status` says whether Eccos is connected to a WABA. What the number has *proven* it can do
lives next to it, in five `wabas` columns, and reaches the console, `listAccountResources` and the
MCP `numbers_list` as `capabilities` plus one `readiness` word (`pending`, `failed`,
`disconnected`, `send_blocked`, `send_unverified`, `ready`):

| Column | Written when |
|---|---|
| `receive_verified_at` | The first `reply`, `message`, `echo` or `message_echo` the WABA's Durable Object ingests. Once. |
| `send_state` = `verified` | A `delivered` or `read` status of one of Eccos's own sends (`outbound_messages`). Never a 200 or a `sent` status. Clears `send_block_code` and `send_suspect`. |
| `send_state` = `blocked`, `send_block_code` | A send refused at once, or a `failed` status of an own send, with `10`, `2593184`, `131042`, `131031` or `368`. Recipient, window, template and rate codes change nothing. |
| `send_changed_at` | Each change, at the evidence's own time (Meta's on a status): older evidence never undoes newer. |
| `send_suspect` | Provisioning ends `active` with a coexistence sync recorded `unavailable:not_permitted`. Only a hint: the console shows the billing check. |

A registration (connect, reconnect) resets all five: a new connection has proven nothing.
Re-check does not. The data plane notes evidence as events arrive and reports it to the control
plane on its next alarm (`capability-evidence.ts`), so a change shows within seconds. Only an
`active` WABA takes evidence.

**What it gates.** Single sends (the API, the inbox, console tests) always go to Meta: Meta refuses
`#10`/`2593184` without charging, and the first one delivered heals the number. Each send answer
carries `X-Eccos-Send-State` (and `sendState` in the API's 200 body and the console's results).
Broadcasts and scheduled sends need `verified`: creating one answers `409 send_not_verified` or
`send_blocked`. A pending scheduled send that falls due meanwhile is held, not spent, with
`heldReason` set; it is retried every 30 seconds and goes out on the same alarm that verifies the
number, or expires at its `expires_at`. A running broadcast waits while the number is only
unverified and halts (`haltReason` names the code) once it is blocked.

**Backfill, once after deploying.** WABAs connected before this start `unverified`, so their bulk
sends stop until a delivery proves them. `scripts/ops-capabilities.ts` (same remote binding as
[Billing status](#billing-status)) prints, for every WABA, the evidence its history holds (latest
inbound, latest delivered own send, latest blocking code, the activation trigger, a coexistence
`#10`, pending scheduled sends and running broadcasts) and what it would write:

```bash
bun run ops:capabilities            # read-only table
bun run ops:capabilities --apply    # writes evidence-backed values only
```

`--apply` writes only what the evidence shows, through the same path as the data plane
(`GatewayRPC.applyWabaCapabilities`): `operator decides` rows are left `unverified`. Look first at
rows marked `LOSES BULK`, which have queued scheduled sends or a running broadcast: ask the customer
to send one message, or write `verified` for that WABA with `applyWabaCapabilities` once you have
seen a delivered message in Meta's own tools. Messages and statuses come from the conversation
store (as far back as the account's conversation retention); a send Meta refused at once only from
the outbound log (the content window, 30 days).

## Proactive alerts

The gateway's cron (every 5 minutes) looks for the Meta blockers customers tend to miss and turns
each into a banner above every console page and one email to the workspace's owners and admins
(eccos-vocc.14, `apps/gateway/src/proactive-alerts.ts`). Off until `PROACTIVE_ALERTS_ENABLED=true`
on the gateway; it uses no AI and does not depend on `COPILOT_ENABLED`.

| Category | Raised when | Clears when | Banner links to |
|---|---|---|---|
| `send_blocked` | the WABA's send state is `blocked` with a code in `SEND_BLOCK_CODE_LIST` (`10`, `2593184`, `131042`, `131031`, `368`) | a send is delivered | the number's test sheet with the fix (`/numbers?wabaId=…&test=…`) |
| `access_denied` | a send failed with `#131005` since the last delivered one (within 7 days), and either no echo burst came before the first refusal (no hour with 20 or more Business app echoes in the 24 h before it), or a refusal came 24 h or more after the first | a later send is delivered, or 7 days pass with no refusal | `/messages?status=failed` |
| `webhook_failing` | a forwarding target exists and either the last 3 finished batches all failed (the latest within 24 h), or a batch's current retry cycle started over 6 h ago (`retry_started_at`, its first failed attempt since it was last queued or its forwarding URL changed, never its arrival) | a batch is delivered, or the target is removed | `/deliveries?status=failed` |
| `waba_disconnected` | the WABA is `disconnected` (code: the reason) or `failed`, or an `active` WABA has a registered number confirmed dropped off the Cloud API twice in a row (code: `coexistence_lapsed`) | it is `active` again with no confirmed dropped number, or removed | `/numbers?wabaId=…` |
| `connect_failed` | two connect attempts within 7 days ended with a Meta error code (Embedded Signup session event, from the console or a connection link) and no WABA connected after them | a WABA connects (which forgets the errors), or they age out | `/numbers`, where a retry shows the fix card for Meta's error |

**Why these thresholds.** `#131005` after a burst of identical messages from the Business app is
WhatsApp's 24 h spam restriction, which lifts on its own; without the burst, or still failing past
24 h, it is usually billing tied to a previous partner (the `previous-partner-billing` playbook). One
dead-lettered batch already took six attempts over about 65 minutes (`backoffMs`), so three in a row
rule out a deploy or a blip; a batch still retrying 6 hours into its cycle is the circuit holding
everything. The burst is looked for across the day before the first refusal because Meta restricts
right after it, but the first Cloud API send can come hours later.

**Connect errors cannot be forged into an alert.** The session event comes from the browser, so the
gateway keeps an error only when it can charge it to a connect attempt it started for the account
(an unexpired, unconsumed `connect_states` row no other error was charged to) and its Meta session
reported none before; at most 10 are kept per account. On a connection link each attempt is a real
`start`, which that link's own limit already caps.

**Who gets them.** Billing on, an account that has connected a number (`connected_at` set; `0` is one
that connected before the funnel), an active organization, billing that allows sends (not `paused` or
`closed`), and no suspension. An account that stops qualifying has its alerts cleared. Never-connected
accounts are left out on purpose: a first-time connector already gets `funnel-recovery`, and alerting
it too would mail twice.

**Seven days.** One row per account, WABA (`''` for account-wide) and category in `proactive_alerts`.
A condition with no raise in the last 7 days is raised afresh: undismissed, and one email queued in
the funnel outbox under `proactive_alert:<category>:<waba>:<raisedAt>`. One back within the week
reopens the same alert with its dismissal and no email. A dismiss (a member who may operate; viewers
see no ×) hides that raise for the whole workspace; a condition still there a week after its raise
comes back. The banner rides on the root loader's dashboard read, so it costs the console no call.
An email not sent before its alert clears, or a day after it was queued, is dropped; with the flag
off, queued ones wait unsent (the flag is the email's kill switch too). The cron reads
each eligible active WABA's data plane for the two data-plane categories; a WABA whose read fails
keeps them as they were. Logs carry ids, the category and the code only.

A cron step that fails, this scan included, logs its `area` and `event` (`alerts`, `scan-error`) with
the error's name and scrubbed message. The next steps still run.

**Copilot.** `alertPlaybook()` (`apps/dashboard/src/lib/proactive-alerts.ts`) names the playbook
entry for each alert, for when the copilot entry beside each banner (`CopilotEntry`, shown once the
widget is ready) can open on a specific entry; today it opens the copilot generically.

## Contract acceptance

The console records which contract version each workspace accepted, and who did it, in the auth D1
table `contractAcceptance` (configuration: [deployment.md](./deployment.md#contract)). One row per
workspace and version, written by the server; the first one stays and none is ever updated. Read it from
`apps/dashboard`:

```bash
# Who accepted, newest first
wrangler d1 execute eccos-auth --remote -c wrangler.production.jsonc --command \
  'SELECT a."organizationId", o."name" AS workspace, a."version", u."email", a."userId", a."locale",
     datetime(a."acceptedAt" / 1000, '"'unixepoch'"') AS accepted_utc
   FROM "contractAcceptance" a
   LEFT JOIN "organization" o ON o."id" = a."organizationId"
   LEFT JOIN "user" u ON u."id" = a."userId"
   ORDER BY a."acceptedAt" DESC'

# Workspaces that have not accepted a version
wrangler d1 execute eccos-auth --remote -c wrangler.production.jsonc --command \
  'SELECT o."id", o."name" FROM "organization" o
   WHERE NOT EXISTS (SELECT 1 FROM "contractAcceptance" a WHERE a."organizationId" = o."id" AND a."version" = '"'<VERSION>'"')'
```

`locale` is the browser's console language at that moment: `es` is offered the Spanish contract, the
others the English one. A tab left open while another one changed the language can differ. The joins are `LEFT`: a row outlives the user or the workspace it names. The output holds
emails and names: keep it off shared disks.

A workspace has no row when it was created while the contract was off or under an older version, when
its form showed another version than the current one, or when the write failed (Sentry: `area: contract`,
`event: accept-on-creation-failed`). In every case its owner gets the dialog. Each new row also
writes one `contract_accept` audit line, with ids, version and locale only.

Messages, the API, the MCP, forwarding and billing never read this table.

## Usage

Each outbound row stores where the send came from in `source`: `api` (`POST /v1/.../messages`),
`console_reply` (the conversation composer), `console_test` (the console's test sends and its
template sheet), `mcp`, `broadcast` or `scheduled`. A broadcast or scheduled send created through
the HTTP API counts as `api`; `broadcast` and `scheduled` are the console's. Rows from before the
column read `unknown`. Nothing of it reaches Meta or a subscriber.

`scripts/ops-usage.ts` (same remote binding as [Billing status](#billing-status), plus
`apps/dashboard/wrangler.production.jsonc` for the auth D1) prints one row per active WABA: its
organization, billing status, last console sign-in, whether a webhook is set, the last 7 days of
accepted sends by source, customer messages, WhatsApp Business app echoes and forwards
(delivered/failed), and a `profile` read from the last four weeks
(`GatewayRPC.reviewUsage`, `usageProfile`):

```bash
bun run ops:usage
```

A profile is a habit in at least two of the four weeks. `gateway`: a delivered forward or 5 API
sends. `workspace`: 3 console replies, or a broadcast or scheduled send from the console. `both`,
or `none`. Someone who only reads the inbox and answers from the WhatsApp Business app reads `none`:
only `lastSession` hints at it. The output holds organization names and ids, never phone numbers
or content: keep it off shared disks.

## Channels

`scripts/ops-channels.ts` prints, per week and channel, how many sessions visited eccos.chat or
docs.eccos.chat and how many sent the sign-up form (`visits/sign-ups`):

```bash
bun run ops:channels        # 8 weeks; `-- 12` for 12
```

It reads Umami with `UMAMI_USER` and `UMAMI_PASS` (a view-only account is enough), from the
environment or `~/.config/umami-api/env`. A session's channel is its first `utm_source` or outside
referrer. Umami's own channels count ChatGPT as direct, because it sends a `utm_source` and no
referrer. Sessions that sign in without signing up, and the towns that are only a data center, are
left out.

`unknown: site` came to a page of ours with no source. `unknown: console` signed up with no visit to
the site in the same session: someone passed them the link, or they had seen Eccos on another device.

What the numbers miss:

- A new account made with Google from `/signin` counts as a sign-in, so its session is left out here
  (`ops:channel-accounts` counts it).
- A customer already signed in to the console who opens the site or the docs counts as a visit.
- A tagged link straight to the console shows as `0/1` if they sign up, and not at all if they leave.
- Umami keeps a session for a calendar month and it counts in the week it began, so a past week can
  still gain sign-ups. In the first week shown, a session that began earlier may have lost its source.

A sign-up here is a form sent, not a verified account.

`bun run ops:channel-accounts` counts accounts instead: per channel, how many were created in those
weeks, verified their email, are connected and pay. `connected` is an active WABA today, even with
sends paused; `paying` is that and an `active` or `past_due` subscription, so not `cancelled` or
`open`. People invited to a workspace are left out.

It matches each account to the session that sent the form, or pressed Google on either page, just
before it was created. With none, or more than one possible match, it is `unmatched`: so are blocked
trackers and Do Not Track. Set `ANALYTICS_EXCLUDE_USER_IDS`, a comma-separated list like the
console's secret, to leave out our own accounts and anyone who objects to the analytics (privacy
policy 8.2). It also needs `apps/dashboard/wrangler.production.jsonc` and the remote binding of
[Usage](#usage).

The privacy policy (4.2) covers relating the two. Keep it to the totals it prints: store no channel
per account.

## Follow-ups

- No alerting is wired up (no email/Slack/PagerDuty on sustained `readiness_check` 503s or a
  growing `deliveries.failed` count) — currently that requires an operator to actively watch
  `wrangler tail` or the dashboard.
- Bulk delivery replay ("retry all failed") isn't implemented — see the DLQ section above.
- The coexistence sync state above is not surfaced in the operator console beyond
  `provisioningError`: the deadline and the per-sync request ids exist on the WABA row but are not
  in the `@eccos/gateway-contract` RPC surface yet, so there is no "12h left to sync" indicator.
