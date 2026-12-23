// How long the raw coexistence sync payloads live (docs/data-lifecycle.md). Their content is in
// the conversation store once applied; the raw copy only serves to apply it again.

const DAY_MS = 24 * 60 * 60 * 1000;
export const SYNC_APPLIED_MAX_AGE_MS = 30 * DAY_MS;
export const SYNC_UNAPPLIED_MAX_AGE_MS = 90 * DAY_MS;

/** Starts the `error` of a payload read to its end in which Meta reported an error. Any other
 * error on a processed payload means it was parked, never fully applied. */
export const SYNC_META_ERROR = "Meta error";

const APPLIED = "processed_at IS NOT NULL AND error IS NULL";
const DUE_AT = `CASE WHEN ${APPLIED} THEN processed_at + ${SYNC_APPLIED_MAX_AGE_MS}
  ELSE COALESCE(processed_at, reprocessed_at, received_at) + ${SYNC_UNAPPLIED_MAX_AGE_MS} END`;
/** In `ops_state` once any raw payload is deleted: what is left can no longer rebuild the history. */
const DELETED_KEY = "sync_payloads_deleted_at";

/** Hashes of the deleted payloads, no content: Meta may still retry a webhook whose copy an erasure deleted. */
export const SYNC_PAYLOADS_DELETED_SCHEMA = "CREATE TABLE IF NOT EXISTS sync_payloads_deleted (sha256 TEXT PRIMARY KEY);";

export function wasSyncPayloadDeleted(sql: SqlStorage, sha256: string): boolean {
  return sql.exec("SELECT 1 FROM sync_payloads_deleted WHERE sha256 = ?", sha256).toArray().length > 0;
}

export function rememberDeletedPayloads(sql: SqlStorage, hashes: string[]): void {
  sql.exec("INSERT OR IGNORE INTO sync_payloads_deleted (sha256) SELECT value FROM json_each(?)", JSON.stringify(hashes));
}

function deletePayloads(sql: SqlStorage, now: number, where: string, ...params: unknown[]): number[] {
  const deleted = sql.exec(`DELETE FROM sync_payloads WHERE ${where} RETURNING id, sha256`, ...params).toArray();
  const ids = deleted.map((row) => Number(row.id));
  if (ids.length === 0) return ids;
  rememberDeletedPayloads(sql, deleted.map((row) => String(row.sha256)));
  sql.exec("DELETE FROM sync_payload_parts WHERE payload_id IN (SELECT value FROM json_each(?))", JSON.stringify(ids));
  sql.exec("INSERT OR IGNORE INTO ops_state (key, value) VALUES (?, ?)", DELETED_KEY, String(now));
  return ids;
}

/** Deletes the payloads past their term, pending ones only when `pendingStuck` (nothing will apply them);
 * returns the ids of those not applied cleanly. Run in a transaction. */
export function expireSyncPayloads(sql: SqlStorage, now: number, pendingStuck: boolean): number[] {
  deletePayloads(sql, now, `${APPLIED} AND ${DUE_AT} <= ?`, now);
  return deletePayloads(sql, now, `${DUE_AT} <= ? AND (processed_at IS NOT NULL OR ?)`, now, pendingStuck ? 1 : 0);
}

/** For an erasure: every payload read to its end. Pending and parked ones stay until their term. Run in a transaction. */
export function deleteAppliedSyncPayloads(sql: SqlStorage, now: number): void {
  deletePayloads(sql, now, "processed_at IS NOT NULL AND (error IS NULL OR error LIKE ?)", `${SYNC_META_ERROR} %`);
}

export function nextSyncExpiry(sql: SqlStorage): number | null {
  const at = sql.exec(`SELECT MIN(${DUE_AT}) AS at FROM sync_payloads`).one().at;
  return at === null ? null : Number(at);
}

/** Throws unless every payload ever captured is still here. */
export function assertSyncPayloadsComplete(sql: SqlStorage): void {
  const deleted = sql.exec("SELECT 1 FROM ops_state WHERE key = ?", DELETED_KEY).toArray().length > 0;
  if (deleted || sql.exec("SELECT 1 FROM sync_payloads LIMIT 1").toArray().length === 0) {
    throw new Error("cannot reprocess: raw sync payloads are gone (expired, erased or never captured), so the history was left as it is");
  }
}

// Control plane: when the cron next makes sure each WABA has its expiry alarm. Repeated, because a
// version without these terms (before them, or after a rollback) drops the alarm without re-arming it.

export const SYNC_EXPIRY_ARMED_SCHEMA =
  "CREATE TABLE IF NOT EXISTS sync_expiry_armed (waba_id TEXT PRIMARY KEY, next_at INTEGER NOT NULL);";
export const SYNC_EXPIRY_REARM_MS = DAY_MS;

/** WABAs in any status, and removed ones in their grace period, longest due first. Claiming one sends
 * it behind the rest, so those that keep failing are tried again without blocking the others. */
export function claimSyncExpiries(sql: SqlStorage, limit: number, now = Date.now()): string[] {
  const wabaIds = sql
    .exec(
      `SELECT w.waba_id FROM (SELECT waba_id FROM wabas UNION SELECT waba_id FROM waba_removals) w
       LEFT JOIN sync_expiry_armed a ON a.waba_id = w.waba_id
       WHERE COALESCE(a.next_at, 0) <= ? ORDER BY COALESCE(a.next_at, 0), w.waba_id LIMIT ?`,
      now,
      limit,
    )
    .toArray()
    .map((row) => row.waba_id as string);
  sql.exec("INSERT OR REPLACE INTO sync_expiry_armed (waba_id, next_at) SELECT value, ? FROM json_each(?)", now, JSON.stringify(wabaIds));
  return wabaIds;
}

/** Only rows still there: a WABA purged since its claim must not get one back. */
export function markSyncExpiriesArmed(sql: SqlStorage, wabaIds: string[], now = Date.now()): void {
  sql.exec(
    "UPDATE sync_expiry_armed SET next_at = ? WHERE waba_id IN (SELECT value FROM json_each(?))",
    now + SYNC_EXPIRY_REARM_MS,
    JSON.stringify(wabaIds),
  );
}
