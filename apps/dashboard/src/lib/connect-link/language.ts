import { type ConnectLinkCopy, en } from "./en";
import { es } from "./es";

export type ConnectLinkLanguage = "en" | "es";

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

/** Spanish when `Accept-Language` ranks it above English; English otherwise. */
export function pickLanguage(acceptLanguage: string | null | undefined): ConnectLinkLanguage {
  return preferredLanguage(acceptLanguage, ["en", "es"]);
}

export function copyFor(language: ConnectLinkLanguage): ConnectLinkCopy {
  return language === "es" ? es : en;
}
