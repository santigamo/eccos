import type { Catalog } from "../../i18n/locales";
import { type BillingNoticeCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The subscription notices: closed workspace, paused sending, the first-run gate. */
export const billingNotice: Catalog<BillingNoticeCopy> = { en, es, it, pt };
