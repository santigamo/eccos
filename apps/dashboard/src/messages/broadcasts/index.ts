import type { Catalog } from "../../i18n/locales";
import { type BroadcastsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Broadcasts: the list, one broadcast, the compose and review page, and the readings of a recipient list. */
export const broadcasts: Catalog<BroadcastsCopy> = { en, es, it, pt };

export type { BroadcastsCopy };
