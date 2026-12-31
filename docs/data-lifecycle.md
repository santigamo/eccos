# Data lifecycle

How Eccos creates its schema, how it prunes old rows, and how to back up / restore each
target. Covers **both** targets: the Cloudflare Workers target (`apps/gateway/` — Durable
Object SQLite, `apps/gateway/src/gateway.ts`) and the Bun self-host target (`src/` —
`bun:sqlite`, `src/db/client.ts`). Single-tenant v1: one gateway, one SQLite database, per
target.

## Schema: inline `CREATE TABLE IF NOT EXISTS`

Neither target has a separate migration runner. Schema is declared as idempotent DDL that
runs on every boot:

- **Workers target** — `EccosGateway`'s constructor (`apps/gateway/src/gateway.ts`) runs a
  block of `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` statements inside
  `ctx.blockConcurrencyWhile(...)` against the Durable Object's own SQLite storage
  (`ctx.storage.sql`), before the DO accepts any request.
- **Bun target** — `openDb()` (`src/db/client.ts`) does the same against a `bun:sqlite`
  file at `DATABASE_PATH`, calling `ensureSchema(db)` right after opening the connection.

This gets self-hosting down to "start the process" with no separate `migrate` step, which is
the right tradeoff for a single-tenant v1. **Limits:**

- `CREATE TABLE IF NOT EXISTS` only creates a table that doesn't exist yet — it never alters
  an existing table. Adding a column, changing a type, or adding a new index to an
  already-created table requires either a new statement guarded by its own check (e.g.
  `CREATE INDEX IF NOT EXISTS` for a net-new index) or an explicit `ALTER TABLE`, added by
  hand to the same boot-time block.
- There is no tracked "schema version" and no down-migration. Every deployment/host is
  assumed to be running against the latest boot-time DDL; there's no record of which
  historical shape a given database is in beyond "whatever `IF NOT EXISTS` has produced so
  far."
- It's correct only as long as every schema change stays additive (new tables, new nullable
  columns, new indexes). A destructive change (drop/rename a column, tighten a `NOT NULL`,
  change a primary key) is unsafe to express as boot-time DDL and needs an explicit one-off
  migration path (see below).

## Forward schema-migration policy

Until there's a real migration runner, changes to either schema follow this policy:

1. **Prefer additive changes.** New table → new `CREATE TABLE IF NOT EXISTS` block. New
   column on an existing table → guard it explicitly, e.g.:
   ```sql
   ALTER TABLE deliveries ADD COLUMN foo TEXT; -- wrap in a try/catch or a
   -- "column exists" check, since SQLite has no ADD COLUMN IF NOT EXISTS
   ```
   For the Workers target, wrap the `ALTER TABLE` so it tolerates re-running against a
   database that already has the column (SQLite raises `duplicate column name` — catch and
   ignore that specific error, or check `PRAGMA table_info` first). For the Bun target, do
   the same inside `ensureSchema()`.
2. **Never repurpose a column's meaning or type in place.** Add a new column, backfill it,
   cut reads/writes over to it, then drop the old one in a later release once nothing reads
   it — the classic expand/contract pattern, done by hand across two deploys.
3. **Breaking changes get a version bump and an explicit note in the changelog / release
   notes** (which table, what changed, whether existing data needs a one-off backfill
   script). Since this is single-tenant v1, a breaking change is something the maintainer
   applies to their own one database — there is no fleet to roll out to gradually.
4. **Workers target specifics:** `apps/gateway/wrangler.jsonc` already has a `migrations`
   block (`{ "tag": "v1", "new_sqlite_classes": ["EccosGateway"] }`) — that's Cloudflare's
   Durable Object *class* migration (SQLite-backed vs. legacy KV-backed storage), not a data
   migration. A future data migration tag would go in the same `migrations` array, but the
   DO's own SQL schema still needs the additive-DDL treatment above; Wrangler's migrations
   don't run arbitrary SQL for you.
5. **Bun target specifics:** since `ensureSchema()` runs against a plain file path, a
   destructive change can alternatively ship as a one-off script under `scripts/` that
   operators run manually before upgrading (documented in release notes), rather than
   folding risky DDL into the always-on boot path.

## Backup / restore

### Workers target (Durable Object SQLite)

The DO's SQLite storage is replicated by Cloudflare's storage layer as part of the platform's
durability guarantees — there is no self-managed disk to snapshot, and no built-in "export to
file" button in the dashboard for DO SQLite (unlike D1, which has `wrangler d1 export`).
Practical options, in order of effort:

- **Rely on Cloudflare's durability** for protection against host/disk failure — this is the
  baseline and requires no action. For application-level mistakes (a bad delivery loop, an operator
  action that deletes data, a bug that corrupts rows), see
  [Restoring to a point in time](#restoring-to-a-point-in-time).
- **Application-level export**: since the operator console (`apps/dashboard`) already reads
  the gateway over the `GatewayRPC` binding (`listInbound`, `listOutbound`, `listDeliveries`,
  `getConfig`, which filters private values), the same RPC surface can be scripted (e.g. a small `wrangler` /
  `fetch`-based tool, or a scheduled Worker) to page through those methods and write a JSON/
  JSONL snapshot to external storage (R2, or just downloaded locally). This repo does not
  ship that export script today. It would be the only copy older than 30 days, or outside Cloudflare.
- **A dangling `inbound_events.delivery_id` is expected, not corruption.** The column points at
  the forwarding batch that carried an event, and the two tables age out on *different* windows
  (content vs delivery-audit) — so a surviving event can name a batch that is already gone, and a
  surviving batch can outlive every event it carried. Every reader treats a missing join as "the
  batch is gone", which is why there is no foreign key. Rows written before the column existed are
  NULL and are never backfilled: there is no honest value to guess.

#### Restoring to a point in time

Cloudflare keeps 30 days of history of each Durable Object's SQLite storage and of the auth D1 (7 days of
D1 on its free plan). A
restore replaces the whole database in place and returns a bookmark that undoes it. Media in R2 has no
such history.

- **Auth D1:** `wrangler d1 time-travel restore eccos-auth --timestamp=<RFC 3339>`, from
  `apps/dashboard` with `-c wrangler.production.jsonc`.
- **A WABA's Durable Object:** `bun run ops:restore`, which also repeats the erasures and refuses what may
  not come back ([operations.md](./operations.md#restoring-a-wabas-data)).
- **The control plane:** only its own code could do it, and it has no call for it: going back would
  revive revoked keys for every customer.

Rehearsed on 2026-12-31 on a temporary Worker and D1 with test data, then deleted:

| Case | Result |
|---|---|
| D1, to a time, after deleted rows and a dropped table | Both came back, in 3 seconds |
| Durable Object, to an exact bookmark | All 20,100 rows came back, in about 1 second |
| Durable Object, to a time, and undoing it | Both right, in about 1 second |

`ops:restore` was tried in production the same day, on a test number: a message sent after the point was
gone after restoring to it and back after the undo, and messages, events and conversations matched
those of each moment. Each took under 7 s, the command's start included.

What it taught:

- **A time is approximate.** The state restored can be a minute or more older than the time asked for. A
  bookmark is exact: note one (`GatewayRPC.getRestorePoint`, `wrangler d1 time-travel info`) before a risky change.
- A database a few minutes old has no history yet, and right after a restore a time can lead back to the
  damaged state. Use the bookmark then.
- **A restore brings back what was erased since.** `ops:restore` handles it. Any other restore must apply
  again every erasure by phone and every WABA removal made after the chosen point, and never go back past
  the moment an account turned relay-only on.

### Bun target (`bun:sqlite` file)

This target's whole database is one file at `DATABASE_PATH` (`./data/eccos.db` by default;
`/app/data/eccos.db` in the Docker image, on the `eccos-data` named volume per
`docker-compose.yml`). Back it up like any SQLite file:

```bash
# hot backup while the process is running (WAL-mode safe): SQLite's own backup API
sqlite3 /app/data/eccos.db ".backup /path/to/backup/eccos-$(date +%F).db"

# or, for the Docker Compose deployment, back up the named volume directly
docker run --rm -v eccos-data:/app/data -v "$PWD":/backup alpine \
  tar czf /backup/eccos-data-$(date +%F).tar.gz -C /app/data .
```

Do this on a schedule (cron / systemd timer next to the container host) and keep at least one
copy off the host. **Restore** is the reverse: stop the container, replace the file (or
extract the tarball back into the volume), start the container again — `openDb()` will find
the existing file and skip table creation for anything that already exists.

## Retention (split content / delivery windows)

Both targets prune their relay buffer on an ongoing basis rather than growing the database
forever. Conversation history is the exception: it is the workspace's record, not a buffer.

**Conversation history (Workers target, `apps/gateway`)** — messages and contacts (and the
phone ↔ BSUID pairs in `customer_ids`, dropped with their contact, and the read position in
`conversation_reads`, dropped with the conversation's last message) are kept
until a number is erased (`eraseByPhone`) or the workspace's own window passes. The default is
**forever**. The window is set per workspace in Settings (30 to 3650 days) and stored once, on
the account's control-plane row as `conversation_retention_days` (NULL = forever). The windows
below never touch conversation history.

**An account that handles health data keeps 90 days at most.** An owner says so in Settings
(`accounts.health_data`, with who and when). A yes and the window it needs are written in one statement, so an
account never ends up with a yes and a longer window (a shorter window chosen with the yes applies even if the
stored one is already within the limit); in relay-only, where there is no history, a yes needs none.
While it is yes, the control plane refuses a longer window or none, and refuses leaving relay-only until the
window is short enough (`HEALTH_DATA_LIMIT`, `apps/gateway/src/health-data.ts`). A no lifts the limit and leaves
the window as it is.

**Relay buffer (Workers target, `apps/gateway`)** — retention is split in two windows, because
message content lives in *three* tables (`deliveries.payload` carries a full copy of each forwarded
event batch) while the operational audit trail (did the forward succeed, how many attempts,
what error) should outlive the content itself:

| Var (`apps/gateway/wrangler.jsonc` → `vars`) | Default | Effect when a row ages past it |
|---|---|---|
| `CONTENT_RETENTION_DAYS` | **30**, clamped to **7–90** | `inbound_events` (by `received_at`) and `outbound_messages` (by `created_at`) rows are **deleted**; terminal (`delivered`/`failed`) `deliveries` rows are **redacted in place** — `payload` is emptied, while `id`, `status`, `attempts`, `last_error`, `next_attempt_at`, `created_at`, `finished_at`, and `last_duration_ms` survive; **`pending` `deliveries` rows are deleted** (by `created_at`) |
| `DELIVERY_RETENTION_DAYS` | **90** | terminal `deliveries` rows are **deleted** entirely, by `created_at`; so are the ids of the platform notices already queued (`platform_notices`, by `received_at`), which only drop a repeated handoff. The control plane's handoffs not yet made (`waba_notice_handoffs`) go after 7 days |

Send idempotency keys (`send_keys`: account, key, a SHA-256 of the phone and Meta body, and the
stored answer) live 24 h from their first use. The answer has no message content, but a refused
send's answer holds Meta's error JSON, which can echo the recipient. The alarm's retention sweep
deletes expired keys, and a claim deletes its own expired key first, so an expired key is never
honoured even before the sweep runs. A send whose outcome is unknown (no answer, a Graph 5xx)
keeps its key pending, with no answer stored, until it expires.

Broadcasts (`broadcasts`, `broadcast_recipients`): each recipient's phone number and status,
and Meta's error when its send failed. A recipient's template values are deleted as soon as its
send is attempted, and the broadcast's default values when it ends (each sent message keeps its
request and its broadcast id in `outbound_messages`, like any send). A finished broadcast and its recipients are deleted with the content window
(by the broadcast's `finished_at`, or its `created_at` when an ended one has none); a running one is kept until it finishes, or halts 97 days after its creation (`MAX_BROADCAST_DAYS`). The `delivered`, `read` and
`failed` events its delivery figures count are still deleted by their own `received_at`: when that happens before the
broadcast goes, the sweep first records them on the recipient (`receipt_delivered`, `receipt_read`, `receipt_failed`),
in the same transaction, so the figures do not drop. `eraseByPhone`
removes the customer from every broadcast.

Scheduled sends (`scheduled_sends`): the recipient, the template, its values, the status and
Meta's error when the send failed. The values are deleted at the first terminal transition or
cancel; a throttled retry keeps them until it settles. An attempted send is logged like any send, so
`outbound_messages.request` keeps the full request, values included, and `messages.content` does too for a
sent one, until the content window; only the `scheduled_sends` copy is deleted early. A terminal row is deleted with the content
window, by its `updated_at`. A pending row is kept until it ends, which can be at most 97 days (90 days ahead plus
up to 7 days of expiry), longer than the content window: the client asked for it. `eraseByPhone` deletes the
customer's rows in every status (a pending one is then never sent). Each logged send carries
`{scheduleKey}` in `outbound_messages.origin`. `scheduled_failed` events are ordinary
`inbound_events` and `deliveries` rows.

Webhooks of a `disconnected` WABA (Meta removed Eccos's access, or the account is gone) are ingested
and forwarded like an active one's: only its sends stop. Webhooks of a registered WABA that is not active,
`pending` (provisioning, or a re-run Embedded Signup) or `failed` (an operator can still recover it), are
held in `held_webhooks` until it is active, then ingested like any other webhook. The hold is
capped at 5000 events per WABA (beyond it a batch is ignored as `hold_full`); a batch Meta
redelivers after a 5xx is held once, keyed by a hash of its number and events. A held
batch is deleted after 3 days by the retention sweep (e.g. a provisioning that stayed `failed`),
which logs `held_expired`. Release is not ordered against live traffic:
events ingested between activation and the release can reach the subscriber before older held
ones. Erasure and export reach held events whatever the WABA's status: they check only that the
account owns the WABA, so content held for a `pending` or `failed` provisioning can still be
erased (`eraseByPhone`) or exported (`held` in `exportData`). An active WABA also holds the batches
of a number it does not register while Graph is asked for its numbers (operations.md, "A number
added after onboarding"): adopted, they are ingested; otherwise deleted.

Coexistence sync payloads (`sync_payloads` + `sync_payload_parts`: the raw `history` and
`smb_app_state_sync` webhooks, split into parts under 1 MB) are **outside both windows** and have
their own fixed terms (`src/sync-expiry.ts`). Each WABA
stores only its own entries of a webhook and, within them, only the changes of those two fields, so
another WABA's data or a live message in the same callback never lands here. Rows captured before
this filter existed are not rewritten and hold the whole webhook. A repeat is recognised by the
SHA-256 of the webhook as Meta sent it, for those older rows too. A deleted payload leaves only that hash
(`sync_payloads_deleted`, kept until the WABA's storage is deleted), so a late retry from Meta does not store it
or apply it again. Each payload is
applied to the conversation store once by the alarm, a bounded batch per wake, and keeps its
progress (`cursor`, `processed_at`, `error`). A payload above 20 MB is parked unread, and one whose
wakes keep failing or aborting is parked after 5 attempts, with the reason in `error`.

| Payload | Deleted, parts included |
|---|---|
| Applied with no `error` | **30 days** after it was applied (`processed_at`), or at once by any `eraseByPhone` on the WABA |
| Read to its end, but Meta reported an error in it (`Meta error …`) | **90 days** after it was read (`processed_at`), or at once by any `eraseByPhone` on the WABA |
| Parked | **90 days** after it was parked (`processed_at`). An erasure keeps it, so it can still hold the erased person until then |
| Pending | Kept while the alarm can still apply it, however old. When nothing will (the control plane no longer knows the WABA, or its account is relay-only; not when it cannot be asked), **90 days** after it arrived (`received_at`). An erasure keeps it, so it can still hold the erased person until then, or, once applied, until 30 days later |

Reprocessing restarts the 90 days, counted from then (`reprocessed_at`), and the 30 days once the payload is
applied again, so a rebuild has 90 days to finish before the sweep can delete what it still needs.

The retention sweep deletes them, after that alarm has applied what it can, so up to an hour after the term. The payloads in the 90-day rows
leave one `payloads-expired-unapplied` log line per sweep, with their ids and count and no content.
The messages and contacts already applied stay. The terms hold on a WABA with no traffic: the alarm
stays armed for the oldest due payload, and the [daily pass](#a-waba-with-no-traffic) gives it that alarm if it has none.

The raw copy only serves to apply it again if it was read wrongly, and Meta sends it once per number,
so a deleted one cannot be fetched again. Reprocessing
(`reprocessSyncPayloads`, a method with no route) drops the history rows and rebuilds them from these
payloads, so it refuses, changing nothing, once any payload of the WABA was deleted
(`sync_payloads_deleted_at` in `ops_state`) or when there is none. Numbers erased with `eraseByPhone` are listed in
`erased_numbers`, with every BSUID or number that `customer_ids`, a retained event or a payload pairs with them:
neither a payload applied after the erasure nor a reprocess brings them back.

The conversation store (`messages` + `contacts`, written from the same events and sends) is **outside both
windows**: it is the conversation record itself, not a relay buffer. Its retention is the workspace's
own window described above, not `CONTENT_RETENTION_DAYS`. The window is applied when history is stored
too, so an older history message is never kept. With a window set, a history or live contact left with no message is
deleted. One synced from the phone's address book (`smb_app_state_sync`) may never have had a message: with none, it is
deleted once the window has passed since its last update in Eccos (`contacts.updated_at`). With no window, nothing is.

**Imported history goes to the subscriber too** (`apps/gateway/src/history-forward.ts`), when the account's
`history_enabled_at` is set: on for accounts created since it exists, NULL (off) for the older ones, changed with
`GatewayApi.setAccountHistory`. Each alarm reads the oldest unsent messages from `messages`, with the contact's name,
none older than the workspace's window even if the sweep has yet to delete them, and posts them once no live batch is
due. No copy is stored: nothing goes into `deliveries` or `inbound_events`, so an erasure, the window and relay-only
have only `messages` to clean, and it does not activate billing. `messages.history_forwarded_at` is NULL until the
subscriber takes the message, then the time it did, or `0` when it refused the batch. A placeholder that takes its
media goes back to NULL and is sent again, and so is everything a reprocess rebuilds. How the last batches failed is one row of
`ops_state` (`history_forward`), apart from the circuit of live events. While the account's forwarding is held (billing or a
suspension) nothing is sent; when a payment or `setAccountSuspension` ends the hold, the gateway wakes the account's WABAs.

So after ~30 days no relay-buffer content (bodies, phone numbers) exists outside the sync payloads
and conversation history, and the metadata-only delivery rows remain another ~60 days as
operational/audit evidence. A redacted
delivery row (`payload = ''`) can no longer be replayed — `retryDelivery` refuses it — and the
dashboard shows it with an empty payload.

**Why `pending` rows are deleted rather than redacted.** A `pending` row has not been
forwarded yet, and the drain does not consult retention: a redacted pending row would still go
out the moment a forwarding target exists, arriving at the subscriber as a batch with an empty
body it cannot tell from a real event. Deleting it is the only option that neither keeps the
content nor invents a delivery. This matters because `pending` is now a state a row can sit in
for a long time: `alarm()` **holds** the drain while no forwarding target is configured (see
[operations.md](./operations.md#incident-runbook)), so held events wait for a receiver — but
only for the content window, like everything else. There is no unbounded held archive.

The relay buffer uses only the split vars; the workspace's conversation window does not apply to
it. Both values are guarded: non-numeric or non-positive values fall back to the defaults instead of
feeding a destructive window (`resolveRetentionDays()` in
`apps/gateway/src/gateway.ts`).

**Bun target (`src/`, kept aside until post-v1)** — still uses a single retention window:
`pruneOldRows()` in `src/delivery/forward.ts` deletes rows in all three tables past
`cfg.RETENTION_DAYS` (Zod default 30, `.env` or process env). It has no redaction step yet;
split retention lands there when the target is retaken.

Pruning cadence: the Workers target sweeps from `alarm()`, throttled to **at most once an
hour** (`SWEEP_INTERVAL_MS`; the alarm itself fires once per ingest, so sweeping on every
invocation meant thousands of full scans a day deleting the same zero rows). The alarm is
re-armed by `setAlarm()` while there is delivery work, so the sweep runs at least as often as
there's pending work — and when the drain is **held** for want of a forwarding target, `alarm()`
re-arms itself on that same hourly cadence for as long as any row is held, so a target-less
WABA that stopped receiving traffic still ages its held content out on time. Nothing is
re-armed once the queue is empty, except for the sync payloads' next expiry: from then on the daily pass below wakes it. The same hourly sweep applies the workspace's conversation window
(`pruneConversations()`): it asks the control plane once per sweep, and deletes nothing when the
window is forever, the lookup fails, or neither the registry nor a removal names the account whose data it is. The Bun target prunes once per delivery-loop tick
(`processPending()`, every 5s via `startDeliveryLoop()`). Both are simple `DELETE`/`UPDATE
... WHERE <timestamp> < cutoff` statements. Workers scans stay inside one WABA's object, and
the Bun scan stays inside one self-hosted instance.

### A WABA with no traffic

The five-minute cron visits each WABA about once a day (`src/retention-pass.ts`), 20 per run, longest due first, in
any status and storage mode, and in the 30 days after a removal, with the window of the workspace that removed it. The object looks for a row that a window above would delete or
redact, with the same rules the sweep applies (`src/retention.ts`), and arms its alarm only if there is one, never
sooner than an hour after the last sweep. With nothing overdue it arms nothing, except for the sync payloads' next
expiry. So on a WABA with no traffic a row goes up to about a day after its term.

The control plane keeps each WABA's next visit in `retention_passes` until the WABA is purged. One that fails is tried
again on a later run, behind the others due. When the control plane cannot answer the cron, no object is visited. When
it cannot answer the alarm, conversations stay until a later pass and the forwarding buffer is still pruned, as its
windows do not depend on the workspace. A WABA removed before removals were recorded (`waba_removals`) is in
neither list, so the cron does not reach it until an operator records that removal (`docs/operations.md`,
"Removing a WABA").

## Media objects (R2, Workers target)

The `MEDIA` R2 bucket (`eccos-media`, EU jurisdiction) holds the WhatsApp media files of the
conversations. Objects live under `waba/<wabaId>/media/<mediaId>`, and `src/media-store.ts` is the
only code that touches them.

- **Download.** The DO's alarm finds the messages that reference a media id with no stored object,
  and downloads up to five per alarm (`src/media-download.ts`). Meta's media ids expire (about 7
  days for live messages, 14 for history), so a download is attempted on the next alarm, not on a
  schedule. A transient failure retries with backoff up to five attempts. The attempt is counted
  before the download starts, so an alarm the runtime cancels mid-download still spends it and the
  id waits out its backoff; an id whose fifth attempt never finished is given up once a download
  could have taken (two minutes). An alarm starts
  downloads for 8 s at most (`MEDIA_BUDGET_MS` in `src/gateway.ts`): the ones in flight finish,
  and the alarm re-arms at once for the rest. An id that Meta no longer
  has, or a file over 100 MB, is given up at once. A rejected token (401, or Graph code 190) counts no
  attempt: the media waits, and is retried once the token is fixed. A WABA the control plane does not
  know gets no timed retry: the next webhook or sync wakes the alarm, and the download is tried again. The bytes stream from Meta into R2 with Meta's
  length and SHA-256, and R2 rejects a write whose bytes do not match.
- **State.** The `media` table in the Durable Object records each id as `failed` (retry at a
  time), `stored`, `gone` (given up), or `erased` (the object is due to be deleted). It holds no
  content, only the id and the attempt bookkeeping.
- **Follows the message.** Media is not on its own clock. When retention prunes the last message
  that references an id, or an erasure removes it, the id is marked `erased` in the same transaction,
  and the object is deleted from R2 on that alarm. An erasure deletes the objects that exist when it
  runs. A download still in flight then is tombstoned by the alarm that wrote it, and deleted before
  that alarm ends. A failed R2 delete keeps the mark, so the alarm retries it; the erasure answers
  503 and can be repeated.
- **Serving.** Read only through the `getMedia` RPC, scoped to the owning account, and streamed by
  the dashboard's `/media/<wabaId>/<mediaId>` route to a signed-in member of the workspace.
- **A removed WABA.** `deleteMediaForWaba` purges a whole WABA's prefix, with the Durable Object's
  storage, in two cases (`docs/operations.md`, "Removing a WABA"): 30 days after the WABA was
  removed (by the operator's `removeWaba` or a workspace admin's Remove number) when nobody
  registered it since, and at once when a different account provisions it. The same account
  reconnecting it within the 30 days keeps everything its history window has not deleted meanwhile.

## Relay-only storage

An account's storage mode is `full` (the default, everything above) or `relay`: events are forwarded
and sends go out, but no conversation is kept (`apps/gateway/src/relay-storage.ts`). Any account can turn
it on and off with `GatewayApi.setStorageMode`, with data or without, whatever its billing status
([operations.md](./operations.md#relay-only-storage)). The one refusal is turning it off in an account that
handles health data and has a conversation window over 90 days.

The mode lives on the account's control-plane row (`accounts.storage_mode`) with a revision that grows
with each change. Calls from the Worker that store content carry both, and the WABA's Durable Object keeps
the newest it has seen from the account whose data it holds (`ops_state.storage`) for its alarm. No other account's
mode is kept there, nor marks or deletes anything: an object that names no owner asks the control plane first. A request in flight across a change is relay-only
if either mode is, and so is what an account still writes to a WABA that has passed to another one. When the mode cannot be read, nothing is stored: the webhook answers 5xx, so Meta
retries. A call that names no mode to an object that has none stamped is an error too, before anything is stored or
sent. There are three exceptions:

- The alarm asks the control plane. If it cannot learn the mode it only forwards and prunes, and asks again a minute
  later at most; scheduled sends, broadcasts, history and media wait.
- A send that Meta has already answered is recorded as in `relay`, without content: an error would make the client send
  it again.
- What reads, or only checks that the account is not relay-only, goes on as `full`. An object with no mode was only ever
  written in full, and turning `relay` on stamps it before deleting anything.

In `relay`:

| Data | What is kept |
|---|---|
| `messages`, `contacts`, `customer_ids`, `conversation_reads`, `history_media`, `media`, R2 | Nothing is written |
| Coexistence sync webhooks | Dropped before they reach the Durable Object. The sync is still requested, and Meta's answer that history sharing is off is still recorded |
| `deliveries` | The payload is emptied by the same update that records the subscriber's 2xx. Undelivered content goes **72 hours after Eccos received it**: `pending` and `held` rows are deleted, `failed` ones emptied |
| `held_webhooks` | 72 hours. A released batch keeps the time it was held at, so holding does not add to the 72 hours |
| `inbound_events` | Type, time, message id, phone number id, message type and error code |
| `outbound_messages` | No recipient and no body; Meta's error cut to its code, subcode and trace id |
| `send_keys` | The client's key hashed, and the stored answer with its error cut the same way |

These rules go with the row (`deliveries.relay`, `held_webhooks.relay`), not with the account's current mode: what was
received or waiting in `relay` keeps them after the account goes back to `full`. It is emptied on the 2xx, gone at 72
hours, and never written to a conversation when it is released, retried or replayed.

A callback that repeats an event queues only its new ones, so delivered content does not come back.

The 72 hours do not depend on the hourly sweep. Expired content is dropped before a drain, a retry, a replay
or a release, and the alarm is armed for the oldest content still stored, a `failed` row's included.

`GET /events` and new broadcasts and scheduled sends answer `409 relay_only`; listing and
cancelling the ones that exist go on. Message ids (`wamid`) are kept in both modes, and one can encode the
customer's number.

`GET /media/{id}` streams the file live from Meta (`apps/gateway/src/relay-media.ts`) and writes nothing to R2 or
SQLite. The lookup always names one of the WABA's numbers, so Meta answers only for media of that number. It works
while Meta serves the id, about 7 days for one from a webhook. A file that an earlier `full` period left in R2 is not
read.

### Turning it on in an account with data

The mode changes first, so everything that arrives from then on is relay-only. Then each WABA of the account
purges what it stored before (`EccosGateway.purgeForRelay`, `apps/gateway/src/relay-purge.ts`):

- **Stopped:** pending scheduled sends are cancelled and running broadcasts stopped. A broadcast or scheduled send
  already on its way to Meta goes out, but Eccos keeps no record of it; one still waiting its turn does not go out.
- **Deleted:** `messages`, `contacts`, `customer_ids`, `conversation_reads`, `history_media`, the media in R2 and its
  `media` rows, `sync_payloads` and their parts, `broadcasts` and their recipients, `scheduled_sends`, and
  `erased_numbers`, which only served to reprocess the sync payloads. The hash of each deleted payload stays
  (`sync_payloads_deleted`), so a late retry of it from Meta is not stored once the mode is off again.
- **Cut to the table above:** `inbound_events`, `outbound_messages`, `send_keys`, and the payload of `delivered`
  `deliveries`. A send's broadcast id stays; its schedule key goes, as it is the client's own text, so a later status
  of that send reaches the subscriber without `scheduleKey`.
- **Still delivered:** batches waiting to be forwarded keep their content until they are delivered or 72 hours old,
  whichever comes first.
- **Kept:** tokens, the webhook and its secret, API keys, references, provisioning, activation and billing. No number
  has to reconnect.

A WABA the account removed earlier loses what is left of its 30 days: it is purged at once. If another account is
already connecting it, that connection wipes it, or the purge does as soon as that account removes it; the first
account's `purge` is `pending` until then.

The purge runs in batches of up to 1,000 rows, at most 100 of them a run, and can be repeated. `setStorageMode` makes the first attempt, and the
five-minute cron goes on until every WABA has confirmed (`storage_purges` in the control plane);
`getStorageMode` answers `purge: "pending"` until then. A WABA does not confirm while a media download is in flight, nor
while its object still holds a previous owner's data, which the connection in progress wipes.

### Turning it off

What arrives from that moment is stored again; what arrived before keeps the rules above. What was deleted does not
come back, events received in `relay` stay as metadata, and the coexistence history is not requested again: Meta sends it only once. If a purge had not finished, it is
abandoned: what it had not deleted yet stays, and `purge` is `done`. WABAs removed earlier go on being purged. Turning it
on again purges everything, what was stored in between included.

### What the purge does not reach

Cloudflare can restore a Durable Object's SQLite storage to any point in the last **30 days** (point-in-time recovery),
so what the purge deleted from it stays recoverable that way until the 30 days pass. Eccos
refuses to restore a point from before the change of mode (`storage_mode_changed`).

## A removed WABA

Removing a WABA unlinks it from the control plane and keeps its Durable Object and R2 media for
**30 days**. Within them, the same workspace connecting the same account again gets its history,
contacts, media and forwarding config back. After them, the five-minute cron deletes the Durable
Object's storage and the media (`waba_purged`). A different account provisioning the same WABA, at
any time, deletes all of it before its first configuration (`waba_data_reset`), forwarding target
and secret included. Pending scheduled sends are cancelled and running broadcasts stopped at the removal.

Until the data goes, the conversation window of the workspace that removed the WABA keeps running on it. This holds
for every workspace with a window, whether or not it handles health data; with no window, nothing is deleted before the
30 days. The window is the one set at each sweep, so changing it in Settings reaches a removed WABA too, and a
reconnect brings back only the history still inside it. The control plane gives a removed WABA's object that window
only when the data it holds is that workspace's. The forwarding buffer and the raw sync payloads keep their own terms, and
a payload still pending is applied.

A WABA removed from a relay-only account has no 30 days, nor has one removed before its account turned relay-only on:
the removal, or the change, deletes everything, and the cron
retries every five minutes or so if that fails (`waba_purge_failed`). Until it is done no account can register the WABA:
`POST /v1/accounts/{accountId}/wabas` answers 409 and a connect fails. The same holds while the cron purges a WABA
past its 30 days. An attempt that a later one overtook deletes nothing more, so it cannot reach what a new
registration stored.

## Right to erasure (`eraseByPhone`)

Independent of retention, the Workers target can erase every stored trace of a single phone
number on demand (GDPR Art. 17): `EccosGateway.eraseByPhone(phone)`, exposed to operators as
`GatewayRPC.eraseByPhone()` (service binding) and as `POST /v1/wabas/<WABA_ID>/privacy/erasure`
(`{"phone": "+34..."}`, Bearer account key). It deletes matching `inbound_events` and
`outbound_messages` rows, rewrites `deliveries` batches to drop the number's events (redacting
or deleting batches left empty; the number may also be known by the wa_id Meta answered a send to it with, and by that one's BSUIDs), deletes the WABA's applied raw sync payloads, and returns per-table
counts as erasure evidence (the raw payloads are not counted). Details and
limitations in [docs/privacy.md](./privacy.md#erasure). In a relay-only account the rows name nobody, so the
customer is found by the number in Meta's message ids and in what still waits to be delivered, Meta's error text included, and the number is not noted in `erased_numbers` unless
sync payloads from an earlier `full` period remain. Erasing a person does not revoke a media id: while Meta still
serves it, `GET /media/{id}` in a relay-only account returns the file to whoever holds the id and the account's key.

Retention only controls **application data pruning**. It does not shrink the file
automatically (`bun:sqlite`) or reclaim space in DO SQLite storage; expect the on-disk size to
plateau rather than shrink after a burst of deletes (SQLite generally needs a `VACUUM` to
reclaim pages, which is not run automatically here to avoid locking the database on a live
single-tenant host).

## RPO / RTO expectations (single-tenant self-host)

These are the realistic numbers for a v1, single-tenant deployment — not multi-tenant SLAs.

| | Workers target | Bun target |
|---|---|---|
| **RPO** (data loss window) | ~0 in the common case (Cloudflare's DO SQLite durability); up to "since your last application-level export" if you rely on a scripted export and the DO itself is lost | Since your last file/volume backup — minutes to a day, depending on how often you schedule the `.backup` / volume snapshot above |
| **RTO** (time to restore service) | Minutes: redeploy the Worker (`bun run deploy`), no data to restore in the common case; longer if replaying an application-level export | Minutes: restore the volume/file and restart the container (`docker compose up -d`) |
| Assumptions | One versioned DO per WABA, with no cross-region replica to fail over to | Single host, single named volume; no HA/replica — losing the host means restoring from your last backup |

There is no automatic failover, no multi-region replication, and no continuous backup job
shipped in this repo for either target — both are appropriate for a single operator running
one WhatsApp number, not for a workload with a contractual RPO/RTO. If those numbers need to
tighten, the two concrete levers are (a) scripting the application-level export for the
Workers target and running it on a schedule, and (b) increasing the backup frequency for the
Bun target's SQLite file/volume.
