import type { MessageContent } from "@eccos/core/types";
import type { MessageStatus } from "@eccos/gateway-contract";

// Sends the chat history a coexistence connection imported to the subscriber, one batch at a time, as an ordinary
// `deliveries` row under relay-only's rules (`relay = 1`): emptied on its 2xx, dropped after 72 hours. What is left to
// send is each message's own mark, `history_forwarded_at`, set only by that 2xx.

/** Its own type, never `reply`, `message` or `echo`, so no bot answers an old chat. */
const HISTORY_MESSAGE = "history_message";

const BATCH_MESSAGES = 100;
const BATCH_BYTES = 256 * 1024;

const UNSENT = "origin = 'history' AND history_forwarded_at IS NULL";
export const HISTORY_UNSENT_INDEX = `CREATE INDEX IF NOT EXISTS idx_messages_history_unsent ON messages (at) WHERE ${UNSENT};`;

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

export function hasUnsentHistory(sql: SqlStorage): boolean {
  return sql.exec(`SELECT 1 FROM messages INDEXED BY idx_messages_history_unsent WHERE ${UNSENT} LIMIT 1`).toArray().length > 0;
}

/** Whether a batch may be queued: something is left to send and no batch still holds content, a failed one included. */
export function historyWaits(sql: SqlStorage): boolean {
  return (
    hasUnsentHistory(sql) &&
    sql
      .exec(
        `SELECT 1 FROM deliveries INDEXED BY idx_deliveries_relay
         WHERE relay = 1 AND payload != '' AND json_extract(payload, '$.events[0].type') = ? LIMIT 1`,
        HISTORY_MESSAGE,
      )
      .toArray().length === 0
  );
}

/** Queues the oldest messages left to send. Runs inside the caller's transaction; false when there is nothing to queue. */
export function queueHistoryBatch(sql: SqlStorage, now: number): boolean {
  if (!historyWaits(sql)) return false;
  const events: HistoryMessageEvent[] = [];
  let bytes = 0;
  for (const row of sql.exec(
    `SELECT m.id, m.wa_id, m.direction, m.type, m.text, m.content, m.at, m.status, m.target_id, m.phone_number_id, c.name
     FROM messages m INDEXED BY idx_messages_history_unsent LEFT JOIN contacts c ON c.wa_id = m.wa_id
     WHERE m.origin = 'history' AND m.history_forwarded_at IS NULL ORDER BY m.at, m.rowid LIMIT ?`,
    BATCH_MESSAGES,
  )) {
    const event = historyEvent(row);
    bytes += new TextEncoder().encode(JSON.stringify(event)).byteLength;
    // A message over the limit on its own still goes, alone.
    if (events.length > 0 && bytes > BATCH_BYTES) break;
    events.push(event);
  }
  const phoneIds = new Set(events.map((event) => event.phoneNumberId ?? null));
  sql.exec(
    `INSERT INTO deliveries (phone_number_id, payload, status, attempts, next_attempt_at, created_at, relay)
     VALUES (?, ?, 'pending', 0, ?, ?, 1)`,
    phoneIds.size === 1 ? [...phoneIds][0] : null,
    JSON.stringify({ events }),
    now,
    now,
  );
  return true;
}

/**
 * Marks what a batch the subscriber answered with a 2xx carried; other batches mark nothing. A placeholder that took
 * its media meanwhile has another type by now and stays unsent, so it goes again, complete.
 */
export function acknowledgeHistory(sql: SqlStorage, payload: string, now: number): void {
  const { events = [] } = JSON.parse(payload) as { events?: HistoryMessageEvent[] };
  for (const event of events) {
    if (event.type !== HISTORY_MESSAGE) return;
    sql.exec(
      "UPDATE messages SET history_forwarded_at = ? WHERE id = ? AND origin = 'history' AND type = ?",
      now,
      event.messageId,
      event.messageType,
    );
  }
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
