import { afterEach, expect, test } from "bun:test";
import { authClient } from "../src/auth/auth-client";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a Google-only account's enrollment code request is a POST, the only method the endpoint takes", async () => {
  const methods: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    methods.push(init?.method ?? (input instanceof Request ? input.method : "GET"));
    return Response.json({ status: true });
  }) as typeof fetch;

  await authClient.twoFactor.sendEnableCode({}, { baseURL: "http://localhost/api/auth" });
  await authClient.twoFactor.sendEnableCode({ password: "secret" }, { baseURL: "http://localhost/api/auth" });

  expect(methods).toEqual(["POST", "POST"]);
});
