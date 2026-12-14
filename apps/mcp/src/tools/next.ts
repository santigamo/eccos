import type { AgentAction } from "@eccos/console-contract";
import { forbiddenMessage } from "../permissions";
import type { McpActor, ToolDeps } from "./registry";

/** The tools a result can point at. What each needs comes from the registry (`deps.toolActions`). */
export const NEXT_TOOLS = [
  "api_key_create",
  "api_keys_list",
  "billing_get",
  "billing_link_create",
  "connect_link_create",
  "connect_link_get",
  "deliveries_list",
  "deliveries_retry_failed",
  "delivery_get",
  "delivery_retry",
  "held_events_replay",
  "messages_list",
  "number_health_get",
  "number_recheck",
  "numbers_list",
  "template_create",
  "template_edit",
  "template_send_test",
  "templates_list",
  "webhook_get",
  "workspace_get",
] as const;

export type NextTool = (typeof NEXT_TOOLS)[number];

/** How `tool` moves things on. `call` names `tool` and no other tool. */
export interface Step {
  tool: NextTool;
  call: string;
}

/** Every tool result's guidance: what its state means, and the tool to call next, if any. */
export interface Guidance {
  detail: string;
  nextTool: NextTool | null;
}

const lacking = (deps: ToolDeps, tool: NextTool): AgentAction | null | undefined => {
  const actions = deps.toolActions[tool];
  if (!actions) return null;
  return actions.find((action) => !deps.can(action));
};

/** Whether this connection holds every action `tool` needs. */
export const callable = (deps: ToolDeps, tool: NextTool) => lacking(deps, tool) === undefined;

/**
 * `fact` says where things stand; each step says how its tool moves them on. Only the steps whose
 * tool this connection may call (every action it needs, its reads included) are said, and the
 * first of them is `nextTool`. When none may be called, the agent is told the first action the
 * connection lacks, so no result ever names a tool the connection cannot call.
 */
export function offer(deps: ToolDeps, actor: McpActor, fact: string, ...steps: Step[]): Guidance {
  const allowed = steps.filter((step) => callable(deps, step.tool));
  const [first] = allowed;
  if (first) return { detail: [fact, ...allowed.map((step) => step.call)].join(" "), nextTool: first.tool };
  const missing = steps[0] ? lacking(deps, steps[0].tool) : null;
  return { detail: missing ? `${fact} ${forbiddenMessage(missing, actor)}` : fact, nextTool: null };
}
