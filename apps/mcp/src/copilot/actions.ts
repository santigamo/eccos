import { AGENT_SCOPES, type CopilotActor } from "@eccos/console-contract";
import { roleHolds } from "../permissions";
import { deliveriesRetryFailed, heldEventsReplay } from "../tools/deliveries";
import { numberRecheck } from "../tools/numbers";
import { type AuditTrail, ForbiddenError, type McpActor, ToolError, type ToolDefinition, capabilities } from "../tools/registry";
import { templateSendTest } from "../tools/templates";
import { webhookResubscribe } from "../tools/webhook";
import { CopilotError, type CopilotErrorCode, type CopilotTool } from "./tool";
import { accountWabas, choosePhone, chooseWaba, phoneNumberIdInput, wabaIdInput } from "./waba";

/** The client id the copilot's audit lines carry, where an agent's OAuth client id would be. */
export const COPILOT_CLIENT = "copilot";

/** An existing tool's failure codes that are not a precondition, as the copilot's closed codes. */
const CODE_OF: Partial<Record<string, CopilotErrorCode>> = {
  rule_broken: "invalid_arguments",
  invalid_recipient: "invalid_arguments",
  invalid_window: "invalid_arguments",
  window_too_long: "invalid_arguments",
  parameter_mismatch: "invalid_arguments",
  key_reused: "invalid_arguments",
  not_found: "not_found",
  template_not_found: "not_found",
  no_phone: "not_found",
  // Eccos's own send rate limit: worth retrying in a minute, as an upstream failure is.
  rate_limited: "upstream_error",
  recheck_failed: "upstream_error",
  resubscribe_failed: "upstream_error",
  graph: "upstream_error",
  unknown: "upstream_error",
};

/** The person's live role as an MCP actor holding every action that role allows. */
const actorOf = (actor: CopilotActor): McpActor => ({
  userId: actor.userId,
  organizationId: actor.organizationId,
  workspaceName: null,
  accountId: actor.accountId,
  role: actor.role,
  actions: Object.values(AGENT_SCOPES).filter((action) => roleHolds(actor.role, action)),
  elevatedUntil: null,
  clientId: COPILOT_CLIENT,
  timeZone: actor.timeZone ?? null,
  scope: [],
});

interface ActionSpec {
  confirm: NonNullable<CopilotTool["confirm"]>;
  description: string;
  /** The result fields the host gets: identifiers and counts, never `detail`, `nextTool` or Meta's text. */
  keep: string[];
}

/**
 * An existing `/mcp` tool behind the copilot's contract: its rules and gateway calls as they are,
 * its WABA resolved here so a wrong one is a code, and its result and failures reduced to codes.
 */
function action(tool: ToolDefinition, spec: ActionSpec): CopilotTool {
  const takesWaba = "wabaId" in tool.inputSchema.shape;
  const takesPhone = "phoneNumberId" in tool.inputSchema.shape;
  return {
    name: tool.name,
    title: tool.title,
    description: spec.description,
    inputSchema: tool.inputSchema.extend({ ...(takesWaba ? { wabaId: wabaIdInput } : {}), ...(takesPhone ? { phoneNumberId: phoneNumberIdInput } : {}) }),
    // Avisso asks twice for a destructive tool, whatever `confirm` says.
    annotations: { ...tool.annotations, destructiveHint: false },
    confirm: spec.confirm,
    run: async (input, call) => {
      Object.assign(call.trail, tool.audit?.(input, undefined));
      if (!roleHolds(call.actor.role, tool.action)) throw new CopilotError("forbidden");
      // The tool's own step-up is the console session's, fresh now; the OAuth approval flow never runs here.
      if (tool.stepUp && !(call.actor.stepUpUntil !== null && call.actor.stepUpUntil > Date.now())) throw new CopilotError("step_up_required");
      const phoneNumberId = input.phoneNumberId as string | undefined;
      const waba = takesWaba ? chooseWaba(await accountWabas(call), input.wabaId as string | undefined, phoneNumberId) : null;
      if (waba && takesPhone) choosePhone(waba, phoneNumberId);
      const args = waba ? { ...input, wabaId: waba.wabaId } : input;
      const actor = actorOf(call.actor);
      const deps = { ...capabilities(actor, call.clients), consoleOrigin: call.consoleOrigin, toolActions: {} };
      const trail: AuditTrail = { note: (ids) => Object.assign(call.trail, ids), detail: () => {} };
      try {
        const value = (await tool.run(args, actor, deps, trail)) as Record<string, unknown>;
        Object.assign(call.trail, tool.audit?.(args, value));
        return Object.fromEntries(spec.keep.map((field) => [field, value[field]]));
      } catch (error) {
        if (error instanceof ForbiddenError) throw new CopilotError("forbidden");
        if (error instanceof ToolError) throw new CopilotError((error.detail && CODE_OF[error.detail]) || "precondition_failed");
        throw error;
      }
    },
  };
}

export const ACTION_TOOLS: readonly CopilotTool[] = [
  action(numberRecheck, {
    confirm: "none",
    description: "Re-runs Eccos's setup of a pending or failed WABA, or one without a number: its Meta webhook subscription and its phone numbers. Safe to repeat.",
    keep: ["wabaId", "status", "recheckRan"],
  }),
  action(webhookResubscribe, {
    confirm: "single",
    description: "Asks Meta again to send an active WABA's events to Eccos. A person with two-factor needs to have confirmed their code in the last 15 minutes.",
    keep: ["status", "wabaId"],
  }),
  action(deliveriesRetryFailed, {
    confirm: "single",
    description: "Queues again the failed webhook forwards of one WABA between from and to (at most 30 days apart), after the webhook was fixed.",
    keep: ["status", "wabaId", "requeued", "skippedRedacted"],
  }),
  action(heldEventsReplay, {
    confirm: "single",
    description: "Forwards, oldest first, the events kept while the workspace was paused for billing.",
    keep: ["status", "replayed"],
  }),
  action(templateSendTest, {
    confirm: "single",
    description: "Sends one approved template as a real WhatsApp message to one test recipient the person gave. It reaches a real phone and Meta charges for it.",
    keep: ["status", "messageId", "wabaId", "phoneNumberId", "name", "language"],
  }),
];
