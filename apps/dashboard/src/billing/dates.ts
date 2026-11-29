import type { Locale } from "../i18n/locales";

const DAY = 86_400_000;

/** Dates read in UTC on the server and in the first client render, so hydration matches; `local` is the viewer's zone. English keeps its day-month order. */
const part = (at: number, options: Intl.DateTimeFormatOptions, local: boolean, locale: Locale) =>
  new Date(at).toLocaleString(locale === "en" ? "en-GB" : locale, local ? options : { ...options, timeZone: "UTC" });

/** "25 Dec 2026" */
export const longDate = (at: number, locale: Locale): string => part(at, { day: "numeric", month: "short", year: "numeric" }, false, locale);

/** "Fri 4 Dec" */
export const weekdayDate = (at: number, local: boolean, locale: Locale): string =>
  part(at, { weekday: "short", day: "numeric", month: "short" }, local, locale).replace(",", "");

/** "Sat 28 Nov at 10:42" once `local`; just the day before hydration. `joiner` is the word between. */
export function weekdayTime(at: number, local: boolean, locale: Locale, joiner: string): string {
  if (!local) return weekdayDate(at, false, locale);
  return `${weekdayDate(at, true, locale)} ${joiner} ${part(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, true, locale)}`;
}

/** The whole days a deadline is away, rounded up, never below one. */
export const daysUntil = (left: number): number => Math.max(1, Math.ceil(left / DAY));
