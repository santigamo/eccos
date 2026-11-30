import type { Catalog } from "../../i18n/locales";
import { type StatusCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The Status page, gateway-health lines, the held-events sentence, and the words status tags and counts use. */
export const status: Catalog<StatusCopy> = { en, es, it, pt };

export type { StatusCopy };
