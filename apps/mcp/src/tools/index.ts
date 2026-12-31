import { McpServer, type ServerContext, createRequestStateCodec } from "@modelcontextprotocol/server";
import listing from "../../server.json";
import { auditEvent } from "../audit";
import { apiKeyCreate, apiKeyRevoke, apiKeysList } from "./api-keys";
import { billingGet } from "./billing";
import { connectLinkCreate, connectSessionCreate, connectLinkGet } from "./connect";
import { DELIVERY_TOOLS } from "./deliveries";
import { messagesList } from "./messages";
import { numberRecheck, numbersList, numberReferenceSet, numberHealthGet } from "./numbers";
import { type Clients, type ElevationState, type McpActor, type ToolDefinition, capabilities, registerTool, toolActions } from "./registry";
import { TEMPLATE_TOOLS } from "./templates";
import { webhookGet, webhookResubscribe } from "./webhook";
import { workspaceGet } from "./workspace-get";

/** Every tool the server ships, one table. */
export const TOOLS: readonly ToolDefinition[] = [
  workspaceGet,
  billingGet,
  connectLinkCreate,
  connectLinkGet,
  connectSessionCreate,
  numbersList,
  numberRecheck,
  numberReferenceSet,
  numberHealthGet,
  webhookGet,
  webhookResubscribe,
  apiKeysList,
  apiKeyCreate,
  apiKeyRevoke,
  ...TEMPLATE_TOOLS,
  messagesList,
  ...DELIVERY_TOOLS,
];

/** What every client is told on connecting, before it picks a tool; workspace_get is named only when it is listed. */
export const instructions = (workspaceGet: boolean) => [
  workspaceGet
    ? "Call workspace_get first and follow its nextTool; every result's detail and nextTool say what to do next."
    : "Every result's detail and nextTool say what to do next.",
  "URLs in results are for a person to open in a browser; never fetch them yourself.",
  "Times in results are ISO 8601 in the person's time zone, offset included; show them as the person reads dates, in their language, never as raw ISO or UTC.",
  "Sends reach real phones and Meta charges the business for them, so confirm with the person before sending, and before deleting a template or replaying held events.",
].join(" ");

const REQUEST_STATE_TTL_SECONDS = 600;
const MIN_KEY_BYTES = 32;

let shortKeyReported = false;

/**
 * The sealing key when it is usable. A key shorter than 32 bytes counts as unset, so URL
 * elicitation stays off; that is said once per isolate, never with the value.
 */
function usableKey(key: string | undefined): string | null {
  if (!key) return null;
  if (new TextEncoder().encode(key).byteLength >= MIN_KEY_BYTES) return key;
  if (!shortKeyReported) {
    shortKeyReported = true;
    console.error(
      JSON.stringify({
        level: "error",
        area: "mcp",
        event: "request_state_key_too_short",
        detail: "REQUEST_STATE_KEY must be at least 32 bytes; URL elicitation is off until it is.",
      }),
    );
  }
  return null;
}

export interface ServerOptions {
  requestStateKey?: string;
  /** The console's public origin, for links a person opens (`/connect`). */
  consoleOrigin: string;
  /** The tool a `tools/call` with this JSON-RPC id names, for the audit line of a refused state. */
  toolOf?: (id: unknown) => string | undefined;
}

/**
 * The MCP server for one request: only the tools whose action the actor has (live role ∩
 * granted scopes, design § 2.1). With a sealing key, `requestState` is an HMAC over
 * { requestId, tool } bound to this grant, and the SDK refuses any other with -32602 before a
 * handler runs; each refusal writes an audit line. The registry is a parameter so tests can add
 * fixture tools.
 */
export function createServer(
  actor: McpActor,
  clients: Clients,
  registry: readonly ToolDefinition[],
  { requestStateKey, consoleOrigin, toolOf = () => undefined }: ServerOptions,
): McpServer {
  const key = usableKey(requestStateKey);
  const codec = key
    ? createRequestStateCodec<ElevationState>({
        key,
        ttlSeconds: REQUEST_STATE_TTL_SECONDS,
        bind: () => `${actor.userId}\0${actor.clientId}\0${actor.organizationId}`,
      })
    : null;
  const verify = async (state: string, ctx: ServerContext) => {
    if (!codec) throw new Error("no request state is expected");
    try {
      return await codec.verify(state, ctx);
    } catch (error) {
      auditEvent({
        action: toolOf(ctx.mcpReq.id) ?? ctx.mcpReq.method,
        actorUserId: actor.userId,
        organizationId: actor.organizationId,
        accountId: actor.accountId,
        clientId: actor.clientId,
        resource: null,
        outcome: "denied",
        detail: "invalid_request_state",
      });
      throw error;
    }
  };
  const listed = registry.filter((tool) => toolActions(tool).every((action) => actor.actions.includes(action)));
  const server = new McpServer(
    { name: "eccos", title: listing.title, version: listing.version, websiteUrl: listing.websiteUrl, icons: listing.icons },
    { instructions: instructions(listed.some((tool) => tool.name === workspaceGet.name)), ...(codec ? { requestState: { verify } } : {}) },
  );
  const deps = {
    ...capabilities(actor, clients),
    consoleOrigin,
    toolActions: Object.fromEntries(registry.map((tool) => [tool.name, toolActions(tool)])),
  };
  const step = { codec, console: clients.console };
  for (const tool of listed) registerTool(server, tool, actor, deps, step);
  return server;
}
