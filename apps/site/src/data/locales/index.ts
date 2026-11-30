import type { Locale, LocaleContent } from "../types";
import { en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Spanish is the default language and lives at the root; the others live under `/<locale>`. */
export const LOCALES: readonly Locale[] = ["es", "en", "it", "pt"];

export const CONTENT: Record<Locale, LocaleContent> = { es, en, it, pt };
