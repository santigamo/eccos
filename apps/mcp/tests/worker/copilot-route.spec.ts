import { beforeEach, describe, expect, it } from "vitest";
import { COPILOT_TOOLS } from "../../src/copilot/tools";
import { TOOLS } from "../../src/tools";
import { COPILOT_URL, connectCopilot, copilotActor, copilotCalls, copilotToken, postCopilot } from "./copilot";
import { grantToken, makeActor, postMcp, resetStubs, toolsList } from "./helpers";

beforeEach(resetStubs);

/** Everything `/copilot-mcp` may ever serve. Adding a tool means adding it here, on purpose. */
const ALLOWLIST = {
  copilot_context_get: null,
  copilot_playbook_get: null,
  copilot_verify: null,
  number_recheck: "none",
  webhook_resubscribe: "single",
  deliveries_retry_failed: "single",
  held_events_replay: "single",
  template_send_test: "single",
} as const;

const corsHeaders = (response: Response) => [...response.headers.keys()].filter((name) => name.startsWith("access-control-"));

describe("/copilot-mcp authorization", () => {
  it("answers 401 without a token, or with one that is not a JWT, before asking the console", async () => {
    for (const token of [undefined, "not-a-jwt"]) {
      const response = await postCopilot(toolsList(), { token });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe('Bearer error="invalid_token"');
    }
    expect(await copilotCalls()).toEqual([]);
  });

  it("asks the console for the copilot resource, and answers 401 to every refusal", async () => {
    const actor = copilotActor();
    for (const code of ["invalid_token", "not_a_member", "no_account"] as const) {
      const token = await copilotToken(actor, { ok: false, code });
      expect((await postCopilot(toolsList(), { token })).status).toBe(401);
    }
    expect(new Set((await copilotCalls()).map((call) => call.resource))).toEqual(new Set([COPILOT_URL]));
  });

  it("does not take a /mcp access token, and /mcp does not take a host token", async () => {
    const oauth = await grantToken(makeActor());
    expect((await postCopilot(toolsList(), { token: oauth })).status).toBe(401);
    const host = await copilotToken(copilotActor());
    expect((await postMcp(toolsList(), { token: host })).status).toBe(401);
  });

  it("sends no CORS header and refuses any browser Origin", async () => {
    const token = await copilotToken(copilotActor());
    const ok = await postCopilot(toolsList(), { token });
    const fromBrowser = await postCopilot(toolsList(), { token, headers: { origin: "http://localhost:3000" } });
    const preflight = await postCopilot(null, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    const anonymous = await postCopilot(toolsList());

    expect(ok.status).toBe(200);
    expect(fromBrowser.status).toBe(403);
    expect(preflight.status).toBe(403);
    for (const response of [ok, fromBrowser, preflight, anonymous]) expect(corsHeaders(response)).toEqual([]);
  });

  // wrangler.vitest.jsonc: 30 requests per 60 seconds.
  it("rate-limits per user and workspace", async () => {
    const actor = copilotActor();
    const token = await copilotToken(actor);
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) statuses.push((await postCopilot(toolsList(i), { token })).status);
    const limited = await postCopilot(toolsList(), { token });
    const otherWorkspace = await postCopilot(toolsList(), { token: await copilotToken({ ...actor, organizationId: "org-b" }) });

    expect(statuses).toEqual(Array(30).fill(200));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(otherWorkspace.status).toBe(200);
  });
});

describe("/copilot-mcp body cap", () => {
  const oversized = () => JSON.stringify({ ...toolsList(), padding: "x".repeat(4 * 1024 * 1024) });

  it("refuses a body over 4 MiB by Content-Length", async () => {
    const token = await copilotToken(copilotActor());
    const body = oversized();
    const response = await postCopilot(undefined, { token, raw: body, headers: { "content-length": String(body.length) } });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ jsonrpc: "2.0", error: { code: -32600, message: "payload_too_large" }, id: null });
  });

  it("refuses a chunked body over 4 MiB while reading it", async () => {
    const token = await copilotToken(copilotActor());
    const bytes = new TextEncoder().encode(oversized());
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < bytes.length; offset += 64 * 1024) controller.enqueue(bytes.slice(offset, offset + 64 * 1024));
        controller.close();
      },
    });
    const response = await postCopilot(undefined, { token, raw: stream });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { message: "payload_too_large" } });
  });
});

describe("COPILOT_TOOLS", () => {
  it("holds exactly the allowlist, separate from /mcp's TOOLS", () => {
    expect(COPILOT_TOOLS.map((tool) => tool.name).sort()).toEqual(Object.keys(ALLOWLIST).sort());
    expect(TOOLS.some((tool) => tool.name.startsWith("copilot_"))).toBe(false);
  });

  it("lists each tool with its annotations, and the confirmation the host applies to each action", async () => {
    const client = await connectCopilot(await copilotToken(copilotActor({ role: "viewer" })));
    const { tools } = await client.listTools();
    await client.close();

    expect(tools.map((tool) => tool.name).sort()).toEqual(Object.keys(ALLOWLIST).sort());
    for (const tool of tools) {
      const confirm = ALLOWLIST[tool.name as keyof typeof ALLOWLIST];
      expect(tool.annotations?.readOnlyHint).toBe(confirm === null);
      // Whatever cannot be undone, the host confirms every time.
      if (tool.annotations?.destructiveHint) expect(confirm).toBe("single");
      expect(tool._meta?.["avisso/confirm"]).toBe(confirm ?? undefined);
      expect(tool.inputSchema.type).toBe("object");
    }
    expect(tools.find((tool) => tool.name === "copilot_verify")?.inputSchema.properties?.check).toMatchObject({
      enum: ["waba-connected", "send-ok", "webhook-ok"],
    });
  });
});
