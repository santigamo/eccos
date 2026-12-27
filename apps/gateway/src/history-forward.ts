import type { MessageContent } from "@eccos/core/types";
import type { MessageStatus } from "@eccos/gateway-contract";

// Sends the chat history a coexistence connection imported to the subscriber, one batch per alarm, straight from
// `messages`. Nothing is queued in `deliveries`, so an erasure, the workspace window and relay-only have no copy to
// look for, and a failure here never touches live events: not their circuit, health or alerts.
// Each message has its own mark, `history_forwarded_at`: NULL until sent, then when the subscriber took it, or SET_ASIDE.

/** Its own type, never `reply`, `message` or `echo`, so no bot answers an old chat. */
const HISTORY_MESSAGE = "history_message";

const BATCH_MESSAGES = 100;
/** Under the 100 KB that common servers accept by default. */
const BATCH_BYTES = 64 * 1024;
/** The mark of a message in a batch the subscriber refused. */
const SET_ASIDE = 0;
/** Batches refused in a row that stop the history: more would be refused too. */
const MAX_REFUSED = 3;
/** How long a subscriber that is not there is waited for. */
const MAX_ABSENT_MS = 72 * 3_600_000;

const UNSENT = "origin = 'history' AND history_forwarded_at IS NULL";
const REFUSED = `origin = 'history' AND history_forwarded_at = ${SET_ASIDE}`;
export const HISTORY_INDEXES = [
  `CREATE INDEX IF NOT EXISTS idx_messages_history_unsent ON messages (at) WHERE ${UNSENT};`,
  `CREATE INDEX IF NOT EXISTS idx_messages_history_refused ON messages (at) WHERE ${REFUSED};`,
];

/** One imported message as the subscriber gets it. Absent values are omitted. */
export interface HistoryMessageEvent extends MessageContent {
  type: typeof HISTORY_MESSAGE;
  /** `in` came from the customer, named in `from`; `echo` was sent from the WhatsApp Business app, to `to`. */
  direction: "in" | "echo";
  from?: string;
  to?: string;
  messageId: string;
  at: number;
  phoneNumberId?: string;
  status?: MessageStatus;
  replyTo?: string;
  /** From the business's address book or, without one there, the customer's WhatsApp profile. */
  contactName?: string;
}

const PROGRESS_KEY = "history_forward";

/** How the current batch and the ones just before it went. No row means nothing has failed since the last 2xx. */
interface Progress {
  /** Batches refused in a row. */
  refused: number;
  /** Failed attempts at the current batch, how many of them were a 5xx that may refuse it, the first one's time, and when the next is due. */
  attempts: number;
  errors: number;
  failingSince: number | null;
  nextAt: number;
  /** Nothing more is sent until `restartHistory`. */
  stopped: boolean;
}

function progressOf(sql: SqlStorage): Progress {
  const value = sql.exec("SELECT value FROM ops_state WHERE key = ?", PROGRESS_KEY).toArray()[0]?.value;
  return value ? (JSON.parse(value as string) as Progress) : { refused: 0, attempts: 0, errors: 0, failingSince: null, nextAt: 0, stopped: false };
}

/** When the next batch may go; null with nothing to send, or once stopped. */
export function historyDue(sql: SqlStorage): number | null {
  const { stopped, nextAt } = progressOf(sql);
  if (stopped) return null;
  const waits = sql.exec(`SELECT 1 FROM messages INDEXED BY idx_messages_history_unsent WHERE ${UNSENT} LIMIT 1`).toArray().length > 0;
  return waits ? nextAt : null;
}

/** Imported messages that wait for a retry: the ones refused and, once stopped, the ones never sent. */
export function undeliveredHistory(sql: SqlStorage): number {
  const count = (where: string) => Number(sql.exec(`SELECT COUNT(*) AS n FROM messages WHERE ${where}`).one().n);
  return count(REFUSED) + (progressOf(sql).stopped ? count(UNSENT) : 0);
}

/** After a 2xx, and during an account's pause, which is no time the subscriber was away. */
export function forgetHistoryFailures(sql: SqlStorage): void {
  sql.exec("DELETE FROM ops_state WHERE key = ?", PROGRESS_KEY);
}

/** A fresh start, refused messages included: the owner asked for it, or saved the target. */
export function restartHistory(sql: SqlStorage): void {
  forgetHistoryFailures(sql);
  sql.exec(`UPDATE messages SET history_forwarded_at = NULL WHERE ${REFUSED}`);
}

/** The oldest messages left to send, none older than `cutoff` (the workspace window): the sweep that deletes those may be an hour away. */
export function nextHistoryBatch(sql: SqlStorage, wabaId: string, cutoff: number | null): HistoryMessageEvent[] {
  const events: HistoryMessageEvent[] = [];
  // The limit is on the POST's body, which `post` completes with the WABA id.
  let bytes = byteLength({ wabaId, events });
  for (const row of sql.exec(
    `SELECT m.id, m.wa_id, m.direction, m.type, m.text, m.content, m.at, m.status, m.target_id, m.phone_number_id, c.name
     FROM messages m INDEXED BY idx_messages_history_unsent LEFT JOIN contacts c ON c.wa_id = m.wa_id
     WHERE m.origin = 'history' AND m.history_forwarded_at IS NULL AND m.at >= ? ORDER BY m.at, m.rowid LIMIT ?`,
    cutoff ?? 0,
    BATCH_MESSAGES,
  )) {
    const event = historyEvent(row);
    bytes += byteLength(event) + 1; // its comma
    // A message over the limit on its own still goes, alone.
    if (events.length > 0 && bytes > BATCH_BYTES) break;
    events.push(event);
  }
  return events;
}

/**
 * Notes how the subscriber answered a batch; `httpStatus` null is no answer. One that is not there (408, 429, 502 to 504
 * too) is waited for. A 4xx refuses the batch, which is set aside, and so does any other 5xx after `maxAttempts`.
 */
export function settleHistoryBatch(
  sql: SqlStorage,
  events: HistoryMessageEvent[],
  httpStatus: number | null,
  { now, maxAttempts, backoff }: { now: number; maxAttempts: number; backoff: (attempts: number) => number },
): { taken: boolean; refused: number; stopped: boolean } {
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) {
    mark(sql, events, now);
    forgetHistoryFailures(sql);
    return { taken: true, refused: 0, stopped: false };
  }
  const { refused, attempts, failingSince, ...before } = progressOf(sql);
  const absent = httpStatus === null || [408, 429, 502, 503, 504].includes(httpStatus);
  const errors = before.errors + (absent ? 0 : 1);
  const since = failingSince ?? now;
  let next: Progress;
  if (absent || (httpStatus >= 500 && errors < maxAttempts)) {
    next = { refused, attempts: attempts + 1, errors, failingSince: since, nextAt: now + backoff(attempts + 1), stopped: now - since >= MAX_ABSENT_MS };
  } else {
    mark(sql, events, SET_ASIDE);
    next = { refused: refused + 1, attempts: 0, errors: 0, failingSince: null, nextAt: now, stopped: refused + 1 >= MAX_REFUSED };
  }
  sql.exec(
    "INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    PROGRESS_KEY,
    JSON.stringify(next),
  );
  return { taken: false, refused: next.refused, stopped: next.stopped };
}

/** A placeholder that took its media during the request has another type by now and stays unsent, so it goes again, complete. */
function mark(sql: SqlStorage, events: HistoryMessageEvent[], value: number): void {
  for (const event of events) {
    sql.exec(
      "UPDATE messages SET history_forwarded_at = ? WHERE id = ? AND origin = 'history' AND type = ?",
      value,
      event.messageId,
      event.messageType,
    );
  }
}

function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

function historyEvent(row: Record<string, SqlStorageValue>): HistoryMessageEvent {
  const optional = <T extends string>(column: string) => (row[column] as T | null) ?? undefined;
  const content = JSON.parse(optional("content") ?? "{}") as Omit<MessageContent, "messageType" | "text">;
  const inbound = row.direction === "in";
  // The column also holds the target of a reaction, an edit or a deletion, which `content` already names.
  const targetsContent = content.reaction !== undefined || content.originalMessageId !== undefined;
  const text = optional("text");
  return {
    type: HISTORY_MESSAGE,
    direction: inbound ? "in" : "echo",
    [inbound ? "from" : "to"]: row.wa_id as string,
    messageId: row.id as string,
    messageType: row.type as string,
    // Stored for a file too, whose caption is in `media`.
    text: text === content.media?.caption ? undefined : text,
    ...content,
    status: optional<MessageStatus>("status"),
    replyTo: targetsContent ? undefined : optional("target_id"),
    contactName: optional("name"),
    at: Number(row.at),
    phoneNumberId: optional("phone_number_id"),
  };
}
