import type { CopilotActor } from "@eccos/console-contract";
import { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { type AuditResource, auditEvent } from "../audit";
import { type Clients, logFailure } from "../tools/registry";
import { COPILOT_CLIENT } from "./actions";
import { type CopilotCall, CopilotError, type CopilotErrorCode, type CopilotTool } from "./tool";
import { COPILOT_TOOLS } from "./tools";

/** The structured value, with the same JSON in the text block. */
const result = (value: Record<string, unknown>, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
  structuredContent: value,
  ...(isError ? { isError } : {}),
});

/**
 * Advertises `schema` in tools/list but lets every call reach the handler, which validates it
 * itself: the SDK's own refusal is free text, and a copilot error is only ever a code.
 */
const advertised = (schema: z.ZodObject) =>
  ({ "~standard": { version: 1, vendor: "eccos", validate: (value: unknown) => ({ value }), jsonSchema: schema["~standard"].jsonSchema } }) as unknown as z.ZodObject;

async function invoke(tool: CopilotTool, args: unknown, call: Omit<CopilotCall, "trail">, trail: AuditResource) {
  const parsed = tool.inputSchema.safeParse(args ?? {});
  if (!parsed.success) return { code: "invalid_arguments" as const };
  try {
    return { value: await tool.run(parsed.data, { ...call, trail }) };
  } catch (error) {
    if (error instanceof CopilotError) return { code: error.code };
    logFailure("copilot_tool_failure", tool.name, error);
    return { code: "upstream_error" as const };
  }
}

/** The copilot's MCP server for one request: every tool in `tools`, acting as `actor`. */
export function createCopilotServer(
  actor: CopilotActor,
  clients: Clients,
  consoleOrigin: string,
  tools: readonly CopilotTool[] = COPILOT_TOOLS,
): McpServer {
  const server = new McpServer({ name: "eccos-copilot", version: "0.1.0" });
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: advertised(tool.inputSchema),
        annotations: tool.annotations,
        ...(tool.confirm ? { _meta: { "avisso/confirm": tool.confirm } } : {}),
      },
      async (args: unknown) => {
        const trail: AuditResource = {};
        const outcome: { value?: Record<string, unknown>; code?: CopilotErrorCode } = await invoke(tool, args, { actor, clients, consoleOrigin }, trail);
        if (tool.annotations.readOnlyHint !== true) {
          auditEvent({
            action: tool.name,
            actorUserId: actor.userId,
            organizationId: actor.organizationId,
            accountId: actor.accountId,
            clientId: COPILOT_CLIENT,
            resource: Object.keys(trail).length > 0 ? trail : null,
            outcome: outcome.code === undefined ? "success" : outcome.code === "forbidden" || outcome.code === "step_up_required" ? "denied" : "failed",
            detail: outcome.code ?? null,
          });
        }
        return (outcome.code === undefined ? result(outcome.value ?? {}) : result({ code: outcome.code }, true)) as never;
      },
    );
  }
  return server;
}
