import type { Catalog } from "../../i18n/locales";
import { type TestSendingCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The Test sending sheet and its verified or blocked result. */
export const testSending: Catalog<TestSendingCopy> = { en, es, it, pt };

export type { TestSendingCopy };
