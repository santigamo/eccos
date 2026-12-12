// Meta's `account_alerts` webhook field: messaging limit eligibility, identity verification,
// official business account and profile photo alerts. Operator-facing only, never forwarded.
// https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/account_alerts

/** Ids and Meta enums only: `alert_description` is free text that can name the business portfolio. */
export interface AccountAlert {
  /** `entry[].id`: the WABA. */
  wabaId: string | null;
  /** `BUSINESS`, `PHONE_NUMBER` or `CURRENT_STATUS_ID`; `?` when not an enum. */
  entityType: string;
  /** A business portfolio id or a business phone number id. */
  entityId: string | null;
  /** `CRITICAL`, `WARNING` or `INFORMATIONAL`. */
  severity: string;
  /** `ACTIVE` or `NONE`. */
  status: string;
  type: string;
}

type Json = Record<string, unknown>;

const ENUM = /^[A-Z][A-Z0-9_]{0,63}$/;

function record(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const enumOf = (value: unknown) => (typeof value === "string" && ENUM.test(value) ? value : "?");

function id(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === "string" && /^\d{1,32}$/.test(value) ? value : null;
}

/** Every `account_alerts` change in a webhook payload, in payload order. */
export function parseAccountAlerts(payload: unknown): AccountAlert[] {
  const alerts: AccountAlert[] = [];
  for (const entry of list(record(payload)?.entry)) {
    const entryRecord = record(entry);
    for (const change of list(entryRecord?.changes)) {
      const changeRecord = record(change);
      if (changeRecord?.field !== "account_alerts") continue;
      const value = record(changeRecord.value) ?? {};
      const info = record(value.alert_info) ?? {};
      alerts.push({
        wabaId: id(entryRecord?.id),
        entityType: enumOf(value.entity_type),
        entityId: id(value.entity_id),
        severity: enumOf(info.alert_severity),
        status: enumOf(info.alert_status),
        type: enumOf(info.alert_type),
      });
    }
  }
  return alerts;
}
