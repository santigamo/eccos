import type { BulkPause, BulkPauseReason } from "@eccos/gateway-contract";

// A WABA's broadcasts and scheduled sends stop, apart from its send_state, when Meta signals
// reputation damage: a number the daily check reads RED (`quality_red`), or error 368 on a send
// (`meta_368`). Single sends go on. A later daily read with numbers and none RED lifts
// `quality_red`; the operator lifts either. A delivered status never does: it may be an older send's.

export const BULK_PAUSE_COLUMNS = {
  bulk_pause_reason: "TEXT",
  /** When the pause was set or last lifted: a 368 older than a lift pauses nothing. */
  bulk_pause_at: "INTEGER",
} as const;

export function isBulkPauseReason(value: unknown): value is BulkPauseReason {
  return value === "quality_red" || value === "meta_368";
}

export function bulkPauseOf(row: Record<string, unknown>): BulkPause | null {
  return isBulkPauseReason(row.bulk_pause_reason) ? { reason: row.bulk_pause_reason, at: Number(row.bulk_pause_at ?? 0) } : null;
}

/** Error 368 at `at` pauses an active WABA, and outranks `quality_red`. Returns the owner when the pause changed. */
export function pauseFor368(sql: SqlStorage, wabaId: string, at: number): string | null {
  const row = sql
    .exec(
      `UPDATE wabas SET bulk_pause_reason = 'meta_368', bulk_pause_at = ?
       WHERE waba_id = ? AND status = 'active'
         AND (bulk_pause_reason = 'quality_red' OR (bulk_pause_reason IS NULL AND ? > COALESCE(bulk_pause_at, 0)))
       RETURNING account_id`,
      at,
      wabaId,
      at,
    )
    .toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

/**
 * The daily read's verdict: any RED number pauses an unpaused WABA; numbers read with none RED
 * lift `quality_red`. Returns the change, if any.
 */
export function applyQualityPause(
  sql: SqlStorage,
  wabaId: string,
  ratings: (string | null)[],
  now: number,
): "paused" | "lifted" | null {
  if (ratings.includes("RED")) {
    const paused = sql.exec(
      `UPDATE wabas SET bulk_pause_reason = 'quality_red', bulk_pause_at = ?
       WHERE waba_id = ? AND status = 'active' AND bulk_pause_reason IS NULL`,
      now,
      wabaId,
    ).rowsWritten;
    return paused > 0 ? "paused" : null;
  }
  if (ratings.length === 0) return null;
  const lifted = sql.exec(
    `UPDATE wabas SET bulk_pause_reason = NULL, bulk_pause_at = ? WHERE waba_id = ? AND bulk_pause_reason = 'quality_red'`,
    now,
    wabaId,
  ).rowsWritten;
  return lifted > 0 ? "lifted" : null;
}

/** The operator's lift, whatever the reason. Returns the reason lifted, null when there was no pause. */
export function liftPause(sql: SqlStorage, wabaId: string, now: number): BulkPauseReason | null {
  const row = sql.exec("SELECT bulk_pause_reason FROM wabas WHERE waba_id = ?", wabaId).toArray()[0];
  if (!isBulkPauseReason(row?.bulk_pause_reason)) return null;
  sql.exec("UPDATE wabas SET bulk_pause_reason = NULL, bulk_pause_at = ? WHERE waba_id = ?", now, wabaId);
  return row.bulk_pause_reason;
}
