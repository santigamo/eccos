import type { Catalog } from "../../i18n/locales";
import { type ShellCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The app shell: masthead, sidebar navigation, setup companion and the user menu. */
export const shell: Catalog<ShellCopy> = { en, es, it, pt };
