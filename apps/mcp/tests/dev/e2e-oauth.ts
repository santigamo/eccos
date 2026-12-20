/**
 * End to end against the real console (task 0.5's local half): the MCP SDK client discovers the
 * console, registers by DCR and runs OAuth; the person's side (sign-up, workspace step, consent,
 * approval, claim) goes through the console's own endpoints and server functions over HTTP, the UI
 * minus the clicks. Then tool calls through apps/mcp, ConsoleRPC and the gateway. Nothing is stubbed
 * but Meta and the mail provider (the verify-eccos fake).
 *
 * Needs, on this machine: the fake on 8790, the gateway on 8787 (verify-eccos gateway entry), the
 * built console (`bun run build:dashboard`) under `wrangler dev -c dist/server/wrangler.json` on
 * 3000 with its D1 persisted at $CONSOLE_STATE, and apps/mcp under `wrangler dev` on 8788.
 *   CONSOLE_STATE=… FAKE_LOG=… EVIDENCE_DIR=… bun apps/mcp/tests/dev/e2e-oauth.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Client,
  type OAuthClientInformationFull,
  type OAuthClientProvider,
  type OAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";

const MCP = "http://localhost:8788/mcp";
const CONSOLE = "http://localhost:3000";
const GATEWAY = "http://localhost:8787";
const DASHBOARD = fileURLToPath(new URL("../../../dashboard", import.meta.url).href);
const { CONSOLE_STATE, FAKE_LOG, EVIDENCE_DIR = "evidence" } = process.env;
if (!CONSOLE_STATE || !FAKE_LOG) throw new Error("set CONSOLE_STATE and FAKE_LOG");
mkdirSync(EVIDENCE_DIR, { recursive: true });

const email = `e2e+${Date.now()}@eccos-verify.example`;
const password = "Verify-Passw0rd-2026!";
const secrets: string[] = [];
const redact = (text: string) =>
  secrets.reduce((out, secret) => out.replaceAll(secret, "<redacted>"), text).replace(/(token=|#)[A-Za-z0-9._~-]{20,}/g, "$1<redacted>");
const steps: { step: string; result: unknown }[] = [];
const record = (step: string, result: unknown) => {
  steps.push({ step, result });
  console.log(`${step}: ${redact(JSON.stringify(result)).slice(0, 240)}`);
};

// The person's browser: one cookie jar for the console.
let cookie = "";
async function browse(url: string, init: RequestInit = {}) {
  const response = await fetch(new URL(url, CONSOLE), {
    ...init,
    redirect: "manual",
    headers: { origin: CONSOLE, cookie, ...(init.headers as Record<string, string>) },
  });
  const set = (response.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map((c) => c.split(";")[0] ?? "");
  const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
  for (const c of set) jar.set(c.split("=")[0], c);
  cookie = [...jar.values()].filter((c) => !c.endsWith("=")).join("; ");
  return response;
}
const postJson = (path: string, body: unknown) =>
  browse(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const oauthQuery = (url: string) => new URL(url, CONSOLE).search.slice(1);

// A console server function, called as its page does: the built Worker names it by a hash.
const serverFnIds = new Map<string, string>();
for (const file of readdirSync(join(DASHBOARD, "dist/server/assets"))) {
  const text = readFileSync(join(DASHBOARD, "dist/server/assets", file), "utf8");
  for (const m of text.matchAll(/id: "([0-9a-f]{64})",\s*name: "(\w+)"/g)) serverFnIds.set(m[2] as string, m[1] as string);
}
const startPkg = realpathSync(join(DASHBOARD, "node_modules/@tanstack/react-start/package.json"));
const { toJSONAsync, fromJSON } = await import(createRequire(startPkg).resolve("seroval"));
async function serverFn(name: string, data?: unknown) {
  const id = serverFnIds.get(name);
  if (!id) throw new Error(`no server function ${name} in dist`);
  const payload = JSON.stringify(await toJSONAsync({ data, context: {} }));
  let response = await browse(`/_serverFn/${id}`, { method: "POST", headers: { "x-tsr-serverfn": "true", "content-type": "application/json" }, body: payload });
  if (response.status === 405) response = await browse(`/_serverFn/${id}?payload=${encodeURIComponent(payload)}`, { headers: { "x-tsr-serverfn": "true" } });
  const decoded = fromJSON({ t: JSON.parse(await response.text()), f: 0, m: [] }) as { result?: unknown; error?: unknown };
  return decoded.error ?? decoded.result;
}

const d1 = (sql: string) =>
  execFileSync("bunx", ["wrangler", "d1", "execute", "eccos-auth", "--local", "-c", "dist/server/wrangler.json", "--persist-to", CONSOLE_STATE as string, "--command", sql], {
    cwd: DASHBOARD,
    stdio: "pipe",
  });

const mailLink = () => {
  const lines = readFileSync(FAKE_LOG as string, "utf8").split("\n").filter((l) => l.includes('"path":"/mail/') && l.toLowerCase().includes(email));
  const body = JSON.parse(JSON.parse(lines.at(-1) as string).body) as { variables: Record<string, string> };
  return Object.values(body.variables).find((v) => typeof v === "string" && v.includes("/api/auth/verify-email")) as string;
};

/** Sign-up, verification, the workspace step and consent, as the person's browser goes through them. */
async function person(authorizationUrl: URL): Promise<{ params: URLSearchParams; accountId: string }> {
  const toSignIn = await browse(authorizationUrl.href);
  const signInPage = toSignIn.headers.get("location") as string;
  record("authorize without a session", { status: toSignIn.status, location: new URL(signInPage, CONSOLE).pathname });
  const signUp = await postJson("/api/auth/sign-up/email", { email, password, name: "E2E", callbackURL: `/api/auth/oauth2/authorize?${oauthQuery(signInPage)}` });
  record("sign-up", { status: signUp.status });
  const verified = await browse(mailLink());
  record("verification link from the mail", { status: verified.status, location: verified.headers.get("location") && new URL(verified.headers.get("location") as string, CONSOLE).pathname });
  const signIn = (await (await postJson("/api/auth/sign-in/email", { email, password, oauth_query: oauthQuery(signInPage) })).json()) as { url: string };
  record("sign-in resumes the authorization", { next: new URL(signIn.url, CONSOLE).pathname });
  const workspacePage = await browse(signIn.url, { headers: { accept: "text/html" } });
  record("GET /oauth/workspace", { status: workspacePage.status, rendersStep: (await workspacePage.text()).includes("Create your workspace") });
  const created = (await serverFn("createOrganization", { name: "E2E Shop" })) as { ok: boolean; data: { accountId: string } };
  record("createOrganization (the workspace step's form)", created);
  const consentStep = (await (await postJson("/api/auth/oauth2/continue", { postLogin: true, oauth_query: oauthQuery(signIn.url) })).json()) as { url: string };
  const consentPage = await browse(consentStep.url, { headers: { accept: "text/html" } });
  const html = await consentPage.text();
  record("GET /oauth/consent", { status: consentPage.status, showsAgent: html.includes("Eccos e2e client"), showsScopes: html.includes("Administer the workspace") });
  const consented = (await (await postJson("/api/auth/oauth2/consent", { accept: true, oauth_query: oauthQuery(consentStep.url) })).json()) as { url: string };
  const callback = new URL(consented.url);
  record("consent → client callback", { origin: callback.origin + callback.pathname, hasCode: callback.searchParams.has("code"), iss: callback.searchParams.get("iss") });
  return { params: callback.searchParams, accountId: created.data.accountId };
}

let clientInformation: OAuthClientInformationFull | undefined;
let tokens: OAuthTokens | undefined;
let verifier = "";
let authorizationUrl: URL | undefined;
const provider: OAuthClientProvider = {
  redirectUrl: "http://localhost:9876/callback",
  clientMetadata: {
    client_name: "Eccos e2e client",
    redirect_uris: ["http://localhost:9876/callback"],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: "eccos:view eccos:operate eccos:send eccos:configure eccos:administer offline_access",
  },
  clientInformation: () => clientInformation,
  saveClientInformation: (info) => {
    clientInformation = info as OAuthClientInformationFull;
  },
  tokens: () => tokens,
  saveTokens: (next) => {
    tokens = next;
    secrets.push(next.access_token, ...(next.refresh_token ? [next.refresh_token] : []));
  },
  redirectToAuthorization: (url) => {
    authorizationUrl = url;
  },
  saveCodeVerifier: (value) => {
    verifier = value;
  },
  codeVerifier: () => verifier,
};

const connect = async () => {
  const client = new Client({ name: "eccos-e2e", version: "1.0.0" }, { capabilities: {} });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP), { authProvider: provider }));
  return client;
};

// 1. Unauthorized: the SDK discovers the console from the 401 and registers the client.
const transport = new StreamableHTTPClientTransport(new URL(MCP), { authProvider: provider });
try {
  const first = new Client({ name: "eccos-e2e", version: "1.0.0" }, { capabilities: {} });
  await first.connect(transport);
  await first.listTools();
  throw new Error("expected a 401");
} catch (error) {
  if (!(error instanceof UnauthorizedError)) throw error;
}
record("401 → discovery and DCR", { clientId: clientInformation?.client_id, authorize: authorizationUrl && new URL(authorizationUrl).origin + new URL(authorizationUrl).pathname });

// 2. The person, then the code exchange.
const { params, accountId } = await person(authorizationUrl as URL);
await transport.finishAuth(params);
record("token exchange", { tokenType: tokens?.token_type, scope: tokens?.scope, refresh: Boolean(tokens?.refresh_token) });

// 3. Tools, through apps/mcp → ConsoleRPC.authorize → GatewayRPC.
const client = await connect();
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const out = { isError: result.isError === true, result: result.structuredContent ?? result.content };
  record(`tool ${name}${Object.keys(args).length ? ` ${JSON.stringify(args)}` : ""}`, out);
  return out;
};
record("tools/list", (await client.listTools()).tools.map((tool) => tool.name));
await call("workspace_get");
await call("numbers_list");

// A WABA as Embedded Signup leaves it, through the gateway's admin route (the fake Meta knows 100200300).
const registered = await fetch(`${GATEWAY}/v1/accounts/${accountId}/wabas`, {
  method: "POST",
  headers: { authorization: "Bearer verify-admin-key", "content-type": "application/json" },
  body: JSON.stringify({
    wabaId: "100200300",
    metaAccessToken: "fake-token",
    callbackUrl: "https://gateway.eccos-verify.example/webhooks/meta",
    phones: [{ phoneNumberId: "555001", displayPhoneNumber: "+34600000001" }],
  }),
});
record("gateway admin: register WABA 100200300", { status: registered.status });
await call("number_recheck", { wabaId: "100200300" });
await call("numbers_list");
await call("templates_list", { wabaId: "100200300" });
await call("number_health_get", { wabaId: "100200300" });
await call("webhook_get", { wabaId: "100200300" });

// 4. A step-up tool: approval through the console's page, then the same call again.
const asked = (await call("connect_link_create")).result as { approvalUrl?: string };
const approvalUrl = new URL(asked.approvalUrl as string);
const requestId = approvalUrl.searchParams.get("request") as string;
const page = await browse(approvalUrl.pathname + approvalUrl.search, { headers: { accept: "text/html" } });
record("GET /agents/approve (signed in as the grant's user)", { status: page.status });
record("getAgentApproval", await serverFn("getAgentApproval", { requestId }));
// Two-factor is optional; a user who set it up approves with a fresh code. Stand in for the
// enrollment the way tests/helpers/step-up.ts does: enrolled and stale is refused, then fresh passes.
d1(`update user set twoFactorEnabled = 1 where email = '${email}'`);
record("approveAgentRequest with a stale second factor", await serverFn("approveAgentRequest", { requestId }));
d1(
  `update session set stepUpAt = strftime('%Y-%m-%dT%H:%M:%fZ','now') where userId = (select id from user where email = '${email}')`,
);
record("approveAgentRequest after step-up", await serverFn("approveAgentRequest", { requestId }));
await call("connect_link_create");
await call("workspace_get");

// 5. A secret by claim: the agent never sees it; the claim command's POST redeems it once.
const claim = (await call("api_key_create", { label: "e2e" })).result as { claimUrl?: string };
const token = new URL(claim.claimUrl as string).hash.slice(1);
const redeem = () => fetch(`${CONSOLE}/api/claim`, { method: "POST", body: new URLSearchParams({ token }) });
// Before the first POST, so that POST's success proves a GET (a link preview) spends nothing.
const peek = await fetch(`${CONSOLE}/api/claim?token=${token}`);
record("GET /api/claim before redeeming", { status: peek.status });
const first = await redeem();
const secret = await first.text();
secrets.push(secret);
record("POST /api/claim", { status: first.status, type: first.headers.get("content-type"), keyPrefix: secret.slice(0, 3) });
const again = await redeem();
record("POST /api/claim again", { status: again.status, body: await again.json() });
const v1 = await fetch(`${GATEWAY}/v1/wabas/100200300/templates`, { headers: { authorization: `Bearer ${secret}` } });
record("the claimed key on /v1", { status: v1.status });
await call("api_keys_list");

// 6. Revoke in Settings: the next request is refused.
record("Connected agents", await serverFn("listConnectedAgents"));
record("revokeConnectedAgent", await serverFn("revokeConnectedAgent", { clientId: clientInformation?.client_id }));
try {
  await client.callTool({ name: "workspace_get", arguments: {} });
  record("tool call after revoke", { refused: false });
} catch (error) {
  record("tool call after revoke", { refused: true, error: (error as Error).constructor.name });
}

writeFileSync(join(EVIDENCE_DIR, "e2e-oauth.json"), `${redact(JSON.stringify({ ranAt: new Date().toISOString(), email, steps }, null, 2))}\n`);
console.log(`wrote ${join(EVIDENCE_DIR, "e2e-oauth.json")}`);
process.exit(0);
