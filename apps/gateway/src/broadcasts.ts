/**
 * Broadcasts: one approved template sent to many recipients, paced by the
 * gateway. The rows live in the WABA's Durable Object; the alarm drains them
 * at the account's send rate (see EccosGateway.broadcastStep).
 *
 * A recipient is attempted at most once unless Meta says it was NOT sent
 * (throttling). An unknown outcome (no answer, 5xx) is never retried, so a
 * broadcast can never message anyone twice.
 */

import { isBsuid } from "@eccos/core/bsuid";
import type { MetaErrorCodes } from "@eccos/core/send";
import { MAX_RECIPIENT_COMPONENTS_BYTES } from "@eccos/gateway-contract/broadcast-create";
import { BROADCAST_RECIPIENT_STATUSES } from "@eccos/gateway-contract/closed-lists";
import type {
  BroadcastRecipientRow,
  BroadcastRecipientStatus,
  BroadcastStatus,
  BroadcastSummary,
} from "@eccos/gateway-contract";
import { ENDED_BROADCASTS } from "./retention";

export type { BroadcastRecipientRow, BroadcastStatus, BroadcastSummary };

export const MAX_BROADCAST_RECIPIENTS = 10_000;
/** Sending rows older than this belong to a run that died mid-send: their outcome is unknown. */
export const STALE_SENDING_MS = 60_000;
/** The longest a broadcast may run, waits included: what the terms promise for a pending send. */
export const MAX_BROADCAST_DAYS = 97;
/** Throttled attempts before a recipient is given up as failed. */
export const MAX_THROTTLED_ATTEMPTS = 8;
/** Broadcasts running at once on one WABA. */
export const MAX_RUNNING_BROADCASTS = 5;
/** Request body ceiling for POST /broadcasts. */
export const MAX_BROADCAST_BODY_BYTES = 8 * 1024 * 1024;
/** A broadcast whose first sends all fail stops: the cause is almost never the recipients. */
export const FAILURE_BREAKER = 20;
/** Share of the account's rate a broadcast uses, so single sends (OTPs, replies) keep the rest. */
const BROADCAST_SHARE = 0.8;

export type RecipientStatus = BroadcastRecipientStatus;
export const RECIPIENT_STATUSES: ReadonlySet<string> = new Set(BROADCAST_RECIPIENT_STATUSES);

export interface BroadcastRequest {
  templateName: string;
  language: string;
  /** The team's name for it, never sent to Meta. */
  label?: string;
  /** Used for every recipient without its own `components`. */
  defaultComponents?: unknown[];
  recipients: { to: string; components?: unknown[] }[];
}

export type ParsedBroadcast =
  | { ok: true; request: BroadcastRequest; duplicates: number }
  | { ok: false; error: string; invalid?: { index: number; error: string }[] };

const TEMPLATE_NAME = /^[a-z0-9_]{1,512}$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
export const MAX_LABEL_LENGTH = 80;

export function isRecipient(to: string): boolean {
  if (isBsuid(to)) return true;
  const digits = to.replace(/\D/g, "").length;
  return /^\+?[0-9][0-9 ().-]*$/.test(to) && digits >= 5 && digits <= 15;
}

/** The same customer written two ways ("+34 600…" and "34600…") is one recipient. */
export function recipientKey(to: string): string {
  return isBsuid(to) ? to : to.replace(/\D/g, "");
}

/** Validates the `template` object shared by broadcasts and scheduled sends. */
export function parseTemplate(
  raw: unknown,
): { ok: true; name: string; language: string; components?: unknown[] } | { ok: false; error: string } {
  const template = raw as { name?: unknown; language?: unknown; components?: unknown } | undefined;
  if (!template || typeof template !== "object") return { ok: false, error: "template is required" };
  if (typeof template.name !== "string" || !TEMPLATE_NAME.test(template.name)) {
    return { ok: false, error: "template.name must be a template name" };
  }
  const language =
    typeof template.language === "string"
      ? template.language
      : (template.language as { code?: unknown } | undefined)?.code;
  if (typeof language !== "string" || !LANGUAGE.test(language)) {
    return { ok: false, error: "template.language.code must be a language code such as es or en_US" };
  }
  if (template.components !== undefined && !Array.isArray(template.components)) {
    return { ok: false, error: "template.components must be an array" };
  }
  const components = template.components as unknown[] | undefined;
  if (components && JSON.stringify(components).length > MAX_RECIPIENT_COMPONENTS_BYTES) {
    return { ok: false, error: "template.components are too large" };
  }
  return { ok: true, name: template.name, language, ...(components ? { components } : {}) };
}

/**
 * Validates a `POST /broadcasts` body. Every recipient must be valid or the
 * whole request is refused (with up to 100 indexes), so a typo never turns into
 * a half-sent campaign. Repeated recipients are dropped, keeping the first.
 */
export function parseBroadcastRequest(body: unknown): ParsedBroadcast {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid body" };
  const record = body as Record<string, unknown>;
  const template = parseTemplate(record.template);
  if (!template.ok) return template;
  const { name: templateName, language, components: defaults } = template;
  const label = typeof record.label === "string" ? record.label.trim() : record.label;
  if (label !== undefined && (typeof label !== "string" || label.length === 0 || label.length > MAX_LABEL_LENGTH)) {
    return { ok: false, error: `label must be 1-${MAX_LABEL_LENGTH} characters` };
  }
  if (!Array.isArray(record.recipients) || record.recipients.length === 0) {
    return { ok: false, error: "recipients must be a non-empty array" };
  }
  if (record.recipients.length > MAX_BROADCAST_RECIPIENTS) {
    return { ok: false, error: `a broadcast can have at most ${MAX_BROADCAST_RECIPIENTS} recipients` };
  }

  const invalid: { index: number; error: string }[] = [];
  const seen = new Set<string>();
  const recipients: BroadcastRequest["recipients"] = [];
  let duplicates = 0;
  record.recipients.forEach((entry, index) => {
    const item = entry as { to?: unknown; components?: unknown } | null;
    if (!item || typeof item !== "object" || typeof item.to !== "string" || !isRecipient(item.to.trim())) {
      invalid.push({ index, error: "to must be a phone number (5-15 digits) or a BSUID" });
      return;
    }
    if (item.components !== undefined && !Array.isArray(item.components)) {
      invalid.push({ index, error: "components must be an array" });
      return;
    }
    if (item.components !== undefined && JSON.stringify(item.components).length > MAX_RECIPIENT_COMPONENTS_BYTES) {
      invalid.push({ index, error: "components are too large" });
      return;
    }
    const to = item.to.trim();
    const key = recipientKey(to);
    if (seen.has(key)) {
      duplicates++;
      return;
    }
    seen.add(key);
    recipients.push({ to, ...(item.components ? { components: item.components as unknown[] } : {}) });
  });
  if (invalid.length > 0) {
    return { ok: false, error: "some recipients are invalid", invalid: invalid.slice(0, 100) };
  }
  return {
    ok: true,
    request: {
      templateName,
      language,
      ...(label ? { label } : {}),
      ...(defaults ? { defaultComponents: defaults } : {}),
      recipients,
    },
    duplicates,
  };
}

/** The Meta message body for one recipient. */
export function recipientMessage(
  templateName: string,
  language: string,
  to: string,
  components: unknown[] | null,
): Record<string, unknown> {
  return {
    to,
    type: "template",
    template: { name: templateName, language: { code: language }, ...(components ? { components } : {}) },
  };
}

export type SendVerdict =
  /** Meta said it was not sent and to slow down: queue it again. */
  | "throttled"
  /** Meta may have sent it: never retried. */
  | "unknown"
  /** Nothing in this broadcast can succeed (token, account, template): stop it. */
  | "halt"
  /** Meta's temporary block (368): not sent; it waits, with the rest, until the bulk pause lifts. */
  | "blocked"
  /** This recipient failed; the rest carry on. */
  | "failed";

const THROTTLE_CODES = new Set([4, 80007, 130429, 131056]);
/** Token, permission, account, number, payment and template errors: the same for every recipient. */
const HALT_CODES = new Set([10, 190, 200, 131031, 131042, 131045, 131048, 132001, 132007, 132015, 132016, 133010]);
/** Parameter errors: one recipient's values when it brought its own, the template defaults' otherwise. */
const PARAMETER_CODES = new Set([132000, 132005, 132012]);

export function classifySendFailure(
  status: number,
  unknown: boolean,
  codes: MetaErrorCodes,
  ownValues = false,
): SendVerdict {
  // First: an answer that may mean "sent" is never retried, whatever code it carries.
  if (unknown) return "unknown";
  if (status === 429 || (codes.errorCode !== null && THROTTLE_CODES.has(codes.errorCode))) return "throttled";
  if (codes.errorCode === null) return "failed";
  if (codes.errorCode === 368) return "blocked";
  if (HALT_CODES.has(codes.errorCode)) return "halt";
  if (PARAMETER_CODES.has(codes.errorCode)) return ownValues ? "failed" : "halt";
  return "failed";
}

/** Seconds to wait after the nth throttled attempt: 5, 10, 20… up to 5 minutes. */
export function throttleDelayMs(attempts: number): number {
  return Math.min(5_000 * 2 ** Math.max(0, attempts - 1), 300_000);
}

/**
 * How a broadcast paces: `perTick` sends every `tickMs`, using 80% of the
 * per-minute rate. 600/min → 8 a second; 60/min → one every 1.25 s.
 */
export function pacing(ratePerMinute: number): { perTick: number; tickMs: number } {
  const budget = Math.max(1, ratePerMinute * BROADCAST_SHARE);
  if (budget >= 60) return { perTick: Math.floor(budget / 60), tickMs: 1_000 };
  return { perTick: 1, tickMs: Math.ceil(60_000 / budget) };
}

export const BROADCAST_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS broadcasts (
    id              TEXT PRIMARY KEY,
    account_id      TEXT NOT NULL,
    phone_number_id TEXT NOT NULL,
    template_name   TEXT NOT NULL,
    language        TEXT NOT NULL,
    label           TEXT,
    status          TEXT NOT NULL,
    total           INTEGER NOT NULL,
    duplicates      INTEGER NOT NULL,
    rate_per_minute INTEGER NOT NULL,
    default_components TEXT,
    idempotency_key TEXT,
    body_hash       TEXT NOT NULL,
    halt_reason     TEXT,
    next_send_at    INTEGER NOT NULL,
    created_at      INTEGER NOT NULL,
    finished_at     INTEGER
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_broadcasts_key
    ON broadcasts (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL;`,
  `CREATE TABLE IF NOT EXISTS broadcast_recipients (
    broadcast_id TEXT NOT NULL,
    seq          INTEGER NOT NULL,
    recipient    TEXT NOT NULL,
    components   TEXT,
    status       TEXT NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    message_id   TEXT,
    error        TEXT,
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (broadcast_id, seq)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_status
    ON broadcast_recipients (broadcast_id, status, seq);`,
  // Every alarm asks for these, so their cost must not grow with the broadcasts a WABA has sent.
  `CREATE INDEX IF NOT EXISTS idx_broadcasts_running ON broadcasts (next_send_at) WHERE status = 'running';`,
  `CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_sending ON broadcast_recipients (updated_at) WHERE status = 'sending';`,
];

/** What Meta reports about a sent message, each counted in `BroadcastSummary.delivery`. */
const RECEIPTS = ["delivered", "read", "failed"] as const;
/** `broadcast_recipients` columns added after the table shipped: 1 once the receipt's event was pruned, else NULL. */
export const RECEIPT_COLUMNS = RECEIPTS.map((type) => `receipt_${type}`);

/** The event of one receipt of recipient `r`, by `uq_inbound_status`. */
const receiptEvent = (type: string) =>
  `SELECT 1 FROM inbound_events e WHERE e.transport_message_id = r.message_id AND e.type = '${type}'`;

const EMPTY_COUNTS: Record<RecipientStatus, number> = {
  queued: 0,
  sending: 0,
  sent: 0,
  failed: 0,
  unknown: 0,
  cancelled: 0,
};

export function readBroadcast(sql: SqlStorage, id: string): BroadcastSummary | null {
  const row = sql.exec(`SELECT * FROM broadcasts WHERE id = ?`, id).toArray()[0];
  if (!row) return null;
  const counts = { ...EMPTY_COUNTS };
  for (const entry of sql
    .exec(`SELECT status, COUNT(*) AS n FROM broadcast_recipients WHERE broadcast_id = ? GROUP BY status`, id)
    .toArray()) {
    counts[entry.status as RecipientStatus] = Number(entry.n);
  }
  // Recorded or still an event, never both: Meta may repeat a receipt whose event was pruned.
  const receipts = sql
    .exec(
      `SELECT ${RECEIPTS.map((type) => `SUM(r.receipt_${type} IS NOT NULL OR EXISTS (${receiptEvent(type)})) AS ${type}`).join(", ")}
       FROM broadcast_recipients r WHERE r.broadcast_id = ? AND r.message_id IS NOT NULL`,
      id,
    )
    .one();
  const delivery = {
    delivered: Number(receipts.delivered),
    read: Number(receipts.read),
    failed: Number(receipts.failed),
  };
  return {
    id: String(row.id),
    status: row.status as BroadcastStatus,
    phoneNumberId: String(row.phone_number_id),
    template: { name: String(row.template_name), language: String(row.language) },
    label: row.label == null ? null : String(row.label),
    total: Number(row.total),
    duplicatesSkipped: Number(row.duplicates),
    ratePerMinute: Number(row.rate_per_minute),
    counts,
    delivery,
    haltReason: row.halt_reason === null ? null : String(row.halt_reason),
    createdAt: Number(row.created_at),
    finishedAt: row.finished_at === null ? null : Number(row.finished_at),
  };
}

export function readRecipients(
  sql: SqlStorage,
  id: string,
  opts: { status?: RecipientStatus; after?: number; limit: number },
): BroadcastRecipientRow[] {
  const params: (string | number)[] = [id, opts.after ?? -1];
  let filter = "";
  if (opts.status) {
    filter = "AND status = ?";
    params.push(opts.status);
  }
  params.push(opts.limit);
  return sql
    .exec(
      `SELECT seq, recipient, status, message_id, error, attempts FROM broadcast_recipients
       WHERE broadcast_id = ? AND seq > ? ${filter} ORDER BY seq LIMIT ?`,
      ...params,
    )
    .toArray()
    .map((row) => ({
      seq: Number(row.seq),
      to: String(row.recipient),
      status: row.status as RecipientStatus,
      messageId: row.message_id === null ? null : String(row.message_id),
      error: row.error === null ? null : String(row.error),
      attempts: Number(row.attempts),
    }));
}

/**
 * Rows left `sending` by a run that died mid-send: Meta may have them, so they end as unknown.
 * Whatever the broadcast's status: a stop cancels only what was queued.
 */
export function sweepStaleRecipients(sql: SqlStorage, now: number): void {
  sql.exec(
    `UPDATE broadcast_recipients SET status = 'unknown', components = NULL, updated_at = ?
     WHERE status = 'sending' AND updated_at <= ?`,
    now,
    now - STALE_SENDING_MS,
  );
}

/**
 * Keeps on each recipient the receipts whose events the sweep is about to delete (received before `cutoff`), so a
 * broadcast that outlives them keeps its delivery figures. Runs in the sweep's transaction, before it deletes.
 */
export function recordReceipts(sql: SqlStorage, cutoff: number): void {
  if (sql.exec(`SELECT 1 FROM inbound_events WHERE received_at < ? LIMIT 1`, cutoff).toArray().length === 0) return;
  // A broadcast's events are newer than it, so only a kept one older than the window can lose any.
  // `+type` keeps SQLite on the date index: a plain one would read every receipt of the window.
  sql.exec(
    `UPDATE broadcast_recipients AS r
     SET ${RECEIPTS.map((type) => `receipt_${type} = COALESCE(r.receipt_${type}, (${receiptEvent(type)}))`).join(", ")}
     WHERE r.broadcast_id IN (SELECT id FROM broadcasts WHERE created_at < ? AND NOT (${ENDED_BROADCASTS}))
       AND r.message_id IN (SELECT transport_message_id FROM inbound_events
         WHERE received_at < ? AND +type IN (${RECEIPTS.map((type) => `'${type}'`).join(", ")}))`,
    cutoff,
    cutoff,
    cutoff,
  );
}

/** When the step next has work: the earliest running broadcast's tick or the earliest stale `sending` row. */
export function nextBroadcastWake(sql: SqlStorage): number | null {
  const row = sql
    .exec(
      `SELECT (SELECT MIN(next_send_at) FROM broadcasts WHERE status = 'running') AS due,
              (SELECT MIN(updated_at) FROM broadcast_recipients WHERE status = 'sending') AS sending`,
    )
    .toArray()[0];
  const wakes = [
    row?.due == null ? null : Number(row.due),
    row?.sending == null ? null : Number(row.sending) + STALE_SENDING_MS,
  ].filter((wake): wake is number => wake !== null);
  return wakes.length > 0 ? Math.min(...wakes) : null;
}

/** A stored error back as Meta's object, or the text when it is not JSON. */
export function parseStoredError(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
