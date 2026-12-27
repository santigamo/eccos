// A removed WABA leaves a tombstone. Its Durable Object and media are kept for
// REMOVAL_GRACE_MS so the same account can reconnect and find its history, then the
// cron purges them. A different account provisioning it wipes them at once
// (`EccosGateway.claimOwner`). A WABA removed from a relay-only account has no grace period: the
// removal purges it at once and the cron retries. While a purge runs nobody can register the WABA,
// so only the attempt that holds the tombstone may clear it, and the object refuses to be wiped by
// one that is no longer the latest (`EccosGateway.purge`).
// Turning relay-only on does the same to the ones the account removed before (`storage-mode.ts`).

import { type StorageStamp, storageOf } from "./relay-storage";

export const REMOVAL_GRACE_MS = 30 * 24 * 3600_000;

/** How long one purge attempt has before the cron makes another. */
export const PURGE_LEASE_MS = 5 * 60_000;

/** By message: an error crosses the Durable Object boundary without its class. */
export const WABA_PURGING_ERROR = "the data of this WABA is still being deleted; try again in a few minutes";

export function isWabaPurging(error: unknown): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(WABA_PURGING_ERROR);
}

export const WABA_REMOVALS_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_removals (
  waba_id    TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  removed_at INTEGER NOT NULL
);`;

/** `purge_at` is when the current purge attempt's lease ends and the next is due, and it names the attempt:
 * a later one's is always greater. NULL waits for the grace period. */
export function addImmediatePurge(sql: SqlStorage): void {
  if (sql.exec("PRAGMA table_info(waba_removals)").toArray().some((row) => row.name === "purge_at")) return;
  sql.exec("ALTER TABLE waba_removals ADD COLUMN purge_at INTEGER");
}

/** The account's current registration of a WABA, as its Durable Object needs to know it. */
export interface WabaRegistration {
  /** `created_at` of its row: tells it from one the same account removed before. */
  registeredAt: number;
  /** The account never had the WABA connected, before a removal still in its grace period included. */
  firstConnection: boolean;
}

export function registrationOf(row: Record<string, SqlStorageValue>): WabaRegistration {
  return { registeredAt: Number(row.created_at), firstConnection: row.never_connected === 1 && row.last_connected_at === null };
}

/** On both tables, 1 when the account that registered the WABA never had it connected, so what its object holds may be
 * another's. 0 on the rows from before the column: they keep their data. */
export function addNeverConnected(sql: SqlStorage): void {
  for (const table of ["wabas", "waba_removals"]) {
    if (sql.exec(`PRAGMA table_info(${table})`).toArray().some((row) => row.name === "never_connected")) continue;
    sql.exec(`ALTER TABLE ${table} ADD COLUMN never_connected INTEGER NOT NULL DEFAULT 0`);
  }
}

/** For a new registration: false when the account is back within the grace period of a WABA it had connected. */
export function neverConnected(sql: SqlStorage, accountId: string, wabaId: string): boolean {
  return sql.exec("SELECT 1 FROM waba_removals WHERE waba_id = ? AND account_id = ? AND never_connected = 0", wabaId, accountId).toArray().length === 0;
}

/**
 * A row still here names an account whose data the object may hold: the next owner's
 * `claimOwner` clears it, and the same owner reconnecting cancels it. So an account
 * removing the WABA before its claim ran leaves the earlier row as it is, except that it is
 * purged at once when either account is relay-only.
 */
export function recordRemoval(sql: SqlStorage, accountId: string, wabaId: string, now = Date.now(), firstConnection = false): void {
  sql.exec(
    "INSERT INTO waba_removals (waba_id, account_id, removed_at, never_connected) VALUES (?, ?, ?, ?) ON CONFLICT(waba_id) DO NOTHING",
    wabaId,
    accountId,
    now,
    firstConnection ? 1 : 0,
  );
  sql.exec(
    `UPDATE waba_removals SET purge_at = ? WHERE waba_id = ?
       AND EXISTS (SELECT 1 FROM accounts a WHERE a.account_id IN (waba_removals.account_id, ?) AND a.storage_mode = 'relay')`,
    now + PURGE_LEASE_MS,
    wabaId,
    accountId,
  );
}

/** The attempt purging the WABA now; null when none is. */
export function currentPurge(sql: SqlStorage, wabaId: string): WabaPurge | null {
  const row = sql.exec("SELECT account_id, purge_at FROM waba_removals WHERE waba_id = ? AND purge_at IS NOT NULL", wabaId).toArray()[0];
  return row ? { wabaId, attempt: Number(row.purge_at), storage: storageOf(sql, String(row.account_id)) } : null;
}

/** The same account registering the WABA again cancels the purge. */
export function cancelOwnRemoval(sql: SqlStorage, accountId: string, wabaId: string): void {
  sql.exec("DELETE FROM waba_removals WHERE waba_id = ? AND account_id = ?", wabaId, accountId);
}

export function removedOwnerOf(sql: SqlStorage, wabaId: string): string | null {
  const row = sql.exec("SELECT account_id FROM waba_removals WHERE waba_id = ?", wabaId).toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

/** `attempt` is the purge that finished, null when a new owner's claim did: neither clears another attempt's. */
export function clearRemoval(sql: SqlStorage, wabaId: string, attempt: number | null): void {
  sql.exec("DELETE FROM waba_removals WHERE waba_id = ? AND purge_at IS ?", wabaId, attempt);
}

export interface WabaPurge {
  wabaId: string;
  attempt: number;
  /** The mode of the account that removed it, for a write still in flight when the object is wiped. */
  storage: StorageStamp;
}

/** Starts an attempt at each purge whose last one did not finish and at each tombstone past the grace period, unless
 * somebody registered the WABA since. Of one account when given. Longest due first, so failing ones do not hold up the rest. */
export function claimPurges(sql: SqlStorage, limit: number, accountId: string | null = null, now = Date.now()): WabaPurge[] {
  const attempt = now + PURGE_LEASE_MS;
  return sql
    .exec(
      `SELECT r.waba_id, r.account_id FROM waba_removals r
       WHERE (r.purge_at <= ? OR (r.purge_at IS NULL AND r.removed_at <= ?))
         AND (? IS NULL OR r.account_id = ?)
         AND NOT EXISTS (SELECT 1 FROM wabas w WHERE w.waba_id = r.waba_id)
       ORDER BY COALESCE(r.purge_at, r.removed_at + ?) LIMIT ?`,
      now,
      now - REMOVAL_GRACE_MS,
      accountId,
      accountId,
      REMOVAL_GRACE_MS,
      limit,
    )
    .toArray()
    .map((row) => {
      const wabaId = row.waba_id as string;
      sql.exec("UPDATE waba_removals SET purge_at = ? WHERE waba_id = ?", attempt, wabaId);
      return { wabaId, attempt, storage: storageOf(sql, String(row.account_id)) };
    });
}
