import type { Catalog } from "../../i18n/locales";
import { type ConnectCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The connect flow: the first-run wizard, the add-number dialog's wizard and its fix cards. */
export const connectFlow: Catalog<ConnectCopy> = { en, es, it, pt };
