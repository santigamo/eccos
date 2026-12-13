import type { Catalog } from "../../i18n/locales";
import { type AgentsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** Agents: the workspace step and consent of an authorization, approval, secret claims and Connected agents. */
export const agents: Catalog<AgentsCopy> = { en, es, it, pt };

export type { AgentsCopy };
