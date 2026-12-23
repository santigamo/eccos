import type { Catalog } from "../../i18n/locales";
import { type ContractCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Accepting the contract: the line on workspace creation and the dialog an owner gets. */
export const contract: Catalog<ContractCopy> = { en, es, it, pt };
