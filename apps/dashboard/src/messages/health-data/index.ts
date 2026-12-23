import type { Catalog } from "../../i18n/locales";
import { type HealthDataCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Whether the workspace handles health data: the notice, its row in Settings and what the answer limits. */
export const healthData: Catalog<HealthDataCopy> = { en, es, it, pt };
