import type { Catalog } from "../../i18n/locales";
import { type NumbersCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The /numbers page: the table, its notes, and the dialogs it opens. */
export const numbers: Catalog<NumbersCopy> = { en, es, it, pt };
