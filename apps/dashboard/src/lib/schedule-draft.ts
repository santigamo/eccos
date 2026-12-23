import { isBsuid } from "@eccos/core/bsuid";
import type { ScheduledSend, ScheduleSendFailureCode } from "@eccos/gateway-contract";
import type { BulkSendRefusal } from "@eccos/gateway-contract";
import type { Locale } from "../i18n/locales";
import { type ScheduledCopy, en } from "../messages/scheduled/en";
import { BULK_REFUSAL_LINE } from "./capabilities";
import { normalizeCustomerId } from "./customer-id";
import { dateLocale } from "../i18n/format";
import { dateOf, localTime } from "./send-at";

/**
 * The "Schedule a send" sheet's rules, pure so they run under plain `bun test`. Times are
 * typed and read in the viewer's zone.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The gateway's MAX_SCHEDULE_AHEAD_MS. */
const MAX_AHEAD_MS = 90 * DAY;

export const NOT_SCHEDULED = en.sheet.notScheduled;

export const DELAYS = [
  { ms: 15 * MINUTE, label: "15 minutes" },
  { ms: HOUR, label: "1 hour" },
  { ms: 3 * HOUR, label: "3 hours" },
  { ms: DAY, label: "1 day" },
  { ms: 7 * DAY, label: "7 days" },
] as const;

/** A delay's name in the active language (`m.when.delays` follows `DELAYS`' order). */
export function delayLabel(ms: number, m: ScheduledCopy = en): string {
  const index = DELAYS.findIndex((delay) => delay.ms === ms);
  return index < 0 ? "" : (m.when.delays[index] ?? "");
}
export const DEFAULT_DELAY_MS = HOUR;

export type When = { day: string; time: string };

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

export function tomorrowAtNine(now: Date): When {
  return { day: dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), time: "09:00" };
}

/** The date input's bounds: today to 90 days ahead. */
export function dayBounds(now: Date): { min: string; max: string } {
  return { min: dayOf(now), max: dayOf(new Date(now.getTime() + MAX_AHEAD_MS)) };
}

/** Epoch ms of a local day and time, or null while either is incomplete. A time in a DST gap resolves forward. */
export function instantOf({ day, time }: When): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const at = new Date(`${day}T${time}`).getTime();
  return Number.isFinite(at) ? at : null;
}

/** The day and time the send will actually go out at, which a DST gap moves. */
export function resolvedWhen(when: When, at: number | null, timeZone?: string): When {
  return at === null ? when : { day: when.day, time: localTime(at, timeZone).clock };
}

/** One line when the typed time is not one instant in `timeZone`: skipped by DST, or repeated. */
export function dstNote(when: When, at: number | null, timeZone: string, m: ScheduledCopy = en): string | null {
  if (at === null) return null;
  const resolved = localTime(at, timeZone, "short", m.locale);
  const date = dateOf(at, timeZone, m.locale);
  if (resolved.clock !== when.time) {
    return m.when.dstSkipped(when.time, date, timeZone, resolved.clock);
  }
  if (localTime(at + HOUR, timeZone, "short", m.locale).clock === when.time) {
    return m.when.dstTwice(when.time, date, timeZone, resolved.zone);
  }
  return null;
}

/** `console-20261128-0900-x7k2`: dated, so it reads in the list, and suffixed, so two never collide. */
export function consoleKey({ day, time }: When, suffix: string): string {
  return `console-${day.replaceAll("-", "")}-${time.replace(":", "")}-${suffix}`;
}

export function randomSuffix(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => alphabet[byte % alphabet.length]).join("");
}

/** Why this time cannot be scheduled, or null. */
export function whenProblem(sendAt: number | null, now: number, m: ScheduledCopy = en, timeZone = "UTC"): string | null {
  if (sendAt === null) return m.problems.pickWhen;
  if (sendAt <= now) return m.problems.past;
  if (sendAt > now + MAX_AHEAD_MS) {
    const until = new Intl.DateTimeFormat(dateLocale(m.locale), { day: "numeric", month: "short", year: "numeric", timeZone }).format(
      new Date(now + MAX_AHEAD_MS),
    );
    return m.problems.tooFar(until);
  }
  return null;
}

/** A recipient must carry its country code: a national number would reach someone in another country. */
export function recipientProblem(value: string, m: ScheduledCopy = en): string | null {
  const to = value.trim();
  return isBsuid(to) || to.startsWith("+") ? null : m.problems.countryCode;
}

/**
 * Whether the send a `key_exists` names is this very draft: a retry whose first answer was
 * lost. Then it was scheduled, and saying "choose another key" would invite a second send.
 */
export function isSameSend(
  existing: Pick<ScheduledSend, "status" | "to" | "sendAt" | "template">,
  draft: { to: string; sendAt: number; templateName: string; languageCode: string },
): boolean {
  return (
    existing.status === "pending" &&
    existing.to === normalizeCustomerId(draft.to) &&
    existing.sendAt === draft.sendAt &&
    existing.template.name === draft.templateName &&
    existing.template.language === draft.languageCode
  );
}

/** `Saturday 28 November, 09:00`, for the readback. */
export function longDay(at: number, timeZone?: string, locale: Locale = "en"): string {
  const { day, clock } = localTime(at, timeZone, "long", locale);
  return `${day}, ${clock}`;
}

/** `Madrid time` from `Europe/Madrid`: the zone as a person names it. */
export function zoneName(timeZone: string, m: ScheduledCopy = en): string {
  return m.when.zoneName((timeZone.split("/").at(-1) ?? timeZone).replaceAll("_", " "));
}

/** `Sat 28 Nov, 09:00`: the primary's and the toast's reading. */
export function shortWhen(at: number, timeZone?: string, locale: Locale = "en"): string {
  const { day, clock } = localTime(at, timeZone, "short", locale);
  return `${day}, ${clock}`;
}

/** What a refused schedule says. Nothing is ever partly scheduled, so each line says so. */
export function scheduleFailureCopy(
  failure: {
    code: ScheduleSendFailureCode;
    detail: string | null;
    existing?: ScheduledSend;
    templateStatus?: string;
    /** The sender, so a refusal for the number opens its Test sending sheet. */
    phoneNumberId?: string;
  },
  template: string,
  timeZone?: string,
  m: ScheduledCopy = en,
  refusals: Record<BulkSendRefusal, string> = BULK_REFUSAL_LINE,
): { title: string; detail: string; secondary?: string; testPhone?: string } {
  const title = m.sheet.notScheduled;
  const f = m.failure;
  const secondary = failure.detail ? { secondary: failure.detail } : {};
  switch (failure.code) {
    case "key_exists": {
      const existing = failure.existing;
      return {
        title,
        detail: f.keyExists(
          existing ? { status: m.states[existing.status], when: shortWhen(existing.sendAt, timeZone, m.locale) } : null,
        ),
      };
    }
    case "invalid_time":
      return { title, detail: f.invalidTime, ...secondary };
    case "invalid_request":
      return { title, detail: f.invalidRequest, ...secondary };
    case "subscription_required":
      return { title, detail: f.subscriptionRequired };
    case "account_suspended":
      return { title, detail: f.accountSuspended };
    case "waba_suspended":
      return { title, detail: f.wabaSuspended };
    case "bulk_paused":
      return { title, detail: f.bulkPaused(failure.detail) };
    case "relay_only":
      return { title, detail: f.relayOnly };
    case "no_phone":
      return { title, detail: f.noPhone };
    case "too_many_pending":
      return { title, detail: f.tooManyPending };
    case "template_not_approved":
      return { title, detail: f.templateNotApproved(template, failure.templateStatus ?? null) };
    case "template_not_found":
      return { title, detail: f.templateNotFound(template) };
    case "templates_unreachable":
      return { title, detail: f.templatesUnreachable };
    case "send_not_verified":
    case "send_blocked":
      return { title, detail: refusals[failure.code], testPhone: failure.phoneNumberId };
  }
}
