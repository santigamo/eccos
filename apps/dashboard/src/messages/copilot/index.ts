import type { Catalog } from "../../i18n/locales";
import { type CopilotCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The support copilot's entry points in the console. */
export const copilot: Catalog<CopilotCopy> = { en, es, it, pt };
