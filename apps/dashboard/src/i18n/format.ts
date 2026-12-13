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

export function formatDate(locale: Locale, at: number | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, options).format(at);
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

/**
 * Dates read in UTC on the server and in the first client render, so hydration matches;
 * `local` is the viewer's own zone, for after hydration (`useHydrated`).
 */
const part = (locale: Locale, at: number, options: Intl.DateTimeFormatOptions, local: boolean) =>
  new Date(at).toLocaleString(dateLocale(locale), local ? options : { ...options, timeZone: "UTC" });

/** "25 Dec 2026" */
export const longDate = (locale: Locale, at: number): string =>
  part(locale, at, { day: "numeric", month: "short", year: "numeric" }, false);

/** "Fri 4 Dec" */
export const weekdayDate = (locale: Locale, at: number, local = false): string =>
  part(locale, at, { weekday: "short", day: "numeric", month: "short" }, local).replace(",", "");

/** "Sat 28 Nov at 10:42" in the viewer's zone once `local`; just "Sat 28 Nov" before, with no time to mismatch. `join` words the two. */
export function weekdayTime(locale: Locale, at: number, local: boolean, join: (date: string, time: string) => string): string {
  if (!local) return weekdayDate(locale, at, false);
  return join(weekdayDate(locale, at, true), part(locale, at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, true));
}

/** "14 Dec 2026 at 10:42 UTC": an exact instant, read the same on the server and in every browser. */
export const utcDateTime = (locale: Locale, at: number): string =>
  `${part(locale, at, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, false)} UTC`;
