// A removed WABA leaves a tombstone. Its Durable Object and media are kept for
// REMOVAL_GRACE_MS so the same account can reconnect and find its history, then the
// cron purges them. A different account provisioning it wipes them at once
// (`EccosGateway.claimOwner`).

export const REMOVAL_GRACE_MS = 30 * 24 * 3600_000;

export const WABA_REMOVALS_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_removals (
  waba_id    TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  removed_at INTEGER NOT NULL
);`;

/**
 * A row still here names an account whose data the object may hold: the next owner's
 * `claimOwner` clears it, and the same owner reconnecting cancels it. So an account
 * removing the WABA before its claim ran leaves the earlier row as it is.
 */
export function recordRemoval(sql: SqlStorage, accountId: string, wabaId: string, now = Date.now()): void {
  sql.exec(
    `INSERT INTO waba_removals (waba_id, account_id, removed_at) VALUES (?, ?, ?)
     ON CONFLICT(waba_id) DO NOTHING`,
    wabaId,
    accountId,
    now,
  );
}

/** The same account registering the WABA again cancels the purge. */
export function cancelOwnRemoval(sql: SqlStorage, accountId: string, wabaId: string): void {
  sql.exec("DELETE FROM waba_removals WHERE waba_id = ? AND account_id = ?", wabaId, accountId);
}

export function removedOwnerOf(sql: SqlStorage, wabaId: string): string | null {
  const row = sql.exec("SELECT account_id FROM waba_removals WHERE waba_id = ?", wabaId).toArray()[0];
  return (row?.account_id as string | undefined) ?? null;
}

export function clearRemoval(sql: SqlStorage, wabaId: string): void {
  sql.exec("DELETE FROM waba_removals WHERE waba_id = ?", wabaId);
}

/** Tombstones past the grace period whose WABA nobody registered since. */
export function duePurges(sql: SqlStorage, limit: number, now = Date.now()): string[] {
  return sql
    .exec(
      `SELECT r.waba_id FROM waba_removals r
       WHERE r.removed_at <= ? AND NOT EXISTS (SELECT 1 FROM wabas w WHERE w.waba_id = r.waba_id)
       ORDER BY r.removed_at LIMIT ?`,
      now - REMOVAL_GRACE_MS,
      limit,
    )
    .toArray()
    .map((row) => row.waba_id as string);
}
