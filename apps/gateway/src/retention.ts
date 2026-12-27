// What each retention window deletes from a WABA's object (docs/data-lifecycle.md). The sweep applies these
// rules, and the cron's daily pass asks whether one has work: one list, so it never wakes an object for nothing.

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a send's idempotency key dedupes a retry. */
export const SEND_KEY_TTL_MS = DAY_MS;

/**
 * Sentinel written to `deliveries.payload` when message content is redacted
 * (content retention expiry, or GDPR erasure of a batch whose events were all
 * removed). The column stays `TEXT NOT NULL`; a real payload is always a
 * non-empty JSON object string, so the empty string is unambiguous.
 */
export const REDACTED_PAYLOAD = "";

/** Ended broadcasts, aged from when they ended; an old row with no end date counts from its creation. */
export const ENDED_BROADCASTS = "COALESCE(finished_at, created_at) < ? AND status != 'running'";

interface Rule {
  table: string;
  where: string;
  params: (string | number)[];
  /** Empties the payload instead of deleting the row. */
  redact?: true;
}

/** When the content window begins: what is older goes. */
export function contentCutoff(now: number, contentDays: number): number {
  return now - contentDays * DAY_MS;
}

/** The two windows of the forwarding buffer, for every WABA. In the order they run. */
export function bufferRules(now: number, contentDays: number, deliveryDays: number): Rule[] {
  const content = contentCutoff(now, contentDays);
  const delivery = now - deliveryDays * DAY_MS;
  return [
    {
      table: "deliveries",
      where: "status IN ('delivered','failed') AND created_at < ? AND payload != ?",
      params: [content, REDACTED_PAYLOAD],
      redact: true,
    },
    // A `pending` row past the content window is DELETED, not redacted.
    //
    // Redaction is right for a terminal row: the forward already happened, so
    // what survives is audit evidence about a delivery that took place. A
    // pending row has not been forwarded yet, and the drain does not consult
    // retention — so a redacted pending row would still go out the moment a
    // target is configured, and would arrive at the subscriber as a batch with
    // an empty body. The receiver cannot tell that from a real event, so it
    // would be worse than never sending it: the content is gone either way, and
    // one of the two options also injects a lie into the customer's system.
    //
    // This rule is new because `pending` is new as a long-lived state. Before
    // alarm() started HOLDING the drain while no forwarding target exists,
    // every row reached `delivered` or `failed` within about an hour, so
    // "pending rows are never touched by age" cost nothing. With the hold, a
    // target-less WABA would otherwise keep full event payloads — message
    // bodies and contact phone numbers — indefinitely, breaking the retention
    // promise in docs/privacy.md for exactly the customer the hold was built
    // for. The window is the CONTENT window, deliberately: this is a content
    // deletion, not an audit-trail expiry.
    // A row held for billing is unsent content too, so it goes the same way.
    { table: "deliveries", where: "status IN ('pending', 'held') AND created_at < ?", params: [content] },
    { table: "inbound_events", where: "received_at < ?", params: [content] },
    { table: "outbound_messages", where: "created_at < ?", params: [content] },
    { table: "deliveries", where: "status IN ('delivered','failed') AND created_at < ?", params: [delivery] },
    { table: "platform_notices", where: "received_at < ?", params: [delivery] },
    { table: "send_keys", where: "created_at < ?", params: [now - SEND_KEY_TTL_MS] },
    // Recipients are phone numbers and message values: content, gone with the content window.
    {
      table: "broadcast_recipients",
      where: `broadcast_id IN (SELECT id FROM broadcasts WHERE ${ENDED_BROADCASTS})`,
      params: [content],
    },
    { table: "broadcasts", where: ENDED_BROADCASTS, params: [content] },
    // A scheduled send that has not ended is kept: the client asked for it.
    { table: "scheduled_sends", where: "updated_at < ? AND status NOT IN ('pending', 'sending')", params: [content] },
  ];
}

/** When the workspace's own window, in days, begins. */
export function conversationCutoff(now: number, days: number): number {
  return now - days * DAY_MS;
}

/** The workspace's window over its conversations. In the order they run: what a message leaves behind goes after it. */
export function conversationRules(cutoff: number): Rule[] {
  return [
    { table: "messages", where: "at < ?", params: [cutoff] },
    { table: "conversation_reads", where: "wa_id NOT IN (SELECT wa_id FROM messages)", params: [] },
    { table: "history_media", where: "at < ?", params: [cutoff] },
    // The phone's address book also holds people nobody wrote to: those count from their last update.
    {
      table: "contacts",
      where: "(source != 'app_state' OR updated_at < ?) AND wa_id NOT IN (SELECT wa_id FROM messages)",
      params: [cutoff],
    },
    { table: "customer_ids", where: "wa_id NOT IN (SELECT wa_id FROM contacts)", params: [] },
  ];
}

export function applyRules(sql: SqlStorage, rules: Rule[]): void {
  for (const { table, where, params, redact } of rules) {
    if (redact) sql.exec(`UPDATE ${table} SET payload = ? WHERE ${where}`, REDACTED_PAYLOAD, ...params);
    else sql.exec(`DELETE FROM ${table} WHERE ${where}`, ...params);
  }
}

export function haveWork(sql: SqlStorage, rules: Rule[]): boolean {
  return rules.some(({ table, where, params }) => sql.exec(`SELECT 1 FROM ${table} WHERE ${where} LIMIT 1`, ...params).toArray().length > 0);
}
