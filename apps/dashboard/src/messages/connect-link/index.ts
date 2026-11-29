import { type ConnectLinkCopy, en } from "./en";
import { es } from "./es";

/**
 * The public connection-link page, read by a business the console never signed in.
 * English and Spanish only, picked from `Accept-Language` alone.
 */
export const connectLink: { en: ConnectLinkCopy; es: ConnectLinkCopy } = { en, es };

export type ConnectLinkLanguage = keyof typeof connectLink;
