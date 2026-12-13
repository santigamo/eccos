import type { ExclusiveBlocker } from "./connect-trouble";

/** What Meta checks on the WhatsApp Business app path, asked before its window opens. */
export const CHECKS = ["admin", "app", "meta-ai", "page", "provider"] as const;
export type Check = (typeof CHECKS)[number];

export type Answer = "yes" | "no" | "unsure";
export const ANSWERS: readonly Answer[] = ["yes", "no", "unsure"];
export type Answers = Partial<Record<Check, Answer>>;

/** Checks with a fix card of their own; the others explain themselves in one line. */
export const CHECK_CARD: Partial<Record<Check, ExclusiveBlocker>> = { "meta-ai": "meta-ai", page: "page", provider: "provider" };

/** One `es_checklist` event per attempt: every check, `skipped` where nothing was picked. */
export function checklistEvent(answers: Answers): Record<Check, Answer | "skipped"> {
  return Object.fromEntries(CHECKS.map((check) => [check, answers[check] ?? "skipped"])) as Record<Check, Answer | "skipped">;
}
