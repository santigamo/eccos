import { env } from "cloudflare:workers";
import type { Env } from "../../src/env";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { grantToken, makeActor, postMcp, resetStubs, toolsList } from "./helpers";

beforeEach(resetStubs);

afterEach(() => {
  vi.restoreAllMocks();
});

// wrangler.vitest.jsonc: 30 requests per 60 seconds per user and client.
const LIMIT = 30;

describe("rate limit", () => {
  it("answers 429 with Retry-After once one user and client exceed the limit, and no one else", async () => {
    // The real limiter's 60 s window can roll over mid-loop and restart the count.
    const counts = new Map<string, number>();
    const limit = vi.spyOn((env as unknown as Env).MCP_RATE_LIMITER, "limit").mockImplementation(async ({ key }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= LIMIT };
    });
    const actor = makeActor();
    const token = await grantToken(actor);
    const statuses: number[] = [];
    for (let i = 0; i < LIMIT; i++) statuses.push((await postMcp(toolsList(i), { token })).status);
    const limited = await postMcp(toolsList(), { token });
    const sameUserOtherClient = await postMcp(toolsList(), { token: await grantToken({ ...actor, clientId: "client-2" }) });
    const otherActor = makeActor();
    const otherUser = await postMcp(toolsList(), { token: await grantToken(otherActor) });

    expect(statuses).toEqual(Array(LIMIT).fill(200));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(await limited.json()).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Too many requests from this agent. Wait 60 seconds, then retry." },
      id: null,
    });
    expect(sameUserOtherClient.status).toBe(200);
    expect(otherUser.status).toBe(200);
    expect(limit.mock.calls.map(([arg]) => arg.key)).toEqual([
      ...Array(LIMIT + 1).fill(`${actor.userId}:${actor.clientId}`),
      `${actor.userId}:client-2`,
      `${otherActor.userId}:${otherActor.clientId}`,
    ]);
  });
});
