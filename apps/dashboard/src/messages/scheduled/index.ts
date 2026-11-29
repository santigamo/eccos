import type { Catalog } from "../../i18n/locales";
import { type ScheduledCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Scheduled sends: the list, its first-run block, the cancel dialog, and the "Schedule a send" sheet. */
export const scheduled: Catalog<ScheduledCopy> = { en, es, it, pt };

export type { ScheduledCopy };
