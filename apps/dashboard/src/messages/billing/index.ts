import type { Catalog } from "../../i18n/locales";
import { type BillingCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The /billing page and the billing summary on /settings. */
export const billing: Catalog<BillingCopy> = { en, es, it, pt };
