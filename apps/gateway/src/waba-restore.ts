/**
 * Restoring a WABA's object to a point of its last 30 days (docs/operations.md, "Restoring a WABA's data").
 * Cloudflare puts the whole database back, so what must not go back is read first and put back after:
 * its settings, the row counters that customers' cursors rely on, and every erasure made since.
 */
import { stampedStorage } from "./relay-storage";

type Row = Record<string, SqlStorageValue>;

export interface KeptState {
  tables: Record<"config" | "ops_state", Row[]>;
  counters: { name: string; seq: number }[];
  erased: { digits: string; erased_at: number }[];
}

export type RestoreRefusal = "other_owner" | "purged_since" | "storage_mode_changed";

export function keptState(sql: SqlStorage): KeptState {
  const rows = <T>(query: string) => sql.exec(query).toArray() as unknown as T[];
  return {
    tables: { config: rows<Row>("SELECT key, value FROM config"), ops_state: rows<Row>("SELECT key, value FROM ops_state") },
    counters: rows("SELECT name, seq FROM sqlite_sequence"),
    erased: rows("SELECT digits, erased_at FROM erased_numbers"),
  };
}

/** Why the restored data may not stay: it was another account's, was deleted for good, or was stored under another mode. */
export function restoreRefusal(sql: SqlStorage, kept: KeptState): RestoreRefusal | null {
  const before = (key: string) => kept.tables.ops_state.find((row) => row.key === key)?.value ?? null;
  const restored = (key: string) => sql.exec("SELECT value FROM ops_state WHERE key = ?", key).toArray()[0]?.value ?? null;
  if (restored("owner_account") !== before("owner_account")) return "other_owner";
  if (restored("last_purge") !== before("last_purge")) return "purged_since";
  // An object from before the mode existed has no stamp, and stored in full.
  const revision = (stamp: { revision: number } | null) => stamp?.revision ?? 0;
  const stamp = before("storage");
  if (revision(stampedStorage(sql)) !== revision(stamp === null ? null : JSON.parse(String(stamp)))) return "storage_mode_changed";
  return null;
}

/** Puts back the settings and the counters. Returns the customers erased since the restored point. */
export function putBack(sql: SqlStorage, kept: KeptState): string[] {
  for (const table of ["config", "ops_state"] as const) {
    sql.exec(`DELETE FROM ${table}`);
    for (const { key, value } of kept.tables[table]) sql.exec(`INSERT INTO ${table} (key, value) VALUES (?, ?)`, key, value);
  }
  for (const { name, seq } of kept.counters) {
    const row = sql.exec("SELECT seq FROM sqlite_sequence WHERE name = ?", name).toArray()[0];
    if (!row) sql.exec("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", name, seq);
    else if (Number(row.seq) < seq) sql.exec("UPDATE sqlite_sequence SET seq = ? WHERE name = ?", seq, name);
  }
  const known = new Map(sql.exec("SELECT digits, erased_at FROM erased_numbers").toArray().map((row) => [row.digits, row.erased_at]));
  return kept.erased.filter(({ digits, erased_at }) => known.get(digits) !== erased_at).map(({ digits }) => digits);
}
