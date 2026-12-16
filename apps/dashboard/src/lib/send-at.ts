import { dateLocale } from "../i18n/format";
import type { Locale } from "../i18n/locales";
import { type ScheduledCopy, en } from "../messages/scheduled/en";

/** A scheduled send's time in `timeZone`, named, because it is a plan a person checks. `timeZone` undefined is the runtime's. */

export type LocalTime = { day: string; clock: string; zone: string };

/** `short` reads `Sat 28 Nov`; `long` reads `Saturday 28 November`. */
export function localTime(at: number, timeZone?: string, width: "short" | "long" = "short", locale: Locale = "en"): LocalTime {
  const parts = new Intl.DateTimeFormat(dateLocale(locale), {
    weekday: width,
    day: "numeric",
    month: width,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
    timeZone,
  }).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  // English keeps its fixed reading; another language lets Intl place the weekday, day and month its way.
  const day =
    locale === "en"
      ? `${part("weekday")} ${part("day")} ${part("month")}`
      : new Intl.DateTimeFormat(dateLocale(locale), { weekday: width, day: "numeric", month: width, timeZone }).format(new Date(at));
  return {
    day,
    clock: `${part("hour")}:${part("minute")}`,
    zone: part("timeZoneName"),
  };
}

/** `28 Nov`: the date alone. */
export function dateOf(at: number, timeZone?: string, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone }).format(new Date(at));
}

/** `expires 10:00`, with the day when it is not the send's own. */
export function expiresPhrase(
  sendAt: number,
  expiresAt: number,
  timeZone?: string,
  m: ScheduledCopy = en,
): string {
  const send = localTime(sendAt, timeZone, "short", m.locale);
  const expires = localTime(expiresAt, timeZone, "short", m.locale);
  return expires.day === send.day ? m.expires(expires.clock) : m.expiresOn(expires.day, expires.clock);
}
