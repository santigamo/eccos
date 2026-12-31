/**
 * Restoring a WABA's object to a point of its last 30 days (docs/operations.md, "Restoring a WABA's data").
 *
 * Cloudflare puts the whole database back when the object starts again, so what must not go back is read
 * before and kept in the control plane (`waba_restores`). The object looks for it each time it starts,
 * before it answers anyone, and finishes the restore there: nobody ever reaches data not settled yet, and
 * one cut short goes on at the next start. `TOKEN_KEY` tells which data it woke up with: written just
 * before the restore, it is missing from the restored data and present in today's.
 */
import { stampedStorage } from "./relay-storage";

export const WABA_RESTORES_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_restores (
  waba_id    TEXT PRIMARY KEY,
  token      TEXT NOT NULL,
  account_id TEXT NOT NULL,
  undo       TEXT NOT NULL,
  starts     INTEGER NOT NULL DEFAULT 0,
  undoing    TEXT,
  outcome    TEXT,
  started_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS waba_restore_parts (
  waba_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  chunk   BLOB NOT NULL,
  PRIMARY KEY (waba_id, ordinal)
);`;

/** What is kept goes in parts: a busy WABA's outgrows a row. */
export const RESTORE_PART_BYTES = 1024 * 1024;

/** Starts a restore may take. One that cannot settle in the time a start has is taken back, not tried for ever. */
export const MAX_RESTORE_STARTS = 3;

const TOKEN_KEY = "restore_token";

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

export interface PendingRestore {
  token: string;
  accountId: string;
  /** The bookmark of today's data, which carries the token. */
  undo: string;
  kept: KeptState;
  /** Why the restored data has to go; null while it may stay. */
  undoing: string | null;
}

export type RestoreOutcome = { ok: true; erased: number; scheduled: number; broadcasts: number } | { ok: false; reason: string };

export function keptState(sql: SqlStorage): KeptState {
  const rows = <T>(query: string) => sql.exec(query).toArray() as unknown as T[];
  return {
    tables: Object.fromEntries(KEPT_TABLES.map((table) => [table, rows<Row>(`SELECT * FROM ${table}`)])) as KeptState["tables"],
    counters: rows("SELECT name, seq FROM sqlite_sequence"),
    erased: rows("SELECT digits, erased_at FROM erased_numbers"),
    media: rows<{ media_id: string }>("SELECT media_id FROM media WHERE state = 'stored'").map((row) => row.media_id),
  };
}

export function restoreToken(sql: SqlStorage): string | null {
  return (sql.exec("SELECT value FROM ops_state WHERE key = ?", TOKEN_KEY).toArray()[0]?.value as string | undefined) ?? null;
}

export function writeRestoreToken(sql: SqlStorage, token: string | null): void {
  sql.exec("DELETE FROM ops_state WHERE key = ?", TOKEN_KEY);
  if (token) sql.exec("INSERT INTO ops_state (key, value) VALUES (?, ?)", TOKEN_KEY, token);
}

/** Why the restored data may not stay: it was not this account's, was deleted for good, or was stored under another mode. */
export function restoreRefusal(sql: SqlStorage, { kept, accountId }: PendingRestore): string | null {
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

/** Puts back the kept tables, the counters and the media files there are. Returns the erasures made since. */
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
  // A file downloaded after the point stays if a restored message shows it; the others end in a few days.
  const shown = new Set(sql.exec("SELECT DISTINCT json_extract(content, '$.media.id') AS id FROM messages WHERE json_extract(content, '$.media.id') IS NOT NULL").toArray().map((row) => row.id));
  for (const id of kept.media) {
    sql.exec(
      `INSERT INTO media (media_id, state, attempts, next_attempt_at, updated_at) VALUES (?, ?, 0, ?, ?)
       ON CONFLICT(media_id) DO UPDATE SET state = excluded.state, next_attempt_at = excluded.next_attempt_at WHERE state != 'stored'`,
      id,
      shown.has(id) ? "stored" : "erased",
      shown.has(id) ? null : now + RESTORED_MEDIA_KEEP_MS,
      now,
    );
  }
  // One erasure dates all its keys alike, and a key learned later takes the date of the one it was paired with.
  const known = new Set(sql.exec("SELECT DISTINCT erased_at FROM erased_numbers").toArray().map((row) => row.erased_at));
  const since = kept.erased.filter(({ erased_at }) => !known.has(erased_at));
  for (const { digits, erased_at } of kept.erased) {
    if (known.has(erased_at)) sql.exec("INSERT OR IGNORE INTO erased_numbers (digits, erased_at) VALUES (?, ?)", digits, erased_at);
  }
  return since;
}
