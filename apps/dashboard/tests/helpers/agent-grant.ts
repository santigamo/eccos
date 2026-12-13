import { Database } from "bun:sqlite";
import { withD1Statements } from "./d1-statements";
import { applyShippedMigrations } from "./migrations";

export const BASE_URL = "http://localhost:3000";
const REDIRECT_URI = "https://agent.example.com/callback";
const PASSWORD = "correct-horse-battery";

// `resourceSeedScope: "process"` seeds a resource once per process, so each database gets its own.
let resources = 0;

const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((c) => c.split(";")[0]!).filter((c) => !c.endsWith("=")).join("; ");
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * A person signs up, names a workspace and grants `scope` to an agent, through the console's real
 * authorization server, on a fresh database. Call after `installServerFnMocks`, with the same
 * `env` and a setter for the server functions' request headers, which it leaves signed in.
 */
export async function connectAgent(opts: {
  env: Record<string, unknown>;
  setHeaders(headers: Headers): void;
  gateway: object;
  scope?: string;
}) {
  const { createOrganization } = await import("../../src/organizations");
  const { createAuth } = await import("../../src/auth/auth");
  const { authConfigFromEnv } = await import("../../src/auth/config");
  const resource = `http://localhost:8788/mcp/grant-${++resources}`;
  const scope = opts.scope ?? "eccos:view eccos:send eccos:administer offline_access";
  for (const key of Object.keys(opts.env)) delete opts.env[key];
  const sqlite = new Database(":memory:");
  // The schema D1 runs, foreign keys on, not the one getMigrations would build (bd memory auth-schema-drift).
  applyShippedMigrations(sqlite);
  const db = withD1Statements(sqlite);
  Object.assign(opts.env, {
    BETTER_AUTH_URL: BASE_URL,
    BETTER_AUTH_SECRET: "test-secret-32-chars-minimum-length!!",
    MCP_RESOURCE: resource,
    DB: db,
    GATEWAY: opts.gateway,
  });
  const auth = createAuth(authConfigFromEnv(opts.env as never));
  const post = (path: string, body: unknown, cookie?: string, headers: Record<string, string> = {}) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL, ...(cookie ? { cookie } : {}), ...headers },
        body: JSON.stringify(body),
      }),
    );
  const query = (url: string) => new URL(url, BASE_URL).search.slice(1);
  const json = async <T>(response: Response | Promise<Response>) => (await (await response).json()) as T;

  const { client_id: clientId } = await json<{ client_id: string }>(
    post("/oauth2/register", {
      client_name: "Agent",
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  );
  const userId = () => (db.query("SELECT id FROM user").get() as { id: string }).id;

  /** Authorizes the client in a new workspace named `name`, signed in or (with `signIn`) not yet. */
  async function grantIn(name: string, signIn?: (oauthQuery: string) => Promise<{ cookie: string; url: string }>) {
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const params = { response_type: "code", client_id: clientId, redirect_uri: REDIRECT_URI, scope, resource, state: "s", code_challenge: challenge, code_challenge_method: "S256" };
    const authorize = await auth.handler(
      new Request(`${BASE_URL}/api/auth/oauth2/authorize?${new URLSearchParams(params)}`, { headers: signIn ? {} : { cookie } }),
    );
    const location = authorize.headers.get("location")!;
    const step = signIn ? await signIn(query(location)) : { cookie, url: location };
    cookie = step.cookie;
    opts.setHeaders(new Headers({ cookie, origin: BASE_URL }));
    const created = await createOrganization({ data: { name } });
    if (!created.ok) throw new Error("workspace not created");
    const organizationId = created.data.organizationId;
    const continued = await json<{ url: string }>(post("/oauth2/continue", { postLogin: true, oauth_query: query(step.url) }, cookie));
    const consented = await json<{ url: string }>(
      post("/oauth2/consent", { accept: true, oauth_query: query(continued.url) }, cookie, { "x-eccos-workspace": organizationId }),
    );
    const exchange = new URLSearchParams({ grant_type: "authorization_code", code: new URL(consented.url).searchParams.get("code")!, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT_URI, resource });
    const tokens = await json<{ access_token: string; refresh_token: string }>(
      auth.handler(new Request(`${BASE_URL}/api/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: exchange })),
    );
    return {
      token: tokens.access_token,
      refresh: tokens.refresh_token,
      ref: { userId: userId(), clientId, organizationId, accountId: `acct-${organizationId}` },
    };
  }

  let cookie = "";
  const first = await grantIn("Shop", async (oauthQuery) => {
    await post("/sign-up/email", { email: "owner@corp.test", password: PASSWORD, name: "Owner" });
    db.query('UPDATE user SET "emailVerified" = 1').run();
    const signIn = await post("/sign-in/email", { email: "owner@corp.test", password: PASSWORD, oauth_query: oauthQuery });
    return { cookie: cookiesOf(signIn), url: (await json<{ url: string }>(signIn)).url };
  });
  return {
    auth,
    db,
    cookie,
    resource,
    ...first,
    /** The same client, authorized by the same person in another workspace. */
    grantIn: (name: string) => grantIn(name),
  };
}
