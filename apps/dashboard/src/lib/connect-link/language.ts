import { preferredLanguage } from "../../i18n/locales";
import { type ConnectLinkLanguage, connectLink } from "../../messages/connect-link";
import type { ConnectLinkCopy } from "../../messages/connect-link/en";

export type { ConnectLinkLanguage };

/** Spanish when `Accept-Language` ranks it above English; English otherwise. */
export function pickLanguage(acceptLanguage: string | null | undefined): ConnectLinkLanguage {
  return preferredLanguage(acceptLanguage, ["en", "es"]);
}

export function copyFor(language: ConnectLinkLanguage): ConnectLinkCopy {
  return connectLink[language];
}
