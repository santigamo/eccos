import type { Catalog } from "../../i18n/locales";
import { type AiAgentsCopy, en } from "./en";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";

/** /ai-agents: the MCP server, the guides per assistant and a starter prompt. */
export const aiAgents: Catalog<AiAgentsCopy> = { en, es, it, pt };

export type { AiAgentsCopy };
