import { createHash } from "node:crypto";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { metaErrorCodes } from "@eccos/core/send";
import type { StorageMode } from "@eccos/gateway-contract";
import { SMB_APP_DATA_HISTORY_SHARING_OFF_CODE } from "./meta/smb-app-data";
import { syncItems } from "./history";

// Relay-only storage: an account whose events are forwarded and whose sends go out, with no
// conversation, contact or media kept. The account's row in the control plane holds the mode; each
// write to a WABA's Durable Object carries it, and the object keeps a stamped copy for its alarm.

/** What reads and bulk sends answer, with HTTP 409, in an account that keeps no content. */
export const RELAY_ONLY = "relay_only";

/** Undelivered, failed and held content is dropped this long after Eccos received it. */
export const RELAY_CONTENT_MAX_AGE_MS = 72 * 60 * 60 * 1000;

export type { StorageMode };

/** An account's mode. `revision` grows with every change, so a request already in flight cannot bring an older one back. */
export interface StorageStamp {
  accountId: string;
  mode: StorageMode;
  revision: number;
}

export const STORAGE_COLUMNS = {
  storage_mode: "TEXT NOT NULL DEFAULT 'full'",
  storage_revision: "INTEGER NOT NULL DEFAULT 0",
} as const;

/** The account's mode, from the control plane's own tables. Throws rather than guess one. */
export function storageOf(sql: SqlStorage, accountId: string): StorageStamp {
  const row = sql.exec("SELECT storage_mode, storage_revision FROM accounts WHERE account_id = ?", accountId).toArray()[0];
  const mode = row?.storage_mode;
  if (mode !== "full" && mode !== "relay") throw new Error(`account "${accountId}" has no valid storage mode`);
  return { accountId, mode, revision: Number(row?.storage_revision) };
}

const STAMP_KEY = "storage";

/** The mode stamped in a WABA's object; null until the first write that carries one. */
export function stampedStorage(sql: SqlStorage): StorageStamp | null {
  const row = sql.exec("SELECT value FROM ops_state WHERE key = ?", STAMP_KEY).toArray()[0];
  return row ? (JSON.parse(String(row.value)) as StorageStamp) : null;
}

/** Whether a mode the control plane sent is relay-only. One deployed before the modes existed sends none: full. */
export function isRelayOnly(storage: StorageStamp | null | undefined): boolean {
  return storage?.mode === "relay";
}

/**
 * The mode a write runs in. The owner's newer revision replaces the stamp. A mode from an account
 * that is not the object's `owner` (a handover in progress) is never stamped, and that write runs
 * in the stricter of the two.
 */
export function resolveStorage(sql: SqlStorage, owner: string | null, incoming?: StorageStamp): StorageMode {
  const stamped = stampedStorage(sql);
  // Neither given nor stamped is full, unstamped: nothing can turn relay-only on yet, and a deploy mixes versions
  // for some seconds. The release that adds the switch makes a missing mode an error again.
  if (!incoming) return stamped?.mode ?? "full";
  if (owner !== null && owner !== incoming.accountId) {
    return stamped?.mode === "relay" ? "relay" : incoming.mode;
  }
  if (stamped?.accountId === incoming.accountId && stamped.revision >= incoming.revision) return stamped.mode;
  sql.exec(
    "INSERT INTO ops_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    STAMP_KEY,
    JSON.stringify(incoming),
  );
  return incoming.mode;
}

/** What `inbound_events` keeps of an event: no number, name or text. */
export function eventProjection(ev: WhatsAppCallbackEvent): Record<string, unknown> {
  return {
    type: ev.type,
    at: ev.at,
    ...("transportMessageId" in ev ? { transportMessageId: ev.transportMessageId } : {}),
    ...("messageId" in ev ? { messageId: ev.messageId } : {}),
    ...(ev.phoneNumberId ? { phoneNumberId: ev.phoneNumberId } : {}),
    ...("messageType" in ev ? { messageType: ev.messageType } : {}),
    ...("errorCode" in ev && ev.errorCode ? { errorCode: ev.errorCode } : {}),
  };
}

/** A send's error with only its codes and trace id: Meta's text can repeat the recipient. The envelope stays, so its readers do not change. */
export function cutSendError(error: unknown): { error: Record<string, unknown> } {
  const { errorCode, errorSubcode } = metaErrorCodes(error);
  const trace = (error as { error?: { fbtrace_id?: unknown } } | null)?.error?.fbtrace_id;
  return {
    error: {
      ...(errorCode !== null ? { code: errorCode } : {}),
      ...(errorSubcode !== null ? { error_subcode: errorSubcode } : {}),
      ...(typeof trace === "string" ? { fbtrace_id: trace } : {}),
    },
  };
}

/** A client's send key as stored: it is free text and may name the recipient. The space, which no client key can hold
 * (`isIdempotencyKey`), keeps it apart from a key that is itself a hash. Synchronous, so a claim stays one turn. */
export function sendKeyHash(key: string): string {
  return `sha256 ${createHash("sha256").update(key).digest("hex")}`;
}

/** A send key's stored answer without Meta's text, in both its shapes: the API's `{status, body}` and the console's `{ok, code, detail}`. */
export function cutSendResult(result: string): string {
  const stored = JSON.parse(result) as { body?: { error?: unknown }; detail?: unknown };
  if (stored.body?.error !== undefined) stored.body.error = cutSendError(stored.body.error);
  if (stored.detail !== undefined) stored.detail = null;
  return JSON.stringify(stored);
}

/** Drops the content past `RELAY_CONTENT_MAX_AGE_MS`; returns how many batches lost theirs. A failed row stays, emptied, as evidence of the delivery. */
export function expireRelayContent(sql: SqlStorage, now: number): number {
  const cutoff = now - RELAY_CONTENT_MAX_AGE_MS;
  return (
    sql.exec("DELETE FROM deliveries WHERE status IN ('pending', 'held') AND created_at < ? RETURNING id", cutoff).toArray().length +
    sql.exec("UPDATE deliveries SET payload = '' WHERE status = 'failed' AND payload != '' AND created_at < ? RETURNING id", cutoff).toArray().length +
    sql.exec("DELETE FROM held_webhooks WHERE held_at < ? RETURNING id", cutoff).toArray().length
  );
}

/** When the oldest content still stored expires; null when there is none. */
export function nextRelayExpiry(sql: SqlStorage): number | null {
  const { at } = sql
    .exec(
      `SELECT MIN(at) AS at FROM (
         SELECT MIN(created_at) AS at FROM deliveries WHERE status = 'failed' AND payload != ''
         UNION ALL SELECT MIN(created_at) FROM deliveries WHERE status IN ('pending', 'held')
         UNION ALL SELECT MIN(held_at) FROM held_webhooks)`,
    )
    .one();
  return at === null ? null : Number(at) + RELAY_CONTENT_MAX_AGE_MS + 1;
}

/** When the newest send Meta later reported delivered or read went out, without the conversation store. */
export function relayDeliveredSendAt(sql: SqlStorage): number | null {
  const row = sql
    .exec(
      `SELECT o.created_at FROM outbound_messages o
       WHERE o.status = 'sent' AND EXISTS (SELECT 1 FROM inbound_events e
         WHERE e.transport_message_id = o.transport_message_id AND e.type IN ('delivered', 'read'))
       ORDER BY o.created_at DESC LIMIT 1`,
    )
    .toArray()[0];
  return row ? Number(row.created_at) : null;
}

/** Whether a sync webhook, whose content is dropped, says the business does not share its history. */
export function refusesHistorySharing(payload: unknown, wabaId: string): boolean {
  return syncItems(payload, wabaId).some((item) => item.kind === "error" && item.code === SMB_APP_DATA_HISTORY_SHARING_OFF_CODE);
}
