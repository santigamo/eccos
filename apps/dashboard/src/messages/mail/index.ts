import type { Catalog } from "../../i18n/locales";
import { en, type MailCopy } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The emails the console sends, in the recipient's language: sign-up, reset, two-factor, invitations and Santi's funnel notes. */
export const mail: Catalog<MailCopy> = { en, es, it, pt };

export type { AccountTemplateKey, Block, MailCopy, MailTemplateKey, TemplateCopy } from "./en";
