import type { Catalog } from "../../i18n/locales";
import { type ErrorCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The console's words for the codes the gateway and the server functions return. */
export const errors: Catalog<ErrorCopy> = { en, es, it, pt };

/**
 * A message kept as its code until it renders, so a language switch rewords it.
 * State that holds something to say holds one of these, never a resolved string.
 */
export type Said = (m: ErrorCopy) => string;

export type { ErrorCopy };
