import type { Catalog } from "../../i18n/locales";
import { type SendingCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The API door and cancel dialog that Broadcasts and Scheduled sends share. */
export const sending: Catalog<SendingCopy> = { en, es, it, pt };

export type { SendingCopy };
