import type { Locale } from "../i18n/locales";
import { type ScheduledCopy, en } from "../messages/scheduled/en";

/**
 * A pending send's time in the viewer's zone, named: the one stated exception to
 * the console's UTC rule (docs/DASHBOARD-DESIGN.md), because it is a plan a person
 * checks, not evidence matched against a log. `timeZone` undefined is the viewer's;
 * read it only after hydration, since the server does not know it.
 */

export type LocalTime = { day: string; clock: string; zone: string };

/** The region each language's dates follow: English stays day-first, as the console always read. */
const DATE_LOCALE: Record<Locale, string> = { en: "en-GB", es: "es-ES", it: "it-IT", pt: "pt-BR" };

export function dateLocale(locale: Locale): string {
  return DATE_LOCALE[locale];
}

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

/** `2026-11-28T08:00:00Z`: the exact instant, without milliseconds. */
export function utcInstant(at: number): string {
  return new Date(at).toISOString().replace(/\.\d{3}Z$/, "Z");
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
