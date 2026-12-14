import { env } from "cloudflare:workers";
import type { Env } from "../../src/env";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copilotActor, copilotToken, postCopilot } from "./copilot";
import { consoleStub, resetStubs, toolsList } from "./helpers";

beforeEach(resetStubs);

const limiter = (env as unknown as Env).MCP_RATE_LIMITER;
afterEach(() => {
  vi.restoreAllMocks();
});

function captureErrors(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  });
  return lines;
}

const unavailable = { jsonrpc: "2.0", error: { code: -32000, message: "upstream_error" }, id: null };

describe("/copilot-mcp failure logs", () => {
  it("logs a failing authorizeCopilot as one line without the token, and answers a JSON-RPC 503", async () => {
    const token = await copilotToken(copilotActor());
    await consoleStub.failAuthorize(`upstream rejected ${token}`);
    const lines = captureErrors();
    const response = await postCopilot(toolsList(), { token });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual(unavailable);
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { level: "error", area: "mcp", event: "authorize_copilot_failure", tool: null, error: "Error" },
    ]);
    expect(lines.join("\n")).not.toContain(token);
  });

  it("logs a failing rate limiter as one line without its message, and answers a JSON-RPC 503", async () => {
    const token = await copilotToken(copilotActor());
    vi.spyOn(limiter, "limit").mockRejectedValue(new Error(`limiter leaked ${token}`));
    const lines = captureErrors();
    const response = await postCopilot(toolsList(), { token });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual(unavailable);
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { level: "error", area: "mcp", event: "rate_limit_failure", tool: null, error: "Error" },
    ]);
    expect(lines.join("\n")).not.toContain(token);
  });

  it("answers anything else thrown with a JSON-RPC 500, logged without its message", async () => {
    const token = await copilotToken(copilotActor());
    vi.spyOn(limiter, "limit").mockImplementation(() => {
      throw new Error(`limiter leaked ${token}`);
    });
    const lines = captureErrors();
    const response = await postCopilot(toolsList(), { token });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ jsonrpc: "2.0", error: { code: -32603, message: "internal_error" }, id: null });
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { level: "error", area: "mcp", event: "unhandled_failure", tool: null, error: "Error" },
    ]);
    expect(lines.join("\n")).not.toContain(token);
  });
});
