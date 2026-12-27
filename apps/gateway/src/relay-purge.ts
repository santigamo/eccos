import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { cutSendError, cutSendResult, eventProjection, sendKeyHash } from "./relay-storage";
import { rememberDeletedPayloads } from "./sync-expiry";
import { forgetHistoryFailures } from "./history-forward";

// What a WABA's object deletes when its account turns relay-only on, one bounded batch per call.
// Every step can run twice: a retry goes on from where the last one stopped.

/** Rows one batch deletes or rewrites. */
export const PURGE_BATCH = 1_000;
/** A sync payload part holds up to 512 KB, so it counts as this many rows. */
const SYNC_PART_COST = 50;

const CURSOR_KEY = "relay_purge";

export interface PurgeBatch {
  /** Rows deleted or cut, by table. */
  counts: Record<string, number>;
  /** Media the deleted messages referenced. */
  mediaIds: string[];
  more: boolean;
}

/** `erased_numbers` only serves to reprocess `sync_payloads`, so it goes after them. */
const DROPPED = [
  "scheduled_sends",
  "broadcast_recipients",
  "broadcasts",
  "messages",
  "contacts",
  "conversation_reads",
  "customer_ids",
  "history_media",
  "sync_payload_parts",
  "sync_payloads",
  "erased_numbers",
] as const;

/** What a deleted row leaves for later: the media it named, or the hash that keeps Meta's retry of a sync webhook out. */
const LEFT_BY: Partial<Record<(typeof DROPPED)[number], string>> = {
  messages: "json_extract(content, '$.media.id')",
  sync_payloads: "sha256",
};

type Row = Record<string, SqlStorageValue>;

/** Rewrites each row as a relay-only account would have written it. */
const CUTS: Record<string, { columns: string; cut: (sql: SqlStorage, row: Row) => void }> = {
  inbound_events: {
    columns: "payload",
    cut: (sql, row) => {
      const event = parsed(row.payload) as WhatsAppCallbackEvent | null;
      sql.exec("UPDATE inbound_events SET payload = ? WHERE id = ?", JSON.stringify(event ? eventProjection(event) : {}), row.at);
    },
  },
  outbound_messages: {
    columns: "error, origin",
    cut: (sql, row) => {
      const error = row.error === null ? null : JSON.stringify(cutSendError(parsed(row.error)));
      // A schedule key is the client's free text, like a send key; a broadcast id is Eccos's.
      const origin = (parsed(row.origin) as { scheduleKey?: string } | null)?.scheduleKey === undefined ? row.origin : null;
      sql.exec("UPDATE outbound_messages SET recipient = '', request = '{}', error = ?, origin = ? WHERE id = ?", error, origin, row.at);
    },
  },
  deliveries: {
    columns: "status",
    cut: (sql, row) => {
      if (row.status === "delivered") sql.exec("UPDATE deliveries SET payload = '' WHERE id = ? AND payload != ''", row.at);
    },
  },
  send_keys: {
    columns: "key, result",
    cut: (sql, row) => {
      const key = String(row.key);
      sql.exec(
        "UPDATE OR REPLACE send_keys SET key = ?, result = ? WHERE rowid = ?",
        // One already hashed stays: hashing it again would lose the client's retry.
        key.startsWith("sha256 ") ? key : sendKeyHash(key),
        row.result === null ? null : cutSendResult(String(row.result)),
        row.at,
      );
    },
  },
};

function parsed(json: SqlStorageValue | undefined): unknown {
  try {
    return JSON.parse(String(json));
  } catch {
    return null;
  }
}

/** Runs inside the caller's transaction, once the object is stamped with `revision`. */
export function purgeBatch(sql: SqlStorage, revision: number): PurgeBatch {
  const counts: Record<string, number> = {};
  const mediaIds: string[] = [];
  let left = PURGE_BATCH;
  for (const table of DROPPED) {
    const cost = table === "sync_payload_parts" ? SYNC_PART_COST : 1;
    if (left < cost) return { counts, mediaIds, more: true };
    const limit = Math.floor(left / cost);
    const gone = sql
      .exec(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} LIMIT ?) RETURNING ${LEFT_BY[table] ?? "NULL"} AS kept`, limit)
      .toArray();
    const kept = gone.flatMap((row) => (row.kept === null ? [] : [String(row.kept)]));
    if (table === "messages") mediaIds.push(...kept);
    if (table === "sync_payloads") rememberDeletedPayloads(sql, kept);
    if (gone.length > 0) counts[table] = gone.length;
    if (gone.length === limit) return { counts, mediaIds, more: true };
    left -= gone.length * cost;
  }

  forgetHistoryFailures(sql);
  // With no message left nothing references a media file, those of messages deleted before included.
  const media = sql
    .exec(
      `UPDATE media SET state = 'erased', next_attempt_at = NULL
       WHERE media_id IN (SELECT media_id FROM media WHERE state != 'erased' LIMIT ?) RETURNING media_id`,
      left,
    )
    .toArray().length;
  if (media > 0) counts.media = media;
  left -= media;
  if (left === 0) return { counts, mediaIds, more: true };

  const cursor = readCursor(sql, revision);
  let more = false;
  for (const [table, { columns, cut }] of Object.entries(CUTS)) {
    const rows = sql
      .exec(`SELECT rowid AS at, ${columns} FROM ${table} WHERE rowid > ? ORDER BY rowid LIMIT ?`, cursor.after[table] ?? 0, left)
      .toArray();
    for (const row of rows) cut(sql, row);
    if (rows.length > 0) {
      counts[table] = rows.length;
      cursor.after[table] = Number(rows.at(-1)?.at);
    }
    left -= rows.length;
    more = left === 0;
    if (more) break;
  }
  sql.exec("INSERT OR REPLACE INTO ops_state (key, value) VALUES (?, ?)", CURSOR_KEY, JSON.stringify(cursor));
  return { counts, mediaIds, more };
}

/** The last row cut in each table, for this change of mode: rows written after it are already cut. */
function readCursor(sql: SqlStorage, revision: number): { revision: number; after: Record<string, number> } {
  const row = sql.exec("SELECT value FROM ops_state WHERE key = ?", CURSOR_KEY).toArray()[0];
  const stored = row ? (JSON.parse(String(row.value)) as { revision: number; after: Record<string, number> }) : null;
  return stored?.revision === revision ? stored : { revision, after: {} };
}
