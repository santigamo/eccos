// Meta's `account_update` webhook field: WABA-level events, never forwarded to subscribers.
// https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/account_update

/** The events that mean Eccos can no longer use the WABA. */
export type AccountUpdateDisconnect = "account_deleted" | "partner_removed" | "app_uninstalled" | "account_disabled";

export interface AccountUpdate {
  /** `value.waba_info.waba_id` when the event carries one (partner events), else `entry[].id`. */
  wabaId: string | null;
  /** `value.waba_info.partner_app_id`: the app a partner event is about, when Meta names it. */
  partnerAppId: string | null;
  /** Meta's event name, upper snake case; `?` when absent. */
  event: string;
  /** Log-safe summary of the rest of `value`: key names, and only enum-like values. */
  details: string;
  /** When Meta says it happened, Unix ms; null when the payload says nothing. */
  at: number | null;
  action: { kind: "disconnect"; reason: AccountUpdateDisconnect } | { kind: "reinstate" } | null;
}

type Json = Record<string, unknown>;

const ENUM = /^[A-Z][A-Z0-9_]{0,63}$/;
const KEY = /[^a-z0-9_]/g;

function record(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const DISCONNECTS: Record<string, AccountUpdateDisconnect> = {
  ACCOUNT_DELETED: "account_deleted",
  PARTNER_REMOVED: "partner_removed",
  PARTNER_APP_UNINSTALLED: "app_uninstalled",
};

function actionOf(event: string, value: Json): AccountUpdate["action"] {
  const reason = DISCONNECTS[event];
  if (reason) return { kind: "disconnect", reason };
  if (event !== "DISABLED_UPDATE") return null;
  const state = record(value.ban_info)?.waba_ban_state;
  if (state === "DISABLE") return { kind: "disconnect", reason: "account_disabled" };
  return state === "REINSTATE" ? { kind: "reinstate" } : null;
}

/** Key names everywhere; a value only when it looks like a Meta enum. `actor` keeps its keys only: it names people. */
function summarize(value: unknown, path: string, out: string[], depth: number): void {
  if (typeof value === "string") {
    out.push(ENUM.test(value) && !path.startsWith("actor") ? `${path}=${value}` : path);
    return;
  }
  const obj = record(value);
  if (obj && depth < 2) {
    const keys = Object.keys(obj).sort();
    if (keys.length === 0) out.push(path);
    for (const key of keys) summarize(obj[key], `${path}.${key.toLowerCase().replace(KEY, "").slice(0, 32)}`, out, depth + 1);
    return;
  }
  out.push(Array.isArray(value) ? `${path}[${value.length}]` : path);
}

function details(value: Json): string {
  const out: string[] = [];
  for (const key of Object.keys(value).sort()) {
    if (key === "event" || key === "waba_info") continue;
    summarize(value[key], key.toLowerCase().replace(KEY, "").slice(0, 32), out, 0);
  }
  return out.join(",").slice(0, 300);
}

function idOf(value: unknown): string | null {
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function millis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value > 1e12 ? value : value * 1000;
  if (typeof value === "string") {
    const parsed = /^\d+$/.test(value) ? millis(Number(value)) : Date.parse(value);
    return parsed !== null && Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Every `account_update` change in a webhook payload, in payload order. */
export function parseAccountUpdates(payload: unknown): AccountUpdate[] {
  const updates: AccountUpdate[] = [];
  for (const entry of list(record(payload)?.entry)) {
    const entryRecord = record(entry);
    for (const change of list(entryRecord?.changes)) {
      const changeRecord = record(change);
      if (changeRecord?.field !== "account_update") continue;
      const value = record(changeRecord.value) ?? {};
      const event = typeof value.event === "string" && ENUM.test(value.event) ? value.event : "?";
      const named = record(value.waba_info)?.waba_id ?? entryRecord?.id;
      updates.push({
        wabaId: idOf(named),
        partnerAppId: idOf(record(value.waba_info)?.partner_app_id),
        event,
        details: details(value),
        at: millis(value.event_time) ?? millis(entryRecord?.time),
        action: actionOf(event, value),
      });
    }
  }
  return updates;
}
