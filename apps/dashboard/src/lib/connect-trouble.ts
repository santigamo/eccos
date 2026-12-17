import type { Feedback } from "../components/dashboard/use-embedded-signup";
import { errors } from "../messages/errors";
import { QR_CODE_STEP } from "./connect-result";
import type { ConnectPath } from "./embedded-signup";

/** Ties Meta refuses while any exists, and reports one at a time. */
export const EXCLUSIVE_BLOCKERS = ["meta-ai", "page", "provider", "unverified"] as const;
export type ExclusiveBlocker = (typeof EXCLUSIVE_BLOCKERS)[number];

/** A fix card: one template, one card per blocker. */
export const FIXES = [...EXCLUSIVE_BLOCKERS, "qr", "login", "pin", "regular-app", "popup", "portfolio-limit"] as const;
export type Fix = (typeof FIXES)[number];

/**
 * What the wizard shows after Meta's window: a fix card, "where did you get
 * stuck" (`stuck`), "what did Meta say" (`said`), Eccos losing Meta's window
 * (`lost`) and the customer saying they finished in it (`lost-finished`), Meta's
 * report of a code with no card (`meta`), or a console failure (`error`).
 */
export type Trouble = Fix | "stuck" | "said" | "lost" | "lost-finished" | "meta" | "error";

/** What a customer answers on the stuck, said and lost screens, counted as `es_blocker_picked`. */
export type PickedBlocker = "reopen" | "login" | "qr" | "refused" | ExclusiveBlocker | "other" | "lost" | "finished";

export const BY_CODE: Record<string, Fix> = {
  "3441060": "meta-ai",
  "2655123": "page",
  "2655082": "page",
  "3441067": "provider",
  "2655122": "unverified",
  "4563004": "qr",
  "3441075": "pin",
  "3441069": "regular-app",
  "1690114": "portfolio-limit",
};

/** Null while nothing went wrong, or while the window may just be behind this one. */
export function troubleFor(feedback: Feedback | null): Trouble | null {
  if (!feedback) return null;
  if (feedback.tone === "meta") return BY_CODE[feedback.code] ?? "meta";
  if (feedback.tone === "blocked") return "popup";
  if (feedback.tone === "notice") {
    if (feedback.lost) return feedback.lost.finished ? "lost-finished" : "lost";
    return feedback.step === QR_CODE_STEP ? "qr" : "stuck";
  }
  if (feedback.tone === "error") return "error";
  return null;
}

/** The other ties a blocker's card links to, so the next retry meets none of them. */
export function otherBlockers(fix: Fix): ExclusiveBlocker[] {
  return (EXCLUSIVE_BLOCKERS as readonly Fix[]).includes(fix) ? EXCLUSIVE_BLOCKERS.filter((b) => b !== fix) : [];
}

/** Where Meta's window was closed, when the console knows the screen. */
export function closedAt(feedback: Feedback | null): string | null {
  if (feedback?.tone !== "notice") return null;
  const { lost, silentClose } = feedback;
  if (lost) {
    const detail = lost.finished ? "Meta sent FINISH after close" : "no Meta message";
    return `Lost Meta's window ${(lost.afterMs / 1000).toFixed(1)} s after opening, ${detail}${lost.focused ? "" : ", page without focus"}`;
  }
  if (silentClose) return `Closed ${(silentClose.afterMs / 1000).toFixed(1)} s after opening, no Meta message`;
  return feedback.step === QR_CODE_STEP ? "Closed at the QR code screen" : null;
}

export const FOUNDER_EMAIL = "santi@eccos.chat";

const PATH_NAMES: Record<ConnectPath, string> = {
  "business-app": "WhatsApp Business app",
  "new-number": "New number",
};

/** The technical part added under the customer's own words, in English for support. */
export function helpContext({
  path,
  stage,
  feedback,
  picked,
}: {
  path: ConnectPath | null;
  stage: string;
  feedback: Feedback | null;
  picked?: string;
}): string[] {
  const lines = [`Path: ${path ? PATH_NAMES[path] : "not chosen yet"}`, `Stopped at: ${stage}`];
  const closed = closedAt(feedback);
  if (closed) lines.push(closed);
  if (picked) lines.push(`Last screen: ${picked}`);
  if (feedback?.tone === "meta") lines.push(feedback.error.refs);
  else if (feedback?.tone === "error" || feedback?.tone === "blocked") lines.push(feedback.text(errors.en));
  return lines;
}

/** A mailto link to the founder carrying the message and its context. */
export function helpMailto(message: string, context: string[]): string {
  const body = [message.trim(), "", ...context].join("\n").trim();
  return `mailto:${FOUNDER_EMAIL}?subject=${encodeURIComponent("Help connecting WhatsApp")}&body=${encodeURIComponent(body)}`;
}
