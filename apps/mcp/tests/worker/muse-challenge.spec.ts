import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { expect, it } from "vitest";
import { createApp } from "../../src/app";
import type { Env } from "../../src/env";

const get = (token: string, configured?: string) =>
  createApp().fetch(
    new Request(`${new URL((env as unknown as Env).MCP_RESOURCE).origin}/.well-known/muse-challenge/${token}`),
    { ...(env as unknown as Env), MUSE_CHALLENGE: configured },
    createExecutionContext(),
  );

it("proves the host to Muse with the configured token only, as plain text and without a sign-in", async () => {
  const response = await get("abc123", "abc123");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/plain");
  expect(await response.text()).toBe("muse-challenge=abc123");

  expect((await get("another", "abc123")).status).not.toBe(200);
  expect((await get("undefined")).status).not.toBe(200);
});
