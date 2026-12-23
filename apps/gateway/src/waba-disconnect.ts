import type { WabaDisconnectReason, WabaDisconnection } from "@eccos/gateway-contract";
import { hasPendingPhoneDisconnect } from "./phone-status";

// When Meta stops letting Eccos use an active WABA, the control plane marks it
// `disconnected`: from Meta's `account_update` webhook at once, from the daily
// Graph read once it failed twice in a row with a definitive error, or once every
// registered phone read as dropped twice in a row (`coexistence_lapsed`, phone-status.ts).

const CHECK_EVERY_MS = 24 * 3600_000;
const RECHECK_AFTER_FAILURE_MS = 3600_000;
/** Claimed rows are not handed out again for this long, so overlapping crons cannot double-count. */
const CHECK_LEASE_MS = 10 * 60_000;
const FAILURES_TO_DISCONNECT = 2;
/** How long after `coexistence_lapsed` the cron keeps re-checking for a return to CONNECTED/CLOUD_API. */
export const COEXISTENCE_RECHECK_WINDOW_MS = 7 * 24 * 3600_000;
/** The rows the daily read covers: active, or lapsed and still waiting for the number to come back. */
const CHECKED = "(status = 'active' OR (status = 'disconnected' AND disconnect_reason = 'coexistence_lapsed'))";

export const DISCONNECT_COLUMNS = {
  disconnected_at: "INTEGER",
  disconnect_reason: "TEXT",
  meta_check_next_at: "INTEGER NOT NULL DEFAULT 0",
  meta_check_failures: "INTEGER NOT NULL DEFAULT 0",
  /** Meta's time of the last ban lifted, so an older DISABLE delivered late changes nothing. */
  reinstated_at: "INTEGER",
} as const;

/**
 * Drops a reconnect still waiting in `wabas.reprovision` (control-plane.ts): a WABA that leaves
 * `active` must not carry it into a retry or a reinstatement. Its fingerprint goes with it.
 */
export const DROP_REPROVISION = `reprovision = NULL, provisioning_next_attempt_at = 0, provisioning_lease_until = NULL,
  provisioning_fingerprint = CASE WHEN reprovision IS NULL THEN provisioning_fingerprint ELSE NULL END`;

/** One row: when the daily check last alerted the operator about a mass failure. */
export const META_CHECK_STATE_SCHEMA = `CREATE TABLE IF NOT EXISTS meta_check_state (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  alerted_at INTEGER NOT NULL
);`;

/** A day plus up to six hours, so WABAs connected together are not all read at the same moment. */
function nextDailyCheck(now: number): number {
  return now + CHECK_EVERY_MS + Math.floor(Math.random() * 6 * 3600_000);
}

/** What a definitive Graph refusal, or a 2xx, says about the WABA. */
export type MetaCheckVerdict = "ok" | "transient" | Extract<WabaDisconnectReason, "not_found" | "token_invalid" | "no_permission">;

export function disconnectionOf(row: Record<string, unknown>): WabaDisconnection | null {
  if (row.status !== "disconnected") return null;
  return { reason: row.disconnect_reason as WabaDisconnectReason, at: Number(row.disconnected_at ?? 0) };
}

/**
 * Marks an active WABA disconnected, or gives a lapsed one the cause Meta names. An event older than the WABA's last provisioning,
 * or than a ban Meta lifted since, changes nothing. Returns the owning account.
 */
export function markDisconnected(
  sql: SqlStorage,
  wabaId: string,
  reason: WabaDisconnectReason,
  at: number | null,
  now = Date.now(),
): string | null {
  const row = sql
    .exec(
      `UPDATE wabas SET status = 'disconnected', disconnected_at = ?, disconnect_reason = ?, ${DROP_REPROVISION}
       WHERE waba_id = ? AND ${reason === "coexistence_lapsed" ? "status = 'active'" : CHECKED}
         AND (? IS NULL OR ((provisioned_at IS NULL OR provisioned_at <= ?) AND (reinstated_at IS NULL OR reinstated_at < ?)))
       RETURNING account_id`,
      at ?? now,
      reason,
      wabaId,
      at,
      at,
      at,
    )
    .toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

/**
 * Meta lifted a ban: a WABA disconnected for a ban no later than the lift is active again
 * unless `revive` is false (the plan refuses its numbers), and the lift's time is kept so a
 * stale DISABLE cannot undo it.
 */
export function reinstateDisabled(
  sql: SqlStorage,
  wabaId: string,
  at: number | null,
  revive = true,
  now = Date.now(),
): string | null {
  const when = at ?? now;
  sql.exec(
    "UPDATE wabas SET reinstated_at = ? WHERE waba_id = ? AND (reinstated_at IS NULL OR reinstated_at < ?)",
    when,
    wabaId,
    when,
  );
  if (!revive) return null;
  const row = sql
    .exec(
      `UPDATE wabas SET status = 'active', disconnected_at = NULL, disconnect_reason = NULL, meta_check_failures = 0,
         ${DROP_REPROVISION}
       WHERE waba_id = ? AND status = 'disconnected' AND disconnect_reason = 'account_disabled' AND disconnected_at <= ?
       RETURNING account_id`,
      wabaId,
      when,
    )
    .toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

/**
 * Meta reports a connected number again on a WABA disconnected for `coexistence_lapsed`:
 * reactivates it unless `revive` is false (the plan refuses its numbers).
 */
export function reinstateCoexistenceLapsed(
  sql: SqlStorage,
  wabaId: string,
  now = Date.now(),
  revive = true,
): string | null {
  if (!revive) return null;
  const row = sql
    .exec(
      `UPDATE wabas SET status = 'active', disconnected_at = NULL, disconnect_reason = NULL,
         meta_check_failures = 0, meta_check_next_at = ?, ${DROP_REPROVISION}
       WHERE waba_id = ? AND status = 'disconnected' AND disconnect_reason = 'coexistence_lapsed'
       RETURNING account_id`,
      nextDailyCheck(now),
      wabaId,
    )
    .toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

/** True when the last mass-failure alert is more than a day old, and records this one. */
export function claimMassAlert(sql: SqlStorage, now = Date.now()): boolean {
  return (
    sql
      .exec(
        `INSERT INTO meta_check_state (id, alerted_at) VALUES (1, ?)
         ON CONFLICT(id) DO UPDATE SET alerted_at = excluded.alerted_at WHERE meta_check_state.alerted_at <= ?
         RETURNING id`,
        now,
        now - CHECK_EVERY_MS,
      )
      .toArray().length > 0
  );
}

/**
 * Active WABAs due for their Graph read — plus `coexistence_lapsed` WABAs disconnected within
 * the last 7 days, so they reactivate on their own when Meta reports them connected again —
 * oldest first, leased for a few minutes. One provisioned in the last day is skipped:
 * provisioning just proved the same access. So is one being reconnected: the read would use
 * the token the reconnect replaces.
 */
export function claimMetaChecks(sql: SqlStorage, limit: number, now = Date.now()): { accountId: string; wabaId: string; active: boolean }[] {
  return sql
    .exec(
      `UPDATE wabas SET meta_check_next_at = ?
       WHERE waba_id IN (
         SELECT waba_id FROM wabas
         WHERE provisioning_next_attempt_at = 0 AND meta_check_next_at <= ?
           AND COALESCE(provisioned_at, created_at) <= ?
           AND (
             status = 'active'
             OR (status = 'disconnected' AND disconnect_reason = 'coexistence_lapsed' AND disconnected_at > ?)
           )
         ORDER BY meta_check_next_at, waba_id LIMIT ?)
       RETURNING account_id, waba_id, status`,
      now + CHECK_LEASE_MS,
      now,
      now - CHECK_EVERY_MS,
      now - COEXISTENCE_RECHECK_WINDOW_MS,
      limit,
    )
    .toArray()
    .map((row) => ({ accountId: row.account_id as string, wabaId: row.waba_id as string, active: row.status === "active" }));
}

/**
 * Records one Graph read. A transient failure counts for nothing; the second definitive
 * failure in a row disconnects, or replaces a lapse as the reason, which ends its re-checks.
 * An `ok` read with an unconfirmed phone drop, or on a lapsed WABA, re-checks in an hour.
 * Returns the failure count, or `disconnected`.
 */
export function recordMetaCheck(
  sql: SqlStorage,
  accountId: string,
  wabaId: string,
  verdict: MetaCheckVerdict,
  now = Date.now(),
): number | "disconnected" | null {
  if (verdict === "ok" || verdict === "transient") {
    const soon = now + RECHECK_AFTER_FAILURE_MS;
    const row = sql
      .exec(
        `UPDATE wabas SET meta_check_next_at = CASE WHEN status = 'active' THEN ? ELSE ? END,
           meta_check_failures = CASE WHEN ? THEN 0 ELSE meta_check_failures END
         WHERE account_id = ? AND waba_id = ? AND ${CHECKED}
         RETURNING meta_check_failures`,
        verdict === "ok" && !hasPendingPhoneDisconnect(sql, wabaId, now) ? nextDailyCheck(now) : soon,
        soon,
        verdict === "ok" ? 1 : 0,
        accountId,
        wabaId,
      )
      .toArray()[0];
    return row ? Number(row.meta_check_failures) : null;
  }
  const row = sql
    .exec(
      `UPDATE wabas SET
         meta_check_failures = meta_check_failures + 1,
         meta_check_next_at = ?,
         status = CASE WHEN meta_check_failures + 1 >= ? THEN 'disconnected' ELSE status END,
         disconnected_at = CASE WHEN meta_check_failures + 1 >= ? THEN ? ELSE disconnected_at END,
         disconnect_reason = CASE WHEN meta_check_failures + 1 >= ? THEN ? ELSE disconnect_reason END
       WHERE account_id = ? AND waba_id = ? AND ${CHECKED}
       RETURNING meta_check_failures`,
      now + RECHECK_AFTER_FAILURE_MS,
      FAILURES_TO_DISCONNECT,
      FAILURES_TO_DISCONNECT,
      now,
      FAILURES_TO_DISCONNECT,
      verdict,
      accountId,
      wabaId,
    )
    .toArray()[0];
  if (!row) return null;
  if (Number(row.meta_check_failures) < FAILURES_TO_DISCONNECT) return Number(row.meta_check_failures);
  sql.exec(`UPDATE wabas SET ${DROP_REPROVISION} WHERE waba_id = ?`, wabaId);
  return "disconnected";
}
