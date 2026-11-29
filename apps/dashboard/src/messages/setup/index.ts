import type { Catalog } from "../../i18n/locales";
import { type SetupCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The /setup wizard, its paywall and the setup-window strip. */
export const setup: Catalog<SetupCopy> = { en, es, it, pt };

export type { SetupCopy };
