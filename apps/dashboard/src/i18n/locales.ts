/** The console's languages. English is the source every other locale translates. */
export const LOCALES = ["en", "es", "it", "pt"] as const;
export type Locale = (typeof LOCALES)[number];

/** One area's messages, in every locale. */
export type Catalog<T> = Record<Locale, T>;

/** Each language named in itself, for the switchers. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  es: "Español",
  it: "Italiano",
  pt: "Português",
};

/** The explicit choice, read by the server so the first paint is already in it. */
export const LOCALE_COOKIE = "eccos-locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The first of `supported` the `Accept-Language` header ranks highest; `supported[0]` when none. */
export function preferredLanguage<T extends string>(acceptLanguage: string | null | undefined, supported: readonly [T, ...T[]]): T {
  const ranked = (acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q=([0-9.]+)\s*$/.exec(p)?.[1]).find(Boolean);
      return { primary: tag.trim().toLowerCase().split("-")[0] as T, q: q === undefined ? 1 : Number(q), index };
    })
    .filter((entry) => supported.includes(entry.primary) && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return ranked[0]?.primary ?? supported[0];
}

/** The locale stored in a `Cookie` header, if it is one the console speaks. */
export function cookieLocale(cookieHeader: string | null | undefined): Locale | undefined {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === LOCALE_COOKIE && isLocale(value)) return value;
  }
  return undefined;
}

/**
 * The locale a request itself asks for: the cookie, else the first supported language in
 * `Accept-Language`. Undefined when it asks for none, so a caller can fall back on something it
 * knows better than English (a user's stored language).
 */
export function detectLocale(cookieHeader: string | null | undefined, acceptLanguage: string | null | undefined): Locale | undefined {
  const asked = cookieLocale(cookieHeader) ?? preferredLanguage(acceptLanguage, ["none", ...LOCALES] as const);
  return asked === "none" ? undefined : asked;
}

/** The explicit choice first, then the browser's languages, then English. */
export function resolveLocale(cookieHeader: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  return cookieLocale(cookieHeader) ?? preferredLanguage(acceptLanguage, LOCALES);
}

/** In the browser, where no request is at hand: the cookie, then the browser's languages. */
export function browserLocale(): Locale {
  const nav = globalThis.navigator;
  return resolveLocale(globalThis.document?.cookie, nav?.languages?.join(",") || nav?.language);
}

/** A year-long, site-wide cookie; `secure` off only for http://localhost. */
export function localeCookie(locale: Locale, secure: boolean): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
