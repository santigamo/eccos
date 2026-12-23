// The operator's policy suspension of one WABA: its sends answer `waba_suspended`, while receiving,
// forwarding and the account's other WABAs go on. Its own table, not columns on `wabas`, so
// removing or reconnecting the WABA, from any account, never lifts it: only the operator does
// (`GatewayRPC.setWabaSuspension`).

export const WABA_SUSPENDED = "waba_suspended";

export const WABA_SUSPENDED_SEND_ERROR = "this WABA is suspended, so it cannot send messages";

export const WABA_SUSPENSIONS_SCHEMA = `CREATE TABLE IF NOT EXISTS waba_suspensions (
  waba_id      TEXT PRIMARY KEY,
  reason       TEXT NOT NULL,
  suspended_at INTEGER NOT NULL
);`;

export function wabaSuspensionOf(sql: SqlStorage, wabaId: string): { reason: string; at: number } | null {
  const row = sql.exec("SELECT reason, suspended_at FROM waba_suspensions WHERE waba_id = ?", wabaId).toArray()[0];
  return row ? { reason: row.reason as string, at: Number(row.suspended_at) } : null;
}

/** Another reason for a WABA already suspended keeps its date; a null reason lifts the suspension. */
export function storeWabaSuspension(sql: SqlStorage, wabaId: string, reason: string | null, now: number): void {
  if (reason === null) {
    sql.exec("DELETE FROM waba_suspensions WHERE waba_id = ?", wabaId);
    return;
  }
  sql.exec(
    `INSERT INTO waba_suspensions (waba_id, reason, suspended_at) VALUES (?, ?, ?)
     ON CONFLICT(waba_id) DO UPDATE SET reason = excluded.reason`,
    wabaId,
    reason,
    now,
  );
}
