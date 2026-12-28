import { metaErrorCodes } from "@eccos/core/send";
import { SEND_BLOCK_CODE_LIST } from "@eccos/gateway-contract/closed-lists";
import type { ProactiveAlert, ProactiveAlertCategory, ProactiveAlertRef } from "@eccos/gateway-contract/proactive-alerts";
import { firstDisconnectedPhone, hasDisconnectedPhone } from "./phone-status";

/**
 * Proactive alerts (eccos-vocc.14, docs/operations.md "Proactive alerts"): the cron finds
 * the Meta blockers below, and each becomes a console banner and one email. Codes, ids and
 * counts only: nothing here reads a message body or a recipient.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** At most one alert (banner and email) per WABA and category in this long. */
export const ALERT_REPEAT_MS = 7 * DAY;

/** WhatsApp's spam restriction on the Business app lasts 24 h and lifts on its own. */
export const RESTRICTION_MS = DAY;
export const ACCESS_DENIED_CODE = "131005";
/**
 * A burst of the Business app's own messages (at least `ECHO_BURST_MIN` within any hour) is what
 * trips the restriction. Meta restricts right after it, but the first Cloud API send can come
 * much later, so the burst is looked for in the day before the first `#131005`.
 */
export const ECHO_BURST_WINDOW_MS = HOUR;
export const ECHO_BURST_MIN = 20;
export const ECHO_BURST_LOOKBACK_MS = DAY;
/** A `#131005` streak whose latest refusal is older than this says nothing about today. */
export const ACCESS_DENIED_RECENT_MS = 7 * DAY;

/**
 * Sustained forwarding failure. One dead letter already means six refused attempts across
 * about 65 minutes (`backoffMs`), so a single one can be a deploy or a blip: three in a
 * row with no delivery between them, the latest within a day, cannot. A batch still
 * pending with failed attempts after 6 hours is the circuit holding everything back; the 6 hours
 * run from its retry cycle's first failure (`retry_started_at`), never from its arrival, which a
 * hold or a manual retry keeps.
 */
export const WEBHOOK_FAILED_RUN = 3;
export const WEBHOOK_RECENT_MS = DAY;
export const WEBHOOK_LATE_MS = 6 * HOUR;

/**
 * Two Meta-reported connect errors within a week, with no connection after them. Each must be
 * charged to a connect attempt the gateway started (an unexpired `connect_states` row not
 * charged yet), so failures never outnumber real starts; one per Meta session; at most
 * `CONNECT_FAILURES_MAX` kept per account.
 */
export const CONNECT_FAILURES_MIN = 2;
export const CONNECT_FAILURES_MAX = 10;
export const CONNECT_FAILURE_WINDOW_MS = 7 * DAY;

/** `PROACTIVE_ALERTS_ENABLED=true` turns the whole feature on; anything else is off. */
export function proactiveAlertsOn(env: Pick<Env, "PROACTIVE_ALERTS_ENABLED">): boolean {
  return env.PROACTIVE_ALERTS_ENABLED === "true";
}

/** `waba_id = ''` holds an account-wide alert, so the primary key needs no NULL. */
export const PROACTIVE_ALERTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS proactive_alerts (
    account_id   TEXT NOT NULL,
    waba_id      TEXT NOT NULL,
    category     TEXT NOT NULL,
    code         TEXT,
    raised_at    INTEGER NOT NULL,
    cleared_at   INTEGER,
    dismissed_at INTEGER,
    PRIMARY KEY (account_id, waba_id, category)
  );`,
  `CREATE TABLE IF NOT EXISTS connect_failures (
    account_id TEXT NOT NULL,
    at         INTEGER NOT NULL,
    code       TEXT NOT NULL,
    state      TEXT NOT NULL,
    session_id TEXT
  );`,
  "CREATE INDEX IF NOT EXISTS idx_connect_failures ON connect_failures (account_id, at);",
];

/** What one WABA's data plane knows that the control plane does not. */
export interface AlertFacts {
  /** The `#131005` refusals since the last delivered send: the first, the latest, and whether an echo burst came before the first. */
  accessDenied: { firstAt: number; lastAt: number; echoBurst: boolean } | null;
  webhookFailing: boolean;
}

/** An echo burst means the 24 h restriction: alert only once a refusal outlives it. Without one, alert at once. */
export function accessDeniedAlert(facts: AlertFacts["accessDenied"]): boolean {
  if (!facts) return false;
  return !facts.echoBurst || facts.lastAt - facts.firstAt >= RESTRICTION_MS;
}

/** The data plane's reads behind `AlertFacts`, each through an existing index. */
export function readAlertFacts(sql: SqlStorage, hasTarget: boolean, lastDeliveredAt: number | null, now: number): AlertFacts {
  return { accessDenied: readAccessDenied(sql, lastDeliveredAt, now), webhookFailing: hasTarget && readWebhookFailing(sql, now) };
}

/** The SQL pre-filter (`LIKE '%131005%'`) narrows the rows; this confirms the code. */
function isAccessDenied(error: SqlStorageValue | undefined): boolean {
  if (typeof error !== "string") return false;
  try {
    const { errorCode } = metaErrorCodes(JSON.parse(error));
    return String(errorCode) === ACCESS_DENIED_CODE;
  } catch {
    return false;
  }
}

/** First and latest refusal through `idx_outbound_failed`, each scan stopping at its first match. */
function readAccessDenied(sql: SqlStorage, lastDeliveredAt: number | null, now: number): AlertFacts["accessDenied"] {
  const since = Math.max(lastDeliveredAt ?? 0, now - ACCESS_DENIED_RECENT_MS);
  const find = (order: "ASC" | "DESC"): number | null => {
    for (const row of sql.exec(
      `SELECT error, created_at FROM outbound_messages WHERE status = 'failed' AND created_at > ? AND error LIKE ? ORDER BY created_at ${order}`,
      since,
      `%${ACCESS_DENIED_CODE}%`,
    )) {
      if (isAccessDenied(row.error)) return Number(row.created_at);
    }
    return null;
  };
  const lastAt = find("DESC");
  if (lastAt === null) return null;
  const firstAt = find("ASC") ?? lastAt;
  const echoes = sql
    .exec(
      "SELECT received_at FROM inbound_events WHERE received_at >= ? AND received_at <= ? AND type IN ('message_echo', 'echo') ORDER BY received_at",
      firstAt - ECHO_BURST_LOOKBACK_MS,
      firstAt,
    )
    .toArray()
    .map((row) => Number(row.received_at));
  return { firstAt, lastAt, echoBurst: hasBurst(echoes) };
}

/** Any `ECHO_BURST_WINDOW_MS` holding `ECHO_BURST_MIN` of the sorted times. */
export function hasBurst(times: number[]): boolean {
  for (let end = ECHO_BURST_MIN - 1; end < times.length; end++) {
    if ((times[end] as number) - (times[end - ECHO_BURST_MIN + 1] as number) <= ECHO_BURST_WINDOW_MS) return true;
  }
  return false;
}

function readWebhookFailing(sql: SqlStorage, now: number): boolean {
  const late = sql.exec("SELECT MIN(retry_started_at) AS at FROM deliveries WHERE status = 'pending' AND attempts > 0").one().at;
  if (late != null && Number(late) < now - WEBHOOK_LATE_MS) return true;
  const last = sql
    .exec("SELECT status, finished_at FROM deliveries WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT ?", WEBHOOK_FAILED_RUN)
    .toArray();
  return (
    last.length === WEBHOOK_FAILED_RUN &&
    last.every((row) => row.status === "failed") &&
    Number(last[0]?.finished_at) >= now - WEBHOOK_RECENT_MS
  );
}

/** One alert whose condition holds now. `wabaId` is '' for an account-wide one. */
export interface AlertCondition {
  accountId: string;
  wabaId: string;
  category: ProactiveAlertCategory;
  code: string | null;
}

/**
 * Every condition that holds for the eligible accounts. `facts` maps an active WABA to what
 * its data plane said; a WABA missing from it was not read, so its two data-plane
 * categories are neither raised nor cleared (`unknown`).
 */
export function alertConditions(
  sql: SqlStorage,
  accounts: ReadonlySet<string>,
  facts: ReadonlyMap<string, AlertFacts>,
  now: number,
): { present: AlertCondition[]; unknown: Set<string> } {
  const present: AlertCondition[] = [];
  const unknown = new Set<string>();
  const wabas = sql.exec("SELECT account_id, waba_id, status, send_state, send_block_code, disconnect_reason FROM wabas").toArray();
  for (const row of wabas) {
    const accountId = String(row.account_id);
    if (!accounts.has(accountId)) continue;
    const wabaId = String(row.waba_id);
    const add = (category: ProactiveAlertCategory, code: string | null) => present.push({ accountId, wabaId, category, code });
    if (row.status === "disconnected" || row.status === "failed") {
      add("waba_disconnected", (row.disconnect_reason as string | null) ?? null);
      continue;
    }
    if (row.status !== "active") continue;
    if (hasDisconnectedPhone(sql, wabaId)) {
      add("waba_disconnected", "coexistence_lapsed");
    }
    if (row.send_state === "blocked" && (SEND_BLOCK_CODE_LIST as readonly unknown[]).includes(row.send_block_code)) {
      add("send_blocked", String(row.send_block_code));
    }
    const known = facts.get(wabaId);
    if (!known) {
      unknown.add(wabaId);
      continue;
    }
    if (accessDeniedAlert(known.accessDenied)) add("access_denied", ACCESS_DENIED_CODE);
    if (known.webhookFailing) add("webhook_failing", null);
  }
  for (const accountId of accounts) {
    const failure = connectFailure(sql, accountId, now);
    if (failure) present.push({ accountId, wabaId: "", category: "connect_failed", code: failure });
  }
  return { present, unknown };
}

/** The latest code once `CONNECT_FAILURES_MIN` errors came after the account's last connection, within the window. */
function connectFailure(sql: SqlStorage, accountId: string, now: number): string | null {
  const connected = sql.exec("SELECT MAX(last_connected_at) AS at FROM wabas WHERE account_id = ?", accountId).one().at;
  const since = Math.max(Number(connected ?? 0), now - CONNECT_FAILURE_WINDOW_MS);
  const rows = sql
    .exec("SELECT code FROM connect_failures WHERE account_id = ? AND at > ? ORDER BY at DESC", accountId, since)
    .toArray();
  return rows.length >= CONNECT_FAILURES_MIN ? String(rows[0]?.code) : null;
}

const DATA_PLANE: ReadonlySet<ProactiveAlertCategory> = new Set(["access_denied", "webhook_failing"]);

/**
 * Raises, reopens and clears. A condition with no alert in the last `ALERT_REPEAT_MS` is
 * raised afresh (undismissed, mailed); one back within the week reopens the same alert,
 * keeping its dismissal and sending no email. Returns the fresh raises, for the mail.
 */
export function reconcileAlerts(
  sql: SqlStorage,
  { present, unknown }: { present: AlertCondition[]; unknown: Set<string> },
  now: number,
): (AlertCondition & { raisedAt: number })[] {
  const raised: (AlertCondition & { raisedAt: number })[] = [];
  const holds = new Set(present.map((c) => `${c.accountId}|${c.wabaId}|${c.category}`));
  for (const c of present) {
    const row = sql
      .exec("SELECT raised_at FROM proactive_alerts WHERE account_id = ? AND waba_id = ? AND category = ?", c.accountId, c.wabaId, c.category)
      .toArray()[0];
    if (!row || now - Number(row.raised_at) >= ALERT_REPEAT_MS) {
      sql.exec(
        `INSERT INTO proactive_alerts (account_id, waba_id, category, code, raised_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (account_id, waba_id, category) DO UPDATE SET code = excluded.code, raised_at = excluded.raised_at, cleared_at = NULL, dismissed_at = NULL`,
        c.accountId,
        c.wabaId,
        c.category,
        c.code,
        now,
      );
      raised.push({ ...c, raisedAt: now });
    } else {
      sql.exec(
        "UPDATE proactive_alerts SET code = ?, cleared_at = NULL WHERE account_id = ? AND waba_id = ? AND category = ?",
        c.code,
        c.accountId,
        c.wabaId,
        c.category,
      );
    }
  }
  const open = sql.exec("SELECT account_id, waba_id, category FROM proactive_alerts WHERE cleared_at IS NULL").toArray();
  for (const row of open) {
    const [accountId, wabaId, category] = [String(row.account_id), String(row.waba_id), row.category as ProactiveAlertCategory];
    if (holds.has(`${accountId}|${wabaId}|${category}`)) continue;
    if (DATA_PLANE.has(category) && unknown.has(wabaId)) continue;
    sql.exec(
      "UPDATE proactive_alerts SET cleared_at = ? WHERE account_id = ? AND waba_id = ? AND category = ?",
      now,
      accountId,
      wabaId,
      category,
    );
    // An email not sent yet is no longer true. Not LIKE: SQLite in a Durable Object refuses a pattern over 50 bytes.
    sql.exec(
      "UPDATE funnel_mail SET sent_at = 0 WHERE account_id = ? AND sent_at IS NULL AND instr(kind, ?) = 1",
      accountId,
      `${alertMailKind({ wabaId, category })}:`,
    );
  }
  return raised;
}

/** The outbox kind of an alert's email, unique per raise: `proactive_alert:<category>:<waba or account>:<raisedAt>`. */
export function alertMailKind(alert: { category: ProactiveAlertCategory; wabaId: string }, raisedAt?: number): string {
  const base = `proactive_alert:${alert.category}:${alert.wabaId || "account"}`;
  return raisedAt === undefined ? base : `${base}:${raisedAt}`;
}

/** The alert as the console and the email read it, with the affected (or first) number and its owner portfolio. */
export function alertView(sql: SqlStorage, row: { category: string; waba_id: string; code: unknown; raised_at: unknown }): ProactiveAlert {
  const phone = row.waba_id
    ? (row.category === "waba_disconnected" && row.code === "coexistence_lapsed"
        ? firstDisconnectedPhone(sql, row.waba_id)
        : undefined) ??
      sql
        .exec("SELECT phone_number_id, display_phone_number FROM phones WHERE waba_id = ? ORDER BY phone_number_id LIMIT 1", row.waba_id)
        .toArray()[0]
    : undefined;
  const owner = row.waba_id
    ? sql.exec("SELECT owner_business_id, owner_business_name FROM wabas WHERE waba_id = ?", row.waba_id).toArray()[0]
    : undefined;
  return {
    category: row.category as ProactiveAlertCategory,
    wabaId: row.waba_id || null,
    phoneNumberId: (phone?.phone_number_id as string | undefined) ?? null,
    displayPhoneNumber: (phone?.display_phone_number as string | undefined) || null,
    code: (row.code as string | null) ?? null,
    raisedAt: Number(row.raised_at),
    ownerBusiness: owner?.owner_business_id
      ? { id: String(owner.owner_business_id), name: (owner.owner_business_name as string | null) ?? null }
      : null,
  };
}

/** The account's open alerts nobody dismissed, newest first. */
export function openAlerts(sql: SqlStorage, accountId: string): ProactiveAlert[] {
  return sql
    .exec(
      `SELECT category, waba_id, code, raised_at FROM proactive_alerts
        WHERE account_id = ? AND cleared_at IS NULL AND dismissed_at IS NULL ORDER BY raised_at DESC, category`,
      accountId,
    )
    .toArray()
    .map((row) => alertView(sql, row as { category: string; waba_id: string; code: unknown; raised_at: unknown }));
}

export function dismissAlert(sql: SqlStorage, accountId: string, ref: ProactiveAlertRef, now: number): boolean {
  return (
    sql.exec(
      `UPDATE proactive_alerts SET dismissed_at = ?
        WHERE account_id = ? AND waba_id = ? AND category = ? AND raised_at = ? AND cleared_at IS NULL AND dismissed_at IS NULL`,
      now,
      accountId,
      ref.wabaId ?? "",
      ref.category,
      ref.raisedAt,
    ).rowsWritten > 0
  );
}

const CONNECT_ERROR_CODE = /^\d{1,16}$/;

const SESSION_ID = /^[\w-]{1,128}$/;

/**
 * One Meta-reported connect error, codes only. Kept only when it can be charged to a start the
 * gateway made for the account and not charged yet, and its Meta session has none: a forged or
 * repeated report adds nothing. Returns whether it was kept.
 */
export function noteConnectFailure(sql: SqlStorage, accountId: string, code: string, sessionId: string | null, now: number): boolean {
  if (!CONNECT_ERROR_CODE.test(code)) throw new Error("invalid code: Meta's numeric error code");
  const session = sessionId !== null && SESSION_ID.test(sessionId) ? sessionId : null;
  sql.exec("DELETE FROM connect_failures WHERE at <= ?", now - CONNECT_FAILURE_WINDOW_MS);
  if (session && sql.exec("SELECT 1 FROM connect_failures WHERE account_id = ? AND session_id = ?", accountId, session).toArray().length) {
    return false;
  }
  if (Number(sql.exec("SELECT COUNT(*) AS n FROM connect_failures WHERE account_id = ?", accountId).one().n) >= CONNECT_FAILURES_MAX) {
    return false;
  }
  const start = sql
    .exec(
      `SELECT state FROM connect_states WHERE account_id = ? AND expires_at > ? AND consumed_at IS NULL
         AND state NOT IN (SELECT state FROM connect_failures WHERE account_id = ?) ORDER BY expires_at DESC LIMIT 1`,
      accountId,
      now,
      accountId,
    )
    .toArray()[0];
  if (!start) return false;
  sql.exec(
    "INSERT INTO connect_failures (account_id, at, code, state, session_id) VALUES (?, ?, ?, ?, ?)",
    accountId,
    now,
    code,
    String(start.state),
    session,
  );
  return true;
}
