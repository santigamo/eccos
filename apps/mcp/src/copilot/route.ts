import { COPILOT_PATH, copilotResource } from "@eccos/console-contract";
import { createMcpHandler } from "agents/mcp/server";
import type { Context } from "hono";
import type { Env } from "../env";
import { JWT_SHAPE, jsonRpcError } from "../http";
import { logFailure } from "../tools/registry";
import { createCopilotServer } from "./server";

const RATE_LIMIT_PERIOD_SECONDS = 60;

const unauthorized = () => {
  const response = jsonRpcError(401, -32001, "invalid_token");
  response.headers.set("WWW-Authenticate", 'Bearer error="invalid_token"');
  return response;
};

/**
 * `/copilot-mcp`: the support copilot's host calls it server to server with a `copilot+jwt`
 * the console minted, so a browser Origin is refused and no CORS header is ever sent. Every
 * request is authorized by `ConsoleRPC.authorizeCopilot`, then rate-limited per user and workspace.
 */
export async function copilotRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const request = c.req.raw;
  const env = c.env;
  if (request.headers.has("origin")) return jsonRpcError(403, -32000, "forbidden");
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !JWT_SHAPE.test(token)) return unauthorized();
  const authorized = await env.CONSOLE.authorizeCopilot(copilotResource(env.MCP_RESOURCE), token).catch((error: unknown) => {
    logFailure("authorize_copilot_failure", null, error);
    throw error;
  });
  if (!authorized.ok) return unauthorized();
  const { actor } = authorized;
  const { success } = await env.MCP_RATE_LIMITER.limit({ key: `copilot:${actor.userId}:${actor.organizationId}` });
  if (!success) {
    const limited = jsonRpcError(429, -32000, "rate_limited");
    limited.headers.set("Retry-After", String(RATE_LIMIT_PERIOD_SECONDS));
    return limited;
  }
  const clients = { gateway: env.GATEWAY, console: env.CONSOLE };
  const consoleOrigin = new URL(env.CONSOLE_ORIGIN).origin;
  const mcp = createMcpHandler(() => createCopilotServer(actor, clients, consoleOrigin), {
    route: COPILOT_PATH,
    legacy: "stateless",
    allowedHostnames: [new URL(env.MCP_RESOURCE).hostname],
    allowedOriginHostnames: [],
    corsOptions: false,
  });
  return mcp(request, env, c.executionCtx as ExecutionContext);
}
