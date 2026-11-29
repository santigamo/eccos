import { preferredLanguage } from "../connect-link/language";
import { type ConnectCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

export const CONNECT_LANGUAGES = ["en", "es", "it", "pt"] as const;
export type ConnectLanguage = (typeof CONNECT_LANGUAGES)[number];

export const CONNECT_COPY: Record<ConnectLanguage, ConnectCopy> = { en, es, it, pt };

/** Each language named in itself, for the switcher. */
export const LANGUAGE_NAMES: Record<ConnectLanguage, string> = {
  en: "English",
  es: "Español",
  it: "Italiano",
  pt: "Português",
};

/** From `Accept-Language`, or the browser's languages joined with commas. English otherwise. */
export function pickConnectLanguage(accept: string | null | undefined): ConnectLanguage {
  return preferredLanguage(accept, CONNECT_LANGUAGES);
}

/** In the browser, where no request header is at hand. */
export function browserConnectLanguage(): ConnectLanguage {
  const nav = globalThis.navigator;
  return pickConnectLanguage(nav?.languages?.join(",") || nav?.language);
}
