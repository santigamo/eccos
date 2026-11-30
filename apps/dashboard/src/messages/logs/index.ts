import type { Catalog } from "../../i18n/locales";
import { type LogsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The Messages, Events and forwarding-queue logs, their sheets, the pager and the Retry failed sheet. */
export const logs: Catalog<LogsCopy> = { en, es, it, pt };

export type { LogsCopy };
