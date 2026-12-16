import type { Locale } from "./locales";

/** Plural forms a message spells out; `other` is the one every language has. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** The form `count` takes in `locale`, by Intl's plural rules. */
export function plural(locale: Locale, count: number, forms: PluralForms): string {
  if (count === 0 && forms.zero !== undefined) return forms.zero;
  return forms[new Intl.PluralRules(locale).select(count)] ?? forms.other;
}

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

/** The region each language's dates follow: English stays day-first, as the console always read. */
const DATE_LOCALE: Record<Locale, string> = { en: "en-GB", es: "es-ES", it: "it-IT", pt: "pt-BR" };

export function dateLocale(locale: Locale): string {
  return DATE_LOCALE[locale];
}

/** "in 3 hours", "2 days ago": the largest unit that fits. */
export function formatRelative(locale: Locale, ms: number): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(ms) >= size) return format.format(Math.round(ms / size), unit);
  }
  return format.format(Math.round(ms / 1000), "second");
}

/** The exact instant in UTC, for a `dateTime` attribute, a hover or a log search: "2026-12-14T10:42:05Z". */
export const exactUtc = (at: number): string => new Date(at).toISOString().replace(/\.\d{3}Z$/, "Z");

const inZone = (locale: Locale, zone: string, at: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(dateLocale(locale), { ...options, timeZone: zone }).format(at);

/** "14 Dec 2026, 11:42" in `zone`; `seconds` adds them, for evidence read against a log. */
export const dateTime = (locale: Locale, zone: string, at: number, seconds = false): string =>
  inZone(locale, zone, at, { dateStyle: "medium", timeStyle: seconds ? "medium" : "short" });

/** "14 Dec 2026" */
export const longDate = (locale: Locale, zone: string, at: number): string => inZone(locale, zone, at, { dateStyle: "medium" });

/** "Fri 4 Dec" */
export const weekdayDate = (locale: Locale, zone: string, at: number): string =>
  inZone(locale, zone, at, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

/** "11:42"; `seconds` adds them. */
export const clock = (locale: Locale, zone: string, at: number, seconds = false): string =>
  inZone(locale, zone, at, { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hourCycle: "h23" });

/** "Sat 28 Nov at 10:42"; `join` words the two. */
export const weekdayTime = (locale: Locale, zone: string, at: number, join: (date: string, time: string) => string): string =>
  join(weekdayDate(locale, zone, at), clock(locale, zone, at));

/** The zone as the locale abbreviates it at that instant: "CET", "GMT-3", "UTC". */
export function zoneLabel(locale: Locale, zone: string, at: number): string {
  const parts = new Intl.DateTimeFormat(dateLocale(locale), { timeZone: zone, timeZoneName: "short" }).formatToParts(at);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? zone;
}
