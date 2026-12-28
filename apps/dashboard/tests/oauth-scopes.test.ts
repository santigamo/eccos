/**
 * The console's two uses of the contract's scopes: what its authorization server issues and what
 * the consent page offers. A scope added to the contract must reach both, with its words.
 */

import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { AGENT_SCOPES } from "@eccos/console-contract";
import { getMigrations } from "better-auth/db/migration";
import { createAuth } from "../src/auth/auth";
import { CaptureMailSender } from "../src/auth/mail";
import { requestedScopes } from "../src/lib/oauth-scopes";
import { en } from "../src/messages/agents/en";
import { oauthCrossOriginApi } from "../src/server/oauth-cross-origin";

const BASE_URL = "http://localhost:3000";
const CONTRACT_SCOPES = Object.keys(AGENT_SCOPES);

/** What the authorization server publishes, and so what it accepts in a request. */
async function issuedScopes(): Promise<string[]> {
  const auth = createAuth({
    database: new Database(":memory:"),
    secret: "test-secret-32-chars-minimum-length!!",
    baseURL: BASE_URL,
    trustedOrigins: [BASE_URL],
    mcpResource: "http://localhost:8788/mcp/oauth-scopes",
    mail: new CaptureMailSender(),
  });
  await (await getMigrations(auth.options)).runMigrations();
  const request = new Request(`${BASE_URL}/.well-known/oauth-authorization-server`);
  const response = await oauthCrossOriginApi(request, new URL(request.url).pathname, () => auth);
  expect(response?.status).toBe(200);
  return ((await response!.json()) as { scopes_supported: string[] }).scopes_supported;
}

describe("the console's scopes are the contract's", () => {
  test("the authorization server issues every contract scope and offline_access", async () => {
    expect((await issuedScopes()).sort()).toEqual([...CONTRACT_SCOPES, "offline_access"].sort());
  });

  test("the consent page offers every contract scope, each with its words", () => {
    const { choices } = requestedScopes(CONTRACT_SCOPES.join(" "));
    expect([...choices].sort()).toEqual([...CONTRACT_SCOPES].sort());
    for (const choice of choices) {
      expect(en.consent.scopes[choice]?.title, choice).toBeTruthy();
      expect(en.consent.scopes[choice]?.detail, choice).toBeTruthy();
    }
  });

  test("the choices keep the page's order, whatever order the request names them in", () => {
    expect(requestedScopes("eccos:administer eccos:configure eccos:send eccos:operate eccos:view").choices).toEqual([
      "eccos:view",
      "eccos:operate",
      "eccos:send",
      "eccos:configure",
      "eccos:administer",
    ]);
  });

  test("offline_access is stated, never offered as a choice", () => {
    expect(requestedScopes("offline_access eccos:view")).toEqual({ choices: ["eccos:view"], offlineAccess: true });
    expect(requestedScopes("eccos:view").offlineAccess).toBe(false);
  });

  test("an unknown scope in a request is not offered", () => {
    expect(requestedScopes("eccos:erase eccos:view openid")).toEqual({ choices: ["eccos:view"], offlineAccess: false });
  });
});
