/**
 * Restoring a WABA's object to a point of its last 30 days (docs/operations.md, "Restoring a WABA's data").
 * Cloudflare puts the whole database back, so what must not go back is read first and put back after.
 * Meanwhile the control plane keeps the WABA closed (`waba_restores`): its lookups fail, so webhooks answer
 * 503 and Meta retries them, and nobody reads or writes the restored data before it is settled.
 */
import { stampedStorage } from "./relay-storage";

export const WABA_RESTORING = "this WABA's data is being restored; try again in a minute";

/** `undo` is the bookmark that takes a restore back; null until there is something to take back. */
export const WABA_RESTORES_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_restores (
  waba_id    TEXT PRIMARY KEY,
  undo       TEXT,
  started_at INTEGER NOT NULL
);`;

/** How long media received after the restored point outlives it, in case the restore is undone. */
export const RESTORED_MEDIA_KEEP_MS = 7 * 86_400_000;

/** Kept whole: a retried send must still find its key, and a repeated sync webhook its hash. */
const KEPT_TABLES = ["config", "ops_state", "send_keys", "sync_payloads_deleted"] as const;

type Row = Record<string, SqlStorageValue>;

export interface KeptState {
  tables: Record<(typeof KEPT_TABLES)[number], Row[]>;
  counters: { name: string; seq: number }[];
  erased: { digits: string; erased_at: number }[];
  media: string[];
}

export type RestoreRefusal = "other_owner" | "purged_since" | "storage_mode_changed";

export function keptState(sql: SqlStorage): KeptState {
  const rows = <T>(query: string) => sql.exec(query).toArray() as unknown as T[];
  return {
    tables: Object.fromEntries(KEPT_TABLES.map((table) => [table, rows<Row>(`SELECT * FROM ${table}`)])) as KeptState["tables"],
    counters: rows("SELECT name, seq FROM sqlite_sequence"),
    erased: rows("SELECT digits, erased_at FROM erased_numbers"),
    media: rows<{ media_id: string }>("SELECT media_id FROM media WHERE state = 'stored'").map((row) => row.media_id),
  };
}

/** Why the restored data may not stay: it was not this account's, was deleted for good, or was stored under another mode. */
export function restoreRefusal(sql: SqlStorage, kept: KeptState, accountId: string): RestoreRefusal | null {
  const before = (key: string) => kept.tables.ops_state.find((row) => row.key === key)?.value ?? null;
  const restored = (key: string) => sql.exec("SELECT value FROM ops_state WHERE key = ?", key).toArray()[0]?.value ?? null;
  if (before("owner_account") !== accountId || restored("owner_account") !== accountId) return "other_owner";
  if (restored("last_purge") !== before("last_purge")) return "purged_since";
  // An object from before the mode existed has no stamp, and stored in full.
  const revision = (stamp: { revision: number } | null) => stamp?.revision ?? 0;
  const stamp = before("storage");
  if (revision(stampedStorage(sql)) !== revision(stamp === null ? null : JSON.parse(String(stamp)))) return "storage_mode_changed";
  return null;
}

/** Puts back the kept tables and the counters, and dates the end of the media nothing names any more. Returns the erasures made since. */
export function putBack(sql: SqlStorage, kept: KeptState, now: number): KeptState["erased"] {
  for (const table of KEPT_TABLES) {
    sql.exec(`DELETE FROM ${table}`);
    for (const row of kept.tables[table]) {
      const columns = Object.keys(row);
      sql.exec(`INSERT INTO ${table} (${columns.join()}) VALUES (${columns.map(() => "?").join()})`, ...Object.values(row));
    }
  }
  for (const { name, seq } of kept.counters) {
    const row = sql.exec("SELECT seq FROM sqlite_sequence WHERE name = ?", name).toArray()[0];
    if (!row) sql.exec("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", name, seq);
    else if (Number(row.seq) < seq) sql.exec("UPDATE sqlite_sequence SET seq = ? WHERE name = ?", seq, name);
  }
  for (const mediaId of kept.media) {
    sql.exec(
      `INSERT INTO media (media_id, state, attempts, next_attempt_at, updated_at) VALUES (?, 'erased', 0, ?, ?) ON CONFLICT(media_id) DO NOTHING`,
      mediaId,
      now + RESTORED_MEDIA_KEEP_MS,
      now,
    );
  }
  // One erasure dates all its keys alike, and a key learned later takes the date of the one it was paired with.
  const known = new Set(sql.exec("SELECT DISTINCT erased_at FROM erased_numbers").toArray().map((row) => row.erased_at));
  return kept.erased.filter(({ erased_at }) => !known.has(erased_at));
}
