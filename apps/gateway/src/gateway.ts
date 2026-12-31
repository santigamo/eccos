import { sha256Hex } from "./encoding";
import { DurableObject } from "cloudflare:workers";
import { isBsuid } from "@eccos/core/bsuid";
import { validateSubscriberUrl } from "@eccos/core/subscriber-url";
import { signPayload } from "@eccos/core/signature";
import { metaErrorCodes, sendMessage, sendOutcomeUnknown } from "@eccos/core/send";
import { fillTemplate } from "@eccos/core/template-copy";
import { findTemplate } from "@eccos/core/templates";
import type { EventOrigin, WhatsAppCallbackEvent } from "@eccos/core/types";
import type {
  ConversationSummary,
  ConversationOpts,
  CopilotSendError,
  CursorPage,
  DeliveryListOpts,
  DeliveryRecord,
  EraseByPhoneResult,
  ErasureCounts,
  GatewayExport,
  HeldEvents,
  CustomerIdRecord,
  InboundListOpts,
  InboundRow,
  MessageDirection,
  MessageRecord,
  OperatorCounts,
  OutboundListOpts,
  OutboundRow,
  OutboundSource,
  OutboundTrailEvent,
  RecentSends,
  RetryDeliveryResult,
  RetryFailedResult,
  ScheduledCancelResult,
  SetWabaSubscriberInput,
  SubscriberConfig,
  SubscriberLatency,
  ThreadView,
} from "@eccos/gateway-contract";
import {
  MESSAGE_COLUMNS,
  type NewMessage,
  type Position,
  decodeCursor,
  encodeCursor,
  customerPairOf,
  messageFromEvent,
  messageFromOutbound,
  statusFromEvent,
  type TemplateSend,
  toMessageRecord,
  waIdOf,
  withTemplateCopy,
} from "./conversations";
import { TemplateDefinitions } from "./template-definitions";
import type { EccosControlPlane, ForwardTarget, ForwardingRoute } from "./control-plane";
import { getControlPlaneStub } from "./control-plane-stub";
import { type HistoryMessage, type SyncItem, mapSyncItem, syncItemPairs, syncItems } from "./history";
import {
  DOWNLOAD_TIMEOUT_MS,
  downloadMetaMedia,
  isChecksumMismatch,
  MediaPermanentError,
  MediaTokenError,
} from "./media-download";
import { deleteMediaForWaba, deleteMediaObjects } from "./media-store";
import { numberInMessageId } from "./message-id";
import {
  BROADCAST_SCHEMA,
  type BroadcastRecipientRow,
  type BroadcastRequest,
  type BroadcastSummary,
  classifySendFailure,
  MAX_THROTTLED_ATTEMPTS,
  FAILURE_BREAKER,
  MAX_RUNNING_BROADCASTS,
  MAX_BROADCAST_DAYS,
  nextBroadcastWake,
  pacing,
  readBroadcast,
  RECEIPT_COLUMNS,
  recordReceipts,
  readRecipients,
  type RecipientStatus,
  recipientMessage,
  sweepStaleRecipients,
  throttleDelayMs,
} from "./broadcasts";
import {
  cancelScheduled,
  claimDue,
  countScheduled,
  type EndedRow,
  expireDue,
  insertScheduled,
  listScheduled,
  listScheduledByTime,
  nextScheduledWake,
  readScheduled,
  resumeHeldScheduled,
  type ScheduledFailure,
  type ScheduledPut,
  type ScheduledRequest,
  type ScheduledSend,
  type ScheduledStatus,
  SCHEDULED_SCHEMA,
  scheduledFailedEvent,
  sweepStaleSending,
  upsertScheduled,
} from "./scheduled";
import { checkSendRate, sendRatePerMinute, type SendRateLimitEnv } from "./send-rate-limit";
import { expireHeld, hasHeld, HELD_WEBHOOKS_TABLE, heldBatches, heldBatchKey, holdBatch, replaceHeld } from "./held-webhooks";
import {
  assertSyncPayloadsComplete,
  deleteAppliedSyncPayloads,
  expireSyncPayloads,
  nextSyncExpiry,
  SYNC_META_ERROR,
  SYNC_PAYLOADS_DELETED_SCHEMA,
  wasSyncPayloadDeleted,
} from "./sync-expiry";
import {
  applyRules,
  bufferRules,
  contentCutoff,
  conversationCutoff,
  conversationRules,
  haveWork,
  REDACTED_PAYLOAD,
  SEND_KEY_TTL_MS,
} from "./retention";
import { PHONE_ALERT_EVERY_MS, PHONE_RECONCILE_EVERY_MS, PHONE_RECONCILE_LEASE_MS } from "./phone-reconcile";
import { deriveHealth, readHealthEvidence } from "./health";
import { EXPORT_SECTIONS, type ExportCursor, type ExportPage, type ExportSection, readExportPage, readExportSection } from "./export-pages";
import { claimExport, type ExportClaim } from "./export-usage";
import { SMB_APP_DATA_HISTORY_SHARING_OFF_CODE } from "./meta/smb-app-data";
import { type OpsAlertEnv, sendOpsAlert } from "./ops-alert";
import { watchGraph } from "./token-health";
import { isPublicConfigKey } from "./private-config-keys";
import { SUBSCRIPTION_REQUIRED } from "./connect-policy";
import { ACCOUNT_SUSPENDED } from "./account-suspension";
import {
  keptState,
  MAX_RESTORE_TRIES,
  type PendingRestore,
  putBack,
  restoreRefusal,
  type RestoreOutcome,
  restoreProgress,
  restoreToken,
  writeRestoreProgress,
  writeRestoreToken,
} from "./waba-restore";
import { WABA_SUSPENDED } from "./waba-suspension";
import type { ActivationTrigger } from "./funnel";
import { type BulkHold, storedErrorBlockCode } from "./capabilities";
import { sendErrorOf } from "./copilot-diagnosis";
import { type AlertFacts, readAlertFacts } from "./proactive-alerts";
import {
  type CapabilityFacts,
  capabilityFacts,
  META_368,
  noteCapabilities,
  noteEventCapabilities,
  noteMeta368,
  pendingCapabilities,
  pendingMeta368,
  settleCapabilities,
  settleMeta368,
} from "./capability-evidence";
import { type UsageFacts, usageFacts } from "./usage-facts";
import { discardNotices, type PlatformNotice } from "./platform-notices";
import { type EventsQuery, isEventBatch } from "./events-query";
import {
  cutSendError,
  cutSendResult,
  eventProjection,
  expireRelayContent,
  nextRelayExpiry,
  RELAY_CONTENT_INDEX,
  RELAY_CONTENT_MAX_AGE_MS,
  RELAY_ONLY,
  markRelayContent,
  relayDeliveredSendAt,
  resolveStorage,
  sendKeyHash,
  stampedStorage,
  stampStorage,
  type StorageMode,
  type StorageStamp,
} from "./relay-storage";
import type { WabaRegistration } from "./waba-removals";
import { purgeBatch } from "./relay-purge";
import {
  HISTORY_INDEXES,
  historyDue,
  nextHistoryBatch,
  forgetHistoryFailures,
  restartHistory,
  settleHistoryBatch,
  undeliveredHistory,
} from "./history-forward";

/** OpsAlertEnv: the three optional Telegram HQ secrets (src/ops-alert.ts). */
interface Env extends OpsAlertEnv, SendRateLimitEnv {
  FORWARD_MAX_ATTEMPTS: string;
  /** WhatsApp media bytes, under `waba/<wabaId>/media/` (src/media-store.ts). */
  MEDIA: R2Bucket;
  META_GRAPH_VERSION?: string;
  /** Content retention window (days): past it, `inbound_events` and `outbound_messages`
   * rows are deleted, terminal `deliveries` rows keep only metadata (payload redacted),
   * and `pending` `deliveries` rows — including events held for want of a forwarding
   * target — are deleted outright.
   * Optional wrangler var; default 30, clamped to [7, 90]. */
  CONTENT_RETENTION_DAYS?: string;
  /** Delivery-audit retention window (days): past it, terminal `deliveries` rows are
   * deleted entirely. Optional wrangler var; default 90. */
  DELIVERY_RETENTION_DAYS?: string;
  /** Reads the account's conversation retention window on the sweep. */
  CONTROL_PLANE: DurableObjectNamespace<EccosControlPlane>;
  DO_JURISDICTION?: string;
}

interface DeliveryRow {
  id: number;
  payload: string;
  attempts: number;
  next_attempt_at: number;
  phone_number_id: string | null;
  created_at: number;
}

/** The URL the pending batches count their attempts against, in `ops_state`; empty for none. */
const FORWARD_URL_KEY = "forward_url";
/** The forwarding circuit breaker, one JSON row in `ops_state`. `openUntil` 0 is closed;
 * once it has passed the circuit is half-open and the next alarm sends one probe.
 * `trips` counts opens in a row and picks the next pause. */
interface ForwardCircuit {
  failures: number;
  trips: number;
  openUntil: number;
}

/** Result of one forward attempt. The failure branch carries why, so the reason
 * can be stored in `deliveries.last_error` and read back by an operator. */
/** Who asks about a WABA's own target, and whether the registry has the WABA operational. */
export type TargetCaller = { accountId: string; operational: boolean };

/** What the control plane answers while running broadcasts and scheduled sends must wait, not end. */
const BULK_WAITS: ReadonlySet<string> = new Set([SUBSCRIPTION_REQUIRED, ACCOUNT_SUSPENDED, WABA_SUSPENDED, "bulk_paused"]);

const NOT_OWNED_YET = "this WABA is not connected to the account yet: set the workspace target instead";

type ForwardOutcome = { ok: true; httpStatus: number } | { ok: false; reason: string; httpStatus?: number };

const FORWARD_FETCH_TIMEOUT_MS = 5_000;
const FORWARD_USER_AGENT = "Eccos-Webhooks/1.0 (+https://eccos.chat)";
/** Sync items (history messages, contacts) applied per alarm wake. Bounds the CPU and
 * memory one invocation spends on a huge history; a backlog keeps the alarm running. */
const SYNC_BATCH_UNITS = 200;
/** A payload above this is parked unread: it cannot be parsed inside one invocation's memory. */
export const SYNC_MAX_BYTES = 20 * 1024 * 1024;
/** Parsed items of a payload up to this size stay in memory between wakes, so it is parsed once. */
const SYNC_CACHE_MAX_BYTES = 4 * 1024 * 1024;
/** Wakes that start a payload and never finish it (aborted or failed) before it is parked. */
export const SYNC_MAX_ATTEMPTS = 5;
/** Next wake while sync work is left, and after a control-plane lookup that failed. */
const SYNC_CONTINUE_MS = 100;
const SYNC_RETRY_MS = 60_000;
/** Set while Meta's history-sharing-off refusal is not yet recorded on the control plane. */
const SHARING_OFF_KEY = "__history_sharing_off__";
const ALARM_BATCH = 40;
const ALARM_MAX_CONCURRENCY = 6;
/** Wall-clock budget for one alarm's forwards: past it no new row starts, the rest of
 * alarm() runs, and the alarm re-arms for the rows left. A slow subscriber cannot hold
 * retention, scheduled sends, broadcasts and media back. */
export const FORWARD_BUDGET_MS = 8_000;
/** Diagnostics: an alarm past ALARM_SLOW_MS logs its step timings, and any step (or media
 * download) past SLOW_STEP_MS logs at once, so a canceled alarm still leaves a trace. */
export const ALARM_SLOW_MS = 5_000;
export const SLOW_STEP_MS = 3_000;
/** Circuit breaker: consecutive timeouts, network errors, 5xx or 429 answers that pause
 * forwarding, and the pause after each trip in a row (the last one repeats). */
export const CIRCUIT_THRESHOLD = 5;
export const CIRCUIT_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 600_000];
const CIRCUIT_KEY = "forward_circuit";
/** Newest delivery rows sampled for the subscriber's latency summary. */
const LATENCY_SAMPLE_ROWS = 50;
/** Media downloads per alarm, and how many stream at once: each can move up to 100 MB. */
const MEDIA_BATCH = 5;
const MEDIA_CONCURRENCY = 2;
/** Wall-clock budget for one alarm's media: past it no new download starts, and the alarm
 * re-arms at once for the rest. As FORWARD_BUDGET_MS, so large files cannot hold the DO. */
export const MEDIA_BUDGET_MS = 8_000;
/** Attempts before a media id is given up. Backoff between them runs 5s, 25s, 2m, 10m. */
const MEDIA_MAX_ATTEMPTS = 5;
/** How long a failed token lookup or R2 purge waits before the alarm tries again. */
const MEDIA_RETRY_MS = 60_000;
/** How long the drain waits after the control plane could not say where its events go. */
const ROUTE_RETRY_MS = 60_000;
const MEDIA_RETRY_MESSAGE = "messages erased, but their media could not be deleted yet; retry the erasure";
const MEDIA_PURGE_BATCH = 100;
const DEFAULT_CONTENT_RETENTION_DAYS = 30;
const MIN_CONTENT_RETENTION_DAYS = 7;
const MAX_CONTENT_RETENTION_DAYS = 90;
const DEFAULT_DELIVERY_RETENTION_DAYS = 90;
const OPERATOR_MAX_PAGE = 200;
// Durable Object SQL binds at most 100 variables per statement, so a list of ids
// goes in as one JSON array: `IN ${JSON_IDS}` bound to `JSON.stringify(ids)`.
const JSON_IDS = "(SELECT value FROM json_each(?))";
/** A number search matches at most this many conversations; a few digits can name thousands. */
const MAX_NUMBER_MATCHES = 200;
const OUTBOUND_COLUMNS =
  "o.id, o.transport_message_id, o.recipient, o.phone_number_id, o.request, o.status, o.error, o.created_at, m.wa_id AS recipient_wa_id";
/** Refused sends below a page cursor. `+id` keeps SQLite on the partial `idx_outbound_failed`: a plain
 * `id < ?` would make it walk the rowid, which reads every send. */
export const REFUSED_SENDS_SQL = "SELECT id, recipient FROM outbound_messages WHERE status = 'failed' AND +id < ?";
/** Accepted sends since `?` by line and by their `failed` callback's code (NULL: no failure, "": none given),
 * through `idx_outbound_created` and `uq_inbound_status`. Grouped here so a busy day returns a handful of rows. */
export const RECENT_SENDS_SQL = `SELECT COALESCE(o.phone_number_id, '') AS phone,
    CASE WHEN e.id IS NULL THEN NULL
         WHEN json_valid(e.payload) THEN COALESCE(json_extract(e.payload, '$.errorCode'), '')
         ELSE '' END AS code,
    COUNT(*) AS c
  FROM outbound_messages o
  LEFT JOIN inbound_events e ON e.transport_message_id = o.transport_message_id AND e.type = 'failed'
  WHERE o.created_at >= ? AND o.status = 'sent'
  GROUP BY phone, code`;
/** The recipient as Meta knows them, from the send's own conversation message. */
const RECIPIENT_JOIN = "LEFT JOIN messages m ON m.id = o.transport_message_id AND m.direction != 'in'";
/** The failed events of the conversations named in `?` (JSON). CROSS JOIN keeps SQLite walking from
 * those conversations (`idx_messages_wa_at`), not from every failed event in the WABA. */
export const CUSTOMER_FAILURES_SQL = `SELECT x.id FROM messages c CROSS JOIN inbound_events x
  ON x.transport_message_id = c.id AND x.type = 'failed' WHERE c.wa_id IN ${JSON_IDS} AND c.direction != 'in'`;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Well under the 2 MB DO SQLite row limit; history webhooks can be many MB. */
export const SYNC_PART_BYTES = 512 * 1024;
/** At most one failed-delivery alert per Durable Object (one WABA) per window. */
export const OPS_ALERT_INTERVAL_MS = 60 * 60 * 1000;
/** Retention only needs to run periodically, not on every alarm. alarm() fires
 * once per ingest, so sweeping there ran thousands of scans a day to delete the
 * same zero rows. */
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const LAST_SWEEP_KEY = "__last_sweep_at__";
const PHONE_RECONCILE_STARTED_KEY = "__phone_reconcile_started_at__";
const PHONE_RECONCILE_ENDED_KEY = "__phone_reconcile_ended_at__";
/** Until when an unknown number's held batches wait for a reconnect that may bring it. */
const PHONE_RECONNECT_WAIT_KEY = "__phone_reconnect_wait_until__";
const PHONE_ALERT_KEY = "__phone_alert_at__";
/**
 * The first activation seen for this WABA's current connection: `{at, trigger, connectedAt}`,
 * plus `reported` once the control plane has it. `connectedAt` is the provisioning saga's
 * CONNECTED_AT, so a reconnect (to a new account, say) starts it over.
 */
const ACTIVATION_KEY = "__activation__";

type NotedActivation = { at: number; trigger: ActivationTrigger; connectedAt: string | null; reported?: true };
/** Bumped on every write of SUBSCRIBER_SECRET, so a secret claim made before it goes stale. */
const SUBSCRIBER_SECRET_REVISION_KEY = "__SUBSCRIBER_SECRET_REVISION";
/** Set while this WABA's own target takes messages only (`SetWabaSubscriberInput.messagesOnly`). */
const SUBSCRIBER_MESSAGES_ONLY_KEY = "SUBSCRIBER_MESSAGES_ONLY";

/** An `Idempotency-Key`: printable ASCII, no spaces. A UUID fits, and so does any sane client key. */
export function isIdempotencyKey(key: unknown): key is string {
  return typeof key === "string" && /^[\x21-\x7e]{1,255}$/.test(key);
}

/** What a send key is bound to: the phone and the exact Meta body. */
export function sendBodyHash(phoneNumberId: string, metaBody: unknown): Promise<string> {
  return sha256Hex(`${phoneNumberId}\n${JSON.stringify(metaBody)}`);
}

/** `pending` also covers a send whose outcome is unknown: it is never settled, so never resent. */
export type SendKeyClaim =
  | { state: "new" }
  | { state: "pending" }
  | { state: "reused" }
  | { state: "done"; result: string };

/** A page of the public events read; `payload` is the stored event JSON, parsed by the Worker. */
export type EventPage = {
  events: Array<{ id: number; receivedAt: number; payload: string }>;
  next: number | null;
};

/**
 * Config-table keys that are secrets/raw credentials and must never leave the
 * DO — filtered out of `exportData()` (and mirrored by the RPC layer's own
 * filter). Anything else in the `config` table is considered safe connection
 * metadata (WABA/phone ids, callback URL, display phone, connected-at).
 */
/**
 * Split retention windows, resolved from env with destructive-operation guards:
 * a non-numeric or non-positive value falls back to the default instead of
 * feeding a DELETE window, and the content window is clamped to [7, 90] days.
 */
export function resolveRetentionDays(env: {
  CONTENT_RETENTION_DAYS?: string;
  DELIVERY_RETENTION_DAYS?: string;
}): { contentDays: number; deliveryDays: number } {
  const positive = (raw: string | undefined): number | undefined => {
    if (raw === undefined || raw.trim() === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const contentRaw = positive(env.CONTENT_RETENTION_DAYS) ?? DEFAULT_CONTENT_RETENTION_DAYS;
  const contentDays = Math.min(Math.max(contentRaw, MIN_CONTENT_RETENTION_DAYS), MAX_CONTENT_RETENTION_DAYS);
  const deliveryDays = Math.max(
    contentDays,
    positive(env.DELIVERY_RETENTION_DAYS) ?? DEFAULT_DELIVERY_RETENTION_DAYS,
  );
  return { contentDays, deliveryDays };
}

/** What `POST /v1/accounts/:accountId/wabas` sent for a WABA its account has not claimed yet. */
interface RegistrationTarget {
  accountId: string;
  registeredAt: number;
  entries: Record<string, string>;
  accountUrl: string | null;
}

export class EccosGateway extends DurableObject<Env> {
  sql: SqlStorage;
  /** Parsed items of the payload being processed, kept between wakes (see syncItemsOf). */
  private syncCache: { id: number; items: SyncItem[] } | null = null;
  /** Set when a payload or webhook lands while alarm() runs. alarm()'s final setAlarm would
   * overwrite that wake with a later one, so alarm() checks this and wakes again at once. */
  private wakeArrived = false;
  /** Bumped when the operator resets the circuit breaker, so forwards already in flight
   * (to the old target, or before the retry) do not count against it. */
  private circuitGeneration = 0;
  /** Bumped only when the URL this WABA forwards to changes, so a failure still in flight to the
   * old one costs its batch nothing. Unlike `circuitGeneration`, a retry or a new secret keeps it. */
  private urlChanges = 0;
  /** Bumped when the history starts over or the secret changes, so a batch then in flight is not refused for the old settings. */
  private historyGeneration = 0;
  /** Bumped by every wipe, so a forward that started before one writes nothing after it. */
  private wipes = 0;
  /** Media downloads and R2 deletes under way: a relay-only purge is not done while one could still leave an object. */
  private mediaInFlight = 0;
  /** Downloads finished, for a wipe to see that one ended while it listed the files. */
  private mediaEnded = 0;
  /** Wipes deleting files now: no download starts meanwhile. */
  private wiping = 0;
  /** Bumped by every claim and purge, so a wipe that a later one overtook stops before it touches what came after. */
  private claims = 0;
  private templateDefinitions = new TemplateDefinitions((name, language) => this.loadTemplateDefinition(name, language));

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
      try {
        await this.finishRestore();
      } catch (error) {
        await this.keepAlarm();
        throw error;
      }
    });
  }

  /** Creates or migrates every table. Also run after {@link wipe} empties the storage. */
  private initSchema(): void {
    {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS config (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`);
      // Operator-only bookkeeping (alert throttling). Kept out of `config`,
      // which the console reads back through getConfig.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS ops_state (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS inbound_events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        type        TEXT NOT NULL,
        transport_message_id TEXT,
        message_id  TEXT,
        phone_number_id TEXT,
        payload     TEXT NOT NULL,
        received_at INTEGER NOT NULL
      );`);
      this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_inbound_status
        ON inbound_events (transport_message_id, type)
        WHERE transport_message_id IS NOT NULL;`);
      this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_inbound_message
        ON inbound_events (message_id)
        WHERE message_id IS NOT NULL;`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS outbound_messages (
        id                   INTEGER PRIMARY KEY AUTOINCREMENT,
        transport_message_id TEXT,
        recipient            TEXT NOT NULL,
        phone_number_id      TEXT,
        request              TEXT NOT NULL,
        status               TEXT NOT NULL,
        error                TEXT,
        created_at           INTEGER NOT NULL
      );`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS deliveries (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        phone_number_id TEXT,
        payload         TEXT NOT NULL,
        status          TEXT NOT NULL DEFAULT 'pending',
        attempts        INTEGER NOT NULL DEFAULT 0,
        last_error      TEXT,
        next_attempt_at INTEGER NOT NULL,
        created_at      INTEGER NOT NULL,
        finished_at     INTEGER
      );`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_deliveries_pending
        ON deliveries (status, next_attempt_at);`);
      // Retention sweeps filter on these timestamps. Without an index each sweep
      // is a full table scan, and Cloudflare bills rows *scanned* as rows read —
      // so an unindexed sweep turns into a cost that grows with stored history.
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_deliveries_created
        ON deliveries (created_at);`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_inbound_received
        ON inbound_events (received_at);`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_outbound_created
        ON outbound_messages (created_at);`);
      // The wamid join: a status event (`delivered`/`read`/`failed`) names the
      // outbound message it is about by `transport_message_id`, and the console
      // resolves that per page. Without an index each page is a full scan of
      // outbound_messages, billed as rows read.
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_outbound_transport
        ON outbound_messages (transport_message_id);`);
      // Kind-filtered event pages (`?kind=reply`) walk id DESC within one type.
      // Leading `type` makes that a range seek instead of a scan-and-discard,
      // which matters precisely on the filter an operator reaches for most: the
      // handful of real replies inside thousands of status callbacks.
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_inbound_type
        ON inbound_events (type, id);`);
      // Idempotency keys for sends (claimSendKey). `result` is NULL while the
      // send is in flight or its outcome is unknown; it holds the stored answer once it settles.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS send_keys (
        account_id TEXT NOT NULL,
        key        TEXT NOT NULL,
        body_hash  TEXT NOT NULL,
        result     TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (account_id, key)
      );`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_send_keys_created ON send_keys (created_at);`);
      for (const statement of BROADCAST_SCHEMA) this.sql.exec(statement);
      for (const statement of SCHEDULED_SCHEMA) this.sql.exec(statement);
      // Additive migration for objects created before a column existed. `type`
      // matters: SQLite applies column affinity on write, so an epoch-ms
      // timestamp landing in a TEXT column would come back out as a string and
      // every reader would have to guess. Timestamps declare INTEGER.
      const ensureColumn = (table: string, column: string, type = "TEXT"): void => {
        const columns = this.sql.exec(`PRAGMA table_info(${table})`).toArray();
        if (!columns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
        }
      };
      ensureColumn("inbound_events", "phone_number_id");
      ensureColumn("outbound_messages", "phone_number_id");
      // The origin of a send (EventOrigin JSON, e.g. its broadcast), copied onto the events about it.
      ensureColumn("outbound_messages", "origin");
      // Where the send came from (`OutboundSource`), for the operator's usage read. NULL before it existed.
      ensureColumn("outbound_messages", "source");
      // `api` when the integration created it, so its sends count as API use; NULL is the console.
      ensureColumn("broadcasts", "created_via");
      ensureColumn("scheduled_sends", "created_via");
      ensureColumn("deliveries", "phone_number_id");
      ensureColumn("broadcasts", "label");
      for (const column of RECEIPT_COLUMNS) ensureColumn("broadcast_recipients", column, "INTEGER");
      // Why a due scheduled send waits: the number may not send in bulk yet (`BulkSendRefusal`).
      ensureColumn("scheduled_sends", "held_reason");
      // When a delivery reached its terminal state (`delivered` or `failed`).
      // `created_at` alone can only say when the batch was ENQUEUED, so "last
      // delivery 15 days ago" was, until now, a sentence the gateway could not
      // honestly say — least of all about a row that spent five retries getting
      // there. Rows that predate this column stay NULL and MUST be read as "not
      // finished", never backfilled from `created_at`: that would invent a
      // completion moment out of an arrival moment, which is the exact lie the
      // column exists to stop. NULL is also the live meaning — queued, held for
      // want of a forwarding target, or waiting between retries.
      ensureColumn("deliveries", "finished_at", "INTEGER");
      // Status health (health.ts): the latest finished delivery, retryable dead letters
      // and the last hour's failed sends, each read without touching other rows.
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_deliveries_finished
        ON deliveries (finished_at DESC) WHERE finished_at IS NOT NULL;`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_deliveries_retryable
        ON deliveries (status) WHERE status = 'failed' AND payload != '';`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_outbound_failed
        ON outbound_messages (created_at) WHERE status = 'failed';`);
      // How long the subscriber took to answer the row's last attempt; NULL until one is made.
      ensureColumn("deliveries", "last_duration_ms", "INTEGER");
      // When the row's current retry cycle failed first: written on its 0 -> 1 attempt (or the
      // first attempt that finds it empty) and cleared by a requeue or a target change, which
      // start a new one. Batches already retrying when the column arrives start theirs now.
      if (!this.sql.exec("PRAGMA table_info(deliveries)").toArray().some((row) => row.name === "retry_started_at")) {
        addRetryCycle(this.sql, Date.now());
      }
      // The EVENT→BATCH KEY. Until now the only thing linking an event to the
      // delivery that carried it was that `ingest()` stamped both with the same
      // `now` — a coincidence, not a key: two callbacks landing in the same
      // millisecond produce two batches with identical timestamps, and either
      // side can be pruned independently. So the console could show "this event
      // was forwarded" for no row at all, and the queue could not say which
      // events a failed batch was holding.
      //
      // No foreign key, deliberately: retention deletes deliveries and
      // inbound_events on different windows (docs/data-lifecycle.md), so the
      // pointer is expected to dangle and every reader treats a missing join as
      // "the batch is gone", never as an error. Rows that predate the column
      // stay NULL and are never backfilled — there is no honest value to guess.
      ensureColumn("inbound_events", "delivery_id", "INTEGER");
      // After the column exists, not with the indexes above: a fresh object
      // creates the table without it (the CREATE TABLE stays the historical
      // shape, additive migrations are the only way a column arrives).
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_inbound_delivery
        ON inbound_events (delivery_id);`);
      this.sql.exec(HELD_WEBHOOKS_TABLE);
      // Older held rows stay NULL: SQLite's unique index lets NULLs repeat.
      ensureColumn("held_webhooks", "batch_hash");
      // Rows under relay-only's rules (`relay-storage.ts`), whatever the account's mode becomes.
      ensureColumn("deliveries", "relay", "INTEGER NOT NULL DEFAULT 0");
      ensureColumn("held_webhooks", "relay", "INTEGER NOT NULL DEFAULT 0");
      this.sql.exec(RELAY_CONTENT_INDEX);
      // A release without the mark may have written rows in this mode.
      if (this.isRelay()) markRelayContent(this.sql);
      this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS uq_held_batch ON held_webhooks (batch_hash);");
      // The platform notices already queued, by the control plane's handoff id (`acceptNotice`).
      this.sql.exec(`CREATE TABLE IF NOT EXISTS platform_notices (
        id          INTEGER PRIMARY KEY,
        received_at INTEGER NOT NULL
      );`);
      // Raw coexistence sync webhooks (history, contacts), cut down to this WABA's
      // sync changes. Meta sends them once per number, so they are kept for
      // reprocessing until their own terms (sync-expiry.ts).
      this.sql.exec(`CREATE TABLE IF NOT EXISTS sync_payloads (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        fields      TEXT NOT NULL,
        sha256      TEXT NOT NULL UNIQUE,
        byte_size   INTEGER NOT NULL,
        part_count  INTEGER NOT NULL,
        received_at INTEGER NOT NULL
      );`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS sync_payload_parts (
        payload_id INTEGER NOT NULL,
        ordinal    INTEGER NOT NULL,
        chunk      BLOB NOT NULL,
        PRIMARY KEY (payload_id, ordinal)
      );`);
      // Processing state of each raw payload (processSyncBatch). `cursor` counts the
      // items already applied, so a payload spread over several alarm wakes resumes.
      // A payload captured before these columns existed is NULL here, i.e. pending.
      ensureColumn("sync_payloads", "cursor", "INTEGER NOT NULL DEFAULT 0");
      ensureColumn("sync_payloads", "processed_at", "INTEGER");
      ensureColumn("sync_payloads", "error", "TEXT");
      // Failed or aborted wakes on this payload since it last made progress (processSyncBatch).
      ensureColumn("sync_payloads", "attempts", "INTEGER NOT NULL DEFAULT 0");
      ensureColumn("sync_payloads", "reprocessed_at", "INTEGER");
      this.sql.exec(SYNC_PAYLOADS_DELETED_SCHEMA);
      // Numbers erased by eraseByPhone. Raw payloads not applied yet keep them, so processing
      // consults this table to keep an erased number from coming back.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS erased_numbers (
        digits    TEXT PRIMARY KEY,
        erased_at INTEGER NOT NULL
      );`);
      // Outbound history media whose placeholder is not stored yet: a media webhook
      // with no customer number cannot be filed until the placeholder names one.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS history_media (
        id      TEXT PRIMARY KEY,
        at      INTEGER NOT NULL,
        type    TEXT NOT NULL,
        text    TEXT,
        content TEXT
      );`);
      // The conversation store (eccos-yqbz.2). Outside the content sweep on purpose:
      // these rows are the conversations themselves, so per-workspace retention
      // will own their lifetime, not CONTENT_RETENTION_DAYS.
      const hasTable = (name: string) =>
        this.sql.exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`, name).toArray().length > 0;
      const hasConversations = hasTable("messages");
      const hasCustomerIds = hasTable("customer_ids");
      const hasReads = hasTable("conversation_reads");
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(`CREATE TABLE IF NOT EXISTS contacts (
          wa_id      TEXT PRIMARY KEY,
          name       TEXT,
          source     TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );`);
        this.sql.exec(`CREATE TABLE IF NOT EXISTS messages (
          id              TEXT PRIMARY KEY,
          wa_id           TEXT NOT NULL,
          direction       TEXT NOT NULL,
          origin          TEXT NOT NULL,
          type            TEXT NOT NULL,
          text            TEXT,
          content         TEXT,
          at              INTEGER NOT NULL,
          status          TEXT,
          error           TEXT,
          target_id       TEXT,
          phone_number_id TEXT,
          created_at      INTEGER NOT NULL
        );`);
        // Whether the subscriber took an imported message (history-forward.ts).
        ensureColumn("messages", "history_forwarded_at", "INTEGER");
        for (const index of HISTORY_INDEXES) this.sql.exec(index);
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_wa_at ON messages (wa_id, at);`);
        // The export's order, `(at, rowid)` newest first: its pages seek on this instead of sorting the table.
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_at ON messages (at);`);
        // Read state per conversation: inbound live messages with rowid above read_seq are unread.
        // marked_unread is the operator's flag. Created before the backfills, which write it.
        this.sql.exec(`CREATE TABLE IF NOT EXISTS conversation_reads (
          wa_id         TEXT PRIMARY KEY,
          read_seq      INTEGER NOT NULL,
          marked_unread INTEGER NOT NULL DEFAULT 0
        );`);
        // The phone number each known BSUID belongs to (eccos-yx0v): Meta withholds the
        // number for a while, and the BSUID alone must still find the phone's conversation.
        this.sql.exec(`CREATE TABLE IF NOT EXISTS customer_ids (
          user_id TEXT PRIMARY KEY,
          wa_id   TEXT NOT NULL
        );`);
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_customer_ids_wa ON customer_ids (wa_id);`);
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_target ON messages (target_id);`);
        // Partial: the newest window-opening inbound of a thread reads at most one index entry.
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_wa_inbound ON messages (wa_id, at)
          WHERE direction = 'in' AND type <> 'system';`);
        // Media bookkeeping (eccos-yqbz.6). One row per media id, in states: `failed`
        // (retried once `next_attempt_at` passes), `stored` (the R2 object exists),
        // `gone` (given up), `erased` (tombstone: the R2 object is due to be deleted).
        this.sql.exec(`CREATE TABLE IF NOT EXISTS media (
          media_id        TEXT PRIMARY KEY,
          state           TEXT NOT NULL,
          attempts        INTEGER NOT NULL DEFAULT 0,
          last_error      TEXT,
          next_attempt_at INTEGER,
          updated_at      INTEGER NOT NULL
        );`);
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_media_retry ON media (state, next_attempt_at);`);
        // Partial, on the media id: finding the media messages reads only those rows,
        // not the whole conversation store on every alarm.
        this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_media ON messages (json_extract(content, '$.media.id'))
          WHERE json_extract(content, '$.media.id') IS NOT NULL;`);
        // Same transaction as the CREATE TABLEs: a backfill that fails rolls the
        // tables back too, so the next start retries instead of finding a
        // half-filled store that looks complete.
        if (!hasConversations) this.backfillConversations();
        else if (!hasCustomerIds) this.backfillCustomerIds();
        // Conversations that exist on deploy start read: only later messages are unread.
        if (!hasReads) {
          this.sql.exec(
            `INSERT INTO conversation_reads (wa_id, read_seq, marked_unread)
             SELECT wa_id, MAX(rowid), 0 FROM messages WHERE origin = 'live' GROUP BY wa_id
             ON CONFLICT(wa_id) DO UPDATE SET read_seq = excluded.read_seq, marked_unread = 0`,
          );
        }
      });
    }
  }

  /**
   * Who owns this WABA's data. When another account provisions it (the previous owner
   * removed it), everything stored here goes first: history, contacts, media, held
   * webhooks, scheduled sends, and the forwarding target and secret. `removedOwner` is the
   * control plane's record of the last removal, for objects stamped before this existed.
   * With neither, what the object holds is another's if this is the account's first connection.
   */
  async claimOwner(
    accountId: string,
    removedOwner: string | null,
    storage?: StorageStamp,
    registration?: WabaRegistration,
  ): Promise<{ wiped: boolean }> {
    this.claims++;
    const previous = this.ownerAccount() ?? removedOwner;
    const wiped = previous === null ? registration?.firstConnection === true && this.hasBeenUsed() : previous !== accountId;
    if (wiped) await this.wipe();
    this.stampOwner(accountId);
    if (storage) this.adoptStorage(storage);
    this.settleRegistrationTarget(accountId, registration);
    return { wiped };
  }

  /**
   * The target sent with a registration. While the account does not own this object it waits aside, as the claim's
   * wipe would delete it, and one from an older registration never replaces it. An `active` WABA with no owner on
   * record is its account's.
   */
  saveRegistrationTarget(
    { accountId, registeredAt, active }: { accountId: string; registeredAt: number; active: boolean },
    entries: Record<string, string>,
    accountUrl: string | null,
  ): void {
    const owner = this.ownerAccount();
    if (owner === accountId || (owner === null && active)) {
      this.saveConfig(entries, accountUrl);
      return;
    }
    const waiting = this.registrationTarget();
    if (waiting && waiting.registeredAt > registeredAt) return;
    const same = waiting?.accountId === accountId && waiting.registeredAt === registeredAt ? waiting : null;
    const target: RegistrationTarget = {
      accountId,
      registeredAt,
      entries: { ...same?.entries, ...entries },
      accountUrl: "SUBSCRIBER_WEBHOOK_URL" in entries ? accountUrl : (same?.accountUrl ?? null),
    };
    this.sql.exec("INSERT OR REPLACE INTO ops_state (key, value) VALUES ('registration_target', ?)", JSON.stringify(target));
  }

  /** Once the account owns the object: its target applies if it came with this registration, and none waits any more. */
  private settleRegistrationTarget(accountId: string, registration: WabaRegistration | null | undefined): void {
    const target = this.registrationTarget();
    if (!target) return;
    this.sql.exec("DELETE FROM ops_state WHERE key = 'registration_target'");
    if (target.accountId === accountId && target.registeredAt === registration?.registeredAt) this.saveConfig(target.entries, target.accountUrl);
  }

  private registrationTarget(): RegistrationTarget | null {
    const row = this.sql.exec("SELECT value FROM ops_state WHERE key = 'registration_target'").toArray()[0];
    return row ? (JSON.parse(String(row.value)) as RegistrationTarget) : null;
  }

  /** The mode the current write runs in, stamping the one it carries when it is newer (`resolveStorage`). Throws when there is none. */
  adoptStorage(storage?: StorageStamp): StorageMode {
    return resolveStorage(this.sql, this.ownerAccount(), storage);
  }

  /**
   * Whether this is a relay-only account's object, for what reads or refuses. With no mode at all it is not: what it
   * holds was stored in full, and turning relay-only on stamps it before anything is deleted. The stamp a removal's
   * purge leaves is its past owner's, and says nothing of what the next one receives before its claim.
   */
  private isRelay(storage?: StorageStamp): boolean {
    if (storage) return this.adoptStorage(storage) === "relay";
    const stamped = stampedStorage(this.sql);
    return stamped?.mode === "relay" && stamped.accountId === this.ownerAccount();
  }

  /**
   * As `adoptStorage`, for what records a send Meta has answered. Refusing would make the client send it again, so
   * with no mode it is recorded as relay-only does, without content.
   */
  private recordsRelay(storage?: StorageStamp): boolean {
    return storage || stampedStorage(this.sql) ? this.adoptStorage(storage) === "relay" : true;
  }

  /** For the alarm: whether there is a mode to write in, asking the control plane when none is stamped. */
  private async findStorage(): Promise<"known" | "none" | "unavailable"> {
    const known = () => this.ownerAccount() !== null && stampedStorage(this.sql) !== null;
    if (!known()) {
      try {
        const route = await getControlPlaneStub(this.env).forwardingRoute(this.wabaIdForOps());
        if (route.storage && this.forwardsFor(route)) this.adoptStorage(route.storage);
      } catch (error) {
        this.logWarn("storage", "mode-lookup-failed", error);
        return "unavailable";
      }
    }
    return known() ? "known" : "none";
  }

  /** The mode for rows that follow the account's mode now: the stamped one, unless the call carries a newer. */
  private currentStorage(storage?: StorageStamp): StorageStamp | undefined {
    const stamped = stampedStorage(this.sql);
    return stamped && stamped.accountId === storage?.accountId && stamped.revision >= storage.revision ? stamped : storage;
  }

  /** Drops the relay-only content past its 72 hours. Runs before anything that could send it or queue it again. */
  private expireContent(): void {
    const batches = expireRelayContent(this.sql, Date.now());
    if (batches === 0) return;
    console.warn(JSON.stringify({ level: "warn", area: "storage", event: "relay_content_expired", wabaId: this.wabaIdForOps(), batches }));
  }

  private ownerAccount(): string | null {
    const stamped = this.sql.exec(`SELECT value FROM ops_state WHERE key = 'owner_account'`).toArray()[0]?.value;
    return typeof stamped === "string" ? stamped : null;
  }

  /** Holds what only comes after a claim: before its first one, a new WABA has at most held webhooks and raw sync payloads. */
  private hasBeenUsed(): boolean {
    if (["META_WABA_ID", "SUBSCRIBER_WEBHOOK_URL", "SUBSCRIBER_SECRET"].some((key) => this.getConfigValue(key))) return true;
    const tables = ["inbound_events", "messages", "contacts", "outbound_messages", "scheduled_sends", "broadcasts", "send_keys"];
    return tables.some((table) => this.sql.exec(`SELECT 1 FROM ${table} LIMIT 1`).toArray().length > 0);
  }

  private stampOwner(accountId: string): void {
    this.sql.exec(
      "INSERT INTO ops_state (key, value) VALUES ('owner_account', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      accountId,
    );
  }

  /**
   * Deletes everything a removed WABA stored, media included, for one attempt of its purge (`waba-removals.ts`).
   * Throws, deleting nothing more, once that attempt or a later one has wiped the object: the WABA may have
   * been registered again since. Leaves the mode stamped, so a write that was in flight stores no content.
   */
  async purge(attempt: number, storage?: StorageStamp): Promise<void> {
    // Before the bump: an obsolete attempt must not stop a later claim.
    if (attempt <= this.lastPurge()) throw new Error("this WABA was already purged");
    this.claims++;
    await this.wipe(attempt);
    if (storage) stampStorage(this.sql, storage);
    // Its object may land after the wipe: the next attempt deletes it.
    if (this.mediaInFlight > 0) throw new Error("a media download is still in flight");
  }

  private lastPurge(): number {
    return Number(this.sql.exec("SELECT value FROM ops_state WHERE key = 'last_purge'").toArray()[0]?.value ?? 0);
  }

  private async wipe(purge?: number): Promise<void> {
    const { claims } = this;
    const assertCurrent = () => {
      if (purge !== undefined && purge <= this.lastPurge()) throw new Error("this WABA was already purged");
      if (this.claims !== claims) throw new Error("a later claim or purge overtook this wipe");
    };
    this.wiping++;
    try {
      let ended: number;
      do {
        ended = this.mediaEnded;
        await deleteMediaForWaba(this.env.MEDIA, this.wabaIdForOps(), assertCurrent);
        assertCurrent();
      } while (this.mediaEnded !== ended);
    } finally {
      this.wiping--;
    }
    const lastPurge = purge ?? this.lastPurge();
    const target = purge === undefined ? this.registrationTarget() : null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.syncCache = null;
    this.circuitGeneration++;
    this.wipes++;
    this.templateDefinitions = new TemplateDefinitions((name, language) => this.loadTemplateDefinition(name, language));
    this.initSchema();
    // Outlives the wipe, a next owner's included, for an attempt still under way.
    if (lastPurge > 0) this.sql.exec("INSERT INTO ops_state (key, value) VALUES ('last_purge', ?)", String(lastPurge));
    if (target) this.sql.exec("INSERT INTO ops_state (key, value) VALUES ('registration_target', ?)", JSON.stringify(target));
  }

  /**
   * One bounded batch of what turning relay-only on asks of this WABA: its sends stop, and what the
   * mode does not keep goes (`relay-purge.ts`). `more` asks for another call at once; `waiting` for
   * one later, as media is in flight, R2 refused, or the data is still another account's, for the
   * owner's claim to wipe. `done` too when a newer change of mode has replaced this one.
   */
  async purgeForRelay(storage: StorageStamp): Promise<{ state: "done" | "more" | "waiting"; counts: Record<string, number> }> {
    if (this.ownerAccount() === null) {
      // As `claimOwner` would: the data is the registry's owner's, unless another account removed the WABA
      // before or this one never had it connected: then its claim wipes it.
      const { owner, removedOwner, registration, storage: current } = await getControlPlaneStub(this.env).forwardingRoute(this.wabaIdForOps());
      if (this.ownerAccount() === null && owner !== null && (removedOwner ?? owner) === owner && !(registration?.firstConnection && this.hasBeenUsed())) {
        this.stampOwner(owner);
        // Its mode now, so a purge of an older change that arrives late finds itself replaced.
        if (current) this.adoptStorage(current);
        this.settleRegistrationTarget(owner, registration);
      }
    }
    if (this.ownerAccount() !== storage.accountId) return { state: "waiting", counts: {} };
    this.adoptStorage(storage);
    const replaced = () => {
      const stamped = stampedStorage(this.sql);
      return stamped?.accountId !== storage.accountId || stamped.revision !== storage.revision;
    };
    if (replaced()) return { state: "done", counts: {} };
    const { counts, more } = this.ctx.storage.transactionSync(() => {
      const { scheduled, broadcasts } = this.stopSends();
      const batch = purgeBatch(this.sql, storage.revision);
      this.tombstoneUnreferencedMedia(batch.mediaIds);
      return { more: batch.more, counts: { ...batch.counts, scheduledStopped: scheduled, broadcastsStopped: broadcasts } };
    });
    this.syncCache = null;
    // An alarm running now read the old mode: its own re-arm must not push this one's back.
    this.wakeArrived = true;
    this.expireContent();
    const expiry = nextRelayExpiry(this.sql);
    if (expiry !== null) await this.armBy(expiry);
    if (this.mediaInFlight > 0 || !(await this.purgeErasedMedia()) || this.mediaInFlight > 0) {
      await this.armBy(Date.now() + MEDIA_RETRY_MS);
      return { state: more ? "more" : "waiting", counts };
    }
    if (more) return { state: "more", counts };
    // An object no row names: a download the runtime cut short may have written it.
    await deleteMediaForWaba(this.env.MEDIA, this.wabaIdForOps(), () => {
      if (replaced()) throw new Error("the storage mode changed during the purge");
    });
    return { state: "done", counts };
  }

  /** The object's present bookmark and, with `at`, the one it had then or up to a few minutes before. */
  async restorePoint(at?: number): Promise<{ now: string; at: string | null }> {
    return { now: await this.currentBookmark(), at: at === undefined ? null : await this.ctx.storage.getBookmarkForTime(at) };
  }

  /**
   * Restores the object to `bookmark`: notes what must survive, and starts again, where {@link finishRestore}
   * goes on. Never returns, and nothing else runs in the object meanwhile, a send's answer included.
   */
  async beginRestore(bookmark: string, accountId: string, token: string, storage: StorageStamp): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      // A change of mode no write has brought here yet: `restoreRefusal` compares it.
      this.adoptStorage(storage);
      this.sql.exec("DELETE FROM send_keys WHERE created_at < ?", Date.now() - SEND_KEY_TTL_MS);
      writeRestoreToken(this.sql, null);
      writeRestoreProgress(this.sql, null);
      const kept = keptState(this.sql);
      writeRestoreToken(this.sql, token);
      await this.ctx.storage.sync();
      const undo = await this.currentBookmark();
      await getControlPlaneStub(this.env).openRestore(this.wabaIdForOps(), { token, accountId, undo, kept, undoing: null });
      await this.armBookmark(bookmark);
      await this.restart();
    });
  }

  /**
   * On every start, before anything else: settles data just restored, or takes it back. A failure here stops the
   * start, so nobody is answered, and the next one goes on: every step can be repeated.
   */
  private async finishRestore(): Promise<void> {
    const restore = await this.pendingRestore();
    if (!restore) return;
    const controlPlane = getControlPlaneStub(this.env);
    const wabaId = this.wabaIdForOps();
    if (restoreToken(this.sql) === restore.token) {
      // Today's data: the restore never happened, or was taken back. The token goes last, as without it this would pass for restored data.
      await this.ctx.storage.setAlarm(Date.now());
      await controlPlane.closeRestore(wabaId, restore.token, { ok: false, reason: restore.undoing ?? "not_restored" });
      writeRestoreToken(this.sql, null);
      return;
    }
    if (!restore.undoing) {
      const outcome = await this.settleRestore(restore);
      if (outcome.ok) {
        await this.ctx.storage.setAlarm(Date.now());
        await controlPlane.closeRestore(wabaId, restore.token, outcome);
        writeRestoreProgress(this.sql, null);
        return;
      }
      await controlPlane.undoRestore(wabaId, restore.token, outcome.reason);
    }
    await this.armBookmark(restore.undo);
    await this.restart();
  }

  /** What may not come back goes, and what was sent is not sent again. All or nothing, and once. */
  private async settleRestore(restore: PendingRestore): Promise<RestoreOutcome> {
    const { token } = restore;
    const { tries, settled } = restoreProgress(this.sql, token);
    if (settled) return settled;
    const refused = restoreRefusal(this.sql, restore);
    if (refused) return { ok: false, reason: refused };
    if (tries >= MAX_RESTORE_TRIES) return { ok: false, reason: "settle_failed" };
    writeRestoreProgress(this.sql, { token, tries: tries + 1, settled: null });
    await this.ctx.storage.sync();
    try {
      const retention = await this.conversationRetention();
      if (typeof retention === "string") throw new Error("the retention window could not be read");
      const { contentDays, deliveryDays } = resolveRetentionDays(this.env);
      const now = Date.now();
      return this.ctx.storage.transactionSync(() => {
        this.sql.exec("UPDATE scheduled_sends SET status = 'pending' WHERE status = 'sending'");
        const stopped = this.stopSends();
        discardNotices(this.sql);
        const erased = putBack(this.sql, restore.kept, now);
        // Each keeps its own date, so taking this restore back does not repeat it.
        for (const { digits, erased_at } of erased) this.eraseRows(digits, this.isRelay(), erased_at);
        this.pruneExpired(now, contentDays, deliveryDays);
        expireHeld(this.sql, now);
        if (retention.days !== null) this.pruneConversationsBefore(conversationCutoff(now, retention.days));
        // The alarm sweeps the rest at once, and deletes the files from R2.
        this.sql.exec("DELETE FROM config WHERE key = ?", LAST_SWEEP_KEY);
        const outcome = { ok: true as const, erased: erased.length, ...stopped };
        writeRestoreProgress(this.sql, { token, tries, settled: outcome });
        return outcome;
      });
    } catch (error) {
      this.logWarn("restore", "settle-failed", error);
      return { ok: false, reason: "settle_failed" };
    }
  }

  /** Throws when the control plane does not answer: this may be data not settled yet. */
  private async pendingRestore(): Promise<PendingRestore | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await getControlPlaneStub(this.env).pendingRestore(this.wabaIdForOps());
      } catch (error) {
        if (attempt === 3) throw error;
        await scheduler.wait(attempt * 100);
      }
    }
  }

  /** Cloudflare drops an alarm that fails for some two minutes, and a start refused fails the one that caused it: it goes on later. */
  private async keepAlarm(): Promise<void> {
    const at = await this.ctx.storage.getAlarm();
    if (at !== null && at > Date.now()) return;
    await this.ctx.storage.setAlarm(Date.now() + ROUTE_RETRY_MS);
    await this.ctx.storage.sync();
  }

  // Cloudflare's recovery, which does not run locally: tests stand in for these three.
  async currentBookmark(): Promise<string> {
    return this.ctx.storage.getCurrentBookmark();
  }

  async armBookmark(bookmark: string): Promise<void> {
    await this.ctx.storage.onNextSessionRestoreBookmark(bookmark);
  }

  async restart(): Promise<void> {
    this.ctx.abort("restarting to restore this WABA's data");
  }

  /** What `stopSends` would stop, for the account that owns it. */
  openOutbound(accountId: string): { scheduled: number; broadcasts: number } {
    const count = (table: string, status: string) =>
      Number(this.sql.exec(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id = ? AND status = ?`, accountId, status).one().n);
    return { scheduled: count("scheduled_sends", "pending"), broadcasts: count("broadcasts", "running") };
  }

  /** On removal: pending scheduled sends are cancelled and running broadcasts stopped. */
  async stopOutbound(): Promise<{ scheduled: number; broadcasts: number }> {
    return this.stopSends();
  }

  private stopSends(): { scheduled: number; broadcasts: number } {
    const now = Date.now();
    return this.ctx.storage.transactionSync(() => {
      const scheduled = this.sql
        .exec(
          `UPDATE scheduled_sends SET status = 'cancelled', components = NULL, updated_at = ? WHERE status = 'pending' RETURNING key`,
          now,
        )
        .toArray().length;
      const running = this.sql.exec(`SELECT id FROM broadcasts WHERE status = 'running'`).toArray();
      for (const { id } of running) this.endBroadcast(String(id), "cancelled", null, now);
      return { scheduled, broadcasts: running.length };
    });
  }

  /** Stores a sync webhook body once. The key is the SHA-256 of the webhook as Meta sent it,
   * so a retry is a duplicate even though `body` holds only this WABA's part. */
  async captureSyncPayload(
    fields: string[],
    body: string,
    webhookSha256?: string,
    storage?: StorageStamp,
  ): Promise<{ duplicate: boolean; bytes: number; parts: number }> {
    const bytes = new TextEncoder().encode(body);
    const sha256 = webhookSha256 ?? (await sha256Hex(bytes));
    // The webhook route drops it when the account is relay-only; here the mode changed since, and Meta's retry finds the
    // new one. After the last await, so a purge that ran during it is seen.
    if (this.adoptStorage(storage) === "relay") throw new Error(RELAY_ONLY);
    const parts = Math.max(1, Math.ceil(bytes.length / SYNC_PART_BYTES));
    let duplicate = true;
    this.ctx.storage.transactionSync(() => {
      if (wasSyncPayloadDeleted(this.sql, sha256)) return;
      const row = this.sql
        .exec(
          `INSERT OR IGNORE INTO sync_payloads (fields, sha256, byte_size, part_count, received_at)
           VALUES (?, ?, ?, ?, ?) RETURNING id`,
          fields.join(","),
          sha256,
          bytes.length,
          parts,
          Date.now(),
        )
        .toArray()[0];
      if (!row) return;
      duplicate = false;
      for (let i = 0; i < parts; i++) {
        const chunk = bytes.slice(i * SYNC_PART_BYTES, (i + 1) * SYNC_PART_BYTES);
        this.sql.exec(
          `INSERT INTO sync_payload_parts (payload_id, ordinal, chunk) VALUES (?, ?, ?)`,
          row.id,
          i,
          chunk.buffer,
        );
      }
    });
    if (!duplicate) this.wakeNow();
    return { duplicate, bytes: bytes.length, parts };
  }

  /** The event with the origin of the message it is about, when Eccos sent that message with one. */
  private withOrigin(ev: WhatsAppCallbackEvent): WhatsAppCallbackEvent {
    const wamid = "transportMessageId" in ev ? ev.transportMessageId : "replyTo" in ev ? ev.replyTo : undefined;
    if (!wamid) return ev;
    const row = this.sql
      .exec(`SELECT origin FROM outbound_messages WHERE transport_message_id = ? AND origin IS NOT NULL LIMIT 1`, wamid)
      .toArray()[0];
    return row ? { ...ev, ...(JSON.parse(String(row.origin)) as EventOrigin) } : ev;
  }

  /**
   * Queues a platform notice the control plane hands over, as a batch of its own: never an
   * inbound event, and never what activates the account (`isEventBatch`). A repeat of the same
   * handoff is dropped, and so is every notice while this WABA's own target takes messages only.
   * False, queuing nothing, when this object holds another account's data.
   */
  acceptNotice(handoffId: number, accountId: string, notice: PlatformNotice, storage?: StorageStamp): boolean {
    const owner = this.ownerAccount();
    if (owner !== null && owner !== accountId) return false;
    const relay = this.adoptStorage(storage) === "relay";
    if (this.targetTakesMessagesOnly()) return true;
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      const fresh = this.sql
        .exec(`INSERT OR IGNORE INTO platform_notices (id, received_at) VALUES (?, ?) RETURNING id`, handoffId, now)
        .toArray().length;
      if (!fresh) return;
      this.sql.exec(
        `INSERT INTO deliveries (phone_number_id, payload, status, attempts, next_attempt_at, created_at, relay)
         VALUES (NULL, ?, 'pending', 0, ?, ?, ?)`,
        JSON.stringify({ events: [notice] }),
        now,
        now,
        relay ? 1 : 0,
      );
    });
    this.wakeNow();
    return true;
  }

  /** `heldPending` tells the worker that batches held while the WABA was not active still
   * wait for `releaseHeld` (activation raced the hold). `relayHeldAt` is when a batch held under
   * relay-only's rules arrived: it keeps them, and that date, whatever the mode is now. */
  ingest(events: WhatsAppCallbackEvent[], storage?: StorageStamp, relayHeldAt?: number): { received: number; heldPending: boolean } {
    if (events.length === 0) return { received: 0, heldPending: hasHeld(this.sql) };
    const relay = this.adoptStorage(storage) === "relay" || relayHeldAt !== undefined;
    const now = Date.now();
    const insertedIds: number[] = [];
    const fresh: WhatsAppCallbackEvent[] = [];
    let noted = false;
    this.ctx.storage.transactionSync(() => {
      const stored = events.map((ev) => this.withOrigin(ev));
      for (const ev of stored) {
        const tmid = "transportMessageId" in ev ? ev.transportMessageId : null;
        const mid = "messageId" in ev ? ev.messageId : null;
        const phoneNumberId = ev.phoneNumberId?.trim() || null;
        const insertedRows = this.sql
          .exec(
            `INSERT OR IGNORE INTO inbound_events
               (type, transport_message_id, message_id, phone_number_id, payload, received_at)
             VALUES (?, ?, ?, ?, ?, ?)
             RETURNING id`,
            ev.type,
            tmid,
            mid,
            phoneNumberId,
            JSON.stringify(relay ? eventProjection(ev) : ev),
            now,
          )
          .toArray();
        const row = insertedRows[0];
        if (row) {
          insertedIds.push(Number(row.id));
          fresh.push(ev);
        }
        if (!relay) this.writeConversation(ev, now);
      }
      if (stored.some((ev) => this.deliversOwnSend(ev.type, "transportMessageId" in ev ? ev.transportMessageId : null))) {
        this.noteActivation("outbound_delivered", now);
      }
      noted = noteEventCapabilities(this.sql, this.getConfigValue("CONNECTED_AT"), stored, now);
      if (insertedIds.length > 0) {
        // Relay-only: a repeated event may be delivered, and its content gone, already.
        const queued = relay ? fresh : stored;
        const phoneIds = new Set(queued.map((event) => event.phoneNumberId?.trim() || null));
        const phoneNumberId = phoneIds.size === 1 ? [...phoneIds][0] ?? null : null;
        const batch = this.sql
          .exec(
            `INSERT INTO deliveries (phone_number_id, payload, status, attempts, next_attempt_at, created_at, relay)
             VALUES (?, ?, 'pending', 0, ?, ?, ?)
             RETURNING id`,
            phoneNumberId,
            JSON.stringify({ events: queued }),
            now,
            relayHeldAt ?? now,
            relay ? 1 : 0,
          )
          .toArray()[0];
        // The link, written in the SAME transaction that created both sides, so
        // an event never exists with a batch it cannot name.
        //
        // A second statement rather than stamping each row at insert time (which
        // would mean inserting the delivery first): the batch is only created
        // when something new arrived, and a delivery inserted up-front and
        // rolled back on an all-duplicate callback would burn an AUTOINCREMENT
        // id. Those ids are now VISIBLE — the console calls a batch `#N` — and a
        // numbering with holes invites an operator to hunt for a delivery that
        // was never a delivery.
        //
        // Only the rows this call inserted are stamped. A duplicate keeps the
        // `delivery_id` of the batch that first carried it, which is the honest
        // answer: that is the batch the subscriber received it in.
        if (batch) {
          this.sql.exec(
            `UPDATE inbound_events SET delivery_id = ? WHERE id IN ${JSON_IDS}`,
            Number(batch.id),
            JSON.stringify(insertedIds),
          );
        }
      }
    });
    // Ties this object's id to its WABA in Workers Logs; duplicates are events minus inserted.
    console.log(
      JSON.stringify({
        level: "info",
        area: "ingest",
        event: "ingested",
        wabaId: this.wabaIdForOps(),
        eventCount: events.length,
        inserted: insertedIds.length,
      }),
    );
    if (insertedIds.length > 0 || noted) this.wakeNow();
    return { received: events.length, heldPending: hasHeld(this.sql) };
  }

  /** Holds a batch of a WABA that is not active yet (see held-webhooks.ts). */
  async hold(
    phoneNumberId: string | null,
    events: WhatsAppCallbackEvent[],
    storage?: StorageStamp,
  ): Promise<{ held: boolean; heldEvents: number }> {
    // Before and after the await: the mode may change during it, either way.
    const before = this.adoptStorage(storage);
    const key = await heldBatchKey(phoneNumberId, events);
    const after = this.adoptStorage(storage);
    const result = holdBatch(this.sql, key, phoneNumberId, events, Date.now(), before === "relay" || after === "relay");
    if (result.held) await this.armSweep();
    return result;
  }

  /** The sweep expires held batches; make sure an alarm comes for it. */
  private async armSweep(): Promise<void> {
    await this.armBy(Date.now() + SWEEP_INTERVAL_MS);
  }

  /**
   * The cron's daily pass (`retention-pass.ts`). With no traffic nothing else wakes this object to prune, so this arms
   * the alarm when a row is overdue, and for the sync payloads' next expiry; with neither it arms nothing.
   * `conversationDays` only decides whether to wake: the sweep asks for the window again.
   */
  async armRetention(conversationDays: number | null): Promise<void> {
    const now = Date.now();
    const { contentDays, deliveryDays } = resolveRetentionDays(this.env);
    const rules = bufferRules(now, contentDays, deliveryDays);
    if (conversationDays !== null) rules.push(...conversationRules(conversationCutoff(now, conversationDays)));
    const at = haveWork(this.sql, rules) ? now : nextSyncExpiry(this.sql);
    if (at !== null) await this.armBy(Math.max(at, this.nextSweepAt()));
  }

  private nextSweepAt(): number {
    return Number(this.getConfigValue(LAST_SWEEP_KEY) ?? 0) + SWEEP_INTERVAL_MS;
  }

  /** Sets the alarm for `at` unless one comes earlier. */
  private async armBy(at: number): Promise<void> {
    const armed = await this.ctx.storage.getAlarm();
    if (armed === null || armed > at) await this.ctx.storage.setAlarm(at);
  }

  /**
   * Holds a batch of a number the active WABA's registry lacks, while `phone-reconcile.ts` asks
   * Meta. `startedAt` is set when this batch starts a reconcile, held or not (the hold is
   * bounded): the token that ends it. `endedAt` alone when one ran within the window: Meta was
   * just asked, so the batch is not held.
   */
  async holdUnknownPhone(
    phoneNumberId: string,
    events: WhatsAppCallbackEvent[],
    storage?: StorageStamp,
  ): Promise<{ held: boolean; heldEvents: number; startedAt: number | null } | { endedAt: number }> {
    const now = Date.now();
    const running = this.phoneReconcileRunning(now);
    if (!running && now - Number(this.getConfigValue(PHONE_RECONCILE_STARTED_KEY) ?? 0) < PHONE_RECONCILE_EVERY_MS) {
      return { endedAt: Number(this.getConfigValue(PHONE_RECONCILE_ENDED_KEY) ?? 0) };
    }
    const before = this.adoptStorage(storage);
    const key = await heldBatchKey(phoneNumberId, events);
    // Armed first, so a failed arm leaves neither a batch held nor a reconcile started.
    await this.armSweep();
    return this.ctx.storage.transactionSync(() => {
      const after = this.adoptStorage(storage);
      const result = holdBatch(this.sql, key, phoneNumberId, events, now, before === "relay" || after === "relay");
      if (running) return { ...result, startedAt: null };
      this.sql.exec("INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)", PHONE_RECONCILE_STARTED_KEY, String(now));
      return { ...result, startedAt: now };
    });
  }

  /**
   * Ends the reconcile `startedAt` began; a no-op once a newer one started. Given the WABA's
   * phones as Meta and the plan left them, releases. `unasked` when Meta was not asked: what is
   * held stays, and the next batch may start another; while a reconnect waits it stays through
   * other releases too, for the reconnect's own release to deliver.
   */
  endPhoneReconcile(
    startedAt: number,
    phoneNumberIds: string[] | null,
    unasked: "inactive" | "reconnecting" | null = null,
    storage?: StorageStamp,
  ): { released: number; discarded: number } {
    if (this.getConfigValue(PHONE_RECONCILE_STARTED_KEY) !== String(startedAt)) return { released: 0, discarded: 0 };
    if (unasked) {
      this.sql.exec("DELETE FROM config WHERE key = ?", PHONE_RECONCILE_STARTED_KEY);
      if (unasked === "reconnecting") this.saveConfig({ [PHONE_RECONNECT_WAIT_KEY]: String(Date.now() + PHONE_RECONCILE_EVERY_MS) });
      return { released: 0, discarded: 0 };
    }
    this.saveConfig({ [PHONE_RECONCILE_ENDED_KEY]: String(Math.max(Date.now(), startedAt)) });
    return phoneNumberIds ? this.releaseHeld(phoneNumberIds, storage) : { released: 0, discarded: 0 };
  }

  /** True at most once per PHONE_ALERT_EVERY_MS: a number that stays unknown alerts once a day. */
  claimPhoneAlert(): boolean {
    const now = Date.now();
    if (now - Number(this.getConfigValue(PHONE_ALERT_KEY) ?? 0) < PHONE_ALERT_EVERY_MS) return false;
    this.saveConfig({ [PHONE_ALERT_KEY]: String(now) });
    return true;
  }

  private phoneReconcileRunning(now: number): boolean {
    const started = Number(this.getConfigValue(PHONE_RECONCILE_STARTED_KEY) ?? 0);
    return started > Number(this.getConfigValue(PHONE_RECONCILE_ENDED_KEY) ?? 0) && now - started < PHONE_RECONCILE_LEASE_MS;
  }

  /** Ingests the held batches of the WABA's registered phones, now that it is active, and
   * discards the rest; while a phone reconcile runs or a reconnect may bring it, an unknown
   * number's wait. */
  releaseHeld(phoneNumberIds: string[], storage?: StorageStamp): { released: number; discarded: number } {
    if (storage) this.adoptStorage(storage);
    // What is held follows its own mark and the mode now, not an older one this call may carry.
    const current = this.currentStorage(storage);
    const relay = this.isRelay(current);
    this.expireContent();
    const registered = new Set(phoneNumberIds);
    const now = Date.now();
    const reconciling = this.phoneReconcileRunning(now) || now < Number(this.getConfigValue(PHONE_RECONNECT_WAIT_KEY) ?? 0);
    let released = 0;
    let discarded = 0;
    for (const batch of heldBatches(this.sql)) {
      if (batch.phoneNumberId === null || registered.has(batch.phoneNumberId)) {
        this.ingest(batch.events, current, relay || batch.relay ? batch.heldAt : undefined);
        released += batch.events.length;
      } else if (reconciling) {
        continue;
      } else {
        discarded += batch.events.length;
      }
      this.sql.exec("DELETE FROM held_webhooks WHERE id = ?", batch.id);
    }
    if (released + discarded > 0) {
      console.log(
        JSON.stringify({ level: "info", area: "ingest", event: "held_released", wabaId: this.wabaIdForOps(), released, discarded }),
      );
    }
    return { released, discarded };
  }

  /** Keeps an account, billing or 368 refusal for the alarm to report. */
  private noteSendBlock(errorJson: string | null, at: number): void {
    const blockCode = storedErrorBlockCode(errorJson);
    if (blockCode === null) return;
    const noted368 = blockCode === META_368 && noteMeta368(this.sql, at);
    const connectedAt = this.getConfigValue("CONNECTED_AT");
    if (noteCapabilities(this.sql, connectedAt, { receivedAt: null, send: { state: "blocked", at, blockCode } }) || noted368) this.wakeNow();
  }

  /** `waId` is the number Meta answered the send with (`contacts[0].wa_id`). It is the
   * key inbound messages use, so the send lands in the same conversation; the typed
   * `recipient` is the fallback when Meta omits it. */
  logOutbound(
    transportMessageId: string | null,
    recipient: string,
    requestJson: string,
    status: "sent" | "failed",
    errorJson: string | null,
    source: OutboundSource,
    phoneNumberId?: string | null,
    waId?: string | null,
    origin?: EventOrigin,
    storage?: StorageStamp,
  ): void {
    const relay = this.recordsRelay(storage);
    const error = relay && errorJson !== null ? JSON.stringify(cutSendError(JSON.parse(errorJson))) : errorJson;
    const now = Date.now();
    const phoneId = phoneNumberId?.trim() || null;
    let template = null as TemplateSend | null;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        `INSERT INTO outbound_messages
           (transport_message_id, recipient, phone_number_id, request, status, error, origin, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        transportMessageId,
        relay ? "" : recipient,
        phoneId,
        relay ? "{}" : requestJson,
        status,
        error,
        origin ? JSON.stringify(origin) : null,
        source,
        now,
      );
      if (status === "failed") this.noteSendBlock(error, now);
      if (status !== "sent" || !transportMessageId) return;
      if (!relay) {
        const message = messageFromOutbound({
          id: transportMessageId,
          waId: waId || recipient,
          request: requestJson,
          phoneNumberId: phoneId,
          at: now,
        });
        this.storeMessage(message, now);
        template = message.template;
      }
      // A status callback can overtake the send's own response. It was stored
      // with no message to move, so replay it now that the message exists.
      const overtaken = this.sql
        .exec(`SELECT id, type, delivery_id, payload FROM inbound_events WHERE transport_message_id = ? ORDER BY id`, transportMessageId)
        .toArray();
      for (const row of overtaken) {
        if (this.deliversOwnSend(String(row.type), transportMessageId) && this.noteActivation("outbound_delivered", now)) {
          this.wakeNow();
        }
        if (!relay) this.applyStoredEvent(row.payload as string, now);
        if (origin) {
          const deliveryId = row.delivery_id == null ? null : Number(row.delivery_id);
          this.attachLateOrigin(Number(row.id), deliveryId, transportMessageId, row.payload as string, origin);
        }
      }
      const statuses = overtaken.flatMap((row) => {
        try {
          return [JSON.parse(String(row.payload)) as WhatsAppCallbackEvent];
        } catch {
          return [];
        }
      });
      if (noteEventCapabilities(this.sql, this.getConfigValue("CONNECTED_AT"), statuses, now)) this.wakeNow();
    });
    // After the send, never in its way: a template's copy is read from Meta and added when it comes back.
    if (template && transportMessageId) this.ctx.waitUntil(this.recordTemplateCopy(transportMessageId, template));
  }

  /** Drops a template the console just edited or deleted, so the next send reads its new copy. */
  forgetTemplate(name: string): void {
    this.templateDefinitions.forget(name);
  }

  /** Stores what the customer read of a template send: its copy as Meta defined it at send time (within
   * the definitions' five minutes), filled with the send's parameters. Without a definition the row stays as sent. */
  private async recordTemplateCopy(messageId: string, send: TemplateSend): Promise<void> {
    const definition = await this.templateDefinitions.get(send.name, send.language);
    const copy = definition && fillTemplate(definition, send.components);
    if (!copy) return;
    const scope = `id = ? AND direction = 'out' AND type = 'template'`;
    const row = this.sql.exec(`SELECT content FROM messages WHERE ${scope}`, messageId).toArray()[0];
    if (!row) return;
    const stored = withTemplateCopy(row.content as string | null, copy);
    this.sql.exec(`UPDATE messages SET content = ?, text = ? WHERE ${scope}`, stored.content, stored.text, messageId);
  }

  private async loadTemplateDefinition(name: string, language: string): Promise<unknown[] | null> {
    const token = await this.metaToken("templates");
    if (token === "missing" || token === "unavailable") return null;
    const cfg = {
      META_GRAPH_VERSION: this.env.META_GRAPH_VERSION?.trim() || "v25.0",
      META_ACCESS_TOKEN: token,
      META_WABA_ID: this.wabaIdForOps(),
      fetch: this.watchedFetch(),
    };
    const found = await findTemplate(cfg, name, language, ["name", "language", "components"]);
    const components = found.ok ? found.template?.components : null;
    return Array.isArray(components) ? components : null;
  }

  /** A status that overtook its send was stored without the origin: add it to the event and its
   * batch, but only while that batch has never been attempted. A forwarded body is never rewritten. */
  private attachLateOrigin(eventId: number, deliveryId: number | null, wamid: string, payload: string, origin: EventOrigin): void {
    if (deliveryId === null) return;
    const batch = this.sql
      .exec(`SELECT payload FROM deliveries WHERE id = ? AND status = 'pending' AND attempts = 0`, deliveryId)
      .toArray()[0];
    if (!batch) return;
    const { events } = JSON.parse(String(batch.payload)) as { events: WhatsAppCallbackEvent[] };
    const patched = events.map((ev) => ("transportMessageId" in ev && ev.transportMessageId === wamid ? { ...ev, ...origin } : ev));
    this.sql.exec(`UPDATE deliveries SET payload = ? WHERE id = ?`, JSON.stringify({ events: patched }), deliveryId);
    if (this.isRelay()) return;
    this.sql.exec(`UPDATE inbound_events SET payload = ? WHERE id = ?`, JSON.stringify({ ...JSON.parse(payload), ...origin }), eventId);
  }

  /** Claims `key` for one send. Synchronous, so two concurrent claims cannot both see "new". A
   * relay-only account's is stored hashed; both forms are looked up, as the mode may have changed since. */
  claimSendKey(accountId: string, key: string, bodyHash: string, now = Date.now(), storage?: StorageStamp): SendKeyClaim {
    const relay = this.adoptStorage(storage) === "relay";
    const hashed = sendKeyHash(key);
    this.sql.exec(`DELETE FROM send_keys WHERE account_id = ? AND key IN (?, ?) AND created_at < ?`, accountId, key, hashed, now - SEND_KEY_TTL_MS);
    const row = this.sql
      .exec(`SELECT body_hash, result FROM send_keys WHERE account_id = ? AND key IN (?, ?)`, accountId, key, hashed)
      .toArray()[0];
    if (!row) {
      this.sql.exec(
        `INSERT INTO send_keys (account_id, key, body_hash, result, created_at) VALUES (?, ?, ?, NULL, ?)`,
        accountId,
        relay ? hashed : key,
        bodyHash,
        now,
      );
      return { state: "new" };
    }
    if (row.body_hash !== bodyHash) return { state: "reused" };
    return row.result === null ? { state: "pending" } : { state: "done", result: row.result as string };
  }

  settleSendKey(accountId: string, key: string, result: string, storage?: StorageStamp): void {
    const stored = this.recordsRelay(storage) ? cutSendResult(result) : result;
    this.sql.exec(`UPDATE send_keys SET result = ? WHERE account_id = ? AND key IN (?, ?)`, stored, accountId, key, sendKeyHash(key));
  }

  /** `accountUrl` as in `setSubscriberConfig`; only read when `entries` has a target. */
  saveConfig(entries: Record<string, string>, accountUrl: string | null = null): void {
    const url = entries.SUBSCRIBER_WEBHOOK_URL;
    this.ctx.storage.transactionSync(() => {
      if (url !== undefined) {
        this.forwardsTo(url, this.localTarget()?.url ?? accountUrl);
        this.sql.exec("DELETE FROM config WHERE key = ?", SUBSCRIBER_MESSAGES_ONLY_KEY);
      }
      for (const [k, v] of Object.entries(entries)) {
        this.sql.exec(`INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)`, k, v);
      }
      if ("SUBSCRIBER_SECRET" in entries) this.bumpSubscriberSecretRevision();
    });
    if (url === undefined && !("SUBSCRIBER_SECRET" in entries)) return;
    this.resetCircuit("config");
    this.wakeForwarding();
  }

  /** How many times SUBSCRIBER_SECRET has been written; 0 before the first write. */
  subscriberSecretRevision(): number {
    return Number(this.getConfigValue(SUBSCRIBER_SECRET_REVISION_KEY) ?? 0);
  }

  private bumpSubscriberSecretRevision(): void {
    this.historyGeneration++;
    this.sql.exec(
      `INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)`,
      SUBSCRIBER_SECRET_REVISION_KEY,
      String(this.subscriberSecretRevision() + 1),
    );
  }

  getConfigValue(key: string): string | null {
    const rows = this.sql.exec(`SELECT value FROM config WHERE key = ?`, key).toArray();
    const row = rows[0];
    return row ? (row.value as string) : null;
  }

  /** Operator-visible forwarding target: DO config only (per-WABA runtime state).
   * Never exposes the secret — `hasSecret` is the only trace it leaves. */
  getSubscriberConfig(caller: TargetCaller): SubscriberConfig {
    if (!this.targetOwnedBy(caller)) {
      return { url: null, hasSecret: false, lastForward: null, latency: null, circuitOpenUntil: null, consecutiveFailures: 0 };
    }
    const url = this.getConfigValue("SUBSCRIBER_WEBHOOK_URL") ?? null;
    const hasSecret = Boolean(this.getConfigValue("SUBSCRIBER_SECRET"));
    const circuit = this.forwardCircuit();
    return {
      url,
      hasSecret,
      lastForward: this.lastForward(),
      latency: this.forwardLatency(),
      circuitOpenUntil: circuit.openUntil || null,
      consecutiveFailures: circuit.failures,
      undeliveredHistory: undeliveredHistory(this.sql),
    };
  }

  /** p50/p95 over the last attempt of each tried row among the newest LATENCY_SAMPLE_ROWS:
   * a bounded walk down the rowid index. */
  private forwardLatency(): SubscriberLatency | null {
    const durations = this.sql
      .exec(
        `SELECT last_duration_ms AS ms FROM (SELECT last_duration_ms FROM deliveries ORDER BY id DESC LIMIT ?)
         WHERE last_duration_ms IS NOT NULL ORDER BY last_duration_ms`,
        LATENCY_SAMPLE_ROWS,
      )
      .toArray()
      .map((row) => Number(row.ms));
    if (durations.length === 0) return null;
    const percentile = (q: number): number => durations[Math.ceil(q * durations.length) - 1] as number;
    return { p50Ms: percentile(0.5), p95Ms: percentile(0.95), samples: durations.length };
  }

  /**
   * The newest delivery row, which is the whole answer to "is my receiver
   * getting events?". It rides `getSubscriberConfig` instead of owning an RPC
   * method: `id` is the INTEGER PRIMARY KEY, so `ORDER BY id DESC LIMIT 1` is a
   * one-row seek down the rowid index, and paying a second round-trip over the
   * service binding for it would cost far more than the query does.
   */
  private lastForward(): SubscriberConfig["lastForward"] {
    const row = this.sql
      .exec(
        `SELECT status, attempts, last_error, created_at, finished_at, last_duration_ms
         FROM deliveries ORDER BY id DESC LIMIT 1`,
      )
      .toArray()[0];
    if (!row) return null;
    return {
      status: row.status as string,
      attempts: Number(row.attempts ?? 0),
      createdAt: Number(row.created_at),
      // NULL stays null: see the `finished_at` migration comment — an unfinished
      // row must never borrow `created_at` as its completion moment.
      finishedAt: row.finished_at == null ? null : Number(row.finished_at),
      lastError: (row.last_error as string | null) ?? null,
      durationMs: row.last_duration_ms == null ? null : Number(row.last_duration_ms),
    };
  }

  /**
   * Write the forwarding target. Each field says one thing and only one thing
   * (see `SetWabaSubscriberInput`): a `null` `url` REMOVES the target, a
   * `null` `secret` REMOVES the secret, an absent `secret` keeps the stored one.
   * An empty-string secret is refused rather than quietly read as "keep" —
   * clearing has its own spelling now, so the ambiguity has no reason to exist.
   * `messagesOnly` is written with every target; one that takes messages only also discards the
   * notices already here (`discardNotices`), such as the `waba_connected` of a number that had no target
   * until now: a replay of the held backlog or a retry would send them to it.
   * `accountUrl` is the account's target, which the WABA forwards to without its own.
   */
  setSubscriberConfig(input: SetWabaSubscriberInput, caller: TargetCaller, accountUrl: string | null): void {
    if (!this.targetOwnedBy(caller)) throw new Error(NOT_OWNED_YET);
    const url = input.url === null ? null : validateSubscriberUrl(input.url);
    const secret = input.secret;
    if (typeof secret === "string" && secret.trim() === "") {
      throw new Error("invalid subscriber secret: pass null to clear it, never an empty string");
    }
    this.ctx.storage.transactionSync(() => {
      this.forwardsTo(url ?? accountUrl, this.localTarget()?.url ?? accountUrl);
      const put = (key: string, value: string): void => {
        this.sql.exec(`INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)`, key, value);
      };
      const drop = (key: string): void => {
        this.sql.exec(`DELETE FROM config WHERE key = ?`, key);
      };
      if (url === null) drop("SUBSCRIBER_WEBHOOK_URL");
      else put("SUBSCRIBER_WEBHOOK_URL", url);
      if (url !== null && input.messagesOnly === true) {
        put(SUBSCRIBER_MESSAGES_ONLY_KEY, "1");
        discardNotices(this.sql);
      } else drop(SUBSCRIBER_MESSAGES_ONLY_KEY);
      if (secret === null) drop("SUBSCRIBER_SECRET");
      else if (secret !== undefined) put("SUBSCRIBER_SECRET", secret);
      if (secret !== undefined) this.bumpSubscriberSecretRevision();
    });
    // A new or fixed target gets a fresh try instead of waiting out the old one's pause.
    this.resetCircuit("config");
    // A target now exists, so release whatever the drain was holding for want of
    // one (see `alarm()`). Without this the backlog would sit until the next
    // ingest happened to set an alarm, i.e. until the next inbound message.
    if (url !== null) this.wakeNow();
    else this.wakeForwarding();
  }

  /**
   * The account's target changed, its URL (`before` until now) or only its secret: a WABA without its own
   * gets a fresh try at it. Notices of two quick saves can arrive in any order: `drainTarget` settles on
   * the current URL. Nothing is awaited here, as an attempt at the old URL could fail its batch meanwhile.
   */
  accountTargetChanged(accountId: string, url: string | null, before: string | null): void {
    const owner = this.ownerAccount();
    if ((owner !== null && owner !== accountId) || this.localTarget()) return;
    this.forwardsTo(url, before);
    this.resetCircuit("config");
    this.wakeForwarding();
  }

  /** Wakes the alarm when anything, imported history included, waits to be forwarded. */
  wakeForwarding(): void {
    if (this.hasPendingDeliveries() || historyDue(this.sql) !== null) this.wakeNow();
  }

  /** Sends the imported history, what the subscriber did not take included. */
  startHistory(accountId: string): void {
    const owner = this.ownerAccount();
    if (owner !== null && owner !== accountId) return;
    this.restartHistory();
    this.wakeForwarding();
  }

  private restartHistory(): void {
    this.historyGeneration++;
    restartHistory(this.sql);
  }

  private countedUrl(): string | undefined {
    return this.sql.exec("SELECT value FROM ops_state WHERE key = ?", FORWARD_URL_KEY).toArray()[0]?.value as string | undefined;
  }

  /**
   * Notes the URL this WABA forwards to. When it is another one, what pending batches spent on the
   * old one says nothing about it, so they start again, due now. Returns whether it changed.
   * `before` is the one in use until now, for an object that has noted none yet.
   */
  private forwardsTo(url: string | null, before: string | null): boolean {
    if ((this.countedUrl() ?? before ?? "") === (url ?? "")) return false;
    this.urlChanges++;
    this.sql.exec("INSERT OR REPLACE INTO ops_state (key, value) VALUES (?, ?)", FORWARD_URL_KEY, url ?? "");
    this.sql.exec(
      "UPDATE deliveries SET attempts = 0, last_error = NULL, retry_started_at = NULL, next_attempt_at = ? WHERE status = 'pending'",
      Date.now(),
    );
    return true;
  }

  /**
   * Whether `caller` may see and set this WABA's own target: its stamped owner or, on an
   * object older than `claimOwner`, the account of an operational WABA. Until a new owner's
   * claim wipes it, the object still holds the previous owner's target and history.
   */
  private targetOwnedBy(caller: TargetCaller): boolean {
    const owner = this.ownerAccount();
    return owner === null ? caller.operational : owner === caller.accountId;
  }

  /** This WABA's own `(url, secret)` pair, which overrides the account's as a whole. */
  private localTarget(): ForwardTarget | null {
    const url = this.getConfigValue("SUBSCRIBER_WEBHOOK_URL");
    return url ? { url, secret: this.getConfigValue("SUBSCRIBER_SECRET") } : null;
  }

  /** A fact about the WABA's own target, so never true without one. */
  private targetTakesMessagesOnly(): boolean {
    return this.localTarget() !== null && this.getConfigValue(SUBSCRIBER_MESSAGES_ONLY_KEY) !== null;
  }

  /** Replaces only the signing secret, for a redeemed secret claim: the target is left as it is.
   * False, writing nothing, when the secret was written since `expectedRevision`. */
  setSubscriberSecret(secret: string, expectedRevision: number, caller: TargetCaller): boolean {
    if (!this.targetOwnedBy(caller)) throw new Error(NOT_OWNED_YET);
    if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error("invalid subscriber secret: expected 32 bytes as hex");
    return this.ctx.storage.transactionSync(() => {
      if (this.subscriberSecretRevision() !== expectedRevision) return false;
      this.sql.exec(`INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)`, "SUBSCRIBER_SECRET", secret);
      this.bumpSubscriberSecretRevision();
      return true;
    });
  }

  /** Events with an id above `after`, oldest first. `next` is set only when another page waits.
   * Ids grow with `received_at`, so `since` becomes an id bound and every page stays a seek. */
  listEventsAfter(opts: EventsQuery): EventPage {
    let after = opts.after ?? 0;
    if (opts.since !== undefined) {
      const first = this.sql
        .exec(`SELECT id FROM inbound_events WHERE received_at >= ? ORDER BY received_at, id LIMIT 1`, opts.since)
        .toArray()[0];
      if (!first) return { events: [], next: null };
      after = Math.max(after, Number(first.id) - 1);
    }
    const byType = opts.type === undefined ? [] : [opts.type];
    const rows = this.sql
      .exec(
        `SELECT id, received_at, payload FROM inbound_events
         WHERE id > ? ${byType.length ? "AND type = ?" : ""} ORDER BY id LIMIT ?`,
        after,
        ...byType,
        opts.limit + 1,
      )
      .toArray();
    const events = rows.slice(0, opts.limit).map((row) => ({
      id: Number(row.id),
      receivedAt: Number(row.received_at),
      payload: String(row.payload),
    }));
    return { events, next: rows.length > opts.limit ? (events.at(-1)?.id ?? null) : null };
  }

  // --- Operator API (read models + retry trigger; consumed via GatewayRPC) ---

  /**
   * One page of the event log, with its joins resolved.
   *
   * The joins are the point. An event alone answers "what arrived"; an operator
   * asks "what did the relay DO with it", and that needs the batch it went out
   * in (`deliveries`, via the `delivery_id` written at ingest) and — for a
   * status callback — the message it is about (`outbound_messages`, via the
   * wamid). Both were reachable in principle and joined nowhere, so the same
   * wamid was printed in full on two pages and was a door on neither.
   *
   * Two statements per page, never per row: the LEFT JOINs ride the page query,
   * and the per-batch event count is one grouped read over the page's batch ids
   * through `idx_inbound_delivery`.
   *
   * `deliveryStatus` filters on the joined table, which drops events with no
   * batch — correct, and deliberate: an event that has no delivery is neither
   * waiting nor forwarded nor failed, so it belongs in none of those views.
   */
  listInbound(opts: Omit<InboundListOpts, "wabaId"> = {}): InboundRow[] {
    const where = ["e.id < ?"];
    const params: unknown[] = [opts.before ?? Number.MAX_SAFE_INTEGER];
    if (opts.to !== undefined) {
      const customer = this.customerMatch(opts.to);
      if (!customer) return [];
      // Driven from the matching conversations: their message ids name their events. A failed
      // scheduled send has no message, only its `to`.
      where.push(`e.id IN (
        SELECT x.id FROM messages m JOIN inbound_events x ON x.message_id = m.id WHERE m.wa_id IN ${JSON_IDS}
        UNION ALL
        SELECT x.id FROM messages m JOIN inbound_events x ON x.transport_message_id = m.id WHERE m.wa_id IN ${JSON_IDS}
        UNION ALL
        SELECT value FROM json_each(?))`);
      const scheduled =
        !opts.type || opts.type === "scheduled_failed" ? this.scheduledFailuresTo(customer.matches, opts.before) : [];
      params.push(customer.keys, customer.keys, JSON.stringify(scheduled));
    }
    if (opts.type) {
      where.push("e.type = ?");
      params.push(opts.type);
    }
    if (opts.deliveryStatus) {
      where.push("d.status = ?");
      params.push(opts.deliveryStatus);
    }
    params.push(clampPage(opts.limit));
    const rows = this.sql
      .exec(
        `SELECT e.id, e.type, e.transport_message_id, e.message_id, e.phone_number_id,
                e.payload, e.received_at, e.delivery_id,
                d.status          AS delivery_status,
                d.attempts        AS delivery_attempts,
                d.created_at      AS delivery_created_at,
                d.finished_at     AS delivery_finished_at,
                d.next_attempt_at AS delivery_next_attempt_at,
                d.last_error      AS delivery_last_error,
                o.id              AS outbound_id,
                o.request         AS outbound_request,
                COALESCE(m.wa_id, o.recipient) AS outbound_recipient
         FROM inbound_events e
         LEFT JOIN deliveries d ON d.id = e.delivery_id
         LEFT JOIN outbound_messages o ON o.transport_message_id = e.transport_message_id
         LEFT JOIN messages m ON m.id = e.transport_message_id AND m.direction != 'in'
         WHERE ${where.join(" AND ")}
         ORDER BY e.id DESC LIMIT ?`,
        ...params,
      )
      .toArray() as unknown as InboundRow[];

    const batchIds = [...new Set(rows.map((row) => row.delivery_id).filter((id): id is number => id != null))];
    if (batchIds.length === 0) return rows;
    const counts = new Map<number, number>();
    for (const row of this.sql
      .exec(
        `SELECT delivery_id, COUNT(*) AS c FROM inbound_events
         WHERE delivery_id IN ${JSON_IDS}
         GROUP BY delivery_id`,
        JSON.stringify(batchIds),
      )
      .toArray()) {
      counts.set(Number(row.delivery_id), Number(row.c));
    }
    for (const row of rows) {
      row.delivery_event_count = row.delivery_id == null ? null : counts.get(row.delivery_id) ?? null;
    }
    return rows;
  }

  listOutbound(opts: Omit<OutboundListOpts, "wabaId"> = {}): OutboundRow[] {
    const customer = opts.to === undefined ? undefined : this.customerMatch(opts.to);
    if (customer === null) return [];
    if (opts.outcome === "undelivered") {
      return this.withTrails(this.listUndelivered(opts.before, opts.limit, customer?.keys));
    }
    const where = ["o.id < ?"];
    const params: unknown[] = [opts.before ?? Number.MAX_SAFE_INTEGER];
    if (customer) {
      // The customer's sends from their conversation, plus the sends Meta refused, which never reach it.
      const sources: string[] = [];
      if (opts.status !== "failed") {
        sources.push(
          `SELECT x.id FROM messages m JOIN outbound_messages x ON x.transport_message_id = m.id
           WHERE m.wa_id IN ${JSON_IDS} AND m.direction != 'in'`,
        );
        params.push(customer.keys);
      }
      if (opts.status !== "sent") {
        sources.push("SELECT value FROM json_each(?)");
        params.push(JSON.stringify(this.refusedSendsTo(customer.matches, opts.before)));
      }
      where.push(`o.id IN (${sources.join(" UNION ALL ")})`);
    }
    if (opts.status) {
      where.push("o.status = ?");
      params.push(opts.status);
    }
    params.push(clampPage(opts.limit));
    const rows = this.sql
      .exec(
        `SELECT ${OUTBOUND_COLUMNS} FROM outbound_messages o ${RECIPIENT_JOIN}
         WHERE ${where.join(" AND ")} ORDER BY o.id DESC LIMIT ?`,
        ...params,
      )
      .toArray() as unknown as OutboundRow[];
    return this.withTrails(rows);
  }

  /** Sends Meta reported `failed` after accepting them: `idx_inbound_type` walks the failures, `idx_outbound_transport`
   * finds each send. For a number search, the matching conversations' failures drive it instead. */
  private listUndelivered(before?: number, limit?: number, keys?: string): OutboundRow[] {
    if (keys === "[]") return [];
    const customer = keys === undefined ? "" : `AND e.id IN (${CUSTOMER_FAILURES_SQL})`;
    return this.sql
      .exec(
        `SELECT ${OUTBOUND_COLUMNS}, e.id AS failed_event_id
         FROM inbound_events e
         JOIN outbound_messages o ON o.transport_message_id = e.transport_message_id
         ${RECIPIENT_JOIN}
         WHERE e.type = 'failed' AND e.id < ? ${customer}
         ORDER BY e.id DESC LIMIT ?`,
        before ?? Number.MAX_SAFE_INTEGER,
        ...(keys === undefined ? [] : [keys]),
        clampPage(limit),
      )
      .toArray() as unknown as OutboundRow[];
  }

  /**
   * A number search: the conversation keys that match it (JSON, for `IN`), and a test for an id
   * stored elsewhere. Digits match anywhere in a number, as the conversation list's search does; a
   * BSUID matches whole and finds its phone's conversation.
   */
  private customerMatch(to: string): { keys: string; matches: (id: string) => boolean } | null {
    const needle = numberNeedleOf(to);
    if (!needle) return null;
    const keys = isBsuid(needle)
      ? [this.customerKey(needle)]
      : this.sql
          // The most recent conversations first, so a short search never drops today's customers.
          .exec(
            `SELECT wa_id FROM messages WHERE wa_id LIKE ? AND wa_id NOT LIKE '%.%'
             GROUP BY wa_id ORDER BY MAX(at) DESC LIMIT ?`,
            `%${needle}%`,
            MAX_NUMBER_MATCHES,
          )
          .toArray()
          .map((row) => row.wa_id as string);
    // The BSUIDs paired with a matching phone name its refused and scheduled sends too.
    const pairs = isBsuid(needle)
      ? this.sql.exec("SELECT user_id FROM customer_ids WHERE wa_id = ?", keys[0])
      : this.sql.exec("SELECT user_id FROM customer_ids WHERE wa_id LIKE ?", `%${needle}%`);
    const known = new Set([needle, ...keys]);
    for (const row of pairs) known.add(row.user_id as string);
    const matches = (id: string) => {
      const key = searchKeyOf(id);
      return key !== null && (known.has(key) || (!isBsuid(needle) && !isBsuid(key) && key.includes(needle)));
    };
    return { keys: JSON.stringify(keys), matches };
  }

  /** Sends Meta refused to the customer: they have no wamid, so only their typed recipient names them. */
  private refusedSendsTo(matches: (id: string) => boolean, before = Number.MAX_SAFE_INTEGER): number[] {
    return this.sql
      .exec(REFUSED_SENDS_SQL, before)
      .toArray()
      .filter((row) => matches(row.recipient as string))
      .map((row) => Number(row.id));
  }

  /** Scheduled sends to the customer that Eccos gave up on: an event with a `to` and no message. */
  private scheduledFailuresTo(matches: (id: string) => boolean, before = Number.MAX_SAFE_INTEGER): number[] {
    return this.sql
      .exec("SELECT id, payload FROM inbound_events WHERE type = 'scheduled_failed' AND id < ?", before)
      .toArray()
      .filter((row) => {
        try {
          const to = (JSON.parse(row.payload as string) as { to?: unknown } | null)?.to;
          return typeof to === "string" && matches(to);
        } catch {
          return false;
        }
      })
      .map((row) => Number(row.id));
  }

  /**
   * When the newest send that Meta later reported delivered or read went out: its status callback
   * moves the message in `messages`, never the `outbound_messages` row, so accepted alone is not enough.
   */
  lastDeliveredSendAt(): number | null {
    if (this.isRelay()) return relayDeliveredSendAt(this.sql);
    const [row] = this.sql
      .exec(
        `SELECT o.created_at FROM outbound_messages o JOIN messages m ON m.id = o.transport_message_id
         WHERE m.status IN ('delivered', 'read') ORDER BY o.created_at DESC LIMIT 1`,
      )
      .toArray();
    return row ? Number(row.created_at) : null;
  }

  /**
   * What the proactive alerts need from this WABA (proactive-alerts.ts), or null when its data
   * is not `caller`'s. It forwards when it has its own target or `accountTarget` says the account does.
   */
  alertFacts(caller: TargetCaller, accountTarget: boolean): AlertFacts | null {
    if (!this.targetOwnedBy(caller)) return null;
    const hasTarget = accountTarget || this.localTarget() !== null;
    return readAlertFacts(this.sql, hasTarget, this.lastDeliveredSendAt(), Date.now());
  }

  /** The latest failed sends as codes only, through `idx_outbound_failed`. */
  recentSendErrors(limit = 10): CopilotSendError[] {
    return this.sql
      .exec("SELECT error, created_at FROM outbound_messages WHERE status = 'failed' ORDER BY created_at DESC, id DESC LIMIT ?", limit)
      .toArray()
      .map((row) => sendErrorOf(row.error as string | null, Number(row.created_at)));
  }

  /** One outbound row by the id Meta returned for it, through `idx_outbound_transport`. */
  getOutbound(transportMessageId: string): OutboundRow | null {
    const rows = this.sql
      .exec(
        `SELECT id, transport_message_id, recipient, phone_number_id, request, status, error, created_at
         FROM outbound_messages WHERE transport_message_id = ? ORDER BY id DESC LIMIT 1`,
        transportMessageId,
      )
      .toArray() as unknown as OutboundRow[];
    return this.withTrails(rows)[0] ?? null;
  }

  /**
   * One row per customer number: its latest message, its size and its contact
   * name. Newest conversation first. The page cursor is the latest message's
   * `(at, rowid)`, so conversations whose latest messages share a second still
   * page without gaps or repeats.
   *
   * Aggregates over the whole `messages` table, because "latest per number"
   * cannot be answered from an index alone. That is fine at single-WABA volumes;
   * a per-conversation summary table is the fix if it stops being fine.
   */
  listConversations(opts: { limit?: number; cursor?: string; q?: string } = {}): CursorPage<ConversationSummary> {
    const limit = clampPage(opts.limit);
    const after = decodeCursor(opts.cursor);
    const search = conversationSearch(opts.q);
    const rows = this.sql
      .exec(
        `SELECT t.wa_id, t.type, t.text, t.direction, t.at, t.seq, t.message_count, c.name,
                COALESCE(u.unread, 0) AS unread_count, COALESCE(rd.marked_unread, 0) AS marked_unread
         FROM (
           SELECT wa_id, type, direction, at, rowid AS seq,
                  -- A template reads as its stored copy; older rows keep a 'template:<name>' marker in text, never shown.
                  CASE WHEN type = 'template' THEN
                    CASE WHEN json_valid(content) THEN json_extract(content, '$.copy.body') END
                  ELSE text END AS text,
                  ROW_NUMBER() OVER (PARTITION BY wa_id ORDER BY at DESC, rowid DESC) AS rn,
                  COUNT(*) OVER (PARTITION BY wa_id) AS message_count
           FROM messages
         ) t
         LEFT JOIN contacts c ON c.wa_id = t.wa_id
         LEFT JOIN (
           SELECT m.wa_id, COUNT(*) AS unread FROM messages m
           LEFT JOIN conversation_reads r ON r.wa_id = m.wa_id
           WHERE ${UNREAD_INBOUND} AND m.rowid > COALESCE(r.read_seq, 0)
           GROUP BY m.wa_id
         ) u ON u.wa_id = t.wa_id
         LEFT JOIN conversation_reads rd ON rd.wa_id = t.wa_id
         WHERE t.rn = 1 AND (t.at < ? OR (t.at = ? AND t.seq < ?))${search.sql}
         ORDER BY t.at DESC, t.seq DESC
         LIMIT ?`,
        after.at,
        after.at,
        after.seq,
        ...search.params,
        limit + 1,
      )
      .toArray();
    const items = rows.slice(0, limit).map((row) => ({
      waId: row.wa_id as string,
      name: (row.name as string | null) ?? null,
      messageCount: Number(row.message_count),
      unreadCount: Number(row.unread_count),
      markedUnread: Number(row.marked_unread) === 1,
      lastMessage: {
        type: row.type as string,
        text: (row.text as string | null) ?? null,
        direction: row.direction as MessageDirection,
        at: Number(row.at),
      },
    }));
    return { items, nextCursor: rows.length > limit ? encodeCursor(lastPosition(rows, limit)) : null };
  }

  /** One page of a conversation. The query runs newest-first so the cursor walks
   * backwards; the page is returned oldest-first. `(at, rowid)` orders the page, and
   * the cursor carries both, so messages sharing a second are never skipped. */
  getConversation(opts: Omit<ConversationOpts, "wabaId">): CursorPage<MessageRecord> {
    const limit = clampPage(opts.limit);
    const after = decodeCursor(opts.cursor);
    const rows = this.sql
      .exec(
        `SELECT rowid AS seq, ${MESSAGE_COLUMNS} FROM messages
         WHERE wa_id = ? AND (at < ? OR (at = ? AND rowid < ?))
         ORDER BY at DESC, rowid DESC LIMIT ?`,
        this.customerKey(waIdOf(opts.waId)),
        after.at,
        after.at,
        after.seq,
        limit + 1,
      )
      .toArray();
    const items = rows.slice(0, limit).map(toMessageRecord).reverse();
    return { items, nextCursor: rows.length > limit ? encodeCursor(lastPosition(rows, limit)) : null };
  }

  /**
   * Everything the console needs to open a thread, in one local read: a page of
   * messages, the stored contact name, and where a reply goes out from. The reply
   * is thread-wide, whatever page is asked for: the newest customer message that
   * is not a system notice names the number and opens the window. With none, the
   * reply uses the newest number named on the returned page and no window is open.
   */
  getThreadView(opts: Omit<ConversationOpts, "wabaId">): ThreadView {
    const page = this.getConversation(opts);
    const waId = this.customerKey(waIdOf(opts.waId));
    const name = this.sql.exec(`SELECT name FROM contacts WHERE wa_id = ?`, waId).toArray()[0]?.name;
    const inbound = this.sql
      .exec(
        `SELECT at, phone_number_id FROM messages
         WHERE wa_id = ? AND direction = 'in' AND type <> 'system'
         ORDER BY at DESC, rowid DESC LIMIT 1`,
        waId,
      )
      .toArray()[0];
    const newestNumber = [...page.items].reverse().find((m) => m.phoneNumberId)?.phoneNumberId ?? null;
    const inboundNumber = (inbound?.phone_number_id as string | null | undefined) ?? null;
    return {
      page,
      contactName: (name as string | null | undefined) ?? null,
      reply: inbound && inboundNumber
        ? { phoneNumberId: inboundNumber, lastInboundAt: Number(inbound.at) }
        : { phoneNumberId: newestNumber, lastInboundAt: null },
    };
  }

  /** Marks a conversation read through its newest live message, or unread (`marked_unread`)
   * and keeps the read point. A conversation with no messages has nothing to mark. */
  markConversation(opts: { waId: string; read: boolean }): void {
    if (this.isRelay()) return;
    const waId = this.customerKey(waIdOf(opts.waId));
    if (this.sql.exec(`SELECT 1 FROM messages WHERE wa_id = ? LIMIT 1`, waId).toArray().length === 0) return;
    const newest = `COALESCE((SELECT MAX(rowid) FROM messages WHERE wa_id = ? AND origin = 'live'), 0)`;
    if (opts.read) {
      this.sql.exec(
        `INSERT INTO conversation_reads (wa_id, read_seq, marked_unread) VALUES (?, ${newest}, 0)
         ON CONFLICT(wa_id) DO UPDATE SET read_seq = excluded.read_seq, marked_unread = 0`,
        waId,
        waId,
      );
    } else {
      this.sql.exec(
        `INSERT INTO conversation_reads (wa_id, read_seq, marked_unread) VALUES (?, ${newest}, 1)
         ON CONFLICT(wa_id) DO UPDATE SET marked_unread = 1`,
        waId,
        waId,
      );
    }
  }

  /**
   * Hangs each message's status callbacks off it — the message's trail.
   *
   * ONE query for the whole page (`transport_message_id IN json_each(…)`), against the
   * existing `uq_inbound_status` index, rather than one per row: a per-row read
   * would turn a 50-row page into 51 statements, and Cloudflare bills rows
   * scanned. A message with no wamid (a refused send) contributes no key and
   * gets the empty array without any read at all.
   */
  private withTrails(rows: OutboundRow[]): OutboundRow[] {
    const wamids = [...new Set(rows.map((row) => row.transport_message_id).filter((id): id is string => !!id))];
    for (const row of rows) row.trail = [];
    if (wamids.length === 0) return rows;
    const byWamid = new Map<string, OutboundTrailEvent[]>();
    for (const event of this.sql
      .exec(
        `SELECT e.transport_message_id, e.type, e.payload, e.received_at,
                d.status AS delivery_status, d.attempts AS delivery_attempts
         FROM inbound_events e
         LEFT JOIN deliveries d ON d.id = e.delivery_id
         WHERE e.transport_message_id IN ${JSON_IDS}
         ORDER BY e.id ASC`,
        JSON.stringify(wamids),
      )
      .toArray()) {
      const wamid = event.transport_message_id as string;
      const list = byWamid.get(wamid) ?? [];
      list.push({
        type: event.type as string,
        // Meta's own `at` when the payload carries one, so the trail can be
        // read against a customer's screenshot; `received_at` is Eccos' clock
        // and only stands in when the payload cannot be parsed.
        ...readEventMoment(event.payload as string, Number(event.received_at)),
        deliveryStatus: (event.delivery_status as string | null) ?? null,
        deliveryAttempts: event.delivery_attempts == null ? null : Number(event.delivery_attempts),
      });
      byWamid.set(wamid, list);
    }
    for (const row of rows) {
      if (row.transport_message_id) row.trail = byWamid.get(row.transport_message_id) ?? [];
    }
    return rows;
  }

  listDeliveries(opts: Omit<DeliveryListOpts, "wabaId"> = {}): DeliveryRecord[] {
    const before = opts.before ?? Number.MAX_SAFE_INTEGER;
    const limit = clampPage(opts.limit);
    const cols = "id, phone_number_id, status, attempts, last_error, next_attempt_at, created_at, finished_at, payload";
    if (opts.status) {
      return this.sql
        .exec(
          `SELECT ${cols} FROM deliveries WHERE status = ? AND id < ? ORDER BY id DESC LIMIT ?`,
          opts.status,
          before,
          limit,
        )
        .toArray() as unknown as DeliveryRecord[];
    }
    return this.sql
      .exec(`SELECT ${cols} FROM deliveries WHERE id < ? ORDER BY id DESC LIMIT ?`, before, limit)
      .toArray() as unknown as DeliveryRecord[];
  }

  getDelivery(id: number): DeliveryRecord | null {
    const rows = this.sql
      .exec(
        `SELECT id, phone_number_id, status, attempts, last_error, next_attempt_at, created_at, finished_at, payload
         FROM deliveries WHERE id = ?`,
        id,
      )
      .toArray() as unknown as DeliveryRecord[];
    return rows[0] ?? null;
  }

  getAllConfig(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const row of this.sql.exec("SELECT key, value FROM config").toArray()) {
      out[row.key as string] = row.value as string;
    }
    return out;
  }

  /**
   * Tenant-scoped data-plane export: every stored inbound event, outbound
   * message, delivery and conversation message (existing row shapes), contact,
   * phone/BSUID pair, webhook batch held while the WABA was not active, plus the
   * non-secret connection metadata/config (secrets and internal keys are filtered —
   * see isPublicConfigKey). JSON-serializable, with a fixed key
   * order: inbound, outbound, deliveries, messages, contacts, held, customerIds, config. Inbound,
   * outbound and deliveries are newest first by id; messages newest first by
   * `(at, rowid)`; contacts by `wa_id`; held by id; pairs by `user_id`. One snapshot in one read,
   * for the console; the HTTP export reads the same sections in pages (exportPage).
   */
  exportData(): GatewayExport {
    const sections = Object.fromEntries(EXPORT_SECTIONS.map((section) => [section, readExportSection(this.sql, section)]));
    return { ...sections, config: this.exportConfig() } as GatewayExport;
  }

  /** One short page of an export section (export-pages.ts), for the streamed HTTP export. */
  exportPage(section: ExportSection, after: ExportCursor | null): ExportPage {
    return readExportPage(this.sql, section, after);
  }

  exportConfig(): Record<string, string> {
    return Object.fromEntries(Object.entries(this.getAllConfig()).filter(([key]) => isPublicConfigKey(key)));
  }

  /** Claims this WABA's HTTP export slot against the cooldown (export-usage.ts). The claim is
   * synchronous, so it stays atomic; the one await after it flushes the write before answering. */
  async claimExport(cooldownMs: number): Promise<ExportClaim> {
    const started = Date.now();
    const claim = claimExport(this.sql, started, cooldownMs);
    await this.ctx.storage.sync();
    console.log(
      JSON.stringify({
        level: "info",
        area: "export",
        event: "claim_export",
        wabaId: this.wabaIdForOps(),
        granted: claim.ok,
        // The clock stands still in synchronous code, so this is the flush alone.
        syncMs: Date.now() - started,
      }),
    );
    return claim;
  }

  getCounts(): OperatorCounts {
    const inboundRow = this.sql.exec("SELECT COUNT(*) AS c FROM inbound_events").toArray()[0];
    const byStatus = (table: "outbound_messages" | "deliveries"): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const row of this.sql.exec(`SELECT status, COUNT(*) AS c FROM ${table} GROUP BY status`).toArray()) {
        out[row.status as string] = Number(row.c);
      }
      return out;
    };
    // Split by kind as well as totalled. The flat count cannot tell a human
    // writing (`reply` / `echo` / `message` / `message_echo`) from Meta
    // reporting on one of our own sends (`delivered` / `read` / `failed`), and
    // every one of those is a row in the same table — so "2 inbound events" read as "two customers wrote in" on a
    // workspace where nobody had. One extra GROUP BY over a table the flat
    // COUNT already scans.
    const inboundByType: Record<string, number> = {};
    for (const row of this.sql.exec("SELECT type, COUNT(*) AS c FROM inbound_events GROUP BY type").toArray()) {
      inboundByType[row.type as string] = Number(row.c);
    }
    const [undelivered] = this.sql
      .exec(
        `SELECT COUNT(*) AS c FROM inbound_events e
         JOIN outbound_messages o ON o.transport_message_id = e.transport_message_id
         WHERE e.type = 'failed'`,
      )
      .toArray();
    return {
      inbound: Number(inboundRow?.c ?? 0),
      inboundByType,
      outbound: byStatus("outbound_messages"),
      undelivered: Number(undelivered?.c ?? 0),
      recent: this.recentSends(Date.now() - DAY_MS),
      deliveries: byStatus("deliveries"),
    };
  }

  /** Sends Meta accepted since `since`, counted in SQL by line and by the code of their `failed` callback. */
  private recentSends(since: number): RecentSends {
    const recent: RecentSends = { sends: 0, undelivered: 0, byCode: {}, byPhone: {} };
    for (const row of this.sql.exec(RECENT_SENDS_SQL, since)) {
      const count = Number(row.c);
      const line = recent.byPhone[row.phone as string] ?? { sends: 0, undelivered: 0 };
      recent.byPhone[row.phone as string] = line;
      recent.sends += count;
      line.sends += count;
      if (row.code === null) continue;
      const code = String(row.code);
      recent.undelivered += count;
      line.undelivered += count;
      recent.byCode[code] = (recent.byCode[code] ?? 0) + count;
    }
    return recent;
  }

  /** `accountTarget`: the account has a target, which this WABA uses unless it has its own. */
  getHealth(accountTarget = false): ReturnType<typeof deriveHealth> {
    const now = Date.now();
    const hasTarget = accountTarget || this.localTarget() !== null;
    return deriveHealth(readHealthEvidence(this.sql, hasTarget, this.forwardCircuit(), now), now);
  }

  /** Re-enqueue a delivery — retry a failed one or replay a delivered one.
   * Redacted rows (payload emptied by content retention or erasure) are metadata-only
   * and cannot be replayed. A held row is refused: only replayHeldEvents, an owner's or
   * admin's act, releases what a paused account held. */
  retryDelivery(id: number, storage?: StorageStamp): RetryDeliveryResult {
    if (storage) this.adoptStorage(storage);
    const relay = this.isRelay(this.currentStorage(storage));
    this.expireContent();
    const row = this.sql.exec("SELECT status, payload FROM deliveries WHERE id = ?", id).toArray()[0];
    if (!row) return { ok: false, previousStatus: null };
    if (row.status === "held") return { ok: false, previousStatus: "held", code: "held" };
    if ((row.payload as string) === REDACTED_PAYLOAD) {
      return { ok: false, previousStatus: row.status as string };
    }
    const now = Date.now();
    // `finished_at` goes back to NULL with the rest of the terminal state: the
    // row is queued again, and a pending row that claims a completion moment
    // would be lying to every reader of that column.
    this.sql.exec(
      "UPDATE deliveries SET status='pending', attempts=0, last_error=NULL, finished_at=NULL, last_duration_ms=NULL, retry_started_at=NULL, next_attempt_at=?, relay=MAX(relay, ?) WHERE id=? AND status != 'held'",
      now,
      relay ? 1 : 0,
      id,
    );
    this.resetCircuit("retry");
    this.wakeNow();
    return { ok: true, previousStatus: row.status as string };
  }

  /**
   * Re-enqueue every `failed` delivery enqueued inside [from, to] (eccos-r92o):
   * the recovery step after a gateway fault such as eccos-ugb6, where hundreds
   * of rows failed through no fault of the subscriber and the per-row Retry is
   * not a real option.
   *
   * Operator action with an explicit window, never "all": a replayed event can
   * be days old, and only the subscriber can say how late is too late. Each row
   * goes out with the same `x-idempotency-key` it always had, so a subscriber
   * that dedupes on it stays safe. Redacted rows cannot be replayed (see
   * retryDelivery); they are counted and left as they are.
   *
   * Count and update run in one synchronous turn, so the reported number is the
   * number moved. One alarm wake; the drain takes ALARM_BATCH rows at a time.
   */
  retryFailedDeliveries(from: number, to: number, storage?: StorageStamp): RetryFailedResult {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      throw new Error("invalid retry window: from and to must be epoch ms with from <= to");
    }
    if (storage) this.adoptStorage(storage);
    this.expireContent();
    const count = (redacted: boolean): number =>
      Number(
        this.sql
          .exec(
            `SELECT COUNT(*) AS c FROM deliveries
             WHERE status = 'failed' AND created_at BETWEEN ? AND ? AND (payload = ?) = ?`,
            from,
            to,
            REDACTED_PAYLOAD,
            redacted ? 1 : 0,
          )
          .toArray()[0]?.c ?? 0,
      );
    const requeued = count(false);
    const skippedRedacted = count(true);
    if (requeued > 0) {
      const now = Date.now();
      this.sql.exec(
        `UPDATE deliveries
         SET status = 'pending', attempts = 0, last_error = NULL, finished_at = NULL, last_duration_ms = NULL,
             retry_started_at = NULL, next_attempt_at = ?
         WHERE status = 'failed' AND created_at BETWEEN ? AND ? AND payload != ?`,
        now,
        from,
        to,
        REDACTED_PAYLOAD,
      );
      this.resetCircuit("retry");
      this.wakeNow();
    }
    return { requeued, skippedRedacted };
  }

  /** What the drain holds while the account is paused (`held` rows): every event, and the incoming messages among them. */
  /** The relay's health and held events for `caller`, or null when this object's data is not theirs. */
  healthFor(caller: TargetCaller, hasTarget: boolean): { relay: ReturnType<typeof deriveHealth>; held: HeldEvents } | null {
    if (!this.targetOwnedBy(caller)) return null;
    return { relay: this.getHealth(hasTarget), held: this.heldEvents() };
  }

  heldEvents(): HeldEvents {
    const row = this.sql
      .exec(
        `SELECT COUNT(*) AS events, COALESCE(SUM(json_extract(e.value, '$.type') IN ('message', 'reply')), 0) AS messages
         FROM deliveries d, json_each(d.payload, '$.events') e WHERE d.status = 'held'`,
      )
      .one();
    return { events: Number(row.events), messages: Number(row.messages) };
  }

  /**
   * Queues the rows held while the account was paused, for the drain to send
   * oldest first (it takes `pending` rows by id). Never automatic: a late backlog
   * can fire automated replies to real customers, so only the customer decides.
   * Returns the events queued; a second call finds nothing left.
   */
  replayHeld(storage?: StorageStamp): number {
    if (storage) this.adoptStorage(storage);
    this.expireContent();
    const { events } = this.heldEvents();
    if (events === 0) {
      // Imported history waited for the pause to end too.
      this.wakeForwarding();
      return 0;
    }
    const now = Date.now();
    this.sql.exec(
      `UPDATE deliveries SET status = 'pending', attempts = 0, last_error = NULL, retry_started_at = NULL, next_attempt_at = ? WHERE status = 'held'`,
      now,
    );
    this.ctx.storage.setAlarm(now);
    return events;
  }

  /**
   * Where this drain sends, from one control-plane read: this WABA's own target, else the
   * account's; null when there is none or nothing is pending. `retry` when the read failed:
   * nothing is attempted and the circuit is left as it is.
   *
   * Nothing goes out unless the registry's owner is the account this object holds data for,
   * so a removed WABA's queue never reaches the next account to connect it.
   *
   * While the account's billing status holds forwarding (paused or closed, as for sends),
   * every `pending` row moves to `held`: nothing is attempted and no retry is spent, and a
   * resume does not release them (`replayHeld` does).
   *
   * A URL whose change never reached this object, or not yet, is noticed here (`forwardsTo`).
   * `historyEnabled` is the preference that read saw, for `runHistoryStep`; absent when it read none.
   */
  private async drainTarget(): Promise<{ target: ForwardTarget | "retry" | null; historyEnabled?: boolean }> {
    if (!this.hasPendingDeliveries()) return { target: null };
    const { urlChanges } = this;
    let route: ForwardingRoute;
    try {
      route = await getControlPlaneStub(this.env).forwardingRoute(this.wabaIdForOps());
    } catch (error) {
      this.logWarn("forward", "route-lookup-failed", error);
      return { target: "retry" };
    }
    if (!this.forwardsFor(route)) {
      // A removed WABA waits for its purge with its queue: only the others need a look.
      if (route.owner !== null || route.removedOwner === null) this.logWarn("forward", "owner-mismatch");
      return { target: null };
    }
    const { historyEnabled } = route;
    if (route.storage) this.adoptStorage(route.storage);
    if (route.held) {
      this.sql.exec(`UPDATE deliveries SET status = 'held' WHERE status = 'pending'`);
      return { target: null, historyEnabled };
    }
    const target = this.localTarget() ?? route.target;
    const url = target?.url ?? null;
    if (this.countedUrl() === undefined) {
      // An object from before the URL was noted starts from the one in use: nothing says it changed.
      this.sql.exec("INSERT INTO ops_state (key, value) VALUES (?, ?)", FORWARD_URL_KEY, url ?? "");
    } else if (this.urlChanges === urlChanges) {
      // Saved during the read, a newer URL is already noted and this one may be the old.
      if (this.forwardsTo(url, null)) this.resetCircuit("config");
    }
    return { target, historyEnabled };
  }

  /**
   * Whether the registry's owner is the account this object holds data for. An object
   * created before `claimOwner` carries no stamp: it takes the owner of an operational
   * WABA that no other account removed, and otherwise waits for `claimOwner`.
   */
  private forwardsFor(route: ForwardingRoute): boolean {
    if (route.owner === null) return false;
    const stamped = this.ownerAccount();
    if (stamped !== null) return stamped === route.owner;
    if (!route.operational || (route.removedOwner !== null && route.removedOwner !== route.owner)) return false;
    this.stampOwner(route.owner);
    return true;
  }

  /** The broadcast an Idempotency-Key already created, or that it was used for another body. */
  async replayBroadcast(
    accountId: string,
    idempotencyKey: string,
    bodyHash: string,
  ): Promise<{ state: "none" } | { state: "existing"; broadcast: BroadcastSummary | null } | { state: "reused" }> {
    const prior = this.sql
      .exec(`SELECT id, body_hash FROM broadcasts WHERE account_id = ? AND idempotency_key = ?`, accountId, idempotencyKey)
      .toArray()[0];
    if (!prior) return { state: "none" };
    return prior.body_hash === bodyHash
      ? { state: "existing", broadcast: readBroadcast(this.sql, String(prior.id)) }
      : { state: "reused" };
  }

  /**
   * Queues a broadcast. An Idempotency-Key replays the broadcast it created
   * (`existing`), or is refused when it was used for a different body (`reused`).
   * `busy` when the WABA already runs MAX_RUNNING_BROADCASTS.
   */
  async createBroadcast(input: {
    accountId: string;
    phoneNumberId: string;
    request: BroadcastRequest;
    duplicates: number;
    ratePerMinute: number;
    idempotencyKey?: string;
    bodyHash: string;
    createdVia?: "api";
    storage?: StorageStamp;
  }): Promise<{ state: "created" | "existing" | "reused" | "busy" | typeof RELAY_ONLY; broadcast: BroadcastSummary | null }> {
    // The routes refuse it first, as with scheduled sends: this is for a request that read the mode before it changed.
    if (this.isRelay(input.storage)) return { state: RELAY_ONLY, broadcast: null };
    const now = Date.now();
    if (input.idempotencyKey !== undefined) {
      const replay = await this.replayBroadcast(input.accountId, input.idempotencyKey, input.bodyHash);
      if (replay.state === "existing") return replay;
      if (replay.state === "reused") return { state: "reused", broadcast: null };
    }
    if ((await this.runningBroadcasts()) >= MAX_RUNNING_BROADCASTS) return { state: "busy", broadcast: null };
    // Again after the awaits: the mode may have changed during them.
    if (this.isRelay(input.storage)) return { state: RELAY_ONLY, broadcast: null };
    const id = `bc_${crypto.randomUUID().replaceAll("-", "")}`;
    const { request } = input;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        `INSERT INTO broadcasts (id, account_id, phone_number_id, template_name, language, label, status, total,
           duplicates, rate_per_minute, default_components, idempotency_key, body_hash, created_via, next_send_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.accountId,
        input.phoneNumberId,
        request.templateName,
        request.language,
        request.label ?? null,
        request.recipients.length,
        input.duplicates,
        input.ratePerMinute,
        request.defaultComponents ? JSON.stringify(request.defaultComponents) : null,
        input.idempotencyKey ?? null,
        input.bodyHash,
        input.createdVia ?? null,
        now,
        now,
      );
      request.recipients.forEach((recipient, seq) => {
        this.sql.exec(
          `INSERT INTO broadcast_recipients (broadcast_id, seq, recipient, components, status, updated_at)
           VALUES (?, ?, ?, ?, 'queued', ?)`,
          id,
          seq,
          recipient.to,
          recipient.components ? JSON.stringify(recipient.components) : null,
          now,
        );
      });
    });
    this.ctx.storage.setAlarm(now);
    this.wakeArrived = true;
    return { state: "created", broadcast: readBroadcast(this.sql, id) };
  }

  /** Broadcasts running on this WABA, the count MAX_RUNNING_BROADCASTS caps. */
  async runningBroadcasts(): Promise<number> {
    return Number(this.sql.exec(`SELECT COUNT(*) AS n FROM broadcasts WHERE status = 'running'`).toArray()[0]?.n ?? 0);
  }

  async getBroadcast(accountId: string, id: string): Promise<BroadcastSummary | null> {
    return this.ownsBroadcast(accountId, id) ? readBroadcast(this.sql, id) : null;
  }

  async listBroadcasts(accountId: string, limit: number): Promise<BroadcastSummary[]> {
    return (await this.listBroadcastPage(accountId, limit)).items;
  }

  /**
   * `before` is a broadcast id: the page starts after it (a cursor swept by retention yields an
   * empty page). One extra id is selected to know whether more exist; only `limit` summaries are built.
   */
  async listBroadcastPage(
    accountId: string,
    limit: number,
    before?: string,
  ): Promise<{ items: BroadcastSummary[]; hasMore: boolean }> {
    const ids = (
      before
        ? this.sql.exec(
            `SELECT id FROM broadcasts WHERE account_id = ?
               AND (created_at, rowid) < (SELECT created_at, rowid FROM broadcasts WHERE id = ?)
             ORDER BY created_at DESC, rowid DESC LIMIT ?`,
            accountId,
            before,
            limit + 1,
          )
        : this.sql.exec(
            `SELECT id FROM broadcasts WHERE account_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
            accountId,
            limit + 1,
          )
    )
      .toArray()
      .map((row) => String(row.id));
    const items = ids
      .slice(0, limit)
      .map((id) => readBroadcast(this.sql, id))
      .filter((summary): summary is BroadcastSummary => summary !== null);
    return { items, hasMore: ids.length > limit };
  }

  async listBroadcastRecipients(
    accountId: string,
    id: string,
    opts: { status?: RecipientStatus; after?: number; limit: number },
  ): Promise<BroadcastRecipientRow[] | null> {
    return this.ownsBroadcast(accountId, id) ? readRecipients(this.sql, id, opts) : null;
  }

  /** Stops a running broadcast: recipients not yet attempted are cancelled. */
  async cancelBroadcast(accountId: string, id: string): Promise<BroadcastSummary | null> {
    if (!this.ownsBroadcast(accountId, id)) return null;
    this.endBroadcast(id, "cancelled", null, Date.now());
    return readBroadcast(this.sql, id);
  }

  private ownsBroadcast(accountId: string, id: string): boolean {
    return this.sql.exec(`SELECT 1 FROM broadcasts WHERE id = ? AND account_id = ?`, id, accountId).toArray().length > 0;
  }

  // --- Scheduled sends (src/scheduled.ts) ---------------------------------

  async putScheduled(input: ScheduledPut): Promise<{ state: "created" | "replaced" | "not_pending" | "full" | typeof RELAY_ONLY; scheduled: ScheduledSend | null }> {
    if (this.isRelay(input.storage)) return { state: RELAY_ONLY, scheduled: null };
    const now = Date.now();
    const { state, row } = this.ctx.storage.transactionSync(() => {
      const put = upsertScheduled(this.sql, input, now);
      if (put.state === "created" || put.state === "replaced") {
        this.sql.exec("UPDATE scheduled_sends SET created_via = 'api' WHERE account_id = ? AND key = ?", input.accountId, input.key);
      }
      return put;
    });
    if (state === "created" || state === "replaced") await this.armScheduled(input.request.sendAt, now);
    return { state, scheduled: row };
  }

  /** The console's put: create-only, so an existing key in any status comes back untouched. */
  async createScheduled(input: ScheduledPut): Promise<{ state: "created" | "exists" | "full" | typeof RELAY_ONLY; scheduled: ScheduledSend | null }> {
    if (this.isRelay(input.storage)) return { state: RELAY_ONLY, scheduled: null };
    const now = Date.now();
    const { state, row } = this.ctx.storage.transactionSync(() => insertScheduled(this.sql, input, now));
    if (state === "created") await this.armScheduled(input.request.sendAt, now);
    return { state, scheduled: row };
  }

  private async armScheduled(at: number, now: number): Promise<void> {
    if (at <= now) return this.wakeNow();
    await this.armBy(at);
  }

  async getScheduled(accountId: string, key: string): Promise<ScheduledSend | null> {
    return readScheduled(this.sql, accountId, key);
  }

  async cancelScheduled(accountId: string, key: string): Promise<ScheduledCancelResult> {
    const { state, row } = cancelScheduled(this.sql, accountId, key, Date.now());
    return { state, scheduled: row };
  }

  async listScheduledSends(
    accountId: string,
    opts: { status?: ScheduledStatus; after?: string; limit: number },
  ): Promise<ScheduledSend[]> {
    return listScheduled(this.sql, accountId, opts);
  }

  /** The console's page: one status by send time, with the per-status counts. */
  async listScheduledPage(
    accountId: string,
    opts: { status: ScheduledStatus; cursor?: string; limit: number },
  ): Promise<{ items: ScheduledSend[]; hasMore: boolean; counts: Record<ScheduledStatus, number> }> {
    const rows = listScheduledByTime(this.sql, accountId, { ...opts, limit: opts.limit + 1 });
    return {
      items: rows.slice(0, opts.limit),
      hasMore: rows.length > opts.limit,
      counts: countScheduled(this.sql, accountId),
    };
  }

  /** scheduledStep, but never thrown: the broadcast and media wakes in alarm() must run whatever happens here. */
  private async runScheduledStep(): Promise<{ claimed: number; retryAt: number | null }> {
    try {
      return { claimed: await this.scheduledStep(Date.now()), retryAt: null };
    } catch (error) {
      console.error(
        JSON.stringify({ level: "error", area: "scheduled", event: "step-failed", wabaId: this.wabaIdForOps(), error: String(error).slice(0, 200) }),
      );
      return { claimed: 0, retryAt: Date.now() + 30_000 };
    }
  }

  /**
   * When the scheduled sends next need the alarm. Read after the last await of alarm():
   * a PUT that landed during the run is seen here and not overwritten.
   */
  private scheduledWakeAt(): number | null {
    const next = nextScheduledWake(this.sql);
    if (next === null) return null;
    const tickAt = Number(this.sql.exec(`SELECT value FROM ops_state WHERE key = 'scheduled_next_tick_at'`).toArray()[0]?.value ?? 0);
    return Math.max(next, tickAt);
  }

  /**
   * One tick of the due scheduled sends: ends the stale and expired ones, then claims up to
   * the account's per-tick share and sends them. Returns how many it claimed (broadcasts
   * give way by that much this tick).
   */
  private async scheduledStep(now: number): Promise<number> {
    this.endScheduled(() => sweepStaleSending(this.sql, now), "unknown", now);
    this.endScheduled(() => expireDue(this.sql, now), "expired", now);

    const tickAt = Number(this.sql.exec(`SELECT value FROM ops_state WHERE key = 'scheduled_next_tick_at'`).toArray()[0]?.value ?? 0);
    if (tickAt > now) return 0;
    const first = this.sql
      .exec(`SELECT account_id FROM scheduled_sends WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT 1`, now)
      .toArray()[0];
    if (!first) return 0;

    // The token comes before the claim: a run that dies here leaves no row `sending` with nothing sent.
    const token = await this.sendToken("scheduled");
    if (typeof token !== "string" || token === "missing" || token === "unavailable" || BULK_WAITS.has(token)) {
      // Nothing is spent: the rows wait, and expire if the WABA stays disconnected or sends stay blocked.
      // A capability hold says why, and ends early once the number is verified (reportCapabilities).
      this.sql.exec(
        `UPDATE scheduled_sends SET next_attempt_at = MIN(?, expires_at), held_reason = ?, updated_at = ?
         WHERE status = 'pending' AND next_attempt_at <= ?`,
        now + 30_000,
        typeof token === "string" ? null : token.refused,
        Date.now(),
        now,
      );
      return 0;
    }
    const { perTick, tickMs } = pacing(sendRatePerMinute(this.env, String(first.account_id)));
    const due = claimDue(this.sql, now, perTick);
    // Set before sending: an early wake must not send faster than the pace.
    this.sql.exec(
      "INSERT INTO ops_state (key, value) VALUES ('scheduled_next_tick_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      String(now + tickMs),
    );
    await Promise.all(due.map((row) => this.sendScheduled(row, token)));
    return due.length;
  }

  /** Ends rows and emits their events in one transaction: a failing ingest leaves the rows as they were for the next tick. */
  private endScheduled(end: () => EndedRow[], reason: "unknown" | "expired", now: number): void {
    this.ctx.storage.transactionSync(() => {
      const events = end().map((row) => scheduledFailedEvent(row, reason, null, now));
      for (let i = 0; i < events.length; i += 50) this.ingest(events.slice(i, i + 50));
    });
  }

  /** Back to pending without spending an attempt. */
  private requeueScheduled(row: Record<string, SqlStorageValue>, nextAttemptAt: number): void {
    this.sql.exec(
      `UPDATE scheduled_sends SET status = 'pending', next_attempt_at = ?, updated_at = ?
       WHERE account_id = ? AND key = ? AND status = 'sending'`,
      nextAttemptAt,
      Date.now(),
      row.account_id,
      row.key,
    );
  }

  private async sendScheduled(row: Record<string, SqlStorageValue>, token: string): Promise<void> {
    const accountId = String(row.account_id);
    const key = String(row.key);
    const recipient = String(row.recipient);
    const phoneNumberId = String(row.phone_number_id);
    const expiresAt = Number(row.expires_at);
    const source = row.created_via === "api" ? "api" : "scheduled";
    let allowed: boolean;
    try {
      allowed = await checkSendRate(this.env, accountId, this.wabaIdForOps());
    } catch {
      allowed = false;
    }
    if (!allowed) {
      this.requeueScheduled(row, Math.min(Date.now() + throttleDelayMs(1), expiresAt));
      return;
    }
    // Re-read after the awaits: the row may have been erased meanwhile or run past its expiry.
    const live = this.sql
      .exec(`SELECT expires_at FROM scheduled_sends WHERE account_id = ? AND key = ? AND status = 'sending'`, accountId, key)
      .toArray()[0];
    if (!live) return;
    if (Number(live.expires_at) <= Date.now()) {
      const at = Date.now();
      this.ctx.storage.transactionSync(() => {
        const ended = this.sql
          .exec(
            `UPDATE scheduled_sends SET status = 'failed', reason = 'expired', components = NULL, updated_at = ?
             WHERE account_id = ? AND key = ? AND status = 'sending' RETURNING key`,
            at,
            accountId,
            key,
          )
          .toArray();
        if (ended.length > 0) this.ingest([scheduledFailedEvent({ key, recipient, phone_number_id: phoneNumberId }, "expired", null, at)]);
      });
      return;
    }
    const body = recipientMessage(
      String(row.template_name),
      String(row.language),
      recipient,
      row.components === null ? null : (JSON.parse(String(row.components)) as unknown[]),
    );
    const cfg = {
      META_GRAPH_VERSION: this.env.META_GRAPH_VERSION?.trim() || "v25.0",
      META_ACCESS_TOKEN: token,
      META_PHONE_NUMBER_ID: phoneNumberId,
      META_WABA_ID: this.wabaIdForOps(),
      fetch: this.watchedFetch(),
    };
    const result = await sendMessage(cfg, body);
    const now = Date.now();
    const attempts = Number(row.attempts) + 1;
    // False when the row was erased while its send was in flight: then nothing more is stored or emitted.
    const settle = (
      status: "sent" | "failed" | "unknown",
      messageId: string | null,
      error: string | null,
      reason: ScheduledFailure | null,
    ): boolean =>
      this.sql
        .exec(
          `UPDATE scheduled_sends SET status = ?, message_id = ?, error = ?, reason = ?, attempts = ?, components = NULL, updated_at = ?
           WHERE account_id = ? AND key = ? AND status = 'sending' RETURNING key`,
          status,
          messageId,
          error,
          reason,
          attempts,
          now,
          accountId,
          key,
        )
        .toArray().length > 0;
    if (result.ok) {
      if (settle("sent", result.id, null, null)) {
        this.logOutbound(result.id, recipient, JSON.stringify(body), "sent", null, source, phoneNumberId, result.waId, { scheduleKey: key });
      }
      return;
    }
    const error = JSON.stringify(result.error);
    const verdict = classifySendFailure(result.status, sendOutcomeUnknown(result), metaErrorCodes(result.error), true);
    if (verdict === "throttled" && attempts < MAX_THROTTLED_ATTEMPTS) {
      this.sql.exec(
        `UPDATE scheduled_sends SET status = 'pending', attempts = ?, error = ?, next_attempt_at = ?, updated_at = ?
         WHERE account_id = ? AND key = ? AND status = 'sending'`,
        attempts,
        error,
        Math.min(now + throttleDelayMs(attempts), expiresAt),
        now,
        accountId,
        key,
      );
      return;
    }
    if (verdict === "blocked") {
      // Waits, no attempt spent, until the bulk pause the refusal sets is lifted (or the send expires).
      const kept = this.sql.exec(
        `UPDATE scheduled_sends SET status = 'pending', error = ?, next_attempt_at = ?, updated_at = ?
         WHERE account_id = ? AND key = ? AND status = 'sending'`,
        error,
        Math.min(now + 30_000, expiresAt),
        now,
        accountId,
        key,
      ).rowsWritten;
      if (kept > 0) this.logOutbound(null, recipient, JSON.stringify(body), "failed", error, source, phoneNumberId, null, { scheduleKey: key });
      else this.noteSendBlock(error, now);
      return;
    }
    const reason = verdict === "unknown" ? "unknown" : "rejected";
    if (settle(reason === "unknown" ? "unknown" : "failed", null, error, reason)) {
      this.logOutbound(null, recipient, JSON.stringify(body), "failed", error, source, phoneNumberId, null, { scheduleKey: key });
      this.ingest([scheduledFailedEvent({ key, recipient, phone_number_id: phoneNumberId }, reason, result.error, now)]);
    }
  }

  /** broadcastStep, but never thrown: the delivery and media wakes in alarm() must run whatever happens here. */
  private async runBroadcastStep(reserved: number): Promise<number | null> {
    try {
      return await this.broadcastStep(Date.now(), reserved);
    } catch (error) {
      console.error(
        JSON.stringify({ level: "error", area: "broadcast", event: "step-failed", wabaId: this.wabaIdForOps(), error: String(error).slice(0, 200) }),
      );
      return Date.now() + 30_000;
    }
  }

  /**
   * One tick of every due broadcast: up to its share of sends, each also drawn
   * from the account's send limiter (shared with single sends). Returns when it
   * wants to run again, or null when nothing is running or left mid-send. `reserved` sends of the
   * tick already went to scheduled sends, which come first.
   */
  private async broadcastStep(now: number, reserved = 0): Promise<number | null> {
    sweepStaleRecipients(this.sql, now);
    const running = this.sql
      .exec(`SELECT * FROM broadcasts WHERE status = 'running' ORDER BY created_at`)
      .toArray();
    for (const broadcast of running) {
      const id = String(broadcast.id);
      if (Number(broadcast.next_send_at) > now) continue;
      if (now - Number(broadcast.created_at) >= MAX_BROADCAST_DAYS * 86_400_000) {
        this.endBroadcast(id, "halted", `it did not finish within ${MAX_BROADCAST_DAYS} days`, now);
        continue;
      }
      const { perTick: tickShare, tickMs } = pacing(Number(broadcast.rate_per_minute));
      const perTick = tickShare - reserved;
      if (perTick <= 0) {
        this.sql.exec(`UPDATE broadcasts SET next_send_at = ? WHERE id = ?`, now + tickMs, id);
        continue;
      }
      const queued = this.sql.exec(`SELECT 1 FROM broadcast_recipients WHERE broadcast_id = ? AND status = 'queued' LIMIT 1`, id);
      if (queued.toArray().length === 0) {
        this.finishBroadcastIfDone(id, now);
        continue;
      }
      // Asked again for each broadcast, as a block may have landed while the previous one waited for Meta, and
      // before any recipient is claimed: a claim cut short by a restart ends as unknown, never sent.
      const token = await this.sendToken("broadcast");
      if (this.sql.exec(`SELECT status FROM broadcasts WHERE id = ?`, id).toArray()[0]?.status !== "running") continue;
      if (typeof token !== "string" || token === "missing" || token === "unavailable" || BULK_WAITS.has(token)) {
        if (token === "missing") this.endBroadcast(id, "halted", "the WhatsApp Business Account is no longer connected", Date.now());
        // A 368 block is temporary: the broadcast waits for it like for a bulk pause.
        else if (typeof token !== "string" && token.refused === "send_blocked" && token.blockCode !== META_368) {
          this.endBroadcast(id, "halted", `Meta blocked sending from this number (error ${token.blockCode ?? "unknown"})`, Date.now());
        }
        // Blocked sends wait too: the broadcast goes on once the account may send again.
        else this.sql.exec(`UPDATE broadcasts SET next_send_at = ? WHERE id = ?`, Date.now() + 30_000, id);
        continue;
      }
      const due = this.sql
        .exec(
          `UPDATE broadcast_recipients SET status = 'sending', updated_at = ?
           WHERE broadcast_id = ? AND seq IN (
             SELECT seq FROM broadcast_recipients WHERE broadcast_id = ? AND status = 'queued' ORDER BY seq LIMIT ?)
           RETURNING seq, recipient, components, attempts`,
          Date.now(),
          id,
          id,
          perTick,
        )
        .toArray();
      if (due.length === 0) {
        this.finishBroadcastIfDone(id, now);
        continue;
      }
      // The next tick is set before sending: an early wake must not send faster than the pace.
      this.sql.exec(`UPDATE broadcasts SET next_send_at = ? WHERE id = ?`, now + tickMs, id);
      const cfg = {
        META_GRAPH_VERSION: this.env.META_GRAPH_VERSION?.trim() || "v25.0",
        META_ACCESS_TOKEN: token,
        META_PHONE_NUMBER_ID: String(broadcast.phone_number_id),
        META_WABA_ID: this.wabaIdForOps(),
        fetch: this.watchedFetch(),
      };
      const defaults =
        broadcast.default_components === null ? null : (JSON.parse(String(broadcast.default_components)) as unknown[]);
      const results = await Promise.all(
        due.map((row) => this.sendBroadcastRecipient(broadcast, row, defaults, cfg)),
      );
      const halt = results.find((result) => result.kind === "halt");
      const throttled = results.filter((result) => result.kind === "throttled");
      if (halt) this.endBroadcast(id, "halted", halt.reason, Date.now());
      else if (this.breakerTripped(id)) {
        this.endBroadcast(id, "halted", `the first ${FAILURE_BREAKER} sends all failed`, Date.now());
      } else if (results.some((result) => result.kind === "blocked")) {
        this.sql.exec(`UPDATE broadcasts SET next_send_at = ? WHERE id = ?`, Date.now() + 30_000, id);
      } else if (throttled.length > 0) {
        const attempts = Math.max(...throttled.map((result) => result.attempts));
        this.sql.exec(`UPDATE broadcasts SET next_send_at = ? WHERE id = ?`, Date.now() + throttleDelayMs(attempts), id);
      }
      // A cancel that landed during the sends: whatever came back to the queue is cancelled too.
      if (this.sql.exec(`SELECT status FROM broadcasts WHERE id = ?`, id).toArray()[0]?.status !== "running") {
        this.endBroadcast(id, null, null, Date.now());
      }
      this.finishBroadcastIfDone(id, Date.now());
    }
    const next = nextBroadcastWake(this.sql);
    return next === null ? null : Math.max(next, Date.now() + 250);
  }

  private async sendBroadcastRecipient(
    broadcast: Record<string, SqlStorageValue>,
    row: Record<string, SqlStorageValue>,
    defaults: unknown[] | null,
    cfg: { META_GRAPH_VERSION: string; META_ACCESS_TOKEN: string; META_PHONE_NUMBER_ID: string; META_WABA_ID: string },
  ): Promise<{ kind: "done" } | { kind: "blocked" } | { kind: "throttled"; attempts: number } | { kind: "halt"; reason: string }> {
    const id = String(broadcast.id);
    const source = broadcast.created_via === "api" ? "api" : "broadcast";
    const seq = Number(row.seq);
    const recipient = String(row.recipient);
    const attempts = Number(row.attempts) + 1;
    let allowed: boolean;
    try {
      allowed = await checkSendRate(this.env, String(broadcast.account_id), this.wabaIdForOps());
    } catch {
      allowed = false;
    }
    if (!allowed) {
      this.requeue(id, [seq], Date.now());
      return { kind: "throttled", attempts: 1 };
    }
    // Re-read after the await: the broadcast may have been stopped, or the recipient erased.
    const live = this.sql
      .exec(
        `SELECT 1 FROM broadcast_recipients r JOIN broadcasts b ON b.id = r.broadcast_id
         WHERE b.id = ? AND b.status = 'running' AND r.seq = ? AND r.status = 'sending'`,
        id,
        seq,
      )
      .toArray();
    if (live.length === 0) {
      // Back in the queue, for the end of the tick to cancel with the rest.
      this.requeue(id, [seq], Date.now());
      return { kind: "done" };
    }
    const own = row.components === null ? null : (JSON.parse(String(row.components)) as unknown[]);
    const body = recipientMessage(String(broadcast.template_name), String(broadcast.language), recipient, own ?? defaults);
    const result = await sendMessage(cfg, body);
    const now = Date.now();
    // False when the recipient was erased while its send was in flight: then nothing more is stored.
    const settle = (status: RecipientStatus, messageId: string | null, error: string | null): boolean =>
      this.sql
        .exec(
          `UPDATE broadcast_recipients SET status = ?, message_id = ?, error = ?, attempts = ?, components = NULL, updated_at = ?
           WHERE broadcast_id = ? AND seq = ? RETURNING seq`,
          status,
          messageId,
          error,
          attempts,
          now,
          id,
          seq,
        )
        .toArray().length > 0;
    if (result.ok) {
      if (settle("sent", result.id, null)) {
        this.logOutbound(result.id, recipient, JSON.stringify(body), "sent", null, source, cfg.META_PHONE_NUMBER_ID, result.waId, { broadcastId: id });
      }
      return { kind: "done" };
    }
    const error = JSON.stringify(result.error);
    const codes = metaErrorCodes(result.error);
    const verdict = classifySendFailure(result.status, sendOutcomeUnknown(result), codes, own !== null);
    if (verdict === "throttled" && attempts < MAX_THROTTLED_ATTEMPTS) {
      this.sql.exec(
        `UPDATE broadcast_recipients SET status = 'queued', attempts = ?, error = ?, updated_at = ?
         WHERE broadcast_id = ? AND seq = ?`,
        attempts,
        error,
        now,
        id,
        seq,
      );
      return { kind: "throttled", attempts };
    }
    if (verdict === "blocked") {
      // Back to the queue, no attempt spent: the refusal is what pauses bulk sends.
      const kept = this.sql.exec(
        `UPDATE broadcast_recipients SET status = 'queued', error = ?, updated_at = ? WHERE broadcast_id = ? AND seq = ?`,
        error,
        now,
        id,
        seq,
      ).rowsWritten;
      if (kept > 0) this.logOutbound(null, recipient, JSON.stringify(body), "failed", error, source, cfg.META_PHONE_NUMBER_ID, null, { broadcastId: id });
      else this.noteSendBlock(error, now);
      return { kind: "blocked" };
    }
    if (settle(verdict === "unknown" ? "unknown" : "failed", null, error)) {
      this.logOutbound(null, recipient, JSON.stringify(body), "failed", error, source, cfg.META_PHONE_NUMBER_ID, null, { broadcastId: id });
    }
    return verdict === "halt"
      ? { kind: "halt", reason: `Meta refused the send with error ${codes.errorCode ?? "unknown"}` }
      : { kind: "done" };
  }

  private requeue(id: string, seqs: number[], now: number): void {
    for (const seq of seqs) {
      this.sql.exec(
        `UPDATE broadcast_recipients SET status = 'queued', updated_at = ? WHERE broadcast_id = ? AND seq = ? AND status = 'sending'`,
        now,
        id,
        seq,
      );
    }
  }

  /** Nothing sent yet, and the first FAILURE_BREAKER attempts all failed. */
  private breakerTripped(id: string): boolean {
    const row = this.sql
      .exec(
        `SELECT SUM(status = 'sent') AS sent, SUM(status = 'failed') AS failed
         FROM broadcast_recipients WHERE broadcast_id = ?`,
        id,
      )
      .toArray()[0];
    return Number(row?.sent ?? 0) === 0 && Number(row?.failed ?? 0) >= FAILURE_BREAKER;
  }

  /**
   * Ends a running broadcast as `status` (null: it already ended) and cancels
   * what is still queued. The template values it held are dropped.
   */
  private endBroadcast(id: string, status: "cancelled" | "halted" | null, reason: string | null, now: number): void {
    this.ctx.storage.transactionSync(() => {
      if (status) {
        this.sql.exec(
          `UPDATE broadcasts SET status = ?, halt_reason = ?, finished_at = ? WHERE id = ? AND status = 'running'`,
          status,
          reason,
          now,
          id,
        );
      }
      if (this.sql.exec(`SELECT status FROM broadcasts WHERE id = ?`, id).toArray()[0]?.status === "running") return;
      this.sql.exec(`UPDATE broadcasts SET default_components = NULL WHERE id = ?`, id);
      this.sql.exec(
        `UPDATE broadcast_recipients SET status = 'cancelled', components = NULL, updated_at = ?
         WHERE broadcast_id = ? AND status = 'queued'`,
        now,
        id,
      );
    });
  }

  private finishBroadcastIfDone(id: string, now: number): void {
    const open = this.sql
      .exec(
        `SELECT 1 FROM broadcast_recipients WHERE broadcast_id = ? AND status IN ('queued', 'sending') LIMIT 1`,
        id,
      )
      .toArray();
    if (open.length === 0) {
      this.sql.exec(
        `UPDATE broadcasts SET status = 'completed', finished_at = ?, default_components = NULL WHERE id = ? AND status = 'running'`,
        now,
        id,
      );
    }
  }

  /** The sends stored under another number than the one typed: Meta answers some with its own form of it (Brazil's ninth digit). */
  private sentPairs(): { recipient: string; waId: string }[] {
    return this.sql
      .exec(
        `SELECT DISTINCT s.recipient, m.wa_id FROM (
           SELECT recipient, transport_message_id AS id FROM outbound_messages
           UNION ALL SELECT recipient, message_id FROM broadcast_recipients
           UNION ALL SELECT recipient, message_id FROM scheduled_sends
         ) s JOIN messages m ON m.id = s.id WHERE s.recipient != m.wa_id`,
      )
      .toArray()
      .flatMap((row) => {
        const recipient = customerKeyOf(row.recipient as string);
        const waId = customerKeyOf(row.wa_id as string);
        return recipient && waId && recipient !== waId ? [{ recipient, waId }] : [];
      });
  }

  /**
   * Right-to-erasure (GDPR Art. 17): removes every trace of a customer — named by
   * phone number or by BSUID — from the data tables, within whatever is still
   * inside the retention window.
   *
   * Matching strategy (`docs/privacy.md` §"Erasure"):
   *  - the input and every stored id are normalized to a customer key (digits-only
   *    for a phone number, the BSUID whole) and compared for exact equality —
   *    pass the full international number;
   *  - the number a send was typed with and the wa_id Meta answered it with are one customer;
   *  - `outbound_messages` rows are matched on `recipient` and deleted; their
   *    `transport_message_id`s (wamids) are collected first;
   *  - `inbound_events` rows are matched on `from`/`to`/`fromUserId`/`toUserId`
   *    inside the event JSON and deleted; their `messageId`s join the wamid set,
   *    and status rows (`delivered`/`read`/`failed` — which carry only a wamid)
   *    are deleted via that set, and so is a row that names nobody when its wamid
   *    encodes the number (`numberInMessageId`); the phone/BSUID pairs they carry widen the
   *    customer's keys, since content outlives the `customer_ids` pair. A relay-only
   *    account's rows name nobody, so its undelivered batches are read the same way.
   *    A `failed` status is matched too when Meta's error text holds the number;
   *  - `deliveries` batches are rewritten without the matching events; a batch
   *    left empty is redacted in place when terminal (metadata survives as
   *    erasure/audit evidence) or deleted when still pending (nothing left to
   *    forward).
   *
   * `messages` and `contacts` are keyed on the customer key directly, so they
   * need no wamid join. Returns per-table counts so the operator can evidence
   * the erasure.
   */
  async eraseByPhone(phone: string, storage?: StorageStamp): Promise<EraseByPhoneResult> {
    const key = customerKeyOf(phone);
    if (!key) {
      return { ok: false, error: "invalid phone number: expected at least 5 digits or a BSUID" };
    }
    const counts = this.eraseRows(key, this.isRelay(storage), Date.now());
    // The R2 objects go in the same request, so a successful erasure has deleted
    // its media. If R2 refuses, the tombstones keep the work queued: the alarm
    // retries it, and an operator's retry of this call finishes it at once.
    if (!(await this.purgeErasedMedia())) {
      this.ctx.storage.setAlarm(Date.now() + MEDIA_RETRY_MS);
      return { ok: false, error: MEDIA_RETRY_MESSAGE, retryable: true };
    }
    return { ok: true, phone: key, counts };
  }

  /** The erasure's rows, in one transaction; `purgeErasedMedia` then deletes the files. */
  private eraseRows(key: string, relay: boolean, erasedAt: number): ErasureCounts {
    const counts: ErasureCounts = {
      inboundEventsDeleted: 0,
      outboundMessagesDeleted: 0,
      deliveriesRedacted: 0,
      deliveriesDeleted: 0,
      messagesDeleted: 0,
      contactsDeleted: 0,
    };
    this.ctx.storage.transactionSync(() => {
      // The raw sync payloads already applied: their content is in the store erased below.
      deleteAppliedSyncPayloads(this.sql, Date.now());
      // The erased numbers are listed for the raw payloads left. A relay-only account stores no new one.
      const remembers = !relay || this.sql.exec("SELECT 1 FROM sync_payloads LIMIT 1").toArray().length > 0;
      // One customer may be known by a phone number and by BSUIDs: erase them all.
      const keys = new Set([key]);
      const pendingPairs = this.pendingSyncPairs();
      // A relay-only account stores no message to pair a send with.
      const sentPairs = relay ? [] : this.sentPairs();

      // 1. Inbound events whose event JSON names the customer. Meta emits phone
      //    numbers digits-only and BSUIDs whole, so LIKE on the key is a safe
      //    prefilter; the exact comparison in JS then rules out substring false
      //    positives. A `failed` status is read whatever it holds, as Meta's error
      //    text may space the number. Their message ids join the wamid set so related status
      //    events are erased too. Content outlives the customer_ids pair (the
      //    retention sweep drops it with the contact), so the phone/BSUID pairs
      //    these events carry join the key set until it stops growing.
      const wamids = new Set<string>();
      const lookedUp = new Set<string>();
      const held = heldBatches(this.sql);
      const inboundIds = new Set<number>();
      for (let size = 0; size !== keys.size; ) {
        size = keys.size;
        const known = JSON.stringify([...keys]);
        for (const row of this.sql
          .exec(`SELECT user_id, wa_id FROM customer_ids WHERE wa_id IN ${JSON_IDS} OR user_id IN ${JSON_IDS}`, known, known)
          .toArray()) {
          keys.add(row.user_id as string).add(row.wa_id as string);
        }
        for (const pair of pendingPairs) {
          if (keys.has(pair.waId) || keys.has(pair.userId)) keys.add(pair.waId).add(pair.userId);
        }
        for (const { recipient, waId } of sentPairs) {
          if (keys.has(recipient) || keys.has(waId)) keys.add(recipient).add(waId);
        }
        const patterns = [...keys].map((k) => `%${k}%`);
        const likes = patterns.map(() => "payload LIKE ?").join(" OR ");
        for (const row of this.sql
          .exec(`SELECT id, payload FROM inbound_events WHERE type = 'failed' OR ${likes}`, ...patterns)
          .toArray()) {
          if (inboundIds.has(row.id as number)) continue;
          let ev: Record<string, unknown>;
          try {
            ev = JSON.parse(row.payload as string) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (!eventNamesCustomer(ev, keys)) continue;
          inboundIds.add(row.id as number);
          if (typeof ev.messageId === "string") wamids.add(ev.messageId);
          const pair = customerPairOf(ev as unknown as WhatsAppCallbackEvent);
          if (pair) keys.add(pair.waId).add(pair.userId);
        }
        // Batches held (held-webhooks.ts) or not delivered yet carry phone/BSUID pairs too.
        const queued = this.sql
          .exec(`SELECT payload FROM deliveries WHERE payload != '' AND (${likes})`, ...patterns)
          .toArray();
        for (const ev of [...held.flatMap((batch) => batch.events), ...queued.flatMap((row) => batchEvents(row.payload as string))]) {
          if (!eventNamesCustomer(ev as unknown as Record<string, unknown>, keys)) continue;
          if ("messageId" in ev && ev.messageId) wamids.add(ev.messageId);
          const pair = customerPairOf(ev);
          if (pair) keys.add(pair.waId).add(pair.userId);
        }
        for (const wamid of wamids) {
          if (lookedUp.has(wamid)) continue;
          lookedUp.add(wamid);
          const row = this.sql.exec(`SELECT wa_id FROM messages WHERE id = ?`, wamid).toArray()[0];
          // Never an empty key: every row that names nobody would match it.
          const waId = row ? customerKeyOf(row.wa_id as string) : null;
          if (waId) keys.add(waId);
        }
      }
      // 2. Outbound messages to that customer: collect wamids, then delete the rows.
      //    `recipient` is caller-supplied and may be formatted ("+34 600-00-00-00"),
      //    so no SQL prefilter is safe here — every row is normalized in JS. Fine at
      //    single-tenant volumes bounded by the retention window.
      const outboundIds: number[] = [];
      for (const row of this.sql
        .exec(`SELECT id, recipient, transport_message_id FROM outbound_messages`)
        .toArray()) {
        const wamid = row.transport_message_id as string | null;
        // A relay-only account's send keeps no recipient, only the id.
        if (!row.recipient && keys.has(numberInMessageId(wamid) ?? "")) outboundIds.push(row.id as number);
        if (!keys.has(customerKeyOf(row.recipient as string) ?? "")) continue;
        outboundIds.push(row.id as number);
        if (wamid) wamids.add(wamid);
      }

      // Events that keep only Meta's id: a relay-only account's delivered ones, and statuses whose
      // message is gone. They stay out of `wamids`, which reaches whole conversations in step 5.
      for (const row of this.sql.exec(`SELECT id, transport_message_id, message_id, payload FROM inbound_events WHERE json_valid(payload)`)) {
        const wamid = (row.transport_message_id ?? row.message_id) as string | null;
        if (keys.has(numberInMessageId(wamid) ?? "") && namesNobody(JSON.parse(row.payload as string))) inboundIds.add(row.id as number);
      }

      for (const row of this.sql
        .exec(`SELECT broadcast_id, seq, recipient, message_id FROM broadcast_recipients`)
        .toArray()) {
        if (!keys.has(customerKeyOf(row.recipient as string) ?? "")) continue;
        if (row.message_id) wamids.add(row.message_id as string);
        this.sql.exec(
          `DELETE FROM broadcast_recipients WHERE broadcast_id = ? AND seq = ?`,
          row.broadcast_id,
          row.seq,
        );
      }

      // A pending scheduled send is deleted too: erasure means it is never sent.
      for (const row of this.sql
        .exec(`SELECT account_id, key, recipient, message_id FROM scheduled_sends`)
        .toArray()) {
        if (!keys.has(customerKeyOf(row.recipient as string) ?? "")) continue;
        if (row.message_id) wamids.add(row.message_id as string);
        this.sql.exec(`DELETE FROM scheduled_sends WHERE account_id = ? AND key = ?`, row.account_id, row.key);
      }

      for (const id of inboundIds) {
        this.sql.exec(`DELETE FROM inbound_events WHERE id = ?`, id);
        counts.inboundEventsDeleted++;
      }

      // 3. Status events (delivered/read/failed) carry only a wamid — link them
      //    through the wamids collected above.
      for (const wamid of wamids) {
        const deleted = this.sql
          .exec(`DELETE FROM inbound_events WHERE transport_message_id = ? OR message_id = ? RETURNING id`, wamid, wamid)
          .toArray();
        counts.inboundEventsDeleted += deleted.length;
      }

      for (const id of outboundIds) {
        this.sql.exec(`DELETE FROM outbound_messages WHERE id = ?`, id);
        counts.outboundMessagesDeleted++;
      }

      // Applying the raw sync payloads left must not bring this customer back.
      for (const k of keys) {
        this.sql.exec(`DELETE FROM customer_ids WHERE wa_id = ? OR user_id = ?`, k, k);
        // The latest erasure's date, so a restore tells the ones made since (waba-restore.ts).
        if (remembers) {
          this.sql.exec(
            `INSERT INTO erased_numbers (digits, erased_at) VALUES (?, ?) ON CONFLICT(digits) DO UPDATE SET erased_at = excluded.erased_at`,
            k,
            erasedAt,
          );
        }
      }

      // 4. Delivery batches may mix events for several numbers: rewrite each
      //    affected batch keeping the unrelated events.
      for (const row of this.sql
        .exec(`SELECT id, status, payload FROM deliveries WHERE payload != ?`, REDACTED_PAYLOAD)
        .toArray()) {
        let batch: { events?: unknown };
        try {
          batch = JSON.parse(row.payload as string) as { events?: unknown };
        } catch {
          continue;
        }
        if (!Array.isArray(batch.events)) continue;
        const kept = batch.events.filter((ev) => !erasureTargetsEvent(ev, keys, wamids));
        if (kept.length === batch.events.length) continue;
        if (kept.length > 0) {
          const keptPhoneIds = new Set(
            kept.flatMap((event) => {
              if (!event || typeof event !== "object") return [];
              const phoneNumberId = (event as Record<string, unknown>).phoneNumberId;
              return typeof phoneNumberId === "string" && phoneNumberId.trim() !== "" ? [phoneNumberId] : [];
            }),
          );
          const phoneNumberId = keptPhoneIds.size === 1 ? [...keptPhoneIds][0] ?? null : null;
          this.sql.exec(
            `UPDATE deliveries SET phone_number_id = ?, payload = ? WHERE id = ?`,
            phoneNumberId,
            JSON.stringify({ ...batch, events: kept }),
            row.id,
          );
          counts.deliveriesRedacted++;
        } else if (row.status === "pending" || row.status === "held") {
          this.sql.exec(`DELETE FROM deliveries WHERE id = ?`, row.id);
          counts.deliveriesDeleted++;
        } else {
          this.sql.exec(`UPDATE deliveries SET payload = ? WHERE id = ?`, REDACTED_PAYLOAD, row.id);
          counts.deliveriesRedacted++;
        }
      }

      // 4b. Held batches (held-webhooks.ts): a release would bring the customer back.
      for (const batch of held) {
        const kept = batch.events.filter((ev) => !erasureTargetsEvent(ev, keys, wamids));
        if (kept.length === batch.events.length) continue;
        counts.inboundEventsDeleted += batch.events.length - kept.length;
        replaceHeld(this.sql, batch.id, kept);
      }

      // 5. The conversation store: every message to or from the customer, and its contact.
      const waIdList = JSON.stringify([...keys]);
      const mediaIds = this.mediaIdsOf(`wa_id IN ${JSON_IDS}`, waIdList);
      const messages = this.sql.exec(`DELETE FROM messages WHERE wa_id IN ${JSON_IDS} RETURNING id`, waIdList).toArray();
      counts.messagesDeleted = messages.length;
      for (const row of messages) wamids.add(row.id as string);
      this.sql.exec(`DELETE FROM history_media WHERE id IN ${JSON_IDS}`, JSON.stringify([...wamids]));
      counts.contactsDeleted = this.sql
        .exec(`DELETE FROM contacts WHERE wa_id IN ${JSON_IDS} RETURNING wa_id`, waIdList)
        .toArray().length;
      this.sql.exec(`DELETE FROM conversation_reads WHERE wa_id IN ${JSON_IDS}`, waIdList);
      this.tombstoneUnreferencedMedia(mediaIds);
    });
    return counts;
  }

  /** Arms the alarm for now. Safe to call during alarm(): see `wakeArrived`. */
  private wakeNow(): void {
    this.wakeArrived = true;
    this.ctx.storage.setAlarm(Date.now());
  }

  /**
   * A `delivered` or `read` status about a message Eccos sent (API, console, broadcast or
   * scheduled): `outbound_messages` holds only those, so an app echo or imported
   * coexistence history (which never reaches ingest) cannot activate.
   */
  private deliversOwnSend(type: string, wamid: string | null): boolean {
    if ((type !== "delivered" && type !== "read") || !wamid || this.notedActivation()) return false;
    return this.sql
      .exec(`SELECT 1 FROM outbound_messages WHERE transport_message_id = ? AND status = 'sent' LIMIT 1`, wamid)
      .toArray().length > 0;
  }

  /** The activation noted for the current connection; one noted before a reconnect is stale. */
  private notedActivation(): NotedActivation | null {
    const stored = this.getConfigValue(ACTIVATION_KEY);
    // A bare `reported` predates the connection stamp: noted again, and the control plane keeps the first.
    const noted = stored?.startsWith("{") ? (JSON.parse(stored) as NotedActivation) : null;
    return noted && noted.connectedAt === this.getConfigValue("CONNECTED_AT") ? noted : null;
  }

  /** Keeps the first activation for the alarm to report; true when this was it. */
  private noteActivation(trigger: ActivationTrigger, at: number): boolean {
    if (this.notedActivation()) return false;
    const noted: NotedActivation = { at, trigger, connectedAt: this.getConfigValue("CONNECTED_AT") };
    this.saveConfig({ [ACTIVATION_KEY]: JSON.stringify(noted) });
    return true;
  }

  /** Hands a noted activation to the control plane once; a failed report is retried by the next alarm. */
  private async reportActivation(): Promise<void> {
    const noted = this.notedActivation();
    if (!noted || noted.reported) return;
    try {
      await getControlPlaneStub(this.env).recordActivation(this.wabaIdForOps(), noted.at, noted.trigger);
      this.saveConfig({ [ACTIVATION_KEY]: JSON.stringify({ ...noted, reported: true }) });
    } catch (error) {
      this.logWarn("funnel", "activation-report-failed", error);
    }
  }

  /**
   * Hands noted capability evidence to the control plane. Held scheduled sends go out once
   * it verifies sending. False when the report failed and is retried by a later alarm.
   */
  private async reportCapabilities(): Promise<boolean> {
    const pending = pendingCapabilities(this.sql, this.getConfigValue("CONNECTED_AT"));
    if (!pending) return true;
    let answer: Awaited<ReturnType<EccosControlPlane["recordWabaCapabilities"]>>;
    try {
      answer = await getControlPlaneStub(this.env).recordWabaCapabilities(this.wabaIdForOps(), pending);
    } catch (error) {
      this.logWarn("capabilities", "report-failed", error);
      return false;
    }
    settleCapabilities(this.sql, this.getConfigValue("CONNECTED_AT"), pending, answer?.known ?? null);
    if (answer?.verified) resumeHeldScheduled(this.sql, Date.now());
    return true;
  }

  /** Hands a noted error 368 to the control plane, which pauses bulk sends. False when the report failed. */
  private async reportMeta368(): Promise<boolean> {
    const at = pendingMeta368(this.sql);
    if (at === null) return true;
    try {
      await getControlPlaneStub(this.env).recordBulkPause368(this.wabaIdForOps(), at);
    } catch (error) {
      this.logWarn("bulk-pause", "report-failed", error);
      return false;
    }
    settleMeta368(this.sql, at);
    return true;
  }

  /** This WABA's activity over the last four weeks, for the operator's usage read. */
  usageFacts(accountTarget = false): UsageFacts {
    return usageFacts(this.sql, Date.now(), accountTarget || this.localTarget() !== null, this.isRelay());
  }

  /** What this WABA's history shows about its capabilities, for the operator's backfill. */
  capabilityFacts(): CapabilityFacts {
    const noted = this.notedActivation();
    return capabilityFacts(this.sql, noted ? { trigger: noted.trigger, at: noted.at } : null, this.isRelay());
  }

  /** Writes one normalized event into the conversation store. An inbound or echo
   * event adds a message; a status moves the message it names. Runs inside the
   * caller's transaction. */
  private writeConversation(ev: WhatsAppCallbackEvent, now: number): void {
    this.learnCustomerPair(customerPairOf(ev));
    const message = messageFromEvent(ev);
    if (message) {
      this.storeMessage(message, now, "profileName" in ev ? (ev.profileName ?? null) : null);
      return;
    }
    const update = statusFromEvent(ev);
    if (!update) return;
    // Statuses only move a message forward: sent → delivered → read. `failed` is
    // terminal and only replaces a send Meta had not yet confirmed. A duplicate
    // or an out-of-order callback matches no row and changes nothing.
    this.sql.exec(
      `UPDATE messages SET status = ?, error = COALESCE(?, error)
       WHERE id = ? AND direction != 'in'
         AND (status IS NULL OR status = 'sent' OR (status = 'delivered' AND ? = 'read'))`,
      update.status,
      update.error,
      update.id,
      update.status,
    );
  }

  /** Applies one stored inbound payload to the conversation store. A payload that
   * does not parse or write is skipped, so an old bad row cannot fail a DO start
   * or roll back the send that replays it. */
  private applyStoredEvent(payload: string, at: number): void {
    try {
      this.writeConversation(JSON.parse(payload), at);
    } catch {
      // Skipped, see above.
    }
  }

  /** Inserts a message once (a duplicate webhook or a re-run backfill is ignored)
   * and upserts its contact. A live profile name fills a contact with no name, or
   * replaces an earlier live one; an address-book name (app_state) is never replaced.
   * A live message replaces a history row with the same id (history never replaces a live row). */
  private storeMessage(message: NewMessage, createdAt: number, profileName: string | null = null): void {
    const waId = this.customerKey(message.waId);
    const existing = this.sql.exec(`SELECT origin FROM messages WHERE id = ?`, message.id).toArray()[0];
    this.sql.exec(
      `INSERT INTO messages
         (id, wa_id, direction, origin, type, text, content, at, status, target_id, phone_number_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         wa_id = excluded.wa_id, direction = excluded.direction, origin = excluded.origin,
         type = excluded.type, text = excluded.text, content = excluded.content, at = excluded.at,
         status = excluded.status, target_id = excluded.target_id, phone_number_id = excluded.phone_number_id
       WHERE messages.origin = 'history'`,
      message.id,
      waId,
      message.direction,
      message.origin,
      message.type,
      message.text,
      message.content,
      message.at,
      message.status,
      message.targetId,
      message.phoneNumberId,
      createdAt,
    );
    this.sql.exec(
      `INSERT INTO contacts (wa_id, name, source, updated_at) VALUES (?, ?, 'live', ?)
       ON CONFLICT(wa_id) DO UPDATE SET
         name = CASE WHEN excluded.name IS NOT NULL AND (contacts.name IS NULL OR contacts.source = 'live')
           THEN excluded.name ELSE contacts.name END,
         source = CASE WHEN excluded.name IS NOT NULL AND (contacts.name IS NULL OR contacts.source = 'live')
           THEN 'live' ELSE contacts.source END,
         updated_at = excluded.updated_at`,
      waId,
      profileName,
      createdAt,
    );
    // A reply from the Business app means the staff read the conversation. A send through
    // Eccos does not: it may be a broadcast, a schedule or a bot, and the console marks what it opens.
    // MAX: a history row replaced by a live one keeps its old rowid, which must not move the read point back.
    if (existing?.origin !== "live" && message.origin === "live" && message.direction === "echo") {
      this.sql.exec(
        `INSERT INTO conversation_reads (wa_id, read_seq, marked_unread)
         SELECT ?, rowid, 0 FROM messages WHERE id = ?
         ON CONFLICT(wa_id) DO UPDATE SET read_seq = MAX(read_seq, excluded.read_seq), marked_unread = 0`,
        waId,
        message.id,
      );
    }
  }

  /** Builds the conversation store from the rows retention still holds (at most
   * the content window): outbound sends first, then inbound events in arrival
   * order, so every status lands on the message it names. Runs once, when the
   * tables are created; exposed so tests can drive it directly. Rows are streamed,
   * and a row that cannot be applied is skipped, so one bad row never fails a start. */
  backfillConversations(): void {
    for (const row of this.sql.exec(
      `SELECT transport_message_id, recipient, phone_number_id, request, created_at FROM outbound_messages
       WHERE status = 'sent' AND transport_message_id IS NOT NULL ORDER BY id`,
    )) {
      try {
        const createdAt = Number(row.created_at);
        this.storeMessage(
          messageFromOutbound({
            id: row.transport_message_id as string,
            waId: row.recipient as string,
            request: row.request as string,
            phoneNumberId: (row.phone_number_id as string | null) ?? null,
            at: createdAt,
          }),
          createdAt,
        );
      } catch {
        // A row that cannot be stored is skipped, not fatal to the DO start.
      }
    }
    for (const row of this.sql.exec(`SELECT payload, received_at FROM inbound_events ORDER BY id`)) {
      this.applyStoredEvent(row.payload as string, Number(row.received_at));
    }
  }

  /** Learns the phone/BSUID pairs the retained inbound events name, merging any conversation
   * already split between the two. Runs once, on the first start with the pair table. */
  backfillCustomerIds(): void {
    for (const row of this.sql.exec(`SELECT payload FROM inbound_events WHERE payload LIKE '%UserId%' ORDER BY id`)) {
      try {
        this.learnCustomerPair(customerPairOf(JSON.parse(row.payload as string)));
      } catch {
        // A row that does not parse names no pair.
      }
    }
  }

  /** The key a customer's conversation is stored under: the phone number a BSUID is
   * known to belong to, else the id as given. */
  private customerKey(waId: string): string {
    if (!isBsuid(waId)) return waId;
    const row = this.sql.exec(`SELECT wa_id FROM customer_ids WHERE user_id = ?`, waId).toArray()[0];
    return row ? (row.wa_id as string) : waId;
  }

  /** Records that a BSUID belongs to a phone number, and moves a conversation already
   * stored under the BSUID into the phone's, so one customer is one conversation. */
  private learnCustomerPair(pair: CustomerIdRecord | null): void {
    if (!pair) return;
    const known = this.sql.exec(`SELECT wa_id FROM customer_ids WHERE user_id = ?`, pair.userId).toArray()[0];
    if (known?.wa_id === pair.waId) return;
    this.sql.exec(`INSERT OR REPLACE INTO customer_ids (user_id, wa_id) VALUES (?, ?)`, pair.userId, pair.waId);
    // The merged conversation has one read point, the higher. A message unread on either
    // side below it would drop out of the count, so the conversation is flagged instead.
    const hidesUnread =
      this.sql
        .exec(
          `SELECT 1 FROM messages m LEFT JOIN conversation_reads r ON r.wa_id = m.wa_id
           WHERE m.wa_id IN (?, ?) AND ${UNREAD_INBOUND} AND m.rowid > COALESCE(r.read_seq, 0)
             AND m.rowid <= (SELECT COALESCE(MAX(read_seq), 0) FROM conversation_reads WHERE wa_id IN (?, ?))
           LIMIT 1`,
          pair.waId,
          pair.userId,
          pair.waId,
          pair.userId,
        )
        .toArray().length > 0;
    this.sql.exec(`UPDATE messages SET wa_id = ? WHERE wa_id = ?`, pair.waId, pair.userId);
    // The phone's contact keeps its name; the BSUID's fills it only when it has none.
    this.sql.exec(
      `INSERT INTO contacts (wa_id, name, source, updated_at)
       SELECT ?, name, source, updated_at FROM contacts WHERE wa_id = ?
       ON CONFLICT(wa_id) DO UPDATE SET
         source = CASE WHEN contacts.name IS NULL AND excluded.name IS NOT NULL THEN excluded.source ELSE contacts.source END,
         name = COALESCE(contacts.name, excluded.name),
         updated_at = MAX(contacts.updated_at, excluded.updated_at)`,
      pair.waId,
      pair.userId,
    );
    this.sql.exec(`DELETE FROM contacts WHERE wa_id = ?`, pair.userId);
    this.sql.exec(
      `INSERT INTO conversation_reads (wa_id, read_seq, marked_unread)
       SELECT ?, read_seq, marked_unread FROM conversation_reads WHERE wa_id = ?
       ON CONFLICT(wa_id) DO UPDATE SET
         read_seq = MAX(conversation_reads.read_seq, excluded.read_seq),
         marked_unread = MAX(conversation_reads.marked_unread, excluded.marked_unread)`,
      pair.waId,
      pair.userId,
    );
    this.sql.exec(`DELETE FROM conversation_reads WHERE wa_id = ?`, pair.userId);
    if (hidesUnread) this.sql.exec(`UPDATE conversation_reads SET marked_unread = 1 WHERE wa_id = ?`, pair.waId);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    this.wakeArrived = false;
    const timings: Record<string, number> = {};
    let mark = now;
    const lap = (step: string) => {
      const at = Date.now();
      timings[step] = at - mark;
      mark = at;
      if (timings[step] >= SLOW_STEP_MS) {
        console.warn(
          JSON.stringify({ level: "warn", area: "alarm", event: "alarm_step_slow", wabaId: this.wabaIdForOps(), step, ms: timings[step] }),
        );
      }
    };
    const maxAttempts = Number(this.env.FORWARD_MAX_ATTEMPTS) || 6;
    // Guarded + clamped (not just `||`) because misconfigured values here feed
    // destructive DELETE/UPDATE windows, unlike maxAttempts above.
    const { contentDays, deliveryDays } = resolveRetentionDays(this.env);

    /**
     * The drain is HELD while no forwarding target is configured.
     *
     * `pending` covers two situations and only one of them is a fault: "the
     * subscriber has not answered yet" and "there is no subscriber". Draining
     * the second spends the row's six attempts against a destination that does
     * not exist, writes "no subscriber URL configured" into `last_error` each
     * time, and parks it in `failed`, a dead letter. A customer who received one event before configuring a
     * target therefore saw a permanently red gateway for having done nothing
     * wrong, and the console could not honestly call that setup step skippable.
     *
     * Held means held: no attempt, no `attempts++`, no `last_error`, and no
     * delivery reschedule below — the rows are already due, so rescheduling
     * against `next_attempt_at` would spin the alarm against itself. What the
     * held branch DOES re-arm is the slow retention tick; see it below.
     * `setSubscriberConfig` and `accountTargetChanged` set the alarm that
     * releases the backlog the moment a target exists. The same hold, with no
     * fast re-arm, covers a WABA whose registry owner is not the account this
     * object holds data for (`drainTarget`).
     *
     * Held is not forever. A held row is still content, so it ages out with
     * `CONTENT_RETENTION_DAYS` like everything else (`pruneExpired` deletes it,
     * and says there why deletion rather than redaction). The hold buys an
     * operator the retention window to name a receiver — not an unbounded
     * archive that would quietly outlive the privacy promise in docs/privacy.md.
     *
     * The wait stays visible as the console's held banner, never as a health
     * word: nothing is broken and nothing is being spent (`health.ts`).
     *
     * Nothing else is held. A configured target that refuses keeps failing
     * and turns the gateway `unhealthy`, because that is a real fault.
     */
    // Read before the target: a URL saved during any await from here on makes this drain's failures void.
    const { urlChanges } = this;
    const { target, historyEnabled } = await this.drainTarget();
    const forwardTo = target === "retry" ? null : target;
    // Without a mode nothing that could store content or send runs: those steps wait for one.
    const storage = await this.findStorage();
    const hasMode = storage === "known";
    this.expireContent();
    lap("route");

    // While the circuit is open nothing is sent and no attempt is spent; once its pause
    // has passed, one row goes out as the probe (recordCircuit).
    const circuit = this.forwardCircuit();
    const batch = circuit.openUntil > now ? 0 : circuit.openUntil > 0 ? 1 : ALARM_BATCH;

    // alarm() may fire more than once; the drain is idempotent because it only
    // processes status='pending' rows, transitions them by id, and forwardOne()
    // sends x-idempotency-key for subscriber-side dedupe.
    const rows = forwardTo && batch > 0
      ? (this.sql
          .exec(
            `SELECT id, payload, attempts, next_attempt_at, phone_number_id, created_at FROM deliveries
       WHERE status = 'pending' AND next_attempt_at <= ?
       ORDER BY id LIMIT ?`,
            now,
            batch,
          )
          .toArray() as unknown as DeliveryRow[])
      : [];

    let workerError: unknown;
    let hasWorkerError = false;
    try {
      // No new row starts past the budget, once the circuit opens, or after a wipe or a new URL; rows in flight finish.
      const deadline = Date.now() + FORWARD_BUDGET_MS;
      const wipes = this.wipes;
      const left = await runBoundedPool(
        rows,
        ALARM_MAX_CONCURRENCY,
        (row) => this.processDelivery(row, maxAttempts, forwardTo as ForwardTarget, urlChanges),
        () =>
          Date.now() >= deadline ||
          this.forwardCircuit().openUntil > Date.now() ||
          this.wipes !== wipes ||
          this.urlChanges !== urlChanges,
      );
      if (left > 0) {
        console.log(
          JSON.stringify({
            level: "info",
            area: "forward",
            event: "drain_yielded",
            wabaId: this.wabaIdForOps(),
            reason:
              this.urlChanges !== urlChanges ? "url_changed" : this.forwardCircuit().openUntil > Date.now() ? "circuit" : "budget",
            sent: rows.length - left,
            left,
          }),
        );
      }
    } catch (error) {
      workerError = error;
      hasWorkerError = true;
    }
    lap("drain");

    // Split retention (docs/data-lifecycle.md):
    //  - content window: message content is removed everywhere — inbound/outbound
    //    rows are deleted, terminal deliveries keep only operational metadata
    //    (payload redacted in place; id/status/attempts/last_error/timestamps survive),
    //    and rows still `pending` are deleted outright (see pruneExpired).
    //  - delivery window: the redacted audit rows themselves are deleted.
    let nextSweepAt = this.nextSweepAt();
    const sweeps = now >= nextSweepAt;
    if (sweeps) {
      this.pruneExpired(now, contentDays, deliveryDays);
      const expired = expireHeld(this.sql, now);
      if (expired > 0) {
        console.log(
          JSON.stringify({ level: "warn", area: "ingest", event: "held_expired", wabaId: this.wabaIdForOps(), eventCount: expired }),
        );
      }
      await this.pruneConversations(now);
      this.saveConfig({ [LAST_SWEEP_KEY]: String(now) });
      nextSweepAt = now + SWEEP_INTERVAL_MS;
    }
    lap("sweep");

    // One alarm serves delivery, retention, sync and media: arm the earliest of their wakes, so
    // a sync backlog or retry cannot push a due delivery back.
    const wakes: number[] = [];
    // Only reschedule against `next_attempt_at` when there is somewhere to send.
    // Held rows are due now, so an unconditional reschedule would set an alarm
    // in the past and re-enter this method forever without ever forwarding.
    if (target === "retry") {
      wakes.push(Date.now() + ROUTE_RETRY_MS);
    } else if (forwardTo) {
      const nextRows = this.sql
        .exec(`SELECT MIN(next_attempt_at) AS next FROM deliveries WHERE status='pending'`)
        .toArray();
      const nextRow = nextRows[0];
      const next = nextRow ? (nextRow.next as number | null) : null;
      // Rows left by the budget are due already, so this wakes at once; an open circuit holds it to the probe.
      if (next != null) wakes.push(Math.max(next, this.forwardCircuit().openUntil));
    } else if (this.hasPendingDeliveries()) {
      /**
       * Held, but not forgotten: a slow tick so RETENTION still runs.
       *
       * The sweep above only happens when an alarm fires, and on a target-less
       * WABA the only thing that fires an alarm is a fresh ingest. A customer
       * who received a burst of events and then went quiet before naming a
       * receiver would keep those held payloads — message bodies and contact
       * phone numbers — past the content window for as long as nobody messaged
       * them again. That is the same leak `pruneExpired` closes, arriving by a
       * different door, and it is why this branch exists at all.
       *
       * One alarm per sweep interval, and ONLY while something is actually
       * held. Re-arming with an empty queue would keep an idle Durable Object
       * waking up forever for nothing; re-arming at `next_attempt_at` would set
       * an alarm in the past and spin. `nextSweepAt` is always in the future
       * here — either the sweep just ran (now + interval) or it was skipped
       * because its due time has not arrived.
       */
      wakes.push(nextSweepAt);
    }

    await this.reportActivation();
    lap("activation");
    // Before the scheduled and broadcast steps, so a number this run verified sends in it.
    if (!(await this.reportCapabilities())) wakes.push(Date.now() + 60_000);
    if (!(await this.reportMeta368())) wakes.push(Date.now() + 60_000);
    lap("capabilities");

    // After the delivery wake is known: a slow control-plane call in sync must not hold it back.
    const syncWake = hasMode ? await this.runSyncBatch(now) : null;
    lap("sync");
    if (syncWake !== null) wakes.push(Date.now() + syncWake);
    // After the batch, and pending ones only when it ran and asked for no wake: then nothing will apply them.
    if (sweeps) this.expireSync(now, hasMode && syncWake === null);
    const scheduled = hasMode ? await this.runScheduledStep() : { claimed: 0, retryAt: null };
    lap("scheduled");
    if (scheduled.retryAt !== null) wakes.push(scheduled.retryAt);
    const broadcastWakeAt = hasMode ? await this.runBroadcastStep(scheduled.claimed) : null;
    lap("broadcast");
    if (broadcastWakeAt !== null) wakes.push(broadcastWakeAt);
    // Last, after the sweep, so the media of the messages it just pruned is purged in this same alarm.
    const media = await this.mediaStep(now, hasMode && !this.isRelay());
    lap("media");
    if (media.wakeAt !== null) wakes.push(media.wakeAt);
    const historyWake = hasMode && historyEnabled !== false ? await this.runHistoryStep(maxAttempts) : null;
    lap("history");
    if (historyWake !== null) wakes.push(historyWake);
    const syncExpiry = nextSyncExpiry(this.sql);
    // One overdue that this sweep kept waits for the next batch, or for the cron's pass.
    if (syncExpiry !== null && (syncExpiry > now || !sweeps)) wakes.push(Math.max(syncExpiry, nextSweepAt));
    // An alarm set during this run (a hold, an erasure's retry) must not be pushed back.
    const armed = await this.ctx.storage.getAlarm();
    if (armed !== null) wakes.push(armed);
    // After the last await, so what is held or scheduled during the run is not overwritten.
    if (hasHeld(this.sql) || this.hasBillingHeld()) wakes.push(nextSweepAt);
    // Failed rows too: nothing else would wake an idle WABA for the content they still hold.
    const relayExpiry = nextRelayExpiry(this.sql);
    if (relayExpiry !== null) wakes.push(Math.max(relayExpiry, Date.now()));
    // Not after a failed step: its rows stay due, and a wake in the past would spin past the retry.
    const scheduledWakeAt = scheduled.retryAt === null ? this.scheduledWakeAt() : null;
    if (scheduledWakeAt !== null) wakes.push(hasMode ? scheduledWakeAt : Math.max(scheduledWakeAt, nextSweepAt));
    if (storage === "unavailable") wakes.push(Date.now() + ROUTE_RETRY_MS);
    // Work that arrived during this run was armed for now, and the earlier wakes above would overwrite it.
    if (this.wakeArrived) wakes.push(Date.now());
    if (wakes.length > 0) await this.ctx.storage.setAlarm(Math.min(...wakes));
    else await this.ctx.storage.sync();
    lap("rearm");
    const totalMs = Date.now() - now;
    if (totalMs >= ALARM_SLOW_MS) {
      console.warn(
        JSON.stringify({
          level: "warn",
          area: "alarm",
          event: "alarm_slow",
          wabaId: this.wabaIdForOps(),
          totalMs,
          ...timings,
          wakeArrived: this.wakeArrived,
          dueMedia: media.due,
        }),
      );
    }
    if (hasWorkerError) throw workerError;
  }

  /**
   * Sends the next batch of imported history (history-forward.ts), once no live batch is due. Returns when to run again;
   * null when there is nothing to do, so no timer looks again. Never thrown, as the alarm has yet to be armed.
   */
  private async runHistoryStep(maxAttempts: number): Promise<number | null> {
    try {
      const due = historyDue(this.sql);
      if (due === null || this.isRelay() || this.targetTakesMessagesOnly()) return null;
      if (due > Date.now()) return due;
      const { historyGeneration, wipes } = this;
      const route = await getControlPlaneStub(this.env).forwardingRoute(this.wabaIdForOps());
      if (!this.forwardsFor(route)) return null;
      if (route.storage) this.adoptStorage(route.storage);
      const target = this.localTarget() ?? route.target;
      if (route.held) forgetHistoryFailures(this.sql);
      if (!route.historyEnabled || route.held || !target) return null;
      const startedAt = Date.now();
      const { openUntil } = this.forwardCircuit();
      if (openUntil > startedAt) return openUntil;
      if (this.sql.exec("SELECT 1 FROM deliveries WHERE status = 'pending' AND next_attempt_at <= ? LIMIT 1", startedAt).toArray().length > 0) {
        return startedAt;
      }
      const cutoff = route.retentionDays === null ? null : conversationCutoff(startedAt, route.retentionDays);
      const batch = () => (this.isRelay() ? [] : nextHistoryBatch(this.sql, this.wabaIdForOps(), cutoff));
      const events = batch();
      if (events.length === 0) return null;
      const payload = JSON.stringify({ events });
      const isCurrent = () => this.historyGeneration === historyGeneration && JSON.stringify({ events: batch() }) === payload;
      const outcome = await this.post(target, payload, isCurrent).catch((error: unknown) => ({
        ok: false as const,
        reason: String(error),
        httpStatus: undefined,
      }));
      if (this.wipes !== wipes || this.isRelay()) return null;
      // The batch or the settings changed under it.
      if (!outcome || (!outcome.ok && this.historyGeneration !== historyGeneration)) return Date.now();
      const now = Date.now();
      const { taken, refused, stopped } = this.ctx.storage.transactionSync(() =>
        settleHistoryBatch(this.sql, events, outcome.httpStatus ?? null, {
          now,
          maxAttempts,
          backoff: (attempts) => withJitter(backoffMs(attempts)),
        }),
      );
      const line = {
        area: "history",
        event: taken ? "batch_taken" : "batch_failed",
        wabaId: this.wabaIdForOps(),
        messages: events.length,
        httpStatus: outcome.httpStatus ?? null,
        durationMs: now - startedAt,
      };
      if (taken) console.log(JSON.stringify({ level: "info", ...line }));
      else console.warn(JSON.stringify({ level: "warn", ...line, refused, stopped, error: outcome.ok ? null : outcome.reason.slice(0, 200) }));
      const next = historyDue(this.sql);
      return next === null ? null : Math.max(next, now);
    } catch (error) {
      this.logWarn("history", "forward-failed", error);
      return Date.now() + ROUTE_RETRY_MS;
    }
  }

  /** processSyncBatch, but never thrown: the delivery re-arm in alarm() must run whatever
   * happens here. The attempt was counted before the failure, so the payload still ends. */
  private async runSyncBatch(now: number): Promise<number | null> {
    try {
      return await this.processSyncBatch(now);
    } catch (error) {
      console.warn(
        JSON.stringify({ level: "warn", area: "history", event: "sync-failed", wabaId: this.wabaIdForOps(), error: String(error).slice(0, 200) }),
      );
      return SYNC_CONTINUE_MS;
    }
  }

  /**
   * Applies the raw sync payloads (history and contacts) to the conversation store,
   * oldest first, at most SYNC_BATCH_UNITS items per call. Each payload records how
   * far it got (`cursor`), so the next wake resumes it. A wake that starts a payload
   * counts an attempt before any work, so a run the runtime aborts still counts; a
   * payload that stops making progress is parked after SYNC_MAX_ATTEMPTS.
   * Returns the delay until the next wake while work is left, or null when none is.
   */
  private async processSyncBatch(now: number): Promise<number | null> {
    const waba = this.wabaIdForOps();
    const refused = this.getConfigValue(SHARING_OFF_KEY) !== null;
    if (!refused && !this.hasPendingSyncPayloads()) return null;
    // Every await comes before the reads below: an erase or reprocess can run during it.
    if (refused && !(await this.recordHistorySharingOff(waba))) return SYNC_RETRY_MS;
    const retention = await this.conversationRetention();
    if (this.isRelay()) return null;
    // A WABA the control plane no longer knows waits for the next webhook, not a timer.
    if (retention === "missing") return null;
    if (retention === "unavailable") return SYNC_RETRY_MS;
    const { days } = retention;
    const cutoff = days === null ? null : now - days * DAY_MS;
    let budget = SYNC_BATCH_UNITS;
    for (const row of this.sql
      .exec(`SELECT id, cursor, attempts, byte_size FROM sync_payloads WHERE processed_at IS NULL ORDER BY id`)
      .toArray()) {
      if (budget <= 0) return SYNC_CONTINUE_MS;
      const id = row.id as number;
      const byteSize = Number(row.byte_size);
      if (byteSize > SYNC_MAX_BYTES) {
        this.parkSyncPayload(id, now, `payload too large: ${byteSize} bytes, the limit is ${SYNC_MAX_BYTES}`);
        continue;
      }
      const attempts = Number(row.attempts) + 1;
      if (attempts > SYNC_MAX_ATTEMPTS) {
        this.parkSyncPayload(id, now, `gave up after ${SYNC_MAX_ATTEMPTS} failed runs`);
        continue;
      }
      this.sql.exec(`UPDATE sync_payloads SET attempts = ? WHERE id = ?`, attempts, id);
      let items: SyncItem[];
      try {
        items = this.syncItemsOf(id, byteSize, waba);
      } catch (error) {
        this.parkSyncPayload(id, now, `unreadable payload: ${String(error).slice(0, 200)}`);
        continue;
      }
      const erased = this.erasedKeys(items);
      const cursor = Number(row.cursor);
      const end = Math.min(items.length, cursor + budget);
      let sharingOff = false;
      this.ctx.storage.transactionSync(() => {
        for (const item of items.slice(cursor, end)) {
          try {
            if (this.applySyncItem(id, item, erased, now, waba, cutoff)) sharingOff = true;
          } catch (error) {
            console.warn(
              JSON.stringify({ level: "warn", area: "history", event: "item-skipped", wabaId: waba, error: String(error).slice(0, 200) }),
            );
          }
        }
        // Progress clears the attempts: only a payload that stops advancing is parked.
        this.sql.exec(
          `UPDATE sync_payloads SET cursor = ?, processed_at = ?, attempts = 0 WHERE id = ?`,
          end,
          end === items.length ? now : null,
          id,
        );
        if (sharingOff) {
          this.sql.exec(`INSERT OR REPLACE INTO config (key, value) VALUES (?, '1')`, SHARING_OFF_KEY);
        }
      });
      if (end === items.length) this.syncCache = null;
      budget -= end - cursor;
      // Nothing after this point reads state an await could have changed: the next wake starts fresh.
      if (sharingOff) return (await this.recordHistorySharingOff(waba)) ? SYNC_CONTINUE_MS : SYNC_RETRY_MS;
      if (end < items.length) return SYNC_CONTINUE_MS;
    }
    return null;
  }

  private expireSync(now: number, pendingStuck: boolean): void {
    const unapplied = this.ctx.storage.transactionSync(() => expireSyncPayloads(this.sql, now, pendingStuck));
    if (unapplied.length === 0) return;
    this.syncCache = null;
    console.warn(
      JSON.stringify({ level: "warn", area: "history", event: "payloads-expired-unapplied", wabaId: this.wabaIdForOps(), count: unapplied.length, payloads: unapplied }),
    );
  }

  private hasPendingSyncPayloads(): boolean {
    return this.sql.exec(`SELECT 1 FROM sync_payloads WHERE processed_at IS NULL LIMIT 1`).toArray().length > 0;
  }

  /** Ends a payload that cannot be applied, with the reason kept on the row for the operator. */
  private parkSyncPayload(id: number, now: number, error: string): void {
    this.sql.exec(`UPDATE sync_payloads SET processed_at = ?, error = ? WHERE id = ?`, now, error, id);
    this.syncCache = null;
    console.warn(JSON.stringify({ level: "warn", area: "history", event: "payload-parked", wabaId: this.wabaIdForOps(), payload: id, error }));
  }

  /** The parsed items of a payload. The payload being worked on stays in memory between
   * wakes (up to SYNC_CACHE_MAX_BYTES), so a large history is not parsed again on every wake. */
  private syncItemsOf(id: number, byteSize: number, waba: string): SyncItem[] {
    if (this.syncCache?.id === id) return this.syncCache.items;
    const items = syncItems(JSON.parse(this.syncPayloadBody(id)), waba);
    this.syncCache = byteSize <= SYNC_CACHE_MAX_BYTES ? { id, items } : null;
    return items;
  }

  /** The workspace's retention window in days (null keeps everything). "missing" when the
   * control plane does not know the WABA, or knows it as another account's than this data; "unavailable" when it cannot say, which is logged:
   * an unknown window is never guessed. */
  private async conversationRetention(): Promise<{ days: number | null } | "missing" | "unavailable"> {
    try {
      return (await getControlPlaneStub(this.env).getConversationRetentionDaysForWaba(this.wabaIdForOps(), this.ownerAccount())) ?? "missing";
    } catch (error) {
      console.warn(
        JSON.stringify({ level: "warn", area: "retention", event: "lookup-failed", wabaId: this.wabaIdForOps(), error: String(error).slice(0, 200) }),
      );
      return "unavailable";
    }
  }

  /** Tells the control plane that Meta refused history sharing. The flag stays set until the
   * call succeeds, so a failed call is retried by the next wake. Returns true once recorded. */
  private async recordHistorySharingOff(waba: string): Promise<boolean> {
    try {
      await getControlPlaneStub(this.env).markHistorySharingOff(waba, this.ownerAccount());
    } catch (error) {
      console.warn(
        JSON.stringify({ level: "warn", area: "history", event: "sharing-off-not-recorded", wabaId: waba, error: String(error).slice(0, 200) }),
      );
      return false;
    }
    this.sql.exec(`DELETE FROM config WHERE key = ?`, SHARING_OFF_KEY);
    return true;
  }

  /** Applies one sync item. Runs inside processSyncBatch's transaction. Returns true for a history-sharing-off refusal. */
  private applySyncItem(
    payloadId: number,
    item: SyncItem,
    erased: Set<string>,
    now: number,
    waba: string,
    cutoff: number | null,
  ): boolean {
    const unit = mapSyncItem(item, waba);
    if (!unit) return false;
    if (unit.kind === "error") {
      this.sql.exec(`UPDATE sync_payloads SET error = ? WHERE id = ?`, `${SYNC_META_ERROR} ${unit.code}`, payloadId);
      console.warn(
        JSON.stringify({
          level: "warn",
          area: "history",
          event: unit.code === SMB_APP_DATA_HISTORY_SHARING_OFF_CODE ? "history-sharing-off" : "history-error",
          wabaId: waba,
          code: unit.code,
        }),
      );
      return unit.code === SMB_APP_DATA_HISTORY_SHARING_OFF_CODE;
    }
    const named = [unit.kind === "message" ? unit.message.waId : unit.waId, unit.pair?.waId, unit.pair?.userId];
    if (named.some((id) => id != null && erased.has(id))) {
      if (unit.kind === "message") this.sql.exec(`DELETE FROM history_media WHERE id = ?`, unit.message.id);
      return false;
    }
    this.learnCustomerPair(unit.pair);
    if (unit.kind === "contact") {
      const waId = this.customerKey(unit.waId);
      if (unit.action === "remove") {
        // The contact stays (its messages stay); only the name Meta gave goes.
        this.sql.exec(`UPDATE contacts SET name = NULL, updated_at = ? WHERE wa_id = ?`, now, waId);
        return false;
      }
      this.sql.exec(
        `INSERT INTO contacts (wa_id, name, source, updated_at) VALUES (?, ?, 'app_state', ?)
         ON CONFLICT(wa_id) DO UPDATE SET name = excluded.name, source = 'app_state', updated_at = excluded.updated_at`,
        waId,
        unit.name,
        now,
      );
      return false;
    }
    this.storeHistoryMessage(unit.message, now, cutoff);
    return false;
  }

  /** Stores one history message. A row already stored keeps its content, except that a
   * media placeholder takes the media reference of the message with the same id, so the
   * placeholder and the separate media webhook agree whichever arrives first, and it is
   * forwarded again even if the placeholder already was (history-forward.ts). A message
   * older than `cutoff` (the workspace window) is not stored. */
  private storeHistoryMessage(message: HistoryMessage, now: number, cutoff: number | null): void {
    if (cutoff !== null && message.at < cutoff) return;
    if (message.waId === null) {
      // A media webhook naming no customer: it completes its placeholder if one is stored,
      // and otherwise waits in history_media for the placeholder to arrive.
      if (message.content === null) return;
      const placeholder = this.sql
        .exec(`SELECT 1 FROM messages WHERE id = ? AND origin = 'history' AND type = 'media_placeholder'`, message.id)
        .toArray().length > 0;
      if (!placeholder) {
        this.sql.exec(
          `INSERT OR REPLACE INTO history_media (id, at, type, text, content) VALUES (?, ?, ?, ?, ?)`,
          message.id,
          message.at,
          message.type,
          message.text,
          message.content,
        );
        return;
      }
      this.sql.exec(
        `UPDATE messages SET type = ?, text = ?, content = ?, history_forwarded_at = NULL
         WHERE id = ? AND origin = 'history' AND type = 'media_placeholder'`,
        message.type,
        message.text,
        message.content,
        message.id,
      );
      return;
    }
    let stored = { ...message, waId: this.customerKey(message.waId) };
    if (message.type === "media_placeholder") {
      const orphan = this.sql
        .exec(`SELECT type, text, content FROM history_media WHERE id = ?`, message.id)
        .toArray()[0];
      if (orphan) {
        this.sql.exec(`DELETE FROM history_media WHERE id = ?`, message.id);
        stored = {
          ...stored,
          type: orphan.type as string,
          text: orphan.text as string | null,
          content: orphan.content as string | null,
        };
      }
    }
    this.sql.exec(
      `INSERT INTO messages
         (id, wa_id, direction, origin, type, text, content, at, status, target_id, phone_number_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET type = excluded.type, text = excluded.text, content = excluded.content, history_forwarded_at = NULL
       WHERE messages.origin = 'history' AND messages.type = 'media_placeholder' AND excluded.content IS NOT NULL`,
      stored.id,
      stored.waId,
      stored.direction,
      stored.origin,
      stored.type,
      stored.text,
      stored.content,
      stored.at,
      stored.status,
      stored.targetId,
      stored.phoneNumberId,
      now,
    );
    this.sql.exec(
      `INSERT OR IGNORE INTO contacts (wa_id, name, source, updated_at) VALUES (?, NULL, 'history', ?)`,
      stored.waId,
      now,
    );
  }

  /** The phone/BSUID pairs named by the payloads still to be applied, for an erasure. */
  private pendingSyncPairs(): ReturnType<typeof syncItemPairs> {
    return this.sql
      .exec(`SELECT id FROM sync_payloads WHERE processed_at IS NULL AND byte_size <= ?`, SYNC_MAX_BYTES)
      .toArray()
      .flatMap((row) => {
        try {
          return syncItems(JSON.parse(this.syncPayloadBody(row.id as number)), this.wabaIdForOps()).flatMap(syncItemPairs);
        } catch {
          return []; // Unreadable: the alarm parks it.
        }
      });
  }

  /** Every id of the erased customers: the listed ones, those `customer_ids` learned since, and those
   * `items` pair with them, which join the list so that later payloads skip them too. */
  private erasedKeys(items: SyncItem[]): Set<string> {
    while (true) {
      const erased = new Map(
        this.sql
          .exec(
            `WITH RECURSIVE erased(id, at) AS (
               SELECT digits, erased_at FROM erased_numbers
               UNION
               SELECT CASE c.user_id WHEN erased.id THEN c.wa_id ELSE c.user_id END, erased.at
               FROM erased JOIN customer_ids c ON c.user_id = erased.id OR c.wa_id = erased.id
             ) SELECT id, at FROM erased`,
          )
          .toArray()
          .map((row) => [row.id as string, Number(row.at)]),
      );
      if (erased.size === 0) return new Set();
      const linked = items.flatMap(syncItemPairs).filter((pair) => erased.has(pair.waId) !== erased.has(pair.userId));
      if (linked.length === 0) return new Set(erased.keys());
      for (const { waId, userId } of linked) {
        // The date of the erasure it belongs to: a restore must not take it for a later one (waba-restore.ts).
        const at = erased.get(waId) ?? erased.get(userId) ?? Date.now();
        for (const id of [waId, userId]) this.sql.exec(`INSERT OR IGNORE INTO erased_numbers (digits, erased_at) VALUES (?, ?)`, id, at);
      }
    }
  }

  /** The raw body of a sync payload, joined from its parts. */
  private syncPayloadBody(id: number): string {
    const chunks = this.sql
      .exec(`SELECT chunk FROM sync_payload_parts WHERE payload_id = ? ORDER BY ordinal`, id)
      .toArray()
      .map((row) => new Uint8Array(row.chunk as ArrayBuffer));
    const bytes = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.byteLength, 0));
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  }

  /**
   * Rebuilds the history and contact rows from the raw payloads: drops the history
   * messages and app-state names processing wrote, and clears every payload's progress,
   * so the alarm applies them all again. Live rows are untouched, and the rebuild yields
   * what the first pass did. Restarts the payloads' term, so the sweep cannot delete them before
   * they are applied again. Throws, changing nothing, once any raw payload is gone.
   * Exposed as a method only; there is no public route.
   */
  reprocessSyncPayloads(): { payloads: number } {
    let payloads = 0;
    this.ctx.storage.transactionSync(() => {
      assertSyncPayloadsComplete(this.sql);
      this.sql.exec(`DELETE FROM messages WHERE origin = 'history'`);
      this.restartHistory();
      this.sql.exec(`DELETE FROM conversation_reads WHERE wa_id NOT IN (SELECT wa_id FROM messages)`);
      this.sql.exec(`DELETE FROM history_media`);
      this.sql.exec(`DELETE FROM contacts WHERE source = 'history' AND wa_id NOT IN (SELECT wa_id FROM messages)`);
      this.sql.exec(`UPDATE contacts SET name = NULL WHERE source = 'app_state'`);
      this.sql.exec(
        `UPDATE sync_payloads SET cursor = 0, processed_at = NULL, error = NULL, attempts = 0, reprocessed_at = ?`,
        Date.now(),
      );
      payloads = Number(this.sql.exec(`SELECT COUNT(*) AS n FROM sync_payloads`).one().n);
    });
    this.wakeNow();
    return { payloads };
  }

  /** Whether a media id is settled as stored. The R2 object alone is not enough: an erased id
   * keeps its object until the next purge. */
  isMediaStored(mediaId: string): boolean {
    return this.sql.exec(`SELECT 1 FROM media WHERE media_id = ? AND state = 'stored'`, mediaId).toArray().length > 0;
  }

  /** `pending` while a message references the id and the download has not settled yet. */
  mediaState(mediaId: string): "stored" | "pending" | "missing" {
    const row = this.sql.exec(`SELECT state FROM media WHERE media_id = ?`, mediaId).toArray()[0];
    if (row) return row.state === "stored" ? "stored" : row.state === "failed" ? "pending" : "missing";
    const referenced = this.sql
      .exec(`SELECT 1 FROM messages WHERE json_extract(content, '$.media.id') = ? LIMIT 1`, mediaId)
      .toArray().length > 0;
    return referenced ? "pending" : "missing";
  }

  /** Cheap existence check — `LIMIT 1`, not a COUNT: the hold only needs to know
   * whether anything is waiting, and a target-less WABA can hold a lot of rows. */
  private hasPendingDeliveries(): boolean {
    return this.sql.exec(`SELECT 1 FROM deliveries WHERE status='pending' LIMIT 1`).toArray().length > 0;
  }

  /** Rows held for billing still age out: the slow tick keeps retention running over them. */
  private hasBillingHeld(): boolean {
    return this.sql.exec(`SELECT 1 FROM deliveries WHERE status='held' LIMIT 1`).toArray().length > 0;
  }

  /**
   * The media half of alarm(). Purges erased objects, then, if `downloads`, downloads one bounded
   * batch of media that messages reference and that is not yet settled. Nothing
   * here runs in a webhook request: ingest only schedules the alarm.
   *
   * Returns when the alarm must run again (null when nothing is waiting) and how many ids were due.
   * Never throws: a media failure must not hold up deliveries or the sweep.
   */
  private async mediaStep(now: number, downloads: boolean): Promise<{ wakeAt: number | null; due: number }> {
    const wakes: number[] = [];
    const due = downloads && this.wiping === 0 ? this.dueMediaIds(now) : [];
    if (downloads && this.wiping > 0) wakes.push(now + MEDIA_RETRY_MS);
    if (due.length > 0) {
      console.log(
        JSON.stringify({ level: "info", area: "media", event: "media_batch_start", wabaId: this.wabaIdForOps(), dueMedia: due.length }),
      );
      const token = await this.metaToken("media");
      if (token === "unavailable") {
        wakes.push(now + MEDIA_RETRY_MS);
      } else if (token !== "missing") {
        try {
          const deadline = Date.now() + MEDIA_BUDGET_MS;
          await runBoundedPool(
            due,
            MEDIA_CONCURRENCY,
            (mediaId) => this.downloadOneMedia(mediaId, token),
            () => Date.now() >= deadline || this.wiping > 0,
          );
          // Ids the budget left, or that arrived while this batch ran, are due now. A webhook arms
          // the alarm, but the setAlarm at the end of this run would overwrite that, so come back at once.
          if (this.dueMediaIds(Date.now()).length > 0) wakes.push(now);
        } catch (error) {
          if (!(error instanceof MediaTokenError)) throw error;
          wakes.push(now + MEDIA_RETRY_MS);
        }
      }
      // "missing" is not retried on a timer: the WABA is not in the control plane, so no
      // retry can succeed. The next webhook or sync arms the alarm and this step runs again.
    }
    // Last, so an object the batch above wrote for a message erased meanwhile is deleted in this alarm.
    if (!(await this.purgeErasedMedia())) wakes.push(now + MEDIA_RETRY_MS);

    const next = this.sql
      // Only future retries: a due row the token check skipped must not schedule a past alarm.
      .exec(`SELECT MIN(next_attempt_at) AS next FROM media WHERE state IN ('failed', 'erased') AND next_attempt_at > ?`, now)
      .toArray()[0]?.next;
    if (next != null) wakes.push(Number(next));
    return { wakeAt: wakes.length > 0 ? Math.min(...wakes) : null, due: due.length };
  }

  /** Media ids a message references that need a download: no row yet, or a failed
   * attempt whose backoff has passed. Stored, given-up and erased ids never come back. */
  private dueMediaIds(now: number): string[] {
    return this.sql
      .exec(
        `SELECT DISTINCT json_extract(m.content, '$.media.id') AS media_id
         FROM messages m
         WHERE json_extract(m.content, '$.media.id') IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM media d
             WHERE d.media_id = json_extract(m.content, '$.media.id')
               AND (d.state != 'failed' OR d.next_attempt_at > ?)
           )
         LIMIT ?`,
        now,
        MEDIA_BATCH,
      )
      .toArray()
      .map((row) => String(row.media_id));
  }

  /** The WABA's Meta token. `unavailable` when the lookup failed and `missing` when the control
   * plane does not know the WABA; both are logged under the caller's `area`. */
  private metaToken(area: string): Promise<string | "missing" | "unavailable"> {
    return this.readToken(area, () => getControlPlaneStub(this.env).getMetaAccessTokenForWaba(this.wabaIdForOps()));
  }

  /** As {@link metaToken}, for a broadcast or scheduled send: a code from `BULK_WAITS` while the
   * account or the WABA may not send in bulk, a hold while the number's sending is not verified. */
  private sendToken(area: string): Promise<string | "missing" | "unavailable" | BulkHold> {
    return this.readToken<string | BulkHold>(area, async () =>
      getControlPlaneStub(this.env).getBulkSendTokenForWaba(this.wabaIdForOps()),
    );
  }

  private async readToken<T>(area: string, read: () => Promise<T | null>): Promise<T | "missing" | "unavailable"> {
    try {
      const token = await read();
      if (token !== null) return token;
      this.logWarn(area, "token-waba-missing");
      return "missing";
    } catch (error) {
      this.logWarn(area, "token-lookup-failed", error);
      return "unavailable";
    }
  }

  private logMedia(event: string, error?: unknown): void {
    this.logWarn("media", event, error);
  }

  private logWarn(area: string, event: string, error?: unknown): void {
    console.warn(
      JSON.stringify({
        level: "warn",
        area,
        event,
        wabaId: this.wabaIdForOps(),
        ...(error === undefined ? {} : { error: String(error).slice(0, 200) }),
      }),
    );
  }

  /** Downloads one media id into R2 and records the outcome. Never throws: a failure
   * becomes a `failed` row with backoff, or a `gone` row once it cannot succeed. */
  private async downloadOneMedia(mediaId: string, token: string): Promise<void> {
    this.mediaInFlight++;
    try {
      await this.downloadReferenced(mediaId, token);
    } finally {
      this.mediaInFlight--;
      this.mediaEnded++;
    }
  }

  private async downloadReferenced(mediaId: string, token: string): Promise<void> {
    const now = Date.now();
    // Checked again here, with no await before the write: the due list was read before
    // the token lookup, and an overlapping run may have settled this id since.
    const prior = this.sql
      .exec(`SELECT state, attempts, last_error, next_attempt_at FROM media WHERE media_id = ?`, mediaId)
      .toArray()[0];
    if (prior && (prior.state !== "failed" || Number(prior.next_attempt_at) > now)) return;
    // An erasure or prune during the token lookup has purged the id: no row may come back for it.
    if (!this.isReferenced(mediaId)) return;
    const attempts = Number(prior?.attempts ?? 0) + 1;
    // Only an attempt the runtime cancelled ends past the limit: a finished one settles below.
    if (attempts > MEDIA_MAX_ATTEMPTS) {
      this.sql.exec(`UPDATE media SET state = 'gone', next_attempt_at = NULL, updated_at = ? WHERE media_id = ?`, now, mediaId);
      return;
    }
    // Counted and flushed before the download, as processSyncBatch does: an alarm cancelled
    // mid-download still spends the attempt and backs off, instead of picking the id again at once.
    // The last attempt holds the id only as long as a download can take, so a cancelled one ends soon.
    const holdMs = attempts === MEDIA_MAX_ATTEMPTS ? DOWNLOAD_TIMEOUT_MS : withJitter(backoffMs(attempts));
    this.writeMedia(mediaId, "failed", attempts, "download did not finish", now + holdMs, now);
    await this.ctx.storage.sync();
    // An erasure during the flush has tombstoned the id already: nothing to download.
    if (!this.isReferenced(mediaId)) return;

    let state: "stored" | "failed" | "gone" = "stored";
    let lastError: string | null = null;
    let nextAttemptAt: number | null = null;
    let size: number | null = null;
    // Names the id in flight when the runtime cancels the alarm mid-download.
    console.log(
      JSON.stringify({ level: "info", area: "media", event: "media_download_start", wabaId: this.wabaIdForOps(), mediaId, attempt: attempts }),
    );
    try {
      ({ size } = await downloadMetaMedia({
        bucket: this.env.MEDIA,
        wabaId: this.wabaIdForOps(),
        mediaId,
        token,
        graphVersion: this.env.META_GRAPH_VERSION?.trim() || "v25.0",
        fetch: this.watchedFetch(),
      }));
    } catch (error) {
      // A rejected token is the WABA's fault, not the media's: the counted attempt is taken back,
      // unless an overlapping run has moved the row on since.
      if (error instanceof MediaTokenError) {
        if (prior) {
          this.sql.exec(
            `UPDATE media SET attempts = ?, last_error = ?, next_attempt_at = ?
             WHERE media_id = ? AND state = 'failed' AND attempts = ?`,
            prior.attempts,
            prior.last_error,
            prior.next_attempt_at,
            mediaId,
            attempts,
          );
        } else {
          this.sql.exec(`DELETE FROM media WHERE media_id = ? AND state = 'failed' AND attempts = ?`, mediaId, attempts);
        }
        throw error;
      }
      if (isChecksumMismatch(error)) this.logMedia("checksum-mismatch");
      state = error instanceof MediaPermanentError || attempts >= MEDIA_MAX_ATTEMPTS ? "gone" : "failed";
      lastError = (error instanceof Error ? error.message : String(error)).slice(0, 200);
      nextAttemptAt = state === "failed" ? Date.now() + withJitter(backoffMs(attempts)) : null;
    }
    const ms = Date.now() - now;
    if (ms >= SLOW_STEP_MS) {
      console.warn(
        JSON.stringify({ level: "warn", area: "media", event: "media_download_slow", wabaId: this.wabaIdForOps(), mediaId, ms, state, size }),
      );
    }
    // The message may have been erased or pruned while the bytes were in flight. Then nothing
    // may be recorded as stored: the id is tombstoned, and the purge after this batch deletes
    // the object that was just written.
    if (!this.isReferenced(mediaId)) {
      this.markErased(mediaId, now);
      return;
    }
    if (state === "stored") {
      this.writeMedia(mediaId, state, attempts, null, null, now);
      return;
    }
    // A failure settles only its own attempt: an overlapping run may have stored or retried the id since.
    this.sql.exec(
      `UPDATE media SET state = ?, last_error = ?, next_attempt_at = ?, updated_at = ?
       WHERE media_id = ? AND state = 'failed' AND attempts = ?`,
      state,
      lastError,
      nextAttemptAt,
      Date.now(),
      mediaId,
      attempts,
    );
  }

  private writeMedia(
    mediaId: string,
    state: "stored" | "failed",
    attempts: number,
    lastError: string | null,
    nextAttemptAt: number | null,
    now: number,
  ): void {
    this.sql.exec(
      `INSERT INTO media (media_id, state, attempts, last_error, next_attempt_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(media_id) DO UPDATE SET state = excluded.state, attempts = excluded.attempts,
         last_error = excluded.last_error, next_attempt_at = excluded.next_attempt_at, updated_at = excluded.updated_at`,
      mediaId,
      state,
      attempts,
      lastError,
      nextAttemptAt,
      now,
    );
  }

  /**
   * Deletes conversation history past the workspace's window. The window lives in
   * the control plane only, so it is read once per sweep here. NULL keeps everything,
   * and a failed lookup deletes nothing: an unknown window is never guessed.
   *
   * A contact left with no message is deleted as well, so a window does not keep
   * the names of conversations it has removed. An app-state contact is the phone's
   * address book, not a conversation, so it stays with or without messages.
   */
  async pruneConversations(now: number): Promise<void> {
    const { wipes } = this;
    const retention = await this.conversationRetention();
    // After a wipe the window may be the previous owner's.
    if (this.wipes !== wipes || typeof retention === "string" || retention.days === null) return;
    this.pruneConversationsBefore(conversationCutoff(now, retention.days));
  }

  private pruneConversationsBefore(cutoff: number): void {
    this.ctx.storage.transactionSync(() => {
      const mediaIds = this.mediaIdsOf(`at < ?`, cutoff);
      applyRules(this.sql, conversationRules(cutoff));
      this.tombstoneUnreferencedMedia(mediaIds);
    });
  }

  /** Media ids referenced by the messages matching `where`. Read before the rows go. */
  private mediaIdsOf(where: string, ...params: unknown[]): string[] {
    return this.sql
      .exec(
        `SELECT DISTINCT json_extract(content, '$.media.id') AS media_id FROM messages
         WHERE (${where}) AND json_extract(content, '$.media.id') IS NOT NULL`,
        ...params,
      )
      .toArray()
      .map((row) => String(row.media_id));
  }

  /** Tombstones each media id that no remaining message references, so its R2 object
   * is deleted by `purgeErasedMedia`. Runs after the messages are deleted, inside the
   * same transaction, so an object is never left with no tombstone. */
  private tombstoneUnreferencedMedia(mediaIds: string[]): void {
    for (const mediaId of new Set(mediaIds)) {
      if (!this.isReferenced(mediaId)) this.markErased(mediaId, Date.now());
    }
  }

  private isReferenced(mediaId: string): boolean {
    return this.sql
      .exec(`SELECT 1 FROM messages WHERE json_extract(content, '$.media.id') = ? LIMIT 1`, mediaId)
      .toArray().length > 0;
  }

  private markErased(mediaId: string, now: number): void {
    this.sql.exec(
      `INSERT INTO media (media_id, state, attempts, last_error, next_attempt_at, updated_at)
       VALUES (?, 'erased', 0, NULL, NULL, ?)
       ON CONFLICT(media_id) DO UPDATE SET state = 'erased', next_attempt_at = NULL, updated_at = excluded.updated_at`,
      mediaId,
      now,
    );
  }

  /** Deletes the R2 objects of every tombstoned media id, then the tombstones. The rows go
   * first, so an object a concurrent download writes during the R2 call is tombstoned
   * afresh and caught by the next purge. Returns false when R2 refuses: the tombstones
   * are restored and the next attempt picks them up. */
  private async purgeErasedMedia(): Promise<boolean> {
    for (;;) {
      const ids = this.sql
        .exec(`SELECT media_id FROM media WHERE state = 'erased' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) LIMIT ?`, Date.now(), MEDIA_PURGE_BATCH)
        .toArray()
        .map((row) => String(row.media_id));
      if (ids.length === 0) return true;
      this.sql.exec(`DELETE FROM media WHERE media_id IN ${JSON_IDS}`, JSON.stringify(ids));
      this.mediaInFlight++;
      try {
        await deleteMediaObjects(this.env.MEDIA, this.wabaIdForOps(), ids);
      } catch (error) {
        for (const mediaId of ids) this.markErased(mediaId, Date.now());
        console.warn(
          JSON.stringify({
            level: "warn",
            area: "media",
            event: "purge-failed",
            wabaId: this.wabaIdForOps(),
            error: String(error).slice(0, 200),
          }),
        );
        return false;
      } finally {
        this.mediaInFlight--;
      }
    }
  }

  /** Applies both retention windows — content (delete/redact by kind of row) and
   * delivery-audit. Called at most once an hour from alarm(); exposed so tests
   * can drive it directly instead of racing the throttle. */
  pruneExpired(now: number, contentDays: number, deliveryDays: number): void {
    this.ctx.storage.transactionSync(() => {
      recordReceipts(this.sql, contentCutoff(now, contentDays));
      applyRules(this.sql, bufferRules(now, contentDays, deliveryDays));
    });
  }

  /**
   * Forwards one delivery to the target `alarm()` resolved for this drain. Returns
   * the reason on failure rather than a bare boolean: an invalid target and
   * "subscriber returned 502" are opposite diagnoses (config vs a destination
   * that rejects), and the delivery queue must tell an operator which one happened.
   * Null, sending nothing, when the row changed since the drain read it.
   */
  private forwardOne({ id, payload }: DeliveryRow, target: ForwardTarget): Promise<ForwardOutcome | null> {
    // An erasure or expiry during the drain took content out of the row: what is left, if anything, goes on the next wake.
    return this.post(target, payload, () => {
      const current = this.sql
        .exec(
          "SELECT payload FROM deliveries WHERE id = ? AND status = 'pending' AND (relay = 0 OR created_at >= ?)",
          id,
          Date.now() - RELAY_CONTENT_MAX_AGE_MS,
        )
        .toArray()[0];
      return current?.payload === payload;
    });
  }

  /** One signed POST of a batch. Null, sending nothing, when `isCurrent` says it changed while it was being signed. */
  private async post({ url: rawUrl, secret }: ForwardTarget, payload: string, isCurrent: () => boolean): Promise<ForwardOutcome | null> {
    let url: string;
    try {
      url = validateSubscriberUrl(rawUrl);
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
    // Firewalls such as ModSecurity's core rules refuse a request without them (403/406).
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "*/*",
      "user-agent": FORWARD_USER_AGENT,
    };
    // The stored batch stays `{ events }`, and the key is its hash: a batch queued before
    // the `wabaId` envelope keeps its key on every retry.
    const batch = JSON.parse(payload) as { events?: { type?: string }[] };
    const body = JSON.stringify({ wabaId: this.wabaIdForOps(), ...batch });
    if (secret) {
      headers["x-eccos-signature"] = await signPayload(body, secret);
    }
    headers["x-webhook-event"] = batch.events?.[0]?.type ?? "events";
    headers["x-idempotency-key"] = await sha256Hex(payload);
    if (!isCurrent()) return null;
    // "manual", never "follow": validateSubscriberUrl vetted THIS url only, and
    // following a Location would let the subscriber point the gateway anywhere.
    // Not "error" either: workerd rejects it outright ("Invalid redirect
    // value"), so every forward threw before reaching the network (eccos-ugb6).
    // With "manual" the 3xx comes back as the response and is a failed attempt.
    const res = await fetch(url, {
      method: "POST",
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(FORWARD_FETCH_TIMEOUT_MS),
    });
    const ok = res.ok;
    if (res.body) await res.body.cancel().catch(() => undefined);
    if (ok) return { ok: true, httpStatus: res.status };
    const redirected = res.status >= 300 && res.status < 400;
    return {
      ok: false,
      reason: `subscriber returned ${res.status}${redirected ? " (redirects are not followed)" : ""}`,
      httpStatus: res.status,
    };
  }

  /** `urlChanges` is the counter as it was when `target` was read. */
  private async processDelivery(row: DeliveryRow, maxAttempts: number, target: ForwardTarget, urlChanges: number): Promise<void> {
    let ok = false;
    let error: string | null = null;
    let httpStatus: number | null = null;
    let threw = false;
    const generation = this.circuitGeneration;
    const wipes = this.wipes;
    const startedAt = Date.now();
    try {
      const outcome = await this.forwardOne(row, target);
      if (!outcome) return;
      ok = outcome.ok;
      httpStatus = outcome.httpStatus ?? null;
      if (!outcome.ok) error = outcome.reason;
    } catch (e) {
      threw = true;
      error = e instanceof Error ? e.message : String(e);
    }
    // The row this answers was wiped with its owner's data; its id may name a new row now.
    if (this.wipes !== wipes) return;
    // No answer and no request (an invalid target) says nothing about the subscriber.
    const sent = threw || httpStatus !== null;
    const durationMs = sent ? Date.now() - startedAt : null;
    const attempts = row.attempts + 1;
    // The batch already started again at the new URL: only a 2xx from the old one still counts.
    const superseded = !ok && this.urlChanges !== urlChanges;
    const exhausted = !superseded && attempts >= maxAttempts;
    // One line per attempt, never the payload: per-WABA volume, success rate and latency.
    // `durationMs` is the subscriber's answer time, `lagMs` the time since the webhook was stored.
    const attempt = {
      area: "forward",
      wabaId: this.wabaIdForOps(),
      phoneNumberId: row.phone_number_id,
      deliveryId: row.id,
      attempt: attempts,
      httpStatus,
      durationMs,
      lagMs: Date.now() - row.created_at,
    };
    // `finished_at` is written on BOTH terminal transitions and on neither retry:
    // a row that is going to be tried again has not finished, and stamping it
    // would make "last delivery" mean "last attempt".
    if (ok) {
      this.sql.exec(
        `UPDATE deliveries SET status='delivered', attempts=?, last_error=NULL, finished_at=?, last_duration_ms=?,
           payload = CASE WHEN relay = 1 THEN '' ELSE payload END WHERE id=?`,
        attempts,
        Date.now(),
        durationMs,
        row.id,
      );
    } else if (exhausted) {
      this.sql.exec(
        `UPDATE deliveries SET status='failed', attempts=?, last_error=?, finished_at=?, last_duration_ms=? WHERE id=?`,
        attempts,
        error,
        Date.now(),
        durationMs,
        row.id,
      );
    } else if (!superseded) {
      this.sql.exec(
        `UPDATE deliveries SET attempts=?, last_error=?, next_attempt_at=?, last_duration_ms=?,
           retry_started_at = CASE WHEN ? = 1 OR retry_started_at IS NULL THEN ? ELSE retry_started_at END WHERE id=?`,
        attempts,
        error,
        Date.now() + withJitter(backoffMs(attempts)),
        durationMs,
        attempts,
        Date.now(),
        row.id,
      );
    }
    if (sent && generation === this.circuitGeneration) {
      this.recordCircuit(httpStatus !== null && httpStatus < 500 && httpStatus !== 429, Date.now());
    }
    if (ok) {
      if (isEventBatch(row.payload)) this.noteActivation("webhook_2xx", Date.now());
      console.log(JSON.stringify({ level: "info", event: "delivered", ...attempt }));
      return;
    }
    console.warn(
      JSON.stringify({
        level: "warn",
        event: exhausted ? "delivery-failed" : "attempt-failed",
        ...attempt,
        error: error?.slice(0, 200) ?? null,
      }),
    );
  }

  /** The forwarding circuit breaker (see `ForwardCircuit`). */
  forwardCircuit(): ForwardCircuit {
    const value = this.sql.exec("SELECT value FROM ops_state WHERE key = ?", CIRCUIT_KEY).toArray()[0]?.value;
    return value ? (JSON.parse(value as string) as ForwardCircuit) : { failures: 0, trips: 0, openUntil: 0 };
  }

  /**
   * Feeds one forward to the breaker. `answered` is any HTTP answer but 5xx or 429:
   * the subscriber is reachable, so the count resets and an open circuit closes, even
   * on a 4xx that rejects one payload. A timeout, network error, 5xx or 429 counts; the
   * CIRCUIT_THRESHOLD-th in a row, or a failed probe, opens the circuit with the next
   * pause. Failures of forwards still in flight when it opened only add to the count.
   * Synchronous SQL, like recordOpsAlert: concurrent forwards must not both trip it.
   */
  private recordCircuit(answered: boolean, now: number): void {
    if (answered) {
      this.resetCircuit("answered");
      return;
    }
    const circuit = this.forwardCircuit();
    circuit.failures += 1;
    const opens = circuit.openUntil === 0 ? circuit.failures >= CIRCUIT_THRESHOLD : circuit.openUntil <= now;
    if (opens) {
      circuit.trips += 1;
      circuit.openUntil = now + (CIRCUIT_BACKOFF_MS[Math.min(circuit.trips, CIRCUIT_BACKOFF_MS.length) - 1] as number);
    }
    this.sql.exec(
      "INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      CIRCUIT_KEY,
      JSON.stringify(circuit),
    );
    if (!opens) return;
    const { failures, openUntil } = circuit;
    console.warn(
      JSON.stringify({ level: "warn", area: "forward", event: "circuit_open", wabaId: this.wabaIdForOps(), failures, openUntil }),
    );
  }

  /** Closes the breaker: the subscriber answered, or the operator saved the target or retried. */
  private resetCircuit(reason: "answered" | "config" | "retry"): void {
    if (reason !== "answered") this.circuitGeneration++;
    if (reason === "config") this.restartHistory();
    const { failures, openUntil } = this.forwardCircuit();
    if (failures === 0 && openUntil === 0) return;
    this.sql.exec("DELETE FROM ops_state WHERE key = ?", CIRCUIT_KEY);
    if (openUntil === 0) return;
    console.log(
      JSON.stringify({ level: "info", area: "forward", event: "circuit_closed", wabaId: this.wabaIdForOps(), failures, openUntil, reason }),
    );
  }

  /**
   * Counts `added` occurrences of an alert `kind` (an inbound message dropped) and
   * decides whether they earn an alert.
   * At most one alert per kind per OPS_ALERT_INTERVAL_MS; the occurrences in
   * between are counted and reported by the next alert, so a fault that lasts
   * all day costs 24 messages, not one per event.
   *
   * Synchronous SQL with no await between the read and the write: concurrent
   * calls into this same object must not both decide to send.
   */
  recordOpsAlert(kind: "drop", now: number, added = 1): { send: boolean; count: number } {
    const read = (key: string): number =>
      Number(this.sql.exec("SELECT value FROM ops_state WHERE key = ?", key).toArray()[0]?.value ?? 0);
    const write = (key: string, value: number): void => {
      this.sql.exec(
        "INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        key,
        String(value),
      );
    };
    const count = read(`${kind}s_since_alert`) + added;
    if (now - read(`${kind}_alert_at`) < OPS_ALERT_INTERVAL_MS) {
      write(`${kind}s_since_alert`, count);
      return { send: false, count };
    }
    write(`${kind}_alert_at`, now);
    write(`${kind}s_since_alert`, 0);
    return { send: true, count };
  }

  /** Alerts the operator that inbound messages for this WABA parse to no event:
   * they lack `missing` (field names), so they are neither stored nor forwarded. */
  async alertDroppedMessages(dropped: number, missing: string, types: string): Promise<void> {
    const { send, count } = this.recordOpsAlert("drop", Date.now(), dropped);
    if (!send) return;
    await sendOpsAlert(
      this.env,
      [
        "Eccos: inbound messages are being dropped",
        `${count} ${count === 1 ? "message" : "messages"} since the last alert, neither stored nor forwarded`,
        `Latest: ${types} without ${missing}`,
        "Logs: event webhook_dropped",
      ].join("\n"),
      { wabaId: this.wabaIdForOps() },
    );
  }

  /** The `fetch` for this WABA's Graph calls: a Graph 190 answer alerts the operator once (token-health.ts). */
  private watchedFetch(): typeof fetch {
    return watchGraph(this.env, (work) => this.ctx.waitUntil(work), this.wabaIdForOps());
  }

  /** The WABA this object serves, read off its idFromName name (gateway-stub.ts). */
  private wabaIdForOps(): string {
    return this.ctx.id.name?.split(":waba:")[1] ?? "unknown";
  }
}

/** The `retry_started_at` migration: batches already retrying start their cycle at `now`, not at their arrival. */
export function addRetryCycle(sql: SqlStorage, now: number): void {
  sql.exec("ALTER TABLE deliveries ADD COLUMN retry_started_at INTEGER");
  sql.exec("UPDATE deliveries SET retry_started_at = ? WHERE status = 'pending' AND attempts > 0", now);
}

export function backoffMs(attempts: number): number {
  return Math.min(5_000 * 5 ** (attempts - 1), 3_600_000);
}

/** Runs `work` over `items`, at most `concurrency` at a time. Once `stop` answers true no
 * new item starts; resolves to the number of items left unstarted. */
export async function runBoundedPool<T>(
  items: T[],
  concurrency: number,
  work: (item: T) => Promise<void>,
  stop: () => boolean = () => false,
): Promise<number> {
  const errors: unknown[] = [];
  const queue = items.map((item) => ({ item }));
  const worker = async (): Promise<void> => {
    while (true) {
      if (stop()) return;
      const next = queue.shift();
      if (!next) return;
      try {
        await work(next.item);
      } catch (error) {
        errors.push(error);
      }
    }
  };
  const workers: Promise<void>[] = [];
  const workerCount = Math.min(Math.max(0, Math.floor(concurrency)), items.length);
  for (let i = 0; i < workerCount; i++) {
    workers.push(worker());
  }
  const workerResults = await Promise.allSettled(workers);
  const workerFailure = workerResults.find((result) => result.status === "rejected");
  if (workerFailure?.status === "rejected") throw workerFailure.reason;
  if (errors.length > 0) throw errors[0];
  return queue.length;
}

/**
 * Applies bounded ("equal") jitter of +/-10% to a backoff duration so that many
 * deliveries that fail around the same time don't all retry at the exact same
 * instant (thundering herd). `backoffMs` itself stays deterministic (it's asserted
 * with exact values in tests); only the scheduled `next_attempt_at` gets jittered.
 */
export function withJitter(ms: number, random: () => number = Math.random): number {
  const spread = ms * 0.1;
  return Math.round(ms - spread + random() * spread * 2);
}

/**
 * Normalizes a phone number for erasure matching: strips every non-digit
 * character (`+34 600-00-00-00` → `34600000000`). Returns null when fewer than
   * 5 digits remain (same minimum as the send API).
 */
export function normalizePhoneNumber(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return digits.length >= 5 ? digits : null;
}

/** The key a customer is stored under: a BSUID whole, a phone number as its digits
 * (null below 5 digits, the send API's minimum). */
function customerKeyOf(id: string): string | null {
  const trimmed = id.trim();
  return isBsuid(trimmed) ? trimmed : normalizePhoneNumber(trimmed);
}

/** What a number search looks for: a BSUID whole, or at least 3 digits ("00" read as the international prefix). */
function numberNeedleOf(id: string): string | null {
  const trimmed = id.trim();
  if (isBsuid(trimmed)) return trimmed;
  if (!/^[+\d\s().-]+$/.test(trimmed)) return null;
  // "00" before a country code (never 0) and a number is the international prefix; "00002" is a number's tail.
  const digits = trimmed.replace(/\D/g, "").replace(/^00(?=[1-9]\d{4})/, "");
  return digits.length >= 3 ? digits : null;
}

/** A customer id as stored: a BSUID whole, a number's digits with "00" read as the international prefix. */
function searchKeyOf(id: string): string | null {
  const trimmed = id.trim();
  return isBsuid(trimmed) ? trimmed : normalizePhoneNumber(trimmed.replace(/\D/g, "").replace(/^00/, ""));
}

/** The events of a stored delivery batch; none when it does not parse. */
function batchEvents(payload: string): WhatsAppCallbackEvent[] {
  try {
    const { events } = JSON.parse(payload) as { events?: unknown };
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

/** Where a normalized event names its customer. */
const CUSTOMER_FIELDS = ["from", "to", "fromUserId", "toUserId"] as const;

/** Whether an event has no customer field, so only its message id can tell whose it is. */
const namesNobody = (e: Record<string, unknown>): boolean => CUSTOMER_FIELDS.every((field) => !e[field]);

/** True when a normalized event names one of the erased customer's keys, Meta's error text included. */
function eventNamesCustomer(e: Record<string, unknown>, keys: Set<string>): boolean {
  // Only of an event that names nobody: another customer's message whose error quotes the number is still theirs.
  if (namesNobody(e) && typeof e.errorMessage === "string" && textNamesCustomer(e.errorMessage, keys)) return true;
  return CUSTOMER_FIELDS.some(
    (field) => typeof e[field] === "string" && keys.has(customerKeyOf(e[field] as string) ?? ""),
  );
}

/** Whether free text names one of the keys: a whole BSUID, or a whole phone number however it is spaced. */
function textNamesCustomer(text: string, keys: Set<string>): boolean {
  if (text.match(/[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9]+/g)?.some((id) => keys.has(id))) return true;
  return (text.match(/\+?\d(?:[\s().-]*\d)*/g) ?? [])
    // After a "+" the digits are one number. Without it, an error code may stand before the number.
    .flatMap((run) => (run.startsWith("+") ? [run] : [run, ...run.split(/\s+/)]))
    .map((number) => number.replace(/\D/g, ""))
    // Shorter ones are Meta's error codes, which every customer's failures share.
    .some((digits) => digits.length >= 8 && keys.has(digits));
}

/** True when a normalized event in a delivery batch belongs to the erased customer: directly,
 * through a collected message id (statuses) or, when it names nobody, by the number in its id. */
function erasureTargetsEvent(ev: unknown, keys: Set<string>, wamids: Set<string>): boolean {
  if (!ev || typeof ev !== "object") return false;
  const e = ev as Record<string, unknown>;
  if (eventNamesCustomer(e, keys)) return true;
  return [e.transportMessageId, e.messageId].some(
    (id) => typeof id === "string" && (wamids.has(id) || (namesNobody(e) && keys.has(numberInMessageId(id) ?? ""))),
  );
}

/**
 * What a trail entry needs out of a stored event payload: WHEN Meta says it
 * happened, and — on a `failed` status — the Graph error code and Meta's sentence.
 *
 * Parsed here rather than shipped as raw payloads over the binding: a trail is
 * a handful of scalars per message, and sending whole event JSONs so the
 * console could pluck a few fields would multiply a page's wire size for nothing.
 * A payload that will not parse falls back to `received_at`, Eccos' own clock —
 * later than Meta's by the callback's flight time, and honest about it.
 */
function readEventMoment(
  payload: string,
  receivedAt: number,
): { at: number; errorCode: string | null; errorMessage: string | null } {
  try {
    const event = JSON.parse(payload) as Record<string, unknown>;
    return {
      at: typeof event.at === "number" && Number.isFinite(event.at) ? event.at : receivedAt,
      errorCode: typeof event.errorCode === "string" ? event.errorCode : null,
      errorMessage: typeof event.errorMessage === "string" ? event.errorMessage.trim() || null : null,
    };
  } catch {
    return { at: receivedAt, errorCode: null, errorMessage: null };
  }
}

/** The `(at, rowid)` of the last row a page keeps: the oldest one, in the newest-first query. */
function lastPosition(rows: Record<string, unknown>[], limit: number): Position {
  const row = rows[limit - 1];
  return { at: Number(row?.at), seq: Number(row?.seq) };
}

/** The messages that count as unread once past a conversation's read point; `m` is `messages`. */
const UNREAD_INBOUND = "m.direction = 'in' AND m.origin = 'live' AND m.type NOT IN ('system', 'reaction', 'edit', 'revoke')";

/** The `q` filter of the conversation list: a contact name or a customer id. A phone-like
 * query matches the id by its digits; any other text matches the id as typed (a BSUID). */
function conversationSearch(q: string | undefined): { sql: string; params: string[] } {
  const text = q?.trim() ?? "";
  if (!text) return { sql: "", params: [] };
  const like = (needle: string) => `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
  const waNeedle = /^[+\d\s()-]+$/.test(text) ? text.replace(/\D/g, "") : text;
  const terms = ["c.name LIKE ? ESCAPE '\\'"];
  const params = [like(text)];
  if (waNeedle) {
    terms.push("t.wa_id LIKE ? ESCAPE '\\'");
    params.push(like(waNeedle));
  }
  return { sql: ` AND (${terms.join(" OR ")})`, params };
}

function clampPage(limit?: number): number {
  const v = Math.floor(Number(limit));
  if (!Number.isFinite(v) || v <= 0) return 50;
  return Math.min(v, OPERATOR_MAX_PAGE);
}

