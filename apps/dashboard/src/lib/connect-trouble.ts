import type { Feedback } from "../components/dashboard/use-embedded-signup";
import { QR_CODE_STEP } from "./connect-result";
import type { ConnectPath } from "./embedded-signup";

/** Ties Meta refuses while any exists, and reports one at a time: cleared together, they cost one retry. */
export const EXCLUSIVE_BLOCKERS = ["meta-ai", "page", "unverified", "provider"] as const;
export type ExclusiveBlocker = (typeof EXCLUSIVE_BLOCKERS)[number];

/** What a customer can say Meta showed, when Meta's window closed without telling us. */
export type Blocker = ExclusiveBlocker | "pairing" | "login" | "mistake";
export type PickerOption = Blocker | "other";

/** Which troubleshooting screen an attempt's feedback opens. `closed` asks which message Meta showed. */
export type Trouble = Blocker | "regular-app" | "pin" | "meta" | "popup" | "closed" | "closed-qr" | "error";

const BY_CODE: Record<string, Trouble> = {
  "3441067": "provider",
  "3441069": "regular-app",
  "3441075": "pin",
  "3441060": "meta-ai",
  "2655122": "unverified",
  "2655123": "page",
  "2655082": "page",
  "4563004": "pairing",
};

/** Null while nothing went wrong, or while the window may just be behind this one. */
export function troubleFor(feedback: Feedback | null): Trouble | null {
  if (!feedback) return null;
  if (feedback.tone === "meta") return BY_CODE[feedback.code] ?? "meta";
  if (feedback.tone === "blocked") return "popup";
  if (feedback.tone === "notice") return feedback.step === QR_CODE_STEP ? "closed-qr" : "closed";
  if (feedback.tone === "error") return "error";
  return null;
}

/** The exclusivity blockers a card names besides its own, so the next retry meets none of them. */
export function otherBlockers(trouble: Trouble): ExclusiveBlocker[] {
  return EXCLUSIVE_BLOCKERS.filter((blocker) => blocker !== trouble);
}

const QUICK_CLOSE_MS = 30_000;
const PICKER_ORDER: PickerOption[] = ["unverified", "meta-ai", "page", "provider", "pairing", "login", "mistake", "other"];
const QUICK_FIRST: PickerOption[] = ["login", "mistake"];

/** A window closed within seconds rarely reached a blocker: the login or a slip comes first then. */
export function pickerOrder(openForMs: number | undefined): PickerOption[] {
  if (openForMs === undefined || openForMs >= QUICK_CLOSE_MS) return PICKER_ORDER;
  return [...QUICK_FIRST, ...PICKER_ORDER.filter((option) => !QUICK_FIRST.includes(option))];
}

/** Where Meta's window was closed, when the console knows the screen. */
export function closedAt(feedback: Feedback | null): string | null {
  return feedback?.tone === "notice" && feedback.step === QR_CODE_STEP ? "Closed at the QR code screen" : null;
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
  picked?: PickerOption;
}): string[] {
  const lines = [`Path: ${path ? PATH_NAMES[path] : "not chosen yet"}`, `Stopped at: ${stage}`];
  const closed = closedAt(feedback);
  if (closed) lines.push(closed);
  if (picked) lines.push(`Said Meta showed: ${picked}`);
  if (feedback?.tone === "meta") lines.push(feedback.error.refs);
  else if (feedback?.tone === "error" || feedback?.tone === "blocked") lines.push(feedback.text);
  return lines;
}

/** A mailto link to the founder carrying the message and its context. */
export function helpMailto(message: string, context: string[]): string {
  const body = [message.trim(), "", ...context].join("\n").trim();
  return `mailto:${FOUNDER_EMAIL}?subject=${encodeURIComponent("Help connecting WhatsApp")}&body=${encodeURIComponent(body)}`;
}
