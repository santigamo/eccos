import type { Locale } from "../i18n/locales";

/**
 * Languages offered in the picker.
 *
 * A curated constant, not Meta's full list: every entry here is a promise that
 * the console renders its locale code correctly, and the list Meta accepts runs
 * to hundreds. Extending it is adding a line. A template's name is unique per
 * name+LANGUAGE pair, so this is also the second half of a row's identity.
 */
export const LANGUAGES: { code: string; label: string }[] = [
  { code: "en_US", label: "English (US)" },
  { code: "en_GB", label: "English (UK)" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "es_ES", label: "Español (España)" },
  { code: "es_MX", label: "Español (México)" },
  { code: "pt_BR", label: "Português (Brasil)" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
  { code: "nl", label: "Nederlands" },
  { code: "ca", label: "Català" },
];

export const FALLBACK_LANGUAGE = "en_US";

/** "Español (España)", or the code itself for a language off the curated list. */
export function languageLabel(code: string): string {
  return LANGUAGES.find((entry) => entry.code === code)?.label ?? code;
}

/**
 * The language named in `locale`: English keeps the curated labels, every other console language
 * reads the name from the platform's own tables ("Inglés (Estados Unidos)", capitalized). A code
 * the platform cannot name stays the code.
 */
export function languageNameIn(locale: Locale, code: string): string {
  if (locale === "en") return languageLabel(code);
  try {
    const name = new Intl.DisplayNames(locale, { type: "language", languageDisplay: "standard" }).of(code.replace("_", "-"));
    if (!name || name === code) return code;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return code;
  }
}

/** The curated list without the codes other tabs already use, plus `current` when it is off the list. */
export function languageOptions(
  current: string,
  taken: string[] = [],
  name: (code: string) => string = languageLabel,
): { code: string; label: string }[] {
  const free = LANGUAGES.filter((entry) => entry.code === current || !taken.includes(entry.code)).map((entry) => ({
    code: entry.code,
    label: name(entry.code),
  }));
  return free.some((entry) => entry.code === current) ? free : [{ code: current, label: current }, ...free];
}

/** The first curated language no tab uses yet, or `null` when all are taken. */
export function nextFreeLanguage(taken: string[]): string | null {
  return LANGUAGES.find((entry) => !taken.includes(entry.code))?.code ?? null;
}

/** The account's most used template language, so a new template starts where its others are. */
export function mostUsedLanguage(rows: { language?: string }[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.language) counts.set(row.language, (counts.get(row.language) ?? 0) + 1);
  }
  let best = FALLBACK_LANGUAGE;
  let most = 0;
  for (const [code, count] of counts) {
    if (count > most) {
      best = code;
      most = count;
    }
  }
  return best;
}
