import { getControlPlaneStub } from "./control-plane-stub";
import { sendOpsAlert } from "./ops-alert";

// Meta adding this app to a WABA no account registers: an Embedded Signup that finished at Meta
// while the console never got its code. The cron alerts the operator once (eccos-lhbg.1).

export const ORPHAN_PARTNER_EVENTS: ReadonlySet<string> = new Set(["PARTNER_ADDED", "PARTNER_APP_INSTALLED"]);

// Healthy signups get PARTNER_ADDED 32 s to 7 min before the code exchange registers the WABA,
// so a shorter delay false-alarms.
export const ORPHAN_ALERT_DELAY_MS = 30 * 60_000;
export const ORPHAN_KEEP_MS = 7 * 24 * 3600_000;
const MAX_CANDIDATES = 10;

export const ORPHAN_PARTNERS_SCHEMA = `CREATE TABLE IF NOT EXISTS orphan_partners (
  waba_id    TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,
  last_event TEXT NOT NULL,
  candidates TEXT NOT NULL,
  alerted_at INTEGER
);`;

export interface OrphanPartner {
  wabaId: string;
  firstSeen: number;
  lastEvent: string;
  /** Accounts with an unconsumed connect state when Meta's events arrived. */
  candidates: string[];
}

/**
 * Upserts the WABA unless an account registers it. Candidates are taken now, while the states
 * still live: a connect state lives two hours (`CONNECT_STATE_TTL_SECONDS`), so the live
 * unconsumed ones are the attempts of the two hours before.
 */
export function recordOrphanPartner(sql: SqlStorage, wabaId: string, event: string, now: number): boolean {
  if (sql.exec("SELECT 1 FROM wabas WHERE waba_id = ?", wabaId).toArray().length > 0) return false;
  const live = sql
    .exec("SELECT DISTINCT account_id FROM connect_states WHERE consumed_at IS NULL AND expires_at > ?", now)
    .toArray()
    .map((row) => String(row.account_id));
  const stored = sql.exec("SELECT candidates FROM orphan_partners WHERE waba_id = ?", wabaId).toArray()[0];
  const earlier = stored ? (JSON.parse(String(stored.candidates)) as string[]) : [];
  const candidates = [...new Set([...earlier, ...live])].sort().slice(0, MAX_CANDIDATES);
  sql.exec(
    `INSERT INTO orphan_partners (waba_id, first_seen, last_event, candidates) VALUES (?, ?, ?, ?)
     ON CONFLICT(waba_id) DO UPDATE SET last_event = excluded.last_event, candidates = excluded.candidates`,
    wabaId,
    now,
    event,
    JSON.stringify(candidates),
  );
  return true;
}

export function clearOrphanPartner(sql: SqlStorage, wabaId: string): void {
  sql.exec("DELETE FROM orphan_partners WHERE waba_id = ?", wabaId);
}

/** Purges old and since-registered rows, then stamps and returns the ones due their one alert. */
export function claimOrphanAlerts(sql: SqlStorage, now: number): OrphanPartner[] {
  sql.exec(
    "DELETE FROM orphan_partners WHERE first_seen <= ? OR waba_id IN (SELECT waba_id FROM wabas)",
    now - ORPHAN_KEEP_MS,
  );
  return sql
    .exec(
      `UPDATE orphan_partners SET alerted_at = ? WHERE alerted_at IS NULL AND first_seen <= ?
       RETURNING waba_id, first_seen, last_event, candidates`,
      now,
      now - ORPHAN_ALERT_DELAY_MS,
    )
    .toArray()
    .map((row) => ({
      wabaId: String(row.waba_id),
      firstSeen: Number(row.first_seen),
      lastEvent: String(row.last_event),
      candidates: JSON.parse(String(row.candidates)) as string[],
    }));
}

/** The cron's pass: one operator alert per WABA still unregistered past the delay. */
export async function alertOrphanPartners(env: Env, now = Date.now()): Promise<void> {
  for (const orphan of await getControlPlaneStub(env).claimOrphanPartnerAlerts(now)) {
    const candidates = orphan.candidates.join(", ") || "none";
    const result = await sendOpsAlert(
      env,
      `Eccos: Meta added the app to WABA ${orphan.wabaId} (${orphan.lastEvent}), first seen ${new Date(orphan.firstSeen).toISOString()}, and no account registered it in 30 minutes. A signup probably lost its code. Accounts with an open connect attempt: ${candidates}. Logs: orphan_partner_recorded.`,
    );
    console.log(
      JSON.stringify({ level: "warn", event: "orphan_partner_alert", wabaId: orphan.wabaId, metaEvent: orphan.lastEvent, firstSeen: orphan.firstSeen, candidates: orphan.candidates, result }),
    );
  }
}
