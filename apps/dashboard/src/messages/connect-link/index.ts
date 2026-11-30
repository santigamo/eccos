import type { Catalog } from "../../i18n/locales";
import { type ConnectLinkCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The public connection-link page, read by a business the console never signed in. */
export const connectLink: Catalog<ConnectLinkCopy> = { en, es, it, pt };
