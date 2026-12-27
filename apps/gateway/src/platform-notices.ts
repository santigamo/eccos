import type { WabaDisconnectReason } from "@eccos/gateway-contract";
import { REDACTED_PAYLOAD } from "./retention";

// Platform notices tell the account's webhook that a WABA connected or disconnected, that the
// operator suspended it or lifted that, or that Meta changed one of its templates' status. They are not `WhatsAppCallbackEvent`s: the control plane
// queues one in the transaction that changes the WABA (or as Meta's webhook arrives), hands it to
// the WABA's Durable Object, and the cron retries what did not get there. The object queues it as
// a batch of its own in `deliveries`. An account gets them when it is a platform
// (`accounts.platform_enabled_at`) or asked for them (`accounts.notices_enabled_at`), except at a
// WABA's own target that takes messages only (`EccosGateway.acceptNotice`).

/** A notice not handed over within this long is dropped, well inside the deliveries' retention. */
export const NOTICE_RETENTION_MS = 7 * 24 * 3600_000;
const NOTICE_MAX_BACKOFF_MS = 6 * 3600_000;

export type PlatformNotice =
  | {
      type: "waba_connected";
      at: number;
      reference: string | null;
      sessionId?: string;
      /** The reference the connect session asked for, when the WABA already had another. */
      referenceConflict?: string;
      phones: { phoneNumberId: string; displayPhoneNumber: string }[];
    }
  | { type: "waba_disconnected"; at: number; reason: WabaDisconnectReason }
  /** The operator's suspension of the WABA (`waba-suspension.ts`). Its reason is never told. */
  | { type: "waba_suspended" | "waba_unsuspended"; at: number }
  | {
      type: "template_status";
      at: number;
      templateId: string;
      name: string;
      language: string;
      /** Meta's event, verbatim: `APPROVED`, `REJECTED`, `PAUSED`, `DISABLED`, `FLAGGED`... */
      status: string;
      reason?: string;
    };

export const WABA_NOTICE_HANDOFFS_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_notice_handoffs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  waba_id    TEXT NOT NULL,
  notice     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0
);`;

const NOTICE_TYPES: Record<PlatformNotice["type"], true> = {
  waba_connected: true,
  waba_disconnected: true,
  waba_suspended: true,
  waba_unsuspended: true,
  template_status: true,
};

/**
 * On a WABA's object: leaves no notice in `deliveries` that could still go out, never touching a batch
 * of events. The ones waiting or held for billing go; a finished one stays in the log without its
 * payload, which is what every retry refuses.
 */
export function discardNotices(sql: SqlStorage): void {
  const isNotice = `phone_number_id IS NULL
    AND CASE WHEN json_valid(payload) THEN json_extract(payload, '$.events[0].type') END IN (SELECT value FROM json_each(?))`;
  const types = JSON.stringify(Object.keys(NOTICE_TYPES));
  sql.exec(`DELETE FROM deliveries WHERE status IN ('pending', 'held') AND ${isNotice}`, types);
  sql.exec(`UPDATE deliveries SET payload = ? WHERE status IN ('delivered', 'failed') AND ${isNotice}`, REDACTED_PAYLOAD, types);
}

/** Queues the notice when the account is a platform or has notices on; true when it did. */
export function queueNotice(sql: SqlStorage, accountId: string, wabaId: string, notice: PlatformNotice): boolean {
  // RETURNING, not rowsWritten: an INSERT ... SELECT that inserts nothing still reports a row written.
  return (
    sql
      .exec(
        `INSERT INTO waba_notice_handoffs (account_id, waba_id, notice, created_at)
         SELECT ?, ?, ?, ? FROM accounts WHERE account_id = ? AND (platform_enabled_at IS NOT NULL OR notices_enabled_at IS NOT NULL)
         RETURNING account_id`,
        accountId,
        wabaId,
        JSON.stringify(notice),
        Date.now(),
        accountId,
      )
      .toArray().length > 0
  );
}

/**
 * Queues `waba_connected` for the WABA as it is stored now. `viaSession` carries the connect
 * session that registered it, and the reference that session asked for when it lost to another.
 */
export function queueConnected(sql: SqlStorage, wabaId: string, at: number, viaSession: boolean): boolean {
  const row = sql
    .exec("SELECT account_id, reference, session_id, session_reference FROM wabas WHERE waba_id = ?", wabaId)
    .toArray()[0];
  if (!row) return false;
  const reference = (row.reference as string | null) ?? null;
  const sessionId = viaSession ? ((row.session_id as string | null) ?? null) : null;
  const asked = sessionId ? ((row.session_reference as string | null) ?? null) : null;
  const phones = sql
    .exec("SELECT phone_number_id, display_phone_number FROM phones WHERE waba_id = ? ORDER BY phone_number_id", wabaId)
    .toArray()
    .map((p) => ({ phoneNumberId: p.phone_number_id as string, displayPhoneNumber: (p.display_phone_number as string) ?? "" }));
  return queueNotice(sql, row.account_id as string, wabaId, {
    type: "waba_connected",
    at,
    reference,
    ...(sessionId ? { sessionId } : {}),
    ...(asked && asked !== reference ? { referenceConflict: asked } : {}),
    phones,
  });
}

/** Removing the WABA drops the notices it had not handed over yet. */
export function cancelNotices(sql: SqlStorage, wabaId: string): void {
  sql.exec("DELETE FROM waba_notice_handoffs WHERE waba_id = ?", wabaId);
}

export interface NoticeHandoff {
  id: number;
  accountId: string;
  wabaId: string;
  notice: PlatformNotice;
  attempts: number;
}

/**
 * Handoffs due now, oldest first, of `wabaId` or of every WABA. A WABA's notice waits while an
 * older one of the same WABA is backing off, so the platform never reads them out of order.
 */
export function dueNotices(sql: SqlStorage, wabaId: string | null, now: number, limit: number): NoticeHandoff[] {
  return sql
    .exec(
      `SELECT id, account_id, waba_id, notice, attempts FROM waba_notice_handoffs h
       WHERE (? IS NULL OR waba_id = ?) AND next_attempt_at <= ?
         AND NOT EXISTS (SELECT 1 FROM waba_notice_handoffs e WHERE e.waba_id = h.waba_id AND e.id < h.id AND e.next_attempt_at > ?)
       ORDER BY id LIMIT ?`,
      wabaId,
      wabaId,
      now,
      now,
      limit,
    )
    .toArray()
    .map((row) => ({
      id: Number(row.id),
      accountId: row.account_id as string,
      wabaId: row.waba_id as string,
      notice: JSON.parse(row.notice as string) as PlatformNotice,
      attempts: Number(row.attempts),
    }));
}

export function noticeHandedOver(sql: SqlStorage, id: number): void {
  sql.exec("DELETE FROM waba_notice_handoffs WHERE id = ?", id);
}

/** Backs off 5 minutes, doubling, up to 6 hours. */
export function noticeFailed(sql: SqlStorage, handoff: NoticeHandoff, now: number): void {
  sql.exec(
    "UPDATE waba_notice_handoffs SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ?",
    now + Math.min(5 * 60_000 * 2 ** handoff.attempts, NOTICE_MAX_BACKOFF_MS),
    handoff.id,
  );
}

/** Drops the handoffs older than the retention, and says which. */
export function expireNotices(sql: SqlStorage, now: number): { accountId: string; wabaId: string; type: string }[] {
  return sql
    .exec("DELETE FROM waba_notice_handoffs WHERE created_at <= ? RETURNING account_id, waba_id, notice", now - NOTICE_RETENTION_MS)
    .toArray()
    .map((row) => ({
      accountId: row.account_id as string,
      wabaId: row.waba_id as string,
      type: (JSON.parse(row.notice as string) as PlatformNotice).type,
    }));
}
