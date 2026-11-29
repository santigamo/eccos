import type { Catalog } from "../../i18n/locales";
import { type CapabilityCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** A number's capabilities: status tag, capability line, bulk gate and Meta's fixes. */
export const capabilities: Catalog<CapabilityCopy> = { en, es, it, pt };

export type { CapabilityCopy };
