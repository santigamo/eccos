import type { Catalog } from "../../i18n/locales";
import { type TemplatesCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The templates area: the list, the authoring page, the send sheet and the rules that refuse a draft. */
export const templates: Catalog<TemplatesCopy> = { en, es, it, pt };
