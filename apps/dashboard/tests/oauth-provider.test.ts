/**
 * The console as the OAuth 2.1 authorization server for the MCP resource
 * (contract §6 and §9 "OAuth authorization server endpoints", design §2.1,
 * §3.1, §3.4, §3.5). Driven through the in-process handler and the server
 * entry's own routing helpers, against a real sqlite schema.
 */

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { getMigrations } from "better-auth/db/migration";
import { createAuth, type Auth } from "../src/auth/auth";
import { CaptureMailSender } from "../src/auth/mail";
import {
  BLOCKED_AUTH_ENDPOINTS,
  BLOCKED_AUTH_PREFIXES,
  blockedAuthEndpointResponse,
  isBlockedAuthEndpoint,
} from "../src/auth/blocked-endpoints";
import { CIMD_USER_AGENT, cimdFetch, WORKSPACE_CLAIM } from "../src/auth/oauth-provider";
import { pendingAuthorizationURL, withPendingAuthorization } from "../src/auth/pending-authorization";
import { deleteUnusedOAuthClients } from "../src/auth/oauth-client-cleanup";
import { GRANT_IS_LIVE, MAX_LIVE_GRANTS, otherLiveGrants } from "../src/auth/oauth-grants";
import { oauthCrossOriginApi } from "../src/server/oauth-cross-origin";
import { OAUTH_BODY_LIMIT, oauthRequestWithinLimits } from "../src/server/oauth-request-limits";
import { applyAgentElevation } from "./helpers/migrations";

const BASE_URL = "http://localhost:3000";
/**
 * A fresh resource per database. The provider seeds its resource row once per
 * PROCESS (`resourceSeedScope: "process"`, oauth-provider.ts), which is right for
 * a Worker with one D1, while every test here brings a new in-memory database.
 */
let RESOURCE = "http://localhost:8788/mcp";
let databases = 0;
const CLIENT_ORIGIN = "https://agent.example.com";
const REDIRECT_URI = `${CLIENT_ORIGIN}/callback`;
const PASSWORD = "correct-horse-battery";

async function testAuth() {
  const db = new Database(":memory:");
  RESOURCE = `http://localhost:8788/mcp/${++databases}`;
  const mail = new CaptureMailSender();
  const auth = createAuth({
    database: db,
    secret: "test-secret-32-chars-minimum-length!!",
    baseURL: BASE_URL,
    trustedOrigins: [BASE_URL],
    mcpResource: RESOURCE,
    mail,
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  applyAgentElevation(db);
  return { auth, db, mail };
}

/** What src/server.ts does with a request, up to the page gate. */
async function serve(auth: Auth, request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (isBlockedAuthEndpoint(pathname)) return blockedAuthEndpointResponse();
  const crossOrigin = oauthCrossOriginApi(request, pathname, () => auth);
  if (crossOrigin) return crossOrigin;
  if (pathname.startsWith("/api/auth/")) {
    const limited = await oauthRequestWithinLimits(request, pathname);
    return limited instanceof Response ? limited : auth.handler(limited);
  }
  return new Response("page gate", { status: 302, headers: { location: "/signin" } });
}

function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .filter((c) => !c.endsWith("="))
    .join("; ");
}

function post(auth: Auth, path: string, body: unknown, cookie?: string, headers: Record<string, string> = {}): Promise<Response> {
  return serve(
    auth,
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(body),
    }),
  );
}

/** The consent page's Allow: it names the workspace it showed, the session's. */
async function allow(auth: Auth, oauthQuery: string, cookie: string): Promise<Response> {
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  const shown = { "x-eccos-workspace": session?.session.activeOrganizationId ?? "" };
  return post(auth, "/oauth2/consent", { accept: true, oauth_query: oauthQuery }, cookie, shown);
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

/** Dynamic client registration from the agent's own origin, as Cursor does. */
async function registerClient(auth: Auth): Promise<string> {
  const response = await serve(
    auth,
    new Request(`${BASE_URL}/api/auth/oauth2/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: CLIENT_ORIGIN },
      body: JSON.stringify({
        client_name: "Agent",
        redirect_uris: [REDIRECT_URI],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      }),
    }),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { client_id: string }).client_id;
}

const CIMD_CLIENT_ID = `${CLIENT_ORIGIN}/client.json`;

/** Serves Client ID Metadata Documents from a fake origin until the returned restore is called. */
function serveMetadataDocuments(document: (url: string) => Record<string, unknown> = () => ({})) {
  const realFetch = globalThis.fetch;
  const fetched: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    fetched.push(url);
    return Response.json({
      client_id: url,
      client_name: "Agent",
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      ...document(url),
    });
  }) as unknown as typeof fetch;
  return {
    fetched,
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

/** GET authorize without a session: where it sends the browser, and the PKCE verifier. */
async function startAuthorization(auth: Auth, clientId: string) {
  const { verifier, challenge } = await pkce();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "eccos:view offline_access",
    resource: RESOURCE,
    state: "state-1",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const response = await serve(auth, new Request(`${BASE_URL}/api/auth/oauth2/authorize?${query}`));
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location")!, BASE_URL);
  return { location, verifier };
}

async function signUpVerified(auth: Auth, db: Database, email: string): Promise<void> {
  await post(auth, "/sign-up/email", { email, password: PASSWORD, name: email });
  db.query('UPDATE user SET "emailVerified" = 1 WHERE email = ?').run(email);
}

/** The signed query a page passes back, as oauthProviderClient sends it. */
function oauthQueryOf(url: string): string {
  return new URL(url, BASE_URL).search.slice(1);
}

/** Sign-in, workspace step and consent, as the pages will drive them: the redirect with the code. */
async function authorizeAsMember(auth: Auth, db: Database, email: string, client?: string) {
  const clientId = client ?? (await registerClient(auth));
  const { location, verifier } = await startAuthorization(auth, clientId);
  await signUpVerified(auth, db, email);
  const signIn = await post(auth, "/sign-in/email", { email, password: PASSWORD, oauth_query: oauthQueryOf(location.href) });
  const cookie = cookiesOf(signIn);
  const workspaceStep = ((await signIn.json()) as { url: string }).url;
  const organization = await auth.api.createOrganization({
    body: { name: "Shop", slug: crypto.randomUUID() },
    headers: new Headers({ cookie }),
  });
  await post(auth, "/organization/set-active", { organizationId: organization!.id }, cookie);
  const resumed = await post(auth, "/oauth2/continue", { postLogin: true, oauth_query: oauthQueryOf(workspaceStep) }, cookie);
  const consentPage = ((await resumed.json()) as { url: string }).url;
  const consent = await allow(auth, oauthQueryOf(consentPage), cookie);
  const callback = new URL(((await consent.json()) as { url: string }).url);
  return { clientId, verifier, callback, organizationId: organization!.id, workspaceStep, consentPage, cookie };
}

/** GET authorize as a signed-in browser: where Better Auth sends it next. */
async function authorizeSignedIn(auth: Auth, clientId: string, cookie: string, extra: Record<string, string> = {}) {
  const { verifier, challenge } = await pkce();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "eccos:view offline_access",
    resource: RESOURCE,
    state: "state-2",
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...extra,
  });
  const response = await serve(auth, new Request(`${BASE_URL}/api/auth/oauth2/authorize?${query}`, { headers: { cookie } }));
  expect(response.status).toBe(302);
  return { location: new URL(response.headers.get("location")!, BASE_URL), verifier };
}

async function continueAfterWorkspace(auth: Auth, workspaceStep: URL, cookie: string): Promise<Response> {
  return post(auth, "/oauth2/continue", { postLogin: true, oauth_query: oauthQueryOf(workspaceStep.href) }, cookie);
}

function exchangeCode(auth: Auth, clientId: string, callback: URL, verifier: string): Promise<Response> {
  return tokenRequest(auth, {
    grant_type: "authorization_code",
    code: callback.searchParams.get("code")!,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    resource: RESOURCE,
  });
}

function tokenRequest(auth: Auth, form: Record<string, string>): Promise<Response> {
  return serve(
    auth,
    new Request(`${BASE_URL}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: CLIENT_ORIGIN },
      body: new URLSearchParams(form),
    }),
  );
}

function claimsOf(jwt: string): Record<string, unknown> {
  const payload = jwt.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(payload)) as Record<string, unknown>;
}

describe("authorization server metadata", () => {
  test("the root document names the console origin as issuer and what MCP clients need", async () => {
    const { auth } = await testAuth();
    const response = await serve(
      auth,
      new Request(`${BASE_URL}/.well-known/oauth-authorization-server`, { headers: { origin: CLIENT_ORIGIN } }),
    );
    expect(response.status).toBe(200);
    const document = (await response.json()) as Record<string, unknown>;
    expect(document.issuer).toBe(BASE_URL);
    expect(document.authorization_endpoint).toBe(`${BASE_URL}/api/auth/oauth2/authorize`);
    expect(document.token_endpoint).toBe(`${BASE_URL}/api/auth/oauth2/token`);
    expect(document.registration_endpoint).toBe(`${BASE_URL}/api/auth/oauth2/register`);
    expect(document.code_challenge_methods_supported).toEqual(["S256"]);
    expect(document.client_id_metadata_document_supported).toBe(true);
    expect(document.token_endpoint_auth_methods_supported).toContain("none");
    expect(document.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);
    expect(document.scopes_supported).toEqual([
      "eccos:view",
      "eccos:operate",
      "eccos:send",
      "eccos:configure",
      "eccos:administer",
      "offline_access",
    ]);
    expect(document).not.toHaveProperty("introspection_endpoint");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });

  test("the issuer is the bare origin whatever path BETTER_AUTH_URL carries", async () => {
    const auth = createAuth({
      database: new Database(":memory:"),
      secret: "test-secret-32-chars-minimum-length!!",
      baseURL: "http://localhost:3000/",
      trustedOrigins: [BASE_URL],
      mcpResource: RESOURCE,
      mail: new CaptureMailSender(),
    });
    await (await getMigrations(auth.options)).runMigrations();
    const response = await serve(auth, new Request(`${BASE_URL}/.well-known/oauth-authorization-server`));
    expect(((await response.json()) as { issuer: string }).issuer).toBe(BASE_URL);
  });
});

describe("cross-origin endpoints (contract §6)", () => {
  for (const path of [
    "/.well-known/oauth-authorization-server",
    "/api/auth/oauth2/token",
    "/api/auth/oauth2/register",
    "/api/auth/jwks",
  ]) {
    test(`${path} answers a preflight from any origin, without credentials`, async () => {
      const { auth } = await testAuth();
      const response = await serve(
        auth,
        new Request(`${BASE_URL}${path}`, {
          method: "OPTIONS",
          headers: {
            origin: CLIENT_ORIGIN,
            "access-control-request-method": path.includes("oauth2") ? "POST" : "GET",
            "access-control-request-headers": "content-type, mcp-protocol-version",
          },
        }),
      );
      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("access-control-allow-headers")).toContain("mcp-protocol-version");
      expect(response.headers.get("access-control-allow-credentials")).toBeNull();
    });
  }

  test("the JWKS answers cross-origin and sets no cookie", async () => {
    const { auth } = await testAuth();
    const response = await serve(
      auth,
      new Request(`${BASE_URL}/api/auth/jwks`, { headers: { origin: CLIENT_ORIGIN } }),
    );
    expect(response.status).toBe(200);
    expect(((await response.json()) as { keys: unknown[] }).keys.length).toBeGreaterThan(0);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  test("registration ignores a session cookie: the client is never owned by whoever is signed in", async () => {
    const { auth, db } = await testAuth();
    await signUpVerified(auth, db, "signed-in@corp.test");
    const cookie = cookiesOf(await post(auth, "/sign-in/email", { email: "signed-in@corp.test", password: PASSWORD }));
    const response = await serve(
      auth,
      new Request(`${BASE_URL}/api/auth/oauth2/register`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: CLIENT_ORIGIN, cookie },
        body: JSON.stringify({ client_name: "Agent", redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none" }),
      }),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.getSetCookie()).toEqual([]);
    const owner = db.query('SELECT "userId" FROM "oauthClient"').get() as { userId: string | null };
    expect(owner.userId).toBeNull();
  });

  test("every other auth path keeps the same-origin policy", async () => {
    const { auth } = await testAuth();
    const response = await serve(
      auth,
      new Request(`${BASE_URL}/api/auth/sign-in/email`, {
        method: "OPTIONS",
        headers: { origin: CLIENT_ORIGIN, "access-control-request-method": "POST" },
      }),
    );
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("refused endpoints answer as if never registered", () => {
  const NOT_SERVED = [
    "/api/auth/token",
    "/api/auth/oauth2/introspect",
    "/api/auth/oauth2/userinfo",
    "/api/auth/oauth2/end-session",
    "/api/auth/oauth2/end-session/confirm",
    "/api/auth/oauth2/get-consents",
    "/api/auth/oauth2/get-consent",
    "/api/auth/oauth2/update-consent",
    "/api/auth/oauth2/delete-consent",
    "/api/auth/oauth2/create-client",
    "/api/auth/oauth2/get-client",
    "/api/auth/oauth2/get-clients",
    "/api/auth/oauth2/update-client",
    "/api/auth/oauth2/delete-client",
    "/api/auth/oauth2/client/rotate-secret",
    "/api/auth/oauth2/client/rotate-keys",
    "/api/auth/admin/oauth2/create-client",
    "/api/auth/admin/oauth2/update-client",
    "/api/auth/admin/oauth2/resources",
    "/api/auth/admin/oauth2/resources/x/clients/y",
    "/api/auth/.well-known/oauth-authorization-server",
    "/api/auth/.well-known/openid-configuration",
    "/api/auth/.well-known/oauth-protected-resource",
    "/api/auth/.well-known/oauth-protected-resource/mcp",
    "/.well-known/openid-configuration",
  ];

  test("outside the organization endpoints, the block list is exactly contract §9's Not served", () => {
    const oauthPaths = [...BLOCKED_AUTH_ENDPOINTS].filter((p) => !p.startsWith("/api/auth/organization/"));
    const exact = NOT_SERVED.filter((p) => !BLOCKED_AUTH_PREFIXES.some((prefix) => p.startsWith(prefix)));
    expect(oauthPaths.sort()).toEqual(exact.sort());
    expect([...BLOCKED_AUTH_PREFIXES].sort()).toEqual(["/api/auth/.well-known/", "/api/auth/admin/oauth2/"]);
  });

  for (const path of NOT_SERVED) {
    for (const method of ["GET", "POST"]) {
      test(`${method} ${path}`, async () => {
        const { auth, db } = await testAuth();
        await signUpVerified(auth, db, "probe@corp.test");
        const cookie = cookiesOf(await post(auth, "/sign-in/email", { email: "probe@corp.test", password: PASSWORD }));
        const request = (p: string) =>
          new Request(`${BASE_URL}${p}`, {
            method,
            headers: { "content-type": "application/json", origin: BASE_URL, cookie },
            ...(method === "POST" ? { body: "{}" } : {}),
          });
        const refused = await serve(auth, request(path));
        const unknown = await auth.handler(request("/api/auth/no-such-endpoint"));
        expect([refused.status, refused.statusText, await refused.text()]).toEqual([
          unknown.status,
          unknown.statusText,
          await unknown.text(),
        ]);
      });
    }
  }

  test("the session is not exposed as a JWT", async () => {
    const { auth, db } = await testAuth();
    await signUpVerified(auth, db, "jwt@corp.test");
    const cookie = cookiesOf(await post(auth, "/sign-in/email", { email: "jwt@corp.test", password: PASSWORD }));
    const session = await serve(auth, new Request(`${BASE_URL}/api/auth/get-session`, { headers: { cookie } }));
    expect(session.status).toBe(200);
    expect(session.headers.get("set-auth-jwt")).toBeNull();
  });

  test("the endpoints the flow needs are still served", () => {
    for (const path of [
      "/api/auth/oauth2/authorize",
      "/api/auth/oauth2/continue",
      "/api/auth/oauth2/consent",
      "/api/auth/oauth2/token",
      "/api/auth/oauth2/register",
      "/api/auth/oauth2/revoke",
      "/api/auth/oauth2/public-client",
      "/api/auth/oauth2/public-client-prelogin",
      "/api/auth/jwks",
      "/.well-known/oauth-authorization-server",
    ]) {
      expect(isBlockedAuthEndpoint(path)).toBe(false);
    }
  });
});

describe("client ID metadata documents", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function authorizeWithClientId(auth: Auth, clientId: string): Promise<Response> {
    const { challenge } = await pkce();
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      scope: "eccos:view",
      resource: RESOURCE,
      state: "s",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    return serve(auth, new Request(`${BASE_URL}/api/auth/oauth2/authorize?${query}`));
  }

  test("an http, loopback or private client id is refused without a fetch", async () => {
    const { auth } = await testAuth();
    const fetched: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      return new Response("{}");
    }) as typeof fetch;
    for (const clientId of [
      "http://agent.example.com/client.json",
      "https://127.0.0.1/client.json",
      "https://[::1]/client.json",
      "https://10.0.0.8/client.json",
      "https://192.168.1.4/client.json",
      "https://169.254.169.254/client.json",
    ]) {
      const response = await authorizeWithClientId(auth, clientId);
      const location = response.headers.get("location") ?? "";
      expect(response.status === 400 || location.includes("error=invalid_client")).toBe(true);
    }
    expect(fetched).toEqual([]);
  });

  test("a redirect is never followed, and the document is refused", async () => {
    const { auth } = await testAuth();
    const fetched: { url: string; redirect?: string; userAgent: string | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetched.push({ url: String(input), redirect: init?.redirect, userAgent: new Headers(init?.headers).get("user-agent") });
      return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest" } });
    }) as typeof fetch;
    const response = await authorizeWithClientId(auth, "https://agent.example.com/client.json");
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe("invalid_client");
    expect(fetched).toEqual([
      { url: "https://agent.example.com/client.json", redirect: "manual", userAgent: CIMD_USER_AGENT },
    ]);
  });

  const clients = (db: Database) => (db.query('SELECT count(*) AS n FROM "oauthClient"').get() as { n: number }).n;

  for (const [name, extra] of [
    ["over 5 KB", { padding: "p".repeat(6 * 1024) }],
    ["with a client_name over 100 characters", { client_name: "N".repeat(101) }],
    ["with more than 5 redirect URIs", { redirect_uris: Array.from({ length: 6 }, (_, i) => `${CLIENT_ORIGIN}/cb/${i}`) }],
    ["with a logo_uri over 512 characters", { logo_uri: `${CLIENT_ORIGIN}/${"l".repeat(512)}` }],
  ] as const) {
    test(`a document ${name} is refused and stores nothing`, async () => {
      const { auth, db } = await testAuth();
      const documents = serveMetadataDocuments(() => extra);
      try {
        const response = await authorizeWithClientId(auth, CIMD_CLIENT_ID);
        expect(response.status).toBe(400);
        expect(((await response.json()) as { error: string }).error).toBe("invalid_client");
      } finally {
        documents.restore();
      }
      expect(clients(db)).toBe(0);
    });
  }

  test("a document within the limits is accepted", async () => {
    const { auth, db } = await testAuth();
    const documents = serveMetadataDocuments(() => ({ client_name: "N".repeat(100), padding: "p".repeat(3 * 1024) }));
    try {
      expect((await authorizeWithClientId(auth, CIMD_CLIENT_ID)).status).toBe(302);
    } finally {
      documents.restore();
    }
    expect(clients(db)).toBe(1);
  });

  for (const [name, path, form, error] of [
    ["token", "/api/auth/oauth2/token", { grant_type: "refresh_token", refresh_token: "x", client_id: CIMD_CLIENT_ID }, "invalid_grant"],
    ["token with a made-up code", "/api/auth/oauth2/token", { grant_type: "authorization_code", code: "x", client_id: CIMD_CLIENT_ID }, "invalid_grant"],
    ["token with a client id over http", "/api/auth/oauth2/token", { grant_type: "authorization_code", code: "x", client_id: "http://agent.example.com/c.json" }, "invalid_client"],
    ["token with another grant type", "/api/auth/oauth2/token", { grant_type: "client_credentials", client_id: CIMD_CLIENT_ID }, "unsupported_grant_type"],
    ["revoke", "/api/auth/oauth2/revoke", { token: "x", client_id: CIMD_CLIENT_ID }, "invalid_client"],
  ] as const) {
    test(`${name} never resolves a metadata document the authorization endpoint has not`, async () => {
      const { auth, db } = await testAuth();
      const documents = serveMetadataDocuments();
      try {
        const response = await serve(
          auth,
          new Request(`${BASE_URL}${path}`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded", origin: CLIENT_ORIGIN },
            body: new URLSearchParams(form),
          }),
        );
        expect(response.status).toBe(400);
        const body = (await response.json()) as { error: string; error_description?: string };
        expect(body.error).toBe(error);
        expect(body.error_description ?? "").not.toMatch(/fetch/i);
        expect(documents.fetched).toEqual([]);
      } finally {
        documents.restore();
      }
      expect(clients(db)).toBe(0);
    });
  }

  test("the authorization endpoint allows 10 requests per minute per address", async () => {
    const { auth } = await testAuth();
    const clientId = await registerClient(auth);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await authorizeWithClientId(auth, clientId)).status);
    expect(statuses.slice(0, 10).every((status) => status === 302)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  test("the transport refuses http, other methods, credentials and oversized documents", async () => {
    globalThis.fetch = (async () => new Response("x".repeat(8 * 1024 + 1))) as unknown as typeof fetch;
    await expect(cimdFetch("http://agent.example.com/c.json")).rejects.toThrow(/HTTPS/);
    await expect(cimdFetch("https://agent.example.com/c.json", { method: "POST" })).rejects.toThrow(/GET/);
    await expect(cimdFetch("https://user:pw@agent.example.com/c.json")).rejects.toThrow(/credentials/);
    await expect(cimdFetch("https://agent.example.com/c.json")).rejects.toThrow(/too large/);
  });
});

describe("authorization code with PKCE", () => {
  test("an authorize request without a session goes to sign-in with the signed query", async () => {
    const { auth } = await testAuth();
    const clientId = await registerClient(auth);
    const { location } = await startAuthorization(auth, clientId);
    expect(location.pathname).toBe("/signin");
    expect(location.searchParams.get("client_id")).toBe(clientId);
    expect(location.searchParams.get("sig")).toBeTruthy();
  });

  test("the token's audience is the MCP resource and it carries the workspace", async () => {
    const { auth, db } = await testAuth();
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    expect(new URL(flow.workspaceStep, BASE_URL).pathname).toBe("/oauth/workspace");
    expect(new URL(flow.consentPage, BASE_URL).pathname).toBe("/oauth/consent");
    expect(flow.callback.origin + flow.callback.pathname).toBe(REDIRECT_URI);
    expect(flow.callback.searchParams.get("iss")).toBe(BASE_URL);
    const response = await tokenRequest(auth, {
      grant_type: "authorization_code",
      code: flow.callback.searchParams.get("code")!,
      code_verifier: flow.verifier,
      client_id: flow.clientId,
      redirect_uri: REDIRECT_URI,
      resource: RESOURCE,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.getSetCookie()).toEqual([]);
    const tokens = (await response.json()) as { access_token: string; refresh_token: string; expires_in: number };
    const claims = claimsOf(tokens.access_token);
    expect(claims.aud).toBe(RESOURCE);
    expect(claims.iss).toBe(BASE_URL);
    expect(claims[WORKSPACE_CLAIM]).toBe(flow.organizationId);
    expect(tokens.expires_in).toBe(3600);
    expect(tokens.refresh_token).toBeTruthy();
  });

  test("a wrong PKCE verifier gets no token", async () => {
    const { auth, db } = await testAuth();
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    const response = await tokenRequest(auth, {
      grant_type: "authorization_code",
      code: flow.callback.searchParams.get("code")!,
      code_verifier: (await pkce()).verifier,
      client_id: flow.clientId,
      redirect_uri: REDIRECT_URI,
      resource: RESOURCE,
    });
    expect(response.status).toBe(400);
  });

  test("refresh is refused once the user is no longer a member of the workspace", async () => {
    const { auth, db } = await testAuth();
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    const issued = (await (
      await tokenRequest(auth, {
        grant_type: "authorization_code",
        code: flow.callback.searchParams.get("code")!,
        code_verifier: flow.verifier,
        client_id: flow.clientId,
        redirect_uri: REDIRECT_URI,
        resource: RESOURCE,
      })
    ).json()) as { refresh_token: string };
    const refresh = (token: string) =>
      tokenRequest(auth, { grant_type: "refresh_token", refresh_token: token, client_id: flow.clientId, resource: RESOURCE });

    const stillMember = await refresh(issued.refresh_token);
    expect(stillMember.status).toBe(200);
    const rotated = (await stillMember.json()) as { refresh_token: string };

    db.query('DELETE FROM member WHERE "organizationId" = ?').run(flow.organizationId);
    const removed = await refresh(rotated.refresh_token);
    expect(removed.status).toBe(400);
    expect(await removed.json()).toEqual({ error: "invalid_grant" });
  });

  test("a code exchange is refused with invalid_grant once the user is no longer a member", async () => {
    const { auth, db } = await testAuth();
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    db.query('DELETE FROM member WHERE "organizationId" = ?').run(flow.organizationId);
    const response = await exchangeCode(auth, flow.clientId, flow.callback, flow.verifier);
    expect(response.status).toBe(400);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toEqual({ error: "invalid_grant" });
  });
});

describe("consent is never skipped (contract §9)", () => {
  test("a repeat authorization for the same client, workspace and scopes reaches the consent page again", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    expect((await exchangeCode(auth, first.clientId, first.callback, first.verifier)).status).toBe(200);

    const { location: workspaceStep, verifier } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    expect(workspaceStep.pathname).toBe("/oauth/workspace");
    const resumed = await continueAfterWorkspace(auth, workspaceStep, first.cookie);
    expect(resumed.status).toBe(200);
    const consentPage = new URL(((await resumed.json()) as { url: string }).url, BASE_URL);
    expect(consentPage.pathname).toBe("/oauth/consent");
    expect(consentPage.searchParams.has("code")).toBe(false);

    const consent = await allow(auth, oauthQueryOf(consentPage.href), first.cookie);
    const callback = new URL(((await consent.json()) as { url: string }).url);
    expect(callback.origin + callback.pathname).toBe(REDIRECT_URI);
    expect((await exchangeCode(auth, first.clientId, callback, verifier)).status).toBe(200);
  });

  test("an existing grant keeps refreshing after a repeat authorization", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const issued = (await (await exchangeCode(auth, first.clientId, first.callback, first.verifier)).json()) as {
      refresh_token: string;
    };
    const { location: workspaceStep } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    await continueAfterWorkspace(auth, workspaceStep, first.cookie);
    const refreshed = await tokenRequest(auth, {
      grant_type: "refresh_token",
      refresh_token: issued.refresh_token,
      client_id: first.clientId,
      resource: RESOURCE,
    });
    expect(refreshed.status).toBe(200);
  });

  test("prompt=none answers consent_required at the redirect URI and issues no code", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location } = await authorizeSignedIn(auth, first.clientId, first.cookie, { prompt: "none" });
    expect(location.origin + location.pathname).toBe(REDIRECT_URI);
    expect(location.searchParams.get("error")).toBe("consent_required");
    expect(location.searchParams.get("state")).toBe("state-2");
    expect(location.searchParams.has("code")).toBe(false);
  });

  test("a client's own prompt=consent or prompt=login still works", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location } = await authorizeSignedIn(auth, first.clientId, first.cookie, { prompt: "consent" });
    expect(location.pathname).toBe("/oauth/workspace");
    const login = await authorizeSignedIn(auth, first.clientId, first.cookie, { prompt: "login" });
    expect(login.location.pathname).toBe("/signin");
  });
});

describe("the authorization request for the MCP resource", () => {
  test("a POST authorize is given prompt=consent and offline_access, like a GET", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { challenge } = await pkce();
    const form = { response_type: "code", client_id: first.clientId, redirect_uri: REDIRECT_URI, scope: "eccos:view", resource: RESOURCE, state: "s", code_challenge: challenge, code_challenge_method: "S256" };
    const response = await serve(
      auth,
      new Request(`${BASE_URL}/api/auth/oauth2/authorize`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE_URL, cookie: first.cookie },
        body: new URLSearchParams(form),
      }),
    );
    const step = new URL(response.headers.get("location")!, BASE_URL);
    expect(step.pathname).toBe("/oauth/workspace");
    expect([step.searchParams.get("prompt"), step.searchParams.get("scope")]).toEqual(["consent", "eccos:view offline_access"]);
  });

  test("a metadata-document client that declares fewer scopes is stored with all of them, offline_access included", async () => {
    const { auth, db } = await testAuth();
    const documents = serveMetadataDocuments(() => ({ scope: "eccos:view" }));
    try {
      const first = await authorizeAsMember(auth, db, "owner@corp.test");
      const { location } = await authorizeSignedIn(auth, CIMD_CLIENT_ID, first.cookie, { scope: "eccos:view" });
      expect([location.pathname, location.searchParams.get("scope")]).toEqual(["/oauth/workspace", "eccos:view offline_access"]);
      const stored = db.query('SELECT "scopes" FROM "oauthClient" WHERE "clientId" = ?').get(CIMD_CLIENT_ID) as { scopes: string };
      expect(JSON.parse(stored.scopes)).toContain("offline_access");
    } finally {
      documents.restore();
    }
  });
});

describe("the workspace step and consent, posted directly", () => {
  test("Allow without the workspace the page showed is refused", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location: workspaceStep } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, workspaceStep, first.cookie)).json()) as { url: string }).url;
    const refused = await post(auth, "/oauth2/consent", { accept: true, oauth_query: oauthQueryOf(consentPage) }, first.cookie);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error_description: "workspace_changed" });
  });

  test("Allow is refused when another tab moved the session to another workspace since the page showed one", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location: workspaceStep } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, workspaceStep, first.cookie)).json()) as { url: string }).url;
    const other = await auth.api.createOrganization({ body: { name: "Other", slug: crypto.randomUUID() }, headers: new Headers({ cookie: first.cookie }) });
    await post(auth, "/organization/set-active", { organizationId: other!.id }, first.cookie);
    const allow = (shown: string) =>
      serve(
        auth,
        new Request(`${BASE_URL}/api/auth/oauth2/consent`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: BASE_URL, cookie: first.cookie, "x-eccos-workspace": shown },
          body: JSON.stringify({ accept: true, oauth_query: oauthQueryOf(consentPage) }),
        }),
      );

    const refused = await allow(first.organizationId);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error_description: "workspace_changed" });
    expect(db.query('SELECT count(*) AS n FROM "oauthConsent" WHERE "referenceId" = ?').get(other!.id)).toEqual({ n: 0 });
    expect(new URL(((await (await allow(other!.id)).json()) as { url: string }).url).searchParams.has("code")).toBe(true);
  });

  test("an accepted consent is audited with its person, workspace, client and scopes, never its code", async () => {
    const { auth, db } = await testAuth();
    const lines: string[] = [];
    const spy = spyOn(console, "info").mockImplementation((line: unknown) => void lines.push(String(line)));
    try {
      const { clientId, organizationId, callback } = await authorizeAsMember(auth, db, "owner@corp.test");
      const issued = lines.map((line) => JSON.parse(line)).filter((line) => line.action === "agent_grant_issue");
      const userId = (db.query("SELECT id FROM user").get() as { id: string }).id;
      expect(issued).toEqual([
        expect.objectContaining({ actorUserId: userId, organizationId, clientId, resource: { scopes: "eccos:view offline_access" }, outcome: "success" }),
      ]);
      expect(lines.join("\n")).not.toContain(callback.searchParams.get("code")!);
    } finally {
      spy.mockRestore();
    }
  });

  test("continue never binds a workspace the user has left: it goes back to the workspace step", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location: workspaceStep } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    db.query('DELETE FROM member WHERE "organizationId" = ?').run(first.organizationId);
    db.query('DELETE FROM "oauthConsent"').run();

    const resumed = await continueAfterWorkspace(auth, workspaceStep, first.cookie);
    const next = new URL(((await resumed.json()) as { url: string }).url, BASE_URL);
    expect(next.pathname).toBe("/oauth/workspace");
    expect(next.searchParams.has("code")).toBe(false);
    expect(db.query('SELECT count(*) AS n FROM "oauthConsent"').get()).toEqual({ n: 0 });
  });

  test("consent posted for a workspace the user has left is refused and stores nothing", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location: workspaceStep } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, workspaceStep, first.cookie)).json()) as { url: string })
      .url;
    db.query('DELETE FROM member WHERE "organizationId" = ?').run(first.organizationId);
    db.query('DELETE FROM "oauthConsent"').run();

    const consent = await allow(auth, oauthQueryOf(consentPage), first.cookie);
    expect(consent.status).toBeGreaterThanOrEqual(400);
    expect(await consent.text()).not.toContain("code=");
    expect(db.query('SELECT count(*) AS n FROM "oauthConsent"').get()).toEqual({ n: 0 });
  });

  test("another user's workspace can never become the session's workspace", async () => {
    const { auth, db } = await testAuth();
    const bob = await authorizeAsMember(auth, db, "bob@corp.test");
    await signUpVerified(auth, db, "mallory@corp.test");
    const cookie = cookiesOf(await post(auth, "/sign-in/email", { email: "mallory@corp.test", password: PASSWORD }));
    const setActive = await post(auth, "/organization/set-active", { organizationId: bob.organizationId }, cookie);
    expect(setActive.status).toBe(403);

    const { location: workspaceStep } = await authorizeSignedIn(auth, bob.clientId, cookie);
    const resumed = await continueAfterWorkspace(auth, workspaceStep, cookie);
    expect(new URL(((await resumed.json()) as { url: string }).url, BASE_URL).pathname).toBe("/oauth/workspace");
  });

  test("continue posted straight after a prior consent still reaches the consent page", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const resumed = await post(
      auth,
      "/oauth2/continue",
      { postLogin: true, oauth_query: oauthQueryOf(first.workspaceStep) },
      first.cookie,
    );
    expect(new URL(((await resumed.json()) as { url: string }).url, BASE_URL).pathname).toBe("/oauth/consent");
  });
});

describe("request limits on the public OAuth endpoints", () => {
  const register = (auth: Auth, body: BodyInit, headers: Record<string, string> = {}) =>
    serve(
      auth,
      new Request(`${BASE_URL}/api/auth/oauth2/register`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: CLIENT_ORIGIN, ...headers },
        body,
        // @ts-expect-error Bun needs it for a streamed body; the Workers runtime ignores it.
        duplex: "half",
      }),
    );
  const metadata = (extra: Record<string, unknown>) =>
    JSON.stringify({ client_name: "Agent", redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none", ...extra });
  const clients = (db: Database) => (db.query('SELECT count(*) AS n FROM "oauthClient"').get() as { n: number }).n;

  test("a registration body over the cap is refused before parsing, and stores nothing", async () => {
    const { auth, db } = await testAuth();
    const response = await register(auth, metadata({ client_name: "A".repeat(OAUTH_BODY_LIMIT) }));
    expect(response.status).toBe(400);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(((await response.json()) as { error: string }).error).toBe("invalid_client_metadata");
    expect(clients(db)).toBe(0);
  });

  test("the cap holds for a streamed body that declares no length, or a smaller one", async () => {
    const { auth, db } = await testAuth();
    const big = new TextEncoder().encode(metadata({ client_name: "A".repeat(4 * OAUTH_BODY_LIMIT) }));
    const stream = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (let i = 0; i < big.length; i += 1024) controller.enqueue(big.slice(i, i + 1024));
          controller.close();
        },
      });
    expect((await register(auth, stream())).status).toBe(400);
    expect((await register(auth, stream(), { "content-length": "100" })).status).toBe(400);
    expect(clients(db)).toBe(0);
  });

  test("a registration within the limits is accepted", async () => {
    const { auth, db } = await testAuth();
    const response = await register(
      auth,
      metadata({
        client_name: "N".repeat(100),
        redirect_uris: Array.from({ length: 5 }, (_, i) => `${CLIENT_ORIGIN}/cb/${i}`),
        client_uri: `${CLIENT_ORIGIN}/`,
        contacts: ["ops@agent.example.com"],
      }),
    );
    expect(response.status).toBe(201);
    expect(clients(db)).toBe(1);
  });

  const LONG_URI = `${CLIENT_ORIGIN}/${"p".repeat(512)}`;
  for (const [name, extra, error] of [
    ["client_name over 100 characters", { client_name: "N".repeat(101) }, "invalid_client_metadata"],
    ["more than 5 redirect URIs", { redirect_uris: Array.from({ length: 6 }, (_, i) => `${CLIENT_ORIGIN}/cb/${i}`) }, "invalid_redirect_uri"],
    ["a redirect URI over 512 characters", { redirect_uris: [LONG_URI] }, "invalid_redirect_uri"],
    ["a post-logout redirect URI over 512 characters", { post_logout_redirect_uris: [LONG_URI] }, "invalid_redirect_uri"],
    ["client_uri over 512 characters", { client_uri: LONG_URI }, "invalid_client_metadata"],
    ["logo_uri over 512 characters", { logo_uri: LONG_URI }, "invalid_client_metadata"],
    ["policy_uri over 512 characters", { policy_uri: LONG_URI }, "invalid_client_metadata"],
    ["tos_uri over 512 characters", { tos_uri: LONG_URI }, "invalid_client_metadata"],
    ["jwks_uri over 512 characters", { jwks_uri: LONG_URI }, "invalid_client_metadata"],
    ["more than 5 contacts", { contacts: Array.from({ length: 6 }, (_, i) => `c${i}@agent.example.com`) }, "invalid_client_metadata"],
    ["a contact over 254 characters", { contacts: [`${"c".repeat(250)}@a.example`] }, "invalid_client_metadata"],
    ["software_id over 128 characters", { software_id: "s".repeat(129) }, "invalid_client_metadata"],
    ["software_version over 128 characters", { software_version: "1".repeat(129) }, "invalid_client_metadata"],
    ["software_statement over 2048 characters", { software_statement: "j".repeat(2049) }, "invalid_client_metadata"],
    ["metadata over 1024 characters", { metadata: { note: "m".repeat(1024) } }, "invalid_client_metadata"],
  ] as const) {
    test(`registration with ${name} is refused with ${error}`, async () => {
      const { auth, db } = await testAuth();
      const response = await register(auth, metadata(extra));
      expect(response.status).toBe(400);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      const body = (await response.json()) as { error: string; error_description: string };
      expect(body.error).toBe(error);
      expect(body.error_description).toBeTruthy();
      expect(clients(db)).toBe(0);
    });
  }

  for (const path of ["/api/auth/oauth2/token", "/api/auth/oauth2/revoke"]) {
    test(`${path} refuses a body over the cap with invalid_request`, async () => {
      const { auth } = await testAuth();
      const response = await serve(
        auth,
        new Request(`${BASE_URL}${path}`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", origin: CLIENT_ORIGIN },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: "x",
            refresh_token: "t".repeat(OAUTH_BODY_LIMIT),
            token: "t".repeat(OAUTH_BODY_LIMIT),
          }),
        }),
      );
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe("invalid_request");
    });
  }
});

describe("unused registered clients are deleted", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  /** The D1 surface the cleanup uses, over bun:sqlite. */
  const d1 = (db: Database) =>
    ({
      prepare: (sql: string) => ({
        bind: (...params: string[]) => ({ run: async () => db.query(sql).run(...params) }),
      }),
    }) as unknown as D1Database;
  const age = (db: Database, clientId: string, ms: number) => {
    const at = new Date(Date.now() - ms).toISOString();
    db.query('UPDATE "oauthClient" SET "createdAt" = ?, "updatedAt" = ? WHERE "clientId" = ?').run(at, at, clientId);
  };
  const exists = (db: Database, clientId: string) =>
    db.query('SELECT 1 FROM "oauthClient" WHERE "clientId" = ?').get(clientId) !== null;

  test("an old client with no grant goes, a fresh one stays", async () => {
    const { auth, db } = await testAuth();
    const old = await registerClient(auth);
    const fresh = await registerClient(auth);
    age(db, old, DAY_MS + 60_000);
    age(db, fresh, DAY_MS - 60_000);
    await deleteUnusedOAuthClients(d1(db));
    expect(exists(db, old)).toBe(false);
    expect(exists(db, fresh)).toBe(true);
  });

  for (const kept of ["oauthConsent", "oauthRefreshToken", "oauthAccessToken"] as const) {
    test(`an old client that still holds a row in ${kept} is kept, and its grant still works`, async () => {
      const { auth, db } = await testAuth();
      const flow = await authorizeAsMember(auth, db, "owner@corp.test");
      const issued = (await (await exchangeCode(auth, flow.clientId, flow.callback, flow.verifier)).json()) as {
        refresh_token: string;
      };
      // Access tokens for the MCP resource are JWTs and never stored; an opaque one (no resource) would be.
      db.query(
        'INSERT INTO "oauthAccessToken" ("id", "token", "clientId", "userId", "expiresAt", "createdAt", "scopes") SELECT \'at\', \'opaque\', "clientId", "userId", "expiresAt", "createdAt", "scopes" FROM "oauthRefreshToken"',
      ).run();
      for (const table of ["oauthConsent", "oauthRefreshToken", "oauthAccessToken"]) {
        if (table !== kept) db.query(`DELETE FROM "${table}"`).run();
      }
      age(db, flow.clientId, 30 * DAY_MS);
      await deleteUnusedOAuthClients(d1(db));
      expect(exists(db, flow.clientId)).toBe(true);
      if (kept === "oauthRefreshToken") {
        const refreshed = await tokenRequest(auth, {
          grant_type: "refresh_token",
          refresh_token: issued.refresh_token,
          client_id: flow.clientId,
          resource: RESOURCE,
        });
        expect(refreshed.status).toBe(200);
      }
    });
  }

  test("an unused metadata-document client goes after 24 hours, and the next authorization resolves it again", async () => {
    const { auth, db } = await testAuth();
    const documents = serveMetadataDocuments();
    try {
      await startAuthorization(auth, CIMD_CLIENT_ID);
      expect(exists(db, CIMD_CLIENT_ID)).toBe(true);
      age(db, CIMD_CLIENT_ID, DAY_MS + 60_000);
      await deleteUnusedOAuthClients(d1(db));
      expect(exists(db, CIMD_CLIENT_ID)).toBe(false);

      const { location } = await startAuthorization(auth, CIMD_CLIENT_ID);
      expect(location.pathname).toBe("/signin");
      expect(exists(db, CIMD_CLIENT_ID)).toBe(true);
    } finally {
      documents.restore();
    }
  });

  test("fetching the document again, as a token call does, keeps no unused document client alive", async () => {
    const { auth, db } = await testAuth();
    const documents = serveMetadataDocuments();
    try {
      await startAuthorization(auth, CIMD_CLIENT_ID);
      age(db, CIMD_CLIENT_ID, 30 * DAY_MS);
      // A later request: the console builds its auth instance per request, so the document is fetched again.
      const nextRequest = createAuth({
        database: db,
        secret: "test-secret-32-chars-minimum-length!!",
        baseURL: BASE_URL,
        trustedOrigins: [BASE_URL],
        mcpResource: RESOURCE,
        mail: new CaptureMailSender(),
      });
      const before = documents.fetched.length;
      await tokenRequest(nextRequest, { grant_type: "refresh_token", refresh_token: "x", client_id: CIMD_CLIENT_ID, resource: RESOURCE });
      expect(documents.fetched.length).toBe(before + 1);
      await deleteUnusedOAuthClients(d1(db));
      expect(exists(db, CIMD_CLIENT_ID)).toBe(false);
    } finally {
      documents.restore();
    }
  });

  test("a metadata-document client holding a grant is never deleted, and its grant still works", async () => {
    const { auth, db } = await testAuth();
    const documents = serveMetadataDocuments();
    try {
      const flow = await authorizeAsMember(auth, db, "owner@corp.test", CIMD_CLIENT_ID);
      const issued = (await (await exchangeCode(auth, flow.clientId, flow.callback, flow.verifier)).json()) as {
        refresh_token: string;
      };
      age(db, CIMD_CLIENT_ID, 30 * DAY_MS);
      await deleteUnusedOAuthClients(d1(db));
      expect(exists(db, CIMD_CLIENT_ID)).toBe(true);
      const refreshed = await tokenRequest(auth, {
        grant_type: "refresh_token",
        refresh_token: issued.refresh_token,
        client_id: CIMD_CLIENT_ID,
        resource: RESOURCE,
      });
      expect(refreshed.status).toBe(200);
    } finally {
      documents.restore();
    }
  });
});

describe("a consent holds its client only while its grant is live", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const d1 = (db: Database) =>
    ({
      prepare: (sql: string) => ({
        bind: (...params: string[]) => ({ run: async () => db.query(sql).run(...params) }),
      }),
    }) as unknown as D1Database;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const count = (db: Database, sql: string, ...params: string[]) =>
    (db.query(sql).get(...params) as { n: number }).n;
  const ageGrant = (db: Database, clientId: string, ms: number) => {
    db.query('UPDATE "oauthClient" SET "createdAt" = ?1, "updatedAt" = ?1 WHERE "clientId" = ?2').run(ago(ms), clientId);
    db.query('UPDATE "oauthConsent" SET "createdAt" = ?1, "updatedAt" = ?1 WHERE "clientId" = ?2').run(ago(ms), clientId);
    db.query('UPDATE "verification" SET "createdAt" = ?1, "updatedAt" = ?1, "expiresAt" = ?2 WHERE "value" LIKE ?3').run(
      ago(ms),
      ago(ms - 10 * 60_000),
      `%"client_id":"${clientId}"%`,
    );
  };
  const consents = (db: Database, clientId: string) =>
    count(db, 'SELECT count(*) AS n FROM "oauthConsent" WHERE "clientId" = ?', clientId);
  const clients = (db: Database, clientId: string) =>
    count(db, 'SELECT count(*) AS n FROM "oauthClient" WHERE "clientId" = ?', clientId);
  const liveGrants = (db: Database, clientId: string) =>
    count(db, `SELECT count(*) AS n FROM "oauthConsent" WHERE "clientId" = ?2 AND ${GRANT_IS_LIVE}`, new Date().toISOString(), clientId);

  async function issued(auth: Auth, db: Database) {
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    const tokens = (await (await exchangeCode(auth, flow.clientId, flow.callback, flow.verifier)).json()) as {
      refresh_token: string;
    };
    return { ...flow, refreshToken: tokens.refresh_token };
  }

  test("a revoked grant is dead, and 24 hours after the revocation its consent and client go", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    expect(liveGrants(db, grant.clientId)).toBe(1);
    const revoked = await serve(
      auth,
      new Request(`${BASE_URL}/api/auth/oauth2/revoke`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin: CLIENT_ORIGIN },
        body: new URLSearchParams({ token: grant.refreshToken, token_type_hint: "refresh_token", client_id: grant.clientId }),
      }),
    );
    expect(revoked.status).toBe(200);
    expect(liveGrants(db, grant.clientId)).toBe(0);

    ageGrant(db, grant.clientId, 30 * DAY_MS);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, grant.clientId)).toBe(1);

    db.query('UPDATE "oauthRefreshToken" SET "revoked" = ? WHERE "clientId" = ?').run(ago(DAY_MS + 60_000), grant.clientId);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, grant.clientId)).toBe(0);
    expect(clients(db, grant.clientId)).toBe(0);
  });

  test("a grant whose refresh token expired a day ago goes", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    db.query('UPDATE "oauthRefreshToken" SET "expiresAt" = ? WHERE "clientId" = ?').run(ago(DAY_MS + 60_000), grant.clientId);
    expect(liveGrants(db, grant.clientId)).toBe(0);
    ageGrant(db, grant.clientId, 30 * DAY_MS);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, grant.clientId)).toBe(0);
    expect(clients(db, grant.clientId)).toBe(0);
  });

  test("a grant with a live refresh token is never deleted, however old", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    ageGrant(db, grant.clientId, 6 * 365 * DAY_MS);
    db.query('UPDATE "oauthRefreshToken" SET "createdAt" = ? WHERE "clientId" = ?').run(ago(6 * 365 * DAY_MS), grant.clientId);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, grant.clientId)).toBe(1);
    expect(clients(db, grant.clientId)).toBe(1);
    const refreshed = await tokenRequest(auth, {
      grant_type: "refresh_token",
      refresh_token: grant.refreshToken,
      client_id: grant.clientId,
      resource: RESOURCE,
    });
    expect(refreshed.status).toBe(200);
  });

  test("a consent whose code was never exchanged goes 24 hours after it was given", async () => {
    const { auth, db } = await testAuth();
    const flow = await authorizeAsMember(auth, db, "owner@corp.test");
    ageGrant(db, flow.clientId, DAY_MS - 60_000);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, flow.clientId)).toBe(1);
    ageGrant(db, flow.clientId, DAY_MS + 60_000);
    await deleteUnusedOAuthClients(d1(db));
    expect(consents(db, flow.clientId)).toBe(0);
    expect(clients(db, flow.clientId)).toBe(0);
  });

  /** Live grants for the user in the workspace, as rows: what 49 earlier consents and code exchanges leave. */
  function seedLiveGrants(db: Database, userId: string, organizationId: string, howMany: number) {
    const expires = new Date(Date.now() + 30 * DAY_MS).toISOString();
    const now = new Date().toISOString();
    for (let i = 0; i < howMany; i++) {
      const clientId = `seeded-${i}`;
      db.query('INSERT INTO "oauthClient" ("id", "clientId", "redirectUris", "createdAt", "updatedAt") VALUES (?1, ?1, ?2, ?3, ?3)').run(
        clientId,
        JSON.stringify([REDIRECT_URI]),
        now,
      );
      db.query(
        'INSERT INTO "oauthConsent" ("id", "clientId", "userId", "referenceId", "scopes", "createdAt", "updatedAt") VALUES (?1, ?1, ?2, ?3, ?4, ?5, ?5)',
      ).run(clientId, userId, organizationId, JSON.stringify(["eccos:view"]), now);
      db.query(
        'INSERT INTO "oauthRefreshToken" ("id", "token", "clientId", "userId", "referenceId", "expiresAt", "createdAt", "scopes") VALUES (?1, ?1, ?1, ?2, ?3, ?4, ?5, ?6)',
      ).run(clientId, userId, organizationId, expires, now, JSON.stringify(["eccos:view"]));
    }
  }

  async function consentFor(auth: Auth, clientId: string, cookie: string) {
    const { location } = await authorizeSignedIn(auth, clientId, cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, location, cookie)).json()) as { url: string }).url;
    return allow(auth, oauthQueryOf(consentPage), cookie);
  }

  test("a person may hold 50 live grants in a workspace; the 51st consent is refused", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    const userId = (db.query("SELECT id FROM user WHERE email = ?").get("owner@corp.test") as { id: string }).id;
    seedLiveGrants(db, userId, grant.organizationId, 48);

    const fiftieth = await registerClient(auth);
    const accepted = await consentFor(auth, fiftieth, grant.cookie);
    expect(accepted.status).toBe(200);
    const callback = new URL(((await accepted.json()) as { url: string }).url);
    expect(callback.searchParams.has("code")).toBe(true);
    db.query('INSERT INTO "oauthRefreshToken" ("id", "token", "clientId", "userId", "referenceId", "expiresAt", "createdAt", "scopes") VALUES (?1, ?1, ?2, ?3, ?4, ?5, ?6, ?7)').run(
      "fiftieth",
      fiftieth,
      userId,
      grant.organizationId,
      new Date(Date.now() + DAY_MS).toISOString(),
      new Date().toISOString(),
      JSON.stringify(["eccos:view"]),
    );

    const fiftyFirst = await registerClient(auth);
    const refused = await consentFor(auth, fiftyFirst, grant.cookie);
    expect(refused.status).toBe(400);
    const body = (await refused.json()) as { error: string; error_description: string };
    expect(body.error).toBe("access_denied");
    expect(body.error_description).toContain("Settings → Connected agents");
    expect(consents(db, fiftyFirst)).toBe(0);

    const again = await consentFor(auth, grant.clientId, grant.cookie);
    expect(again.status).toBe(200);
  });

  async function consentPageFor(auth: Auth, clientId: string, cookie: string) {
    const { location, verifier } = await authorizeSignedIn(auth, clientId, cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, location, cookie)).json()) as { url: string }).url;
    return { oauthQuery: oauthQueryOf(consentPage), verifier };
  }

  const grantsHeld = (db: Database, userId: string, workspace: string) => otherLiveGrants(db, { userId, workspace, clientId: "" });

  test("a consent whose code is not yet exchanged counts toward the cap until the code expires", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    const userId = (db.query("SELECT id FROM user WHERE email = ?").get("owner@corp.test") as { id: string }).id;
    seedLiveGrants(db, userId, grant.organizationId, MAX_LIVE_GRANTS - 2);

    const fiftieth = await registerClient(auth);
    const pending = await consentPageFor(auth, fiftieth, grant.cookie);
    const accepted = await allow(auth, pending.oauthQuery, grant.cookie);
    expect(accepted.status).toBe(200);
    expect(await grantsHeld(db, userId, grant.organizationId)).toBe(MAX_LIVE_GRANTS);

    const fiftyFirst = await registerClient(auth);
    const refused = await consentFor(auth, fiftyFirst, grant.cookie);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe("access_denied");

    const callback = new URL(((await accepted.json()) as { url: string }).url);
    const exchanged = await exchangeCode(auth, fiftieth, callback, pending.verifier);
    expect(exchanged.status).toBe(200);
    expect(await grantsHeld(db, userId, grant.organizationId)).toBe(MAX_LIVE_GRANTS);
    expect((await consentFor(auth, fiftyFirst, grant.cookie)).status).toBe(400);
  });

  test("an unexchanged code stops counting once it expires", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    const userId = (db.query("SELECT id FROM user WHERE email = ?").get("owner@corp.test") as { id: string }).id;
    seedLiveGrants(db, userId, grant.organizationId, MAX_LIVE_GRANTS - 2);

    const fiftieth = await registerClient(auth);
    expect((await consentFor(auth, fiftieth, grant.cookie)).status).toBe(200);
    const fiftyFirst = await registerClient(auth);
    expect((await consentFor(auth, fiftyFirst, grant.cookie)).status).toBe(400);

    db.query('UPDATE "verification" SET "expiresAt" = ? WHERE "value" LIKE ?').run(new Date(Date.now() - 1000).toISOString(), `%"client_id":"${fiftieth}"%`);
    expect(await grantsHeld(db, userId, grant.organizationId)).toBe(MAX_LIVE_GRANTS - 1);
    expect((await consentFor(auth, fiftyFirst, grant.cookie)).status).toBe(200);
  });

  test("two consents at the same time at 49 live grants never make 51", async () => {
    const { auth, db } = await testAuth();
    const grant = await issued(auth, db);
    const userId = (db.query("SELECT id FROM user WHERE email = ?").get("owner@corp.test") as { id: string }).id;
    seedLiveGrants(db, userId, grant.organizationId, MAX_LIVE_GRANTS - 2);
    const clients = [await registerClient(auth), await registerClient(auth), await registerClient(auth)];
    const pages = await Promise.all(clients.map((clientId) => consentPageFor(auth, clientId, grant.cookie)));

    const answers = await Promise.all(
      pages.map((page) => allow(auth, page.oauthQuery, grant.cookie)),
    );
    const accepted = answers.filter((answer) => answer.status === 200);
    expect(accepted.length).toBeLessThanOrEqual(1);
    for (const answer of answers.filter((a) => a.status !== 200)) {
      expect(answer.status).toBe(400);
      const body = (await answer.json()) as { error: string; url?: string };
      expect(body.error).toBe("access_denied");
      expect(body.url).toBeUndefined();
    }
    expect(await grantsHeld(db, userId, grant.organizationId)).toBeLessThanOrEqual(MAX_LIVE_GRANTS);
    expect(await grantsHeld(db, userId, grant.organizationId)).toBe(MAX_LIVE_GRANTS - 1 + accepted.length);
  });

  test("consent for a client deleted after the workspace step is an OAuth error, not a 500", async () => {
    const { auth, db } = await testAuth();
    const first = await authorizeAsMember(auth, db, "owner@corp.test");
    const { location } = await authorizeSignedIn(auth, first.clientId, first.cookie);
    const consentPage = ((await (await continueAfterWorkspace(auth, location, first.cookie)).json()) as { url: string }).url;
    db.query('DELETE FROM "oauthConsent" WHERE "clientId" = ?').run(first.clientId);
    db.query('DELETE FROM "oauthClient" WHERE "clientId" = ?').run(first.clientId);
    for (const accept of [true, false]) {
      const response = accept
        ? await allow(auth, oauthQueryOf(consentPage), first.cookie)
        : await post(auth, "/oauth2/consent", { accept, oauth_query: oauthQueryOf(consentPage) }, first.cookie);
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe("invalid_client");
    }
  });
});

describe("resuming the authorization", () => {
  test("after email verification: the verification link returns to the pending authorization", async () => {
    const { auth, mail } = await testAuth();
    const clientId = await registerClient(auth);
    const { location } = await startAuthorization(auth, clientId);
    const pending = pendingAuthorizationURL(location.search)!;
    expect(pending.startsWith("/api/auth/oauth2/authorize?")).toBe(true);

    await post(auth, "/sign-up/email", {
      email: "new@corp.test",
      password: PASSWORD,
      name: "New",
      callbackURL: pending,
      oauth_query: oauthQueryOf(location.href),
    });
    const link = new URL(mail.sent.at(-1)!.variables.url!);
    expect(link.searchParams.get("callbackURL")).toBe(pending);

    const verified = await serve(auth, new Request(link));
    expect(verified.status).toBe(302);
    const cookie = cookiesOf(verified);
    const resumed = await serve(
      auth,
      new Request(new URL(verified.headers.get("location")!, BASE_URL), { headers: { cookie } }),
    );
    expect(resumed.status).toBe(302);
    expect(new URL(resumed.headers.get("location")!, BASE_URL).pathname).toBe("/oauth/workspace");
  });

  test("after TOTP: the second factor continues to the workspace step", async () => {
    const { auth, db, mail } = await testAuth();
    const email = "mfa@corp.test";
    await signUpVerified(auth, db, email);
    const first = cookiesOf(await post(auth, "/sign-in/email", { email, password: PASSWORD }));
    await post(auth, "/two-factor/send-enable-code", { password: PASSWORD }, first);
    const enable = await post(auth, "/two-factor/enable", { password: PASSWORD, emailCode: mail.sent.at(-1)!.variables.code }, first);
    const secret = rawSecret(((await enable.json()) as { totpURI: string }).totpURI);
    const code = async () => (await auth.api.generateTOTP({ body: { secret } })).code;
    expect((await post(auth, "/two-factor/verify-totp", { code: await code() }, first)).status).toBe(200);
    db.query('UPDATE "twoFactor" SET "lastTotpStep" = 0').run();

    const clientId = await registerClient(auth);
    const { location } = await startAuthorization(auth, clientId);
    const oauth_query = oauthQueryOf(location.href);
    const challenged = await post(auth, "/sign-in/email", { email, password: PASSWORD, oauth_query });
    expect(((await challenged.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBe(true);
    const verified = await post(auth, "/two-factor/verify-totp", { code: await code(), oauth_query }, cookiesOf(challenged));
    expect(verified.status).toBe(200);
    const next = ((await verified.json()) as { url?: string }).url;
    expect(new URL(next!, BASE_URL).pathname).toBe("/oauth/workspace");
  });
});

describe("withPendingAuthorization", () => {
  test("adds the signed parameters to a page link, keeping its own query", () => {
    const signed = "?client_id=a&redirect=%2Fx&ba_param=client_id&sig=s";
    expect(withPendingAuthorization("/signup", signed)).toBe("/signup?client_id=a&ba_param=client_id&sig=s");
    expect(withPendingAuthorization("/signin?redirect=%2Finvitations", signed)).toBe(
      "/signin?redirect=%2Finvitations&client_id=a&ba_param=client_id&sig=s",
    );
    expect(withPendingAuthorization("/signup", "?redirect=%2Fx")).toBe("/signup");
  });
});

describe("pendingAuthorizationURL", () => {
  test("keeps only the signed parameters, and nothing without a signature", () => {
    expect(pendingAuthorizationURL("?redirect=%2Fnumbers")).toBeUndefined();
    expect(pendingAuthorizationURL("?client_id=a&sig=s")).toBeUndefined();
    expect(pendingAuthorizationURL("?client_id=a&redirect=%2Fx&ba_param=ba_param&ba_param=client_id&sig=s")).toBe(
      "/api/auth/oauth2/authorize?client_id=a&ba_param=ba_param&ba_param=client_id&sig=s",
    );
  });
});

/** The raw secret behind an otpauth:// URI, which carries it base32-encoded. */
function rawSecret(totpURI: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of new URL(totpURI).searchParams.get("secret")!.replace(/=+$/, "")) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2));
  return new TextDecoder().decode(new Uint8Array(bytes));
}
