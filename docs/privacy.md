# Privacy & data handling

Eccos can run as self-hosted single-tenant software or as an account-scoped Workers deployment.
The operator is the data controller for the data it stores, and a Cloud deployment is responsible
for isolating each account's WABAs and phones. This document describes, based on the actual code,
what personal data Eccos stores, where, for how long, who can see it, and how an operator can
inspect, export, or delete it. It complements `docs/threat-model.md` (attack surfaces / mitigations)
and `SECURITY.md` (vulnerability reporting).

## 1. What data Eccos stores

Eccos is a message *gateway*, not a CRM. It stores a short relay buffer to normalize, forward, and
retry delivery of WhatsApp events. The Workers target also keeps the conversation history and its media
files, by default with no time limit, and the raw coexistence sync payloads for a fixed term (§2).

| Data | Contains | Table / store | Where |
|---|---|---|---|
| Inbound events | Business phone number id, WhatsApp phone number (`from`), Meta message id (`messageId`), **message text** (for `reply` events), and for other message types (`message`) the caption, location, contact cards, reaction or Meta media id they carry, timestamps | `inbound_events` | DO SQLite (Workers) / `bun:sqlite` (Bun target) |
| Outbound (sent) messages | Business phone number id, recipient phone number (`to`), the full outbound request JSON (which includes message content you asked Eccos to send), Meta transport message id, send status/error | `outbound_messages` | DO SQLite / `bun:sqlite` |
| Delivery/status/echo events | Business phone number id when Meta supplies it, Meta transport message id, delivery/read/failed status, error codes, or (for `echo` / `message_echo`) staff-sent reply text, captions and media ids from WhatsApp coexistence | `inbound_events` (statuses share the same table as replies) | DO SQLite / `bun:sqlite` |
| Conversations (`messages`, `contacts`, `conversation_reads`) | Per customer number: the customer's number (`wa_id`), every message in and out with its text or caption, the remaining normalized fields (media ids, locations, contact cards, reactions, errors), direction, status, and Meta's timestamps; the contact's name, once a history or app-state sync supplies one; the workspace's read position for the conversation | `messages` + `contacts` + `conversation_reads` | DO SQLite (Workers target only) |
| Forwarding queue (`deliveries`) | Business phone number id and a JSON copy of the batch of normalized events (`{ events: [...] }`) queued to POST to your subscriber, plus attempt count / last error | `deliveries` | DO SQLite / `bun:sqlite` |
| Media files | The bytes of images, audio, video, documents and stickers sent or received, as Meta serves them | `MEDIA` R2 bucket (`eccos-media`, EU), under `waba/<wabaId>/media/` | Cloudflare R2 (Workers target only) |
| Coexistence sync payloads | The raw, unparsed `history` (past chats, incl. media message metadata) and `smb_app_state_sync` (contacts: names and phone numbers) webhooks Meta sends once when a WhatsApp Business app number is onboarded. Each WABA stores only its own entries and, within them, only those two fields (rows captured before this filter existed hold the whole webhook), with the SHA-256 of the webhook as Meta sent it, the stored size, and arrival time | `sync_payloads` + `sync_payload_parts` | DO SQLite (Workers target only) |
| Onboarding/config metadata | Account/WABA/phone ownership, WABA callback URL, and Meta access token (AES-256-GCM sealed on the Workers target, `apps/gateway/src/token-crypto.ts`); plus `META_WABA_ID`, `META_PHONE_NUMBER_ID`, `DISPLAY_PHONE_NUMBER`, `CONNECTED_AT`, and (Workers target) an operator-rotatable subscriber URL/secret | Control-plane `accounts`/`wabas`/`phones` tables plus the WABA `config` table | DO SQLite (`apps/gateway/src/control-plane.ts`, `apps/gateway/src/gateway.ts`) |
| Health data answer | Whether the workspace handles health data regularly, as its owner answered, with that owner's user id and the time; and, per number, only whether its WhatsApp business category is health. Nothing else of the business profile is stored | Control-plane `accounts` (`health_data`, `health_data_by`, `health_data_at`) and `phones` (`health_category`) | DO SQLite (Workers target only) |
| Console identity (dashboard) | Name, email, password hash, sessions with IP address and user agent (7-day expiry), invitations, verification tokens, TOTP secret when enrolled, per-IP rate-limit counters | Better Auth tables (`apps/dashboard/migrations/`) | Auth D1 (`eccos-auth`, EU), separate from message data |
| Contract acceptance (dashboard) | Which contract version a workspace accepted: organization id, user id, version, console language, time. Kept when the user or the workspace is deleted | `contractAcceptance` (`apps/dashboard/migrations/`) | Auth D1 (`eccos-auth`, EU) |
| Console audit events | User id and email, organization and account ids, resource ids, outcome. No message content, customer numbers or secrets (`apps/dashboard/src/server/audit.ts`) | Worker structured log | Cloudflare Workers Logs |

Source of truth for the exact columns: `apps/gateway/src/gateway.ts` (`CREATE TABLE` statements)
for the Workers target, `src/db/client.ts` for the Bun target — the two schemas are effectively
the same content, minus the Workers target's extra `config` table and message-id dedupe indexes.

**Media files are stored.** The normalized event contract (`packages/core/src/types.ts`,
`WhatsAppCallbackEvent`) carries Meta media *ids*; the gateway downloads the bytes from Meta
after the message arrives. Images, audio, video, documents and stickers are kept in the Workers
target's EU-jurisdiction R2 bucket (`MEDIA`, `eccos-media`), one object per media id under the
WABA's prefix (`waba/<wabaId>/media/<mediaId>`), with its content type and SHA-256 as metadata.
The bytes are downloaded on the gateway's alarm, never in the webhook request. They are served only
to a signed-in member of the workspace that owns the WABA, at `/media/<wabaId>/<mediaId>`, with
private caching. No public URLs are issued and the bucket is not public. Each object follows the
conversation it belongs to: it is deleted when its message is pruned by the workspace's retention
window or when the number is erased (see the sections below).

**The gateway sends no analytics.** Its network calls are to `graph.facebook.com` (Meta Cloud API)
and to the operator's own `SUBSCRIBER_WEBHOOK_URL`, plus two opt-in operator integrations that are
off unless their secrets are set: Sentry error reports and Telegram operator alerts (§3).

**The operator console has one opt-in analytics integration (Umami).** It is on only when
`ANALYTICS_SCRIPT_URL` and `ANALYTICS_WEBSITE_ID` are set (dashboard `vars`; see
[`docs/deployment.md`](deployment.md)). When on, the browser loads that Umami tracker and sends
pageviews and funnel events whose properties are enums and Meta error codes, plus a pseudonymous
user id (first 16 hex chars of SHA-256 of `eccos:` + the user id) on signed-in pages. The tracker
does not link a visit made before signing in to that id. For Eccos Cloud,
`scripts/ops-channel-accounts.ts` relates the two by time when it runs: it prints totals by channel
and stores nothing. Every query parameter except `utm_*` is stripped from the URL and referrer
before sending. Users listed in
`ANALYTICS_EXCLUDE_USER_IDS` never load the tracker. Both are empty in the checked-in
`wrangler.jsonc`, and with either one empty nothing is rendered.

## 2. Retention

**Conversation history** (the messages and contacts a workspace's WhatsApp conversations are
made of) is kept until a number is erased or the workspace's window passes. The default is
**forever**. A workspace can choose to delete conversations after a window of 30 to 3650 days
in Settings; one whose owner says it handles health data keeps 90 days at most, or nothing in
relay-only storage. The window is stored once, on the account in the control plane
(`conversation_retention_days`), and each WABA's gateway applies it on its hourly sweep, or about once
a day on a WABA with no traffic, also in the 30 days after the workspace removes that WABA. A contact
from the phone's address book with no conversation goes when the window has passed since its last update. The
windows below apply only to the short relay buffer. A media file has the life of its message: when
the sweep deletes the last message that references a media id, the gateway deletes that R2 object
on the same alarm.

Both targets prune old relay rows on an ongoing basis; the Workers target uses a **split**
retention model so message content ages out before the operational audit trail does:

- **Workers target (`apps/gateway/`, the active v1 target):** `EccosGateway.alarm()`
  (`apps/gateway/src/gateway.ts`) sweeps with two windows:
  - **`CONTENT_RETENTION_DAYS`** (default **30**, clamped to **7–90**): past it, `inbound_events`
    and `outbound_messages` rows are **deleted**, and terminal (`delivered`/`failed`)
    `deliveries` rows are **redacted in place** — `payload` (the stored copy of the forwarded
    event batch, i.e. the message content) is emptied while `id`, `status`, `attempts`,
    `last_error`, `next_attempt_at`, `created_at`, `finished_at`, `last_duration_ms`, and the business
    `phone_number_id` survive. A `deliveries` row still **`pending`** past this window is
    **deleted outright**, not redacted: it was never forwarded, so redacting it would leave a
    row that still drains later and reaches the subscriber as an empty body. This covers events
    the gateway is *holding* because no forwarding target has been configured yet — the hold
    lasts a retention window, not forever.
    After this window no message content or contact phone number remains in the content tables
    (`inbound_events`, `outbound_messages`, `deliveries`) whether or not it was ever forwarded.
    The conversation store (`messages`, `contacts`) and the coexistence sync payloads below are
    outside this sweep: the conversation store is the record of the conversation itself, and its
    retention is the workspace's own window, not `CONTENT_RETENTION_DAYS`.
    A **broadcast** and its recipients (phone numbers, send status and whether each message was
    delivered, read or failed) are deleted when this window
    has passed since the broadcast ended (completed, cancelled or halted); one still running is kept, and stops 97 days after
    it was created.
  - **`DELIVERY_RETENTION_DAYS`** (default **90**): past it, the metadata-only terminal
    `deliveries` rows are deleted entirely.
  - **Coexistence sync payloads have fixed terms.** The raw copy (`sync_payloads` and
    `sync_payload_parts`) is deleted **30 days after it was applied** to the conversation store. One
    in which Meta reported an error, or that could not be applied, is deleted **90 days after it was
    read or given up on**. One still waiting is applied however old it is; if nothing will apply it any
    more (the WABA was removed, or its account is relay-only), it is deleted **90 days after it arrived**,
    or after an operator last had the payloads reprocessed. The messages and contacts
    built from it stay, under the workspace's window. A deleted payload leaves only the SHA-256 of
    its webhook, with no content, so a retry from Meta is not stored again. The raw
    copy is never forwarded to the subscriber nor included in the export. Per-number erasure
    deletes the applied ones at once (§6). The terms hold on a WABA with no traffic: its alarm stays
    armed for the next one due.

  Both are plain (non-secret) `vars` entries in `apps/gateway/wrangler.jsonc`; the Workers target
  uses only the split vars and has no tenant-wide retention setting. All values are guard-railed
  (`resolveRetentionDays()`): invalid values fall back to the defaults rather than feeding a
  destructive window. The sweep runs from the alarm that also drains the delivery queue,
  throttled to at most once an hour; while the drain is held for want of a forwarding target the
  alarm re-arms itself on that same hourly cadence so held content still ages out on a WABA with
  no traffic. A Durable Object with nothing pending and no sync payload stored arms nothing by itself:
  a cron visits each WABA about once a day and wakes the ones with something overdue, so rows there can
  outlive their window by about a day ([data-lifecycle.md](./data-lifecycle.md#a-waba-with-no-traffic)).
- **Bun target (`src/`):** `pruneOldRows()` (`src/delivery/forward.ts`) runs the equivalent three
  `DELETE`s using `cfg.RETENTION_DAYS` (validated by the Zod config schema in `src/config.ts`,
  `z.coerce.number().int().positive().default(30)` — set via the `RETENTION_DAYS` env var / `.env`
  entry). It's invoked at the end of every `processPending()` call, which itself runs both
  immediately after each inbound webhook and on a 5-second interval (`startDeliveryLoop`) — so
  pruning here is more frequent than the Workers target's alarm-driven cadence.

For schema/pruning mechanics and backup/restore guidance in more detail, see
[`docs/data-lifecycle.md`](data-lifecycle.md).

## 3. Data flow / third parties

```
WhatsApp user ──▶ Meta Cloud API ──▶ Eccos (webhook, HMAC-verified) ──▶ your SUBSCRIBER_WEBHOOK_URL
                                            │                                (HMAC-signed, your infra)
                                            ▼
                                     DO SQLite / bun:sqlite
                                     (inbound/outbound/delivery rows, 30-day default on Workers)
                                            │
                                            ▼  (read-only + a few operator actions, via private RPC)
                                   Dashboard Worker ──▶ operator's browser (Better Auth session)
```

Third parties that see this data, and why:

- **Meta / WhatsApp Cloud API** — the platform Eccos is built on; it necessarily sees every
  message, since it *is* WhatsApp's delivery infrastructure. Governed by Meta's own privacy terms,
  outside this repo's control.
- **Your subscriber webhook** (`SUBSCRIBER_WEBHOOK_URL`) — an operator-configured destination,
  typically the operator's own backend. Eccos forwards normalized events there; what that service
  does with the data is entirely the operator's/integrator's responsibility, not Eccos's.
- **Cloudflare** (Workers target only) — as the hosting platform, Cloudflare's infrastructure
  necessarily processes requests to/from the Worker and Durable Object storage, and (if
  `observability.enabled` in `wrangler.jsonc`) retains Workers Logs of whatever the app
  `console.log`s (see §5 and `SECURITY.md`). No data is deliberately sent to Cloudflare beyond
  what's needed to run the Worker/DO.
- **Umami** (console only, opt-in) — the analytics instance the operator configures, as described in
  §1. Eccos Cloud runs its own, self-hosted; nothing reaches it unless the `ANALYTICS_*` vars are set.
- **Sentry** (opt-in) — error reports from the gateway (`SENTRY_DSN`) and the console
  (`VITE_SENTRY_DSN`): error message, stack trace, request method and path. Headers, bodies, query
  strings, cookies and user identity are turned off (`dataCollection` in `apps/gateway/src/sentry.ts`
  and `apps/dashboard/src/lib/sentry.ts`). Nothing is sent unless a DSN is set; Eccos Cloud sets both.
- **Telegram** (gateway, opt-in): operator alerts (every caller of `sendOpsAlert`,
  `apps/gateway/src/ops-alert.ts`): the kind of problem, counts, status and reason codes, the event
  types and missing field names of dropped inbound messages, and a random reference. No account,
  WABA, phone number or business portfolio ids, workspace names, free-text errors, message content
  or phone numbers. The reference is paired with the ids only in the gateway's own logs. Off
  unless the three `OPS_TELEGRAM_*` secrets are set; Eccos Cloud sets them. Telegram has no EU
  adequacy decision, SCCs or EU–U.S. DPF certification, so nothing more may be added to an alert.
- **Mail provider** (console): verification, password reset and invitation emails go through the
  configured `MailSender` (`apps/dashboard/src/auth/mail-reccado.ts`): recipient address and
  template variables.
- **Fallback proxy** (Eccos Cloud only, not in this repo): while Spanish operators block
  Cloudflare addresses, the Eccos Cloud hostnames resolve to a Caddy proxy on a Hetzner server in
  Germany that terminates TLS and forwards to the Cloudflare edge, so console, API and Meta
  webhook traffic is decrypted in memory there. It keeps no access logs for those hostnames. The
  console trusts its visitor IP header only with a shared secret
  (`apps/dashboard/src/server/sigue-proxy.ts`).
- **No other third party is contacted by this codebase**: no mailing list, no license-check
  phone-home.

## 4. Operator access to stored data

The only way to *see* stored data (outside direct database access) is the operator console
(`apps/dashboard/`):

- It requires a **Better Auth** sign-in, and each user sees only the data of the organizations
  they belong to; the account is re-derived server-side on every request — see
  `docs/threat-model.md` §3.4. It answers only the host in `BETTER_AUTH_URL`; any other host,
  `*.workers.dev` included, gets `403`.
- It renders inbound message text directly: `apps/dashboard/src/routes/events.tsx`
  (via `eventReading()` in `src/lib/logs.ts`) reads `ev.text` off the stored payload and displays
  it in a table row, and the event inspection sheet
  (`src/components/logs/event-sheet.tsx`) shows the **whole stored event JSON verbatim** —
  deliberately, since "what did my receiver actually get" is the console's reason to exist, and a
  summary cannot answer it. The message sheet likewise shows the outbound request body as sent.
  So any member of the organization can read its message content for as long as it's
  retained — membership *is* the access-control boundary, there is no additional per-field
  redaction.
- The console **never** displays `SUBSCRIBER_SECRET` or an account API key — `getSubscriberConfig()`
  returns `{ url, hasSecret: boolean, lastForward }` only (`apps/gateway/src/gateway.ts`), never the
  secret value itself, and no RPC method returns an API key, `META_ACCESS_TOKEN`, or
  `META_APP_SECRET` at all (confirmed by reading every method on `GatewayApi` in
  `apps/gateway/src/rpc.ts`).

## 5. Data handling in logs

See also the "Data handling & logging" note in `SECURITY.md`. Concretely:

- **Workers target:** `apps/gateway/src/worker.ts` emits one structured JSON log line per notable
  route outcome via `logEvent()` — `{ time, level, event, correlationId, status, ...meta }`,
  where `correlationId` comes from Cloudflare's own `cf-ray` header (falling back to a random id
  locally). The `meta` field is typed as `LogMeta = Record<string, string | number | boolean |
  null | undefined>` — no nested objects, so a whole request/response body can't be logged by
  accident — and every call site in the file only ever passes ids, byte counts, booleans, or
  enum-like strings (`mode`, `path`, `bodyBytes`, `eventCount`, `messageType`, Meta's own
  `messageId`, `limit`/`count`, or the *names* of missing config keys). None of these calls log a
  phone number, message text, or secret value. This is backed by an explicit in-code comment:
  "Never pass message bodies, full phone numbers, tokens, API keys, or signatures."
- **Bun target:** unchanged from earlier — the entire non-test codebase under `src/` contains
  exactly two `console.*` calls: a boot message in `src/index.ts`
  (`"[eccos] listening on :${cfg.PORT}"`) and a delivery-loop error in `src/delivery/forward.ts`
  (`"[eccos] delivery loop error:", error`) — neither logs message bodies, tokens, or secrets.
- No webhook body, outbound request body, or secret config value is ever passed to `console.*`
  anywhere in `apps/gateway/`, `packages/core/`, or `src/`. The Workers target now enforces this
  with a type-level allowlist (`LogMeta`) at every call site; the Bun target relies on there simply
  being no logging of request/response bodies today. Neither is checked by an automated lint rule
  or test — keep this in mind when adding new logging to either target.

## 6. Delete / export

On the Workers target every export and erasure request is checked against the authenticated
account's WABA registry before the data-plane object is touched (the Bun target has a single
operator account).

**Export (Workers target):**
- `GET /v1/wabas/<WABA_ID>/export` returns everything retained: inbound, outbound, delivery,
  conversation (messages, contacts, phone ↔ BSUID pairs), held webhook batches (`held`, see
  [data-lifecycle.md](./data-lifecycle.md)) and non-secret config rows. It requires the owning
  account key. Export and erasure only check ownership, so they also work on a WABA that is not
  active (pending or failed provisioning, or `disconnected` when Meta removed Eccos's access; a
  disconnected WABA also stays readable in the console). The response is streamed in pages, one collection
  after another, so it is not one snapshot across collections, and a WABA can export once per
  `EXPORT_COOLDOWN_SECONDS` (default 900; `429` with `Retry-After` inside it). The RPC surface also
  exposes `exportData()` for the private dashboard binding: one snapshot, no cooldown.
- The paginated `listInbound`, `listOutbound`, and `listDeliveries` methods remain available for
  cursor-based reads. Export rows include the business `phone_number_id` when the event or send had
  a known phone.

**Delete (Workers target):**
- Normal operation removes relay-buffer content automatically after ~30 days and the remaining
  delivery metadata after ~90 (§2). Conversation history is not removed by that sweep: it stays
  until a number is erased, or until the workspace's window (if set) passes.
- **Removing a number** (Remove number in the console, or the operator's `removeWaba`) keeps the
  WABA's stored data for **30 days**, then deletes it all, media included. It comes back only if the
  same workspace connects the same account within those 30 days; another workspace connecting it
  gets none of it, because its data is deleted first
  ([data-lifecycle.md](./data-lifecycle.md#a-removed-waba)).
- <a id="erasure"></a>**Per-number erasure (GDPR Art. 17)** — `EccosGateway.eraseByPhone(phone)`,
  exposed as `GatewayRPC.eraseByPhone()` (operator RPC, service binding only) and as
  `POST /v1/wabas/<WABA_ID>/privacy/erasure` with body `{"phone": "+34..."}` behind the account
  API-key gate (the number travels in the body, never the URL, so it can't leak into request logs).
  It removes every stored trace of one customer and returns per-table counts as evidence of the
  erasure. `phone` may also be the customer's BSUID (`US.1349…`), for a customer Meta names by
  business-scoped user id. How it matches:
  - the input and stored numbers are normalized to digits-only and compared for exact equality —
    pass the full international number (`+34 600 00 00 00`, `34600000000`, … all match the same
    stored contact; a national short form does not); a BSUID is compared whole, and an event
    matches on its `fromUserId`/`toUserId` as well as `from`/`to`. A phone number and the BSUIDs
    Meta has paired with it (`customer_ids`, or a retained event that names both) are one
    customer: erasing either erases all of them and forgets the pairing. So is the wa_id Meta answered
    a send to that number with, when it differs (Brazil's ninth digit): erasing either form erases
    both, while the send and its message are still stored;
  - `outbound_messages` rows are matched on `recipient` and deleted; `inbound_events` rows are
    matched on the `from`/`to` inside the normalized event JSON (replies/echoes) and deleted;
  - status events (`delivered`/`read`/`failed`) carry only a Meta message id, no phone — they are
    linked through the message ids of the deleted outbound/echo rows and deleted too;
  - Meta's message ids encode the customer's number (`apps/gateway/src/message-id.ts`), so an event or a
    send that names nobody, as a delivered one in a relay-only account, is matched on its id and deleted;
  - `deliveries` batches (which can mix several numbers' events) are rewritten without the
    erased number's events; a batch left empty is redacted in place when terminal (the
    metadata row remains as erasure evidence) or deleted when still pending;
  - the conversation store's `messages` and `contacts` rows are keyed on the same normalized
    number and deleted outright (reported as `messagesDeleted` / `contactsDeleted`);
  - every raw coexistence sync payload of the WABA that was already read to its end is deleted, whoever it
    names: its content is in the conversation store, where other people's conversations stay as
    they were. Only the SHA-256 of each webhook stays, so a retry from Meta does not bring the
    copy back. The per-table counts do not include them;
  - media details that wait for their message (`history_media`) are deleted when they carry the id of
    an erased message, or of one skipped later because its customer was erased;
  - the number is recorded in `erased_numbers`, with that wa_id and the BSUIDs that a raw payload still to be applied
    pairs with it, so history and app-state sync data that is still held raw is not written back into
    the store when it is applied. An operator's restore of the WABA's data
    ([operations.md](./operations.md#restoring-a-wabas-data)) reads it too, and repeats the erasures made since.

  Known limitations: (a) a row that keeps only a Meta message id is matched on the number
  that id encodes, a format Meta does not document: an id without it, or an erasure by BSUID with no
  known phone pair, does not find that row, which expires with its retention window; (b) a phone number quoted inside the free text of *another*
  contact's message is not matched (that row is the other data subject's content); (c) erasure
  covers this gateway's storage only — events already forwarded to your
  `SUBSCRIBER_WEBHOOK_URL` live in your downstream system and must be erased there separately;
  (d) the media files of the erased messages are deleted from R2 in the same request, and a
  media object that cannot be deleted stays queued for the alarm, which retries it, and the
  erasure call reports the failure so it can be repeated; (e) a raw sync payload not applied yet, or
  parked because it could not be, is kept and can still contain the erased person until its own term
  (§2); (f) for a media message the business sent, Meta can deliver the caption and media id apart,
  naming no customer. While its message has not been stored nothing ties it to a person, so an
  erasure leaves it in `history_media`, which no conversation shows, until the workspace's window
  passes, or until the WABA's storage is deleted if there is no window; (g) a BSUID that nothing
  stored pairs with the erased number is not recognised as the same person.
- Beyond that there is **no full "purge everything now" action** in `GatewayApi`. To wipe the
  entire store immediately, an operator must either wait for the alarm-driven prune, or
  delete/reset the Durable Object (e.g. via a new `wrangler.jsonc` migration that deletes the
  `EccosGateway` class) — which also removes the `config` table (WABA id, phone number id,
  subscriber config) and requires re-onboarding.
- Since this doc was written, the operator console gained the Webhooks page
  (`apps/dashboard/src/routes/webhooks.tsx`), which reads `getSubscriberConfig()` and calls
  `setSubscriberConfig()` / `resubscribe()`. `getSubscriberConfig()` still never returns the
  secret value — `hasSecret` is its only trace, and the console can reveal only a secret it has
  not yet saved.
- **Cloud → self-host:** a customer takes their data with the export above and the media endpoint
  (`GET /v1/wabas/<WABA_ID>/media/<mediaId>`). What transfers, what does not, and the cutover steps
  are documented on [eccos.chat/migrate](https://eccos.chat/migrate) (guide source:
  `apps/site/src/page-content/migrate.html`). The export carries no Meta token, API key or signing
  secret; the new deployment uses its own.

**Export / delete (Bun target):**
- Simpler, because it's a plain file: `DATABASE_PATH` (default `./data/eccos.db`, see
  `.env.example`) is a single SQLite file. Export = copy the file, or `sqlite3 <path>
  ".dump"` / `SELECT * FROM ...`. Delete = stop the process and delete rows (`DELETE FROM
  inbound_events; DELETE FROM outbound_messages; DELETE FROM deliveries;`) or the file itself
  (it's recreated with schema on next boot — see `src/db/client.ts`).

## 7. Recommendations

1. ~~Make retention configurable (`RETENTION_DAYS`) rather than a hardcoded constant.~~ **Done** —
   and since split into `CONTENT_RETENTION_DAYS` (30, clamped 7–90) + `DELIVERY_RETENTION_DAYS`
   (90) on the Workers target, with payload redaction in between; see §2.
2. ~~Add pruning to the Bun target.~~ **Done** — `pruneOldRows()` now runs on every
   `processPending()` call in `src/delivery/forward.ts`; see §2. (Still the single
   window — split retention lands when the Bun target is retaken post-v1.)
3. ~~Support data-subject erasure requests without direct DO/SQLite access.~~ **Done** —
   `eraseByPhone` (RPC + `POST /v1/wabas/<WABA_ID>/privacy/erasure`) erases one number and returns evidence
   counts; see §6 — though the operator console has no per-number erasure UI yet (the dashboard
   currently exposes the subscriber-target settings and resubscribe only). The export of a WABA
   exists (§6). Remaining: a single "purge all now" operator action.
   Cloud → self-host cutover is guided by [eccos.chat/migrate](https://eccos.chat/migrate).
