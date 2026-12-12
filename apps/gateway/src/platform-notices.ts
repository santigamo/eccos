import type { WabaDisconnectReason } from "@eccos/gateway-contract";

// Platform notices tell the account's webhook that a WABA connected or disconnected, or that Meta
// changed one of its templates' status. They are not `WhatsAppCallbackEvent`s: the control plane
// queues one in the transaction that changes the WABA (or as Meta's webhook arrives), hands it to
// the WABA's Durable Object, and the cron retries what did not get there. The object queues it as
// a batch of its own in `deliveries`.

export type PlatformNotice =
  | {
      type: "waba_connected";
      at: number;
      reference: string | null;
      sessionId?: string;
      /** The reference the connect session asked for, when the WABA already had another. */
      referenceConflict?: string;
      phones: { phoneNumberId: string; displayPhoneNumber: string }[];
    }
  | { type: "waba_disconnected"; at: number; reason: WabaDisconnectReason }
  | {
      type: "template_status";
      at: number;
      templateId: string;
      name: string;
      language: string;
      /** Meta's event, verbatim: `APPROVED`, `REJECTED`, `PAUSED`, `DISABLED`, `FLAGGED`... */
      status: string;
      reason?: string;
    };

export const WABA_NOTICE_HANDOFFS_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_notice_handoffs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  waba_id    TEXT NOT NULL,
  notice     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);`;

export function queueNotice(sql: SqlStorage, accountId: string, wabaId: string, notice: PlatformNotice): void {
  sql.exec(
    "INSERT INTO waba_notice_handoffs (account_id, waba_id, notice, created_at) VALUES (?, ?, ?, ?)",
    accountId,
    wabaId,
    JSON.stringify(notice),
    notice.at,
  );
}

/**
 * Queues `waba_connected` for the WABA as it is stored now. `viaSession` carries the connect
 * session that registered it, and the reference that session asked for when it lost to another.
 */
export function queueConnected(sql: SqlStorage, wabaId: string, at: number, viaSession: boolean): void {
  const row = sql
    .exec("SELECT account_id, reference, session_id, session_reference FROM wabas WHERE waba_id = ?", wabaId)
    .toArray()[0];
  if (!row) return;
  const reference = (row.reference as string | null) ?? null;
  const sessionId = viaSession ? ((row.session_id as string | null) ?? null) : null;
  const asked = sessionId ? ((row.session_reference as string | null) ?? null) : null;
  const phones = sql
    .exec("SELECT phone_number_id, display_phone_number FROM phones WHERE waba_id = ? ORDER BY phone_number_id", wabaId)
    .toArray()
    .map((p) => ({ phoneNumberId: p.phone_number_id as string, displayPhoneNumber: (p.display_phone_number as string) ?? "" }));
  queueNotice(sql, row.account_id as string, wabaId, {
    type: "waba_connected",
    at,
    reference,
    ...(sessionId ? { sessionId } : {}),
    ...(asked && asked !== reference ? { referenceConflict: asked } : {}),
    phones,
  });
}

/** Removing the WABA drops the notices it had not handed over yet. */
export function cancelNotices(sql: SqlStorage, wabaId: string): void {
  sql.exec("DELETE FROM waba_notice_handoffs WHERE waba_id = ?", wabaId);
}
