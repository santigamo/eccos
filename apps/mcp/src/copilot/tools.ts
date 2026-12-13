import { PLAYBOOKS } from "@eccos/copilot-playbooks";
import { z } from "zod";
import { ACTION_TOOLS } from "./actions";
import { copilotContextGet } from "./context";
import { type CopilotTool, defineCopilotTool } from "./tool";
import { copilotVerify } from "./verify";

const copilotPlaybookGet = defineCopilotTool({
  name: "copilot_playbook_get",
  title: "Copilot playbook",
  description: "The playbook entries, in priority order, every locale included. For the host, not the model.",
  inputSchema: z.object({}),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async () => ({ entries: PLAYBOOKS }),
});

/**
 * Every tool `/copilot-mcp` serves, closed and separate from `/mcp`'s `TOOLS`: the three the host
 * calls itself, then the actions it may offer the model. Removing numbers, resetting syncs, data
 * deletion, credentials and billing are never here (tests/worker/copilot-tools.spec.ts).
 */
export const COPILOT_TOOLS: readonly CopilotTool[] = [copilotContextGet, copilotPlaybookGet, copilotVerify, ...ACTION_TOOLS];
