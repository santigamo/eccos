import type { Catalog } from "../../i18n/locales";
import { type WebhooksCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** /webhooks: the forwarding target, what Meta sends Eccos, and the receiver reference. */
export const webhooks: Catalog<WebhooksCopy> = { en, es, it, pt };
