import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { SEND_BLOCK_CODE_LIST } from "@eccos/gateway-contract/closed-lists";
import {
  type CapabilityEvidence,
  type KnownCapabilities,
  type SendEvidence,
  sendBlockCode,
} from "./capabilities";
import type { ActivationTrigger } from "./funnel";
import { relayDeliveredSendAt } from "./relay-storage";

// The data plane's side of the capabilities (capabilities.ts): what it saw, kept in ops_state
// until the alarm reports it, and what the control plane answered, so a number already known
// to send does not report every delivered status again.

const STATE_KEY = "capabilities";
/** Error 368 is kept apart: the condensed send evidence keeps only the latest status, and a delivered one would hide it. */
const META_368_KEY = "meta_368_at";
export const META_368 = "368";
const RECEIVE_TYPES = new Set(["reply", "message", "echo", "message_echo"]);

interface Stored {
  /** CONNECTED_AT of the connection `known` and `pending` belong to: a reconnect resets the control plane's. */
  connectedAt: string | null;
  known: KnownCapabilities | null;
  pending: CapabilityEvidence | null;
}

function read(sql: SqlStorage): Stored {
  const row = sql.exec(`SELECT value FROM ops_state WHERE key = ?`, STATE_KEY).toArray()[0];
  return row ? (JSON.parse(String(row.value)) as Stored) : { connectedAt: null, known: null, pending: null };
}

function write(sql: SqlStorage, stored: Stored): void {
  sql.exec(
    `INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    STATE_KEY,
    JSON.stringify(stored),
  );
}

function knownFor(stored: Stored, connectedAt: string | null): KnownCapabilities | null {
  return stored.connectedAt === connectedAt ? stored.known : null;
}

/** Whether `send` would change what the control plane holds. */
function isNews(send: SendEvidence, known: KnownCapabilities | null): boolean {
  if (send.state === "verified") return known?.send !== "verified";
  return known?.send !== "blocked" || known.blockCode !== send.blockCode;
}

/** Keeps what is news; true when anything was added for the alarm to report. */
export function noteCapabilities(sql: SqlStorage, connectedAt: string | null, found: CapabilityEvidence): boolean {
  const stored = read(sql);
  const known = knownFor(stored, connectedAt);
  const current = stored.connectedAt === connectedAt;
  const pending = (current && stored.pending) || { receivedAt: null, send: null };
  let changed = false;
  if (found.receivedAt !== null && !known?.receive && pending.receivedAt === null) {
    pending.receivedAt = found.receivedAt;
    changed = true;
  }
  if (found.send && isNews(found.send, known) && (!pending.send || found.send.at >= pending.send.at)) {
    pending.send = found.send;
    changed = true;
  }
  if (changed) write(sql, { connectedAt, known, pending });
  return changed;
}

/**
 * The evidence in a batch of events: a message or echo proves receiving; a `delivered` or
 * `read` status of a send Eccos made proves sending, and a `failed` one with an account or
 * billing code blocks it. Only statuses that would be news cost a lookup.
 */
export function noteEventCapabilities(
  sql: SqlStorage,
  connectedAt: string | null,
  events: WhatsAppCallbackEvent[],
  now: number,
): boolean {
  const known = knownFor(read(sql), connectedAt);
  const found: CapabilityEvidence = { receivedAt: null, send: null };
  let noted368 = false;
  for (const ev of events) {
    if (RECEIVE_TYPES.has(ev.type)) found.receivedAt ??= now;
    if (ev.type === "failed" && String(ev.errorCode) === META_368 && ownsSend(sql, ev.transportMessageId)) {
      noted368 = noteMeta368(sql, ev.at) || noted368;
    }
    const status = statusEvidence(ev);
    if (!status || !isNews(status.send, known) || (found.send && found.send.at > status.send.at)) continue;
    if (ownsSend(sql, status.wamid)) found.send = status.send;
  }
  return ((found.receivedAt !== null || found.send !== null) && noteCapabilities(sql, connectedAt, found)) || noted368;
}

/** Keeps the latest error 368 on an own send for the alarm to report (`bulk-pause.ts`); true when it is new. */
export function noteMeta368(sql: SqlStorage, at: number): boolean {
  const pending = pendingMeta368(sql);
  if (pending !== null && pending >= at) return false;
  sql.exec(
    `INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    META_368_KEY,
    String(at),
  );
  return true;
}

export function pendingMeta368(sql: SqlStorage): number | null {
  const row = sql.exec(`SELECT value FROM ops_state WHERE key = ?`, META_368_KEY).toArray()[0];
  return row ? Number(row.value) : null;
}

/** Drops the reported 368, unless a newer one was noted meanwhile. */
export function settleMeta368(sql: SqlStorage, reported: number): void {
  sql.exec(`DELETE FROM ops_state WHERE key = ? AND value = ?`, META_368_KEY, String(reported));
}

function statusEvidence(ev: WhatsAppCallbackEvent): { wamid: string; send: SendEvidence } | null {
  if (ev.type === "delivered" || ev.type === "read") {
    return { wamid: ev.transportMessageId, send: { state: "verified", at: ev.at, blockCode: null } };
  }
  if (ev.type !== "failed") return null;
  const blockCode = sendBlockCode(ev.errorCode);
  return blockCode ? { wamid: ev.transportMessageId, send: { state: "blocked", at: ev.at, blockCode } } : null;
}

function ownsSend(sql: SqlStorage, wamid: string): boolean {
  return sql
    .exec(`SELECT 1 FROM outbound_messages WHERE transport_message_id = ? AND status = 'sent' LIMIT 1`, wamid)
    .toArray().length > 0;
}

/** What waits to be reported; evidence noted before a reconnect is dropped. */
export function pendingCapabilities(sql: SqlStorage, connectedAt: string | null): CapabilityEvidence | null {
  const stored = read(sql);
  return stored.connectedAt === connectedAt ? stored.pending : null;
}

/** Stores the control plane's answer to `reported`; evidence noted meanwhile stays pending. */
export function settleCapabilities(
  sql: SqlStorage,
  connectedAt: string | null,
  reported: CapabilityEvidence,
  known: KnownCapabilities | null,
): void {
  const stored = read(sql);
  const unchanged = JSON.stringify(stored.pending) === JSON.stringify(reported);
  write(sql, { connectedAt, known, pending: unchanged ? null : stored.pending });
}

/** What this WABA's stored history shows, for the operator's backfill (`capability-backfill.ts`). */
export interface CapabilityFacts {
  /** Latest live message or echo from a customer's conversation. */
  receivedAt: number | null;
  /** Latest own send Meta delivered or read. */
  deliveredAt: number | null;
  /** Latest own send refused, at once or by a `failed` status, with an account or billing code. */
  block: { code: string; at: number } | null;
  /** The account's activation noted on this connection (funnel.ts), if any. */
  activation: { trigger: ActivationTrigger; at: number } | null;
  pendingScheduled: number;
  runningBroadcasts: number;
}

/** `relay`: the account keeps no conversations, so the same facts come from the events and the sends. */
export function capabilityFacts(sql: SqlStorage, activation: CapabilityFacts["activation"], relay: boolean): CapabilityFacts {
  const codes = SEND_BLOCK_CODE_LIST.join(", ");
  const quotedCodes = SEND_BLOCK_CODE_LIST.map((code) => `'${code}'`).join(", ");
  const one = (query: string) => sql.exec(query).toArray()[0];
  const received = one(
    relay
      ? `SELECT MAX(json_extract(payload, '$.at')) AS at FROM inbound_events WHERE type IN ('reply', 'message', 'echo', 'message_echo')`
      : `SELECT MAX(at) AS at FROM messages WHERE origin = 'live' AND direction IN ('in', 'echo')`,
  );
  const delivered = relay
    ? { at: relayDeliveredSendAt(sql) }
    : one(`SELECT MAX(at) AS at FROM messages WHERE origin = 'live' AND direction = 'out' AND status IN ('delivered', 'read')`);
  const blocks = [
    one(
      relay
        ? `SELECT json_extract(e.payload, '$.errorCode') AS code, o.created_at AS at FROM inbound_events e
             JOIN outbound_messages o ON o.transport_message_id = e.transport_message_id
           WHERE e.type = 'failed' AND json_extract(e.payload, '$.errorCode') IN (${quotedCodes}) ORDER BY o.created_at DESC LIMIT 1`
        : `SELECT error AS code, at FROM messages WHERE origin = 'live' AND direction = 'out' AND status = 'failed'
             AND error IN (${quotedCodes}) ORDER BY at DESC LIMIT 1`,
    ),
    one(
      `SELECT CASE WHEN json_extract(error, '$.error.code') IN (${codes}) THEN json_extract(error, '$.error.code')
                   ELSE json_extract(error, '$.error.error_subcode') END AS code, created_at AS at
       FROM outbound_messages
       WHERE status = 'failed' AND json_valid(error)
         AND (json_extract(error, '$.error.code') IN (${codes}) OR json_extract(error, '$.error.error_subcode') IN (${codes}))
       ORDER BY id DESC LIMIT 1`,
    ),
  ]
    .filter((row) => row !== undefined)
    .map((row) => ({ code: String(row.code), at: Number(row.at) }))
    .sort((a, b) => b.at - a.at);
  const count = (query: string) => Number(one(query)?.n ?? 0);
  return {
    receivedAt: received?.at == null ? null : Number(received.at),
    deliveredAt: delivered?.at == null ? null : Number(delivered.at),
    block: blocks[0] ?? null,
    activation,
    pendingScheduled: count(`SELECT COUNT(*) AS n FROM scheduled_sends WHERE status IN ('pending', 'sending')`),
    runningBroadcasts: count(`SELECT COUNT(*) AS n FROM broadcasts WHERE status = 'running'`),
  };
}
