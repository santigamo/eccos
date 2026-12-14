import { COPILOT_PATH, copilotResource } from "@eccos/console-contract";
import { createMcpHandler } from "agents/mcp/server";
import type { Context } from "hono";
import type { Env } from "../env";
import { JWT_SHAPE, cappedText, jsonRpcError } from "../http";
import { logFailure } from "../tools/registry";
import { createCopilotServer } from "./server";

const RATE_LIMIT_PERIOD_SECONDS = 60;

const unauthorized = () => {
  const response = jsonRpcError(401, -32001, "invalid_token");
  response.headers.set("WWW-Authenticate", 'Bearer error="invalid_token"');
  return response;
};

/** An upstream binding failed: logged without its message, answered 503 so the host retries. */
const failed = (event: string) => (error: unknown) => {
  logFailure(event, null, error);
  return null;
};
const unavailable = () => jsonRpcError(503, -32000, "upstream_error");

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
  const authorized = await env.CONSOLE.authorizeCopilot(copilotResource(env.MCP_RESOURCE), token).catch(failed("authorize_copilot_failure"));
  if (authorized === null) return unavailable();
  if (!authorized.ok) return unauthorized();
  const { actor } = authorized;
  const limit = await env.MCP_RATE_LIMITER.limit({ key: `copilot:${actor.userId}:${actor.organizationId}` }).catch(failed("rate_limit_failure"));
  if (limit === null) return unavailable();
  if (!limit.success) {
    const limited = jsonRpcError(429, -32000, "rate_limited");
    limited.headers.set("Retry-After", String(RATE_LIMIT_PERIOD_SECONDS));
    return limited;
  }
  if (request.method === "POST" && (await cappedText(request)) === null) return jsonRpcError(413, -32600, "payload_too_large");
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
