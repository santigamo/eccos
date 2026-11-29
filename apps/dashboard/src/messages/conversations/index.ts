import type { Catalog } from "../../i18n/locales";
import { type ConversationsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** The Conversations page: the list, the thread, the reply box and the template sheet it opens. */
export const conversations: Catalog<ConversationsCopy> = { en, es, it, pt };
