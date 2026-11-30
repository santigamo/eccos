import type { Catalog } from "../../i18n/locales";
import { type SettingsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** /settings: the workspace panel, conversation history, two-factor authentication and the step-up sheet. */
export const settings: Catalog<SettingsCopy> = { en, es, it, pt };
