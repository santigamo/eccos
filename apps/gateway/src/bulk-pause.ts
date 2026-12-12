import type { BulkPause, BulkPauseReason, SendState } from "@eccos/gateway-contract";
import { isSendState } from "./capabilities";

// A WABA's broadcasts and scheduled sends stop, apart from its send_state, when Meta signals
// reputation damage: a number the daily check reads RED (`quality_red`), or error 368 on a send
// (`meta_368`). Single sends go on. A later daily read with numbers and none RED lifts
// `quality_red`; the operator lifts either. A delivered status never does: it may be an older send's.

export const BULK_PAUSE_COLUMNS = {
  bulk_pause_reason: "TEXT",
  /** When the pause was set; null when there is none. */
  bulk_pause_at: "INTEGER",
  /** When the operator last lifted `meta_368`: a 368 older than that pauses nothing. */
  bulk_pause_368_lifted_at: "INTEGER",
} as const;

export function isBulkPauseReason(value: unknown): value is BulkPauseReason {
  return value === "quality_red" || value === "meta_368";
}

export function bulkPauseOf(row: Record<string, unknown>): BulkPause | null {
  return isBulkPauseReason(row.bulk_pause_reason) ? { reason: row.bulk_pause_reason, at: Number(row.bulk_pause_at ?? 0) } : null;
}

/** Error 368 at `at`, newer than the last `meta_368` lift, pauses an active WABA and outranks `quality_red`. Returns the owner when the pause changed. */
export function pauseFor368(sql: SqlStorage, wabaId: string, at: number): string | null {
  const row = sql
    .exec(
      `UPDATE wabas SET bulk_pause_reason = 'meta_368', bulk_pause_at = ?
       WHERE waba_id = ? AND status = 'active'
         AND (bulk_pause_reason IS NULL OR bulk_pause_reason = 'quality_red') AND ? > COALESCE(bulk_pause_368_lifted_at, 0)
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
    "UPDATE wabas SET bulk_pause_reason = NULL, bulk_pause_at = NULL WHERE waba_id = ? AND bulk_pause_reason = 'quality_red'",
    wabaId,
  ).rowsWritten;
  return lifted > 0 ? "lifted" : null;
}

export interface BulkPauseLift {
  /** The reason lifted, null when there was no pause. */
  lifted: BulkPauseReason | null;
  /** Broadcasts and scheduled sends go on only once it is `verified`. */
  sendState: SendState;
}

/** The operator's lift, whatever the reason; null when no WABA has the id. */
export function liftPause(sql: SqlStorage, wabaId: string, now: number): BulkPauseLift | null {
  const row = sql.exec("SELECT bulk_pause_reason, send_state FROM wabas WHERE waba_id = ?", wabaId).toArray()[0];
  if (!row) return null;
  const lifted = isBulkPauseReason(row.bulk_pause_reason) ? row.bulk_pause_reason : null;
  if (lifted) {
    sql.exec(
      `UPDATE wabas SET bulk_pause_reason = NULL, bulk_pause_at = NULL, bulk_pause_368_lifted_at = COALESCE(?, bulk_pause_368_lifted_at)
       WHERE waba_id = ?`,
      lifted === "meta_368" ? now : null,
      wabaId,
    );
  }
  return { lifted, sendState: isSendState(row.send_state) ? row.send_state : "unverified" };
}
