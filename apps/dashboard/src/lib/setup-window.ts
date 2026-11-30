import type { AccountSummary, PauseReason } from "@eccos/gateway-contract";
import { daysUntil } from "../billing/dates";
import { weekdayTime as formatWeekdayTime } from "../i18n/format";
import { type SetupCopy, en } from "../messages/setup/en";

/** The words for the setup window; `m` is the active locale's, English where a caller has not migrated yet. */
type WindowCopy = SetupCopy["window"];

/**
 * The account's activation timers, from `AccountSummary.funnel`.
 * An account with no funnel clock reads null and nothing counts down.
 *
 * - `activatedAt`: the first message went through (unix ms).
 * - `pausesAt`: when an unpaid account pauses (unix ms): 72 hours after
 *   activation, day 14 for one that never activated, or the end of early access
 *   the operator scheduled (`pauseReason: "early_access_ended"`).
 */
export interface SetupWindow {
  activatedAt: number | null;
  pausesAt: number | null;
  pauseReason: PauseReason | null;
}

export function setupWindowOf(account: AccountSummary | null | undefined): SetupWindow {
  const funnel = account?.funnel;
  return { activatedAt: funnel?.activatedAt ?? null, pausesAt: funnel?.pausesAt ?? null, pauseReason: funnel?.pauseReason ?? null };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How the strip reads: neutral with more than a day left, amber inside the last day, then the last hour. */
export type WindowPhase = "neutral" | "day" | "hour";

export function windowPhase(left: number): WindowPhase {
  if (left > DAY) return "neutral";
  return left > HOUR ? "day" : "hour";
}

/** "2 d 23 h left", "23 h left", "48 min left": every countdown in the console, rounded down. */
export function timeLeft(left: number, m: WindowCopy = en.window): string {
  return m.left(countdown(left, m.units));
}

/** "2 d 23 h", "23 h", "48 min", with a locale's unit abbreviations. */
export function countdown(left: number, units: { day: string; hour: string; minute: string }): string {
  if (left >= DAY) return `${Math.floor(left / DAY)} ${units.day} ${Math.floor((left % DAY) / HOUR)} ${units.hour}`;
  if (left >= HOUR) return `${Math.floor(left / HOUR)} ${units.hour}`;
  return `${Math.max(1, Math.floor(left / MINUTE))} ${units.minute}`;
}

/** Whole days, rounded up: a deadline 5 days out reads "5 days", never below one. */
const wholeDays = (left: number, m: WindowCopy) => m.days(daysUntil(left));

/** "9 days left" for the never-activated deadline, read in whole days. */
export function daysLeft(left: number, m: WindowCopy = en.window): string {
  return m.left(wholeDays(left, m));
}

/** The setup window is running: activated, unpaid and not yet paused. */
export function windowOpen(window: SetupWindow, now: number): window is SetupWindow & { activatedAt: number; pausesAt: number } {
  return window.activatedAt !== null && window.pausesAt !== null && window.pausesAt > now;
}

/** An early-access workspace heading for its scheduled pause. */
export function earlyAccessEnding(window: SetupWindow, now: number): window is SetupWindow & { pausesAt: number } {
  return window.pauseReason === "early_access_ended" && window.pausesAt !== null && window.pausesAt > now;
}

/** "Early access ends in 9 days. Subscribe to keep sending." */
export function earlyAccessMessage(pausesAt: number, now: number, m: WindowCopy = en.window): string {
  return m.earlyAccess(wholeDays(pausesAt - now, m));
}

/** "Sat 28 Nov at 10:42" in the viewer's zone once `local`; just "Sat 28 Nov" before, with no time to mismatch. */
export function weekdayTime(at: number, local = false, m: WindowCopy = en.window): string {
  return formatWeekdayTime(m.locale, at, local, m.at);
}
