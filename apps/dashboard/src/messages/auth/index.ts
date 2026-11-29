import type { Catalog } from "../../i18n/locales";
import { type AuthCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The screens before and around sign-in: sign-in, sign-up, password reset, first workspace, invitations. */
export const auth: Catalog<AuthCopy> = { en, es, it, pt };

export type { AuthCopy };
