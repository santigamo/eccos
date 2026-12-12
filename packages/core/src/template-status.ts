// Meta's `message_template_status_update` webhook field: a template was approved, rejected,
// paused, disabled, flagged... Eccos forwards it as a platform notice, never as a WhatsApp event.
// https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/message_template_status_update

export interface TemplateStatusUpdate {
  /** `entry[].id`: the WABA. */
  wabaId: string;
  /** `entry[].time` in Unix ms, null when absent: `value` carries no time of its own. */
  at: number | null;
  templateId: string;
  name: string;
  language: string;
  /** Meta's `event`: `APPROVED`, `REJECTED`, `PAUSED`, `DISABLED`, `FLAGGED`... */
  status: string;
  /** Meta's `reason`, absent when Meta sends null (a template scheduled for deletion). */
  reason?: string;
}

type Json = Record<string, unknown>;

const ENUM = /^[A-Z][A-Z0-9_]{0,63}$/;

function record(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function id(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === "string" && /^\d{1,32}$/.test(value) ? value : null;
}

/** Every well-formed `message_template_status_update` change in a webhook payload, in payload order. */
export function parseTemplateStatusUpdates(payload: unknown): TemplateStatusUpdate[] {
  const updates: TemplateStatusUpdate[] = [];
  for (const entry of list(record(payload)?.entry)) {
    const entryRecord = record(entry);
    const wabaId = id(entryRecord?.id);
    const time = entryRecord?.time;
    for (const change of list(entryRecord?.changes)) {
      const changeRecord = record(change);
      if (changeRecord?.field !== "message_template_status_update") continue;
      const value = record(changeRecord.value) ?? {};
      const templateId = id(value.message_template_id);
      const name = text(value.message_template_name);
      const language = text(value.message_template_language);
      const status = typeof value.event === "string" && ENUM.test(value.event) ? value.event : null;
      if (!wabaId || !templateId || !name || !language || !status) continue;
      updates.push({
        wabaId,
        at: typeof time === "number" && Number.isFinite(time) && time > 0 ? time * 1000 : null,
        templateId,
        name,
        language,
        status,
        ...(typeof value.reason === "string" && ENUM.test(value.reason) ? { reason: value.reason } : {}),
      });
    }
  }
  return updates;
}
