import type { Catalog } from "../../i18n/locales";
import { type TwoFactorCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Two-factor authentication, backup codes and the step-up sheet. */
export const twoFactor: Catalog<TwoFactorCopy> = { en, es, it, pt };

export type { TwoFactorCopy };
