import type { Catalog } from "../../i18n/locales";
import { type ChromeCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Words of the shared UI primitives, wherever they render. */
export const chrome: Catalog<ChromeCopy> = { en, es, it, pt };
