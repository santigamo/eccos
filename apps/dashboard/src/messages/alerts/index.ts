import type { Catalog } from "../../i18n/locales";
import { type AlertsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The proactive alert banners above every page. */
export const alerts: Catalog<AlertsCopy> = { en, es, it, pt };
