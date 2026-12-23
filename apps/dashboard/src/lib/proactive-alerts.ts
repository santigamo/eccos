import type { OwnerBusiness } from "@eccos/gateway-contract";
import { PROACTIVE_ALERT_CATEGORIES, type ProactiveAlert, type ProactiveAlertRef } from "@eccos/gateway-contract/proactive-alerts";
import { type AlertsCopy, en } from "../messages/alerts/en";
import { type CapabilityCopy, en as capabilityEn } from "../messages/capabilities/en";
import { blockKind, blockLine, ownerLine } from "./capabilities";
import { BY_CODE } from "./connect-trouble";

/** Where a banner's action goes: the fix card or the evidence for that blocker. */
export type AlertLink =
  | { to: "/numbers"; search: { wabaId?: string; test?: string } }
  | { to: "/messages" | "/deliveries"; search: { wabaId?: string; status: "failed" } };

export function alertLink(alert: ProactiveAlert): AlertLink {
  const wabaId = alert.wabaId ?? undefined;
  switch (alert.category) {
    case "send_blocked":
      // The test sheet shows the block's fix (`blockFix`), as the bulk banner's link does.
      return { to: "/numbers", search: { wabaId, ...(alert.phoneNumberId ? { test: alert.phoneNumberId } : {}) } };
    case "access_denied":
      return { to: "/messages", search: { wabaId, status: "failed" } };
    case "webhook_failing":
      return { to: "/deliveries", search: { wabaId, status: "failed" } };
    case "waba_disconnected":
      return { to: "/numbers", search: { wabaId } };
    case "connect_failed":
      return { to: "/numbers", search: {} };
  }
}

const BLOCK_PLAYBOOK = { credit_line: "credit-line", payment: "payment-method", restricted: "restricted" } as const;

/** The copilot playbook entry for the blocker (`@eccos/copilot-playbooks`), or null when none fits; for the copilot's entry beside the banner. */
export function alertPlaybook(alert: ProactiveAlert): string | null {
  switch (alert.category) {
    case "send_blocked":
      return BLOCK_PLAYBOOK[blockKind(alert.code)];
    // Raised only once it outlives the 24 h restriction, or without the burst behind one.
    case "access_denied":
      return "previous-partner-billing";
    case "connect_failed":
      return (alert.code && BY_CODE[alert.code]) || null;
    default:
      return null;
  }
}

/** The portfolio to name beside an alert whose fix is in billing; null for any other, or while Meta has not said. */
export function alertOwner(alert: ProactiveAlert): OwnerBusiness | null {
  const billing = alert.category === "access_denied" || (alert.category === "send_blocked" && blockKind(alert.code) !== "restricted");
  return billing ? (alert.ownerBusiness ?? null) : null;
}

/** The banner's two lines, in the active language. */
export function alertCopy(
  alert: ProactiveAlert,
  m: AlertsCopy = en,
  capabilities: CapabilityCopy = capabilityEn,
): { title: string; line: string; action: string } {
  const phone = alert.displayPhoneNumber ?? m.yourNumber;
  const withOwner = (line: string) => [line, ownerLine(alertOwner(alert), capabilities)].filter(Boolean).join(" ");
  switch (alert.category) {
    case "send_blocked":
      return { title: m.send_blocked.title(phone), line: withOwner(blockLine(alert.code, capabilities)), action: m.send_blocked.action };
    case "access_denied":
      return { title: m.access_denied.title(phone), line: withOwner(m.access_denied.line), action: m.access_denied.action };
    case "webhook_failing":
      return { title: m.webhook_failing.title, line: m.webhook_failing.line(phone), action: m.webhook_failing.action };
    case "waba_disconnected":
      return {
        title: m.waba_disconnected.title(phone),
        line: alert.code === "coexistence_lapsed" ? m.waba_disconnected.coexistenceLine : m.waba_disconnected.line,
        action: m.waba_disconnected.action,
      };
    case "connect_failed":
      return { title: m.connect_failed.title, line: m.connect_failed.line(alert.code), action: m.connect_failed.action };
  }
}

export const alertRef = (alert: ProactiveAlert): ProactiveAlertRef => ({
  category: alert.category,
  wabaId: alert.wabaId,
  raisedAt: alert.raisedAt,
});

const WABA_ID = /^\d{1,32}$/;

/** A dismiss request's reference, re-validated on the server: it comes from the browser. */
export function validateAlertRef(input: unknown): ProactiveAlertRef {
  const record = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (!(PROACTIVE_ALERT_CATEGORIES as readonly unknown[]).includes(record.category)) throw new Error("invalid category");
  if (record.wabaId !== null && !(typeof record.wabaId === "string" && WABA_ID.test(record.wabaId))) throw new Error("invalid wabaId");
  if (!Number.isSafeInteger(record.raisedAt) || (record.raisedAt as number) <= 0) throw new Error("invalid raisedAt");
  return { category: record.category as ProactiveAlertRef["category"], wabaId: record.wabaId as string | null, raisedAt: record.raisedAt as number };
}

export const alertKey = (alert: ProactiveAlert) => `${alert.category}:${alert.wabaId ?? "account"}:${alert.raisedAt}`;
