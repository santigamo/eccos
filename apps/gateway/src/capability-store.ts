import { type CapabilityEvidence, isSendState, type KnownCapabilities } from "./capabilities";

// The control plane's record of what each WABA has proven it can do (capabilities.ts).
// The data plane reports evidence; only an active WABA takes it.

export const CAPABILITY_COLUMNS = {
  receive_verified_at: "INTEGER",
  send_state: "TEXT NOT NULL DEFAULT 'unverified'",
  send_changed_at: "INTEGER",
  send_block_code: "TEXT",
  send_suspect: "INTEGER NOT NULL DEFAULT 0",
} as const;

export const CAPABILITY_COLUMN_LIST = Object.keys(CAPABILITY_COLUMNS).join(", ");

/** For the registration upserts: a new connection has proven nothing yet. */
export const CAPABILITY_RESET =
  "receive_verified_at = NULL, send_state = 'unverified', send_changed_at = NULL, send_block_code = NULL, send_suspect = 0";

/**
 * Applies a report. Receive is written once. Send moves only on evidence at least as new as
 * its last change, so a late status cannot undo a newer one. `verified` is true when this
 * report is what verified sending. Null for an unknown WABA.
 */
export function recordCapabilityEvidence(
  sql: SqlStorage,
  wabaId: string,
  evidence: CapabilityEvidence,
): { known: KnownCapabilities; verified: boolean } | null {
  if (evidence.receivedAt !== null) {
    sql.exec(
      `UPDATE wabas SET receive_verified_at = ? WHERE waba_id = ? AND status = 'active' AND receive_verified_at IS NULL`,
      evidence.receivedAt,
      wabaId,
    );
  }
  let verified = false;
  const send = evidence.send;
  if (send?.state === "verified") {
    verified =
      sql.exec(
        `UPDATE wabas SET send_state = 'verified', send_changed_at = ?, send_block_code = NULL, send_suspect = 0
         WHERE waba_id = ? AND status = 'active' AND send_state <> 'verified' AND ? >= COALESCE(send_changed_at, 0)`,
        send.at,
        wabaId,
        send.at,
      ).rowsWritten > 0;
  } else if (send?.state === "blocked") {
    sql.exec(
      `UPDATE wabas SET send_state = 'blocked', send_changed_at = ?, send_block_code = ?
       WHERE waba_id = ? AND status = 'active' AND (send_state <> 'blocked' OR send_block_code IS NOT ?)
         AND ? >= COALESCE(send_changed_at, 0)`,
      send.at,
      send.blockCode,
      wabaId,
      send.blockCode,
      send.at,
    );
  }
  const row = sql
    .exec("SELECT receive_verified_at, send_state, send_block_code FROM wabas WHERE waba_id = ?", wabaId)
    .toArray()[0];
  if (!row) return null;
  return {
    known: {
      receive: row.receive_verified_at !== null,
      send: isSendState(row.send_state) ? row.send_state : "unverified",
      blockCode: (row.send_block_code as string | null) ?? null,
    },
    verified,
  };
}

/** At provisioning success: a coexistence sync refused with a permission error hints that sends will be too. */
export function markSendSuspect(sql: SqlStorage, wabaId: string, suspect: boolean): void {
  sql.exec(
    "UPDATE wabas SET send_suspect = CASE WHEN send_state = 'verified' THEN 0 ELSE ? END WHERE waba_id = ?",
    suspect ? 1 : 0,
    wabaId,
  );
}
