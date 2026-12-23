import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";

// How long the raw coexistence sync payloads live (docs/data-lifecycle.md). Their content is in
// the conversation store once applied; the raw copy only serves to apply it again.

const DAY_MS = 24 * 60 * 60 * 1000;
export const SYNC_APPLIED_MAX_AGE_MS = 30 * DAY_MS;
export const SYNC_UNAPPLIED_MAX_AGE_MS = 90 * DAY_MS;

/** Starts the `error` of a payload read to its end in which Meta reported an error. Any other
 * error on a processed payload means it was parked, never fully applied. */
export const SYNC_META_ERROR = "Meta error";

const APPLIED = "processed_at IS NOT NULL AND error IS NULL";
const DUE_AT = `CASE WHEN ${APPLIED} THEN processed_at + ${SYNC_APPLIED_MAX_AGE_MS} ELSE received_at + ${SYNC_UNAPPLIED_MAX_AGE_MS} END`;
/** In `ops_state` once any raw payload is deleted: what is left can no longer rebuild the history. */
const DELETED_KEY = "sync_payloads_deleted_at";

function deletePayloads(sql: SqlStorage, now: number, where: string, ...params: unknown[]): number[] {
  const ids = sql
    .exec(`DELETE FROM sync_payloads WHERE ${where} RETURNING id`, ...params)
    .toArray()
    .map((row) => Number(row.id));
  if (ids.length === 0) return ids;
  sql.exec("DELETE FROM sync_payload_parts WHERE payload_id IN (SELECT value FROM json_each(?))", JSON.stringify(ids));
  sql.exec("INSERT OR IGNORE INTO ops_state (key, value) VALUES (?, ?)", DELETED_KEY, String(now));
  return ids;
}

/** Deletes the payloads past their term; returns the ids of those not applied cleanly. Run in a transaction. */
export function expireSyncPayloads(sql: SqlStorage, now: number): number[] {
  deletePayloads(sql, now, `${APPLIED} AND ${DUE_AT} <= ?`, now);
  return deletePayloads(sql, now, `${DUE_AT} <= ?`, now);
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

// Control plane: which WABAs already got the first alarm for payloads captured before they expired.

export const SYNC_EXPIRY_ARMED_SCHEMA = "CREATE TABLE IF NOT EXISTS sync_expiry_armed (waba_id TEXT PRIMARY KEY);";

/** WABAs in any status, and removed ones in their grace period. Random, so ones that keep failing cannot block the rest. */
export function unarmedSyncExpiries(sql: SqlStorage, limit: number): string[] {
  return sql
    .exec(
      `SELECT waba_id FROM (SELECT waba_id FROM wabas UNION SELECT waba_id FROM waba_removals)
       WHERE waba_id NOT IN (SELECT waba_id FROM sync_expiry_armed) ORDER BY RANDOM() LIMIT ?`,
      limit,
    )
    .toArray()
    .map((row) => row.waba_id as string);
}

/** The cron's one-time pass: an idle object runs no code until something calls it. */
export async function armSyncExpiries(env: Env, limit = 20): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  for (const wabaId of await controlPlane.unarmedSyncExpiries(limit)) {
    try {
      await getGatewayStubForWaba(env, wabaId).armSyncExpiry();
      await controlPlane.markSyncExpiryArmed(wabaId);
    } catch (error) {
      console.warn(JSON.stringify({ level: "warn", area: "history", event: "expiry-arm-failed", wabaId, errorType: error instanceof Error ? error.name : "unknown" }));
    }
  }
}
