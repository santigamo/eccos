/**
 * The console as the OAuth 2.1 authorization server for the MCP resource
 * (docs/auth-tenancy-contract.md §9 "OAuth authorization server endpoints",
 * openspec/changes/add-mcp-server/design.md §2.1, §3.1, §3.4).
 *
 * Three plugins, one issuer:
 *
 * - `jwt()` holds the signing keys (EdDSA, encrypted with BETTER_AUTH_SECRET in
 *   the `jwks` table) and names the issuer: the bare console origin, which is
 *   what the root `/.well-known/oauth-authorization-server` document and the
 *   resource's metadata both say. Its own `/token` route would sign a SESSION
 *   as a JWT with the same key, so it is disabled (`disabledPaths`), and a
 *   session JWT can never pass as an access token.
 * - `mcp()` IS the OAuth provider (`oauthProvider()` is never registered next
 *   to it): tokens are audience-bound to the MCP resource, last an hour,
 *   and carry the workspace the person chose. `resourceSeedScope: "process"`
 *   because `createAuth` runs per request (request-auth.ts), and the default
 *   would re-read the resource table on every one.
 * - `cimd()` resolves Client ID Metadata Documents through `cimdFetch` below.
 *
 * A grant is bound to one workspace: the post-login step stores the session's
 * active organization as the consent's reference id, only while the user is a
 * member of it (the workspace page, /oauth/workspace, sets it), and every access token
 * (code exchange and refresh alike) is refused unless the user is STILL a
 * member of it. The token is a pointer, not evidence: the MCP resource
 * re-derives role and account on every request (design §2.2).
 */

import { cimd } from "@better-auth/cimd";
import { getCurrentAuthEndpointContext } from "@better-auth/core/context";
import { mcp } from "@better-auth/mcp";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import { MCP_SCOPES, OFFLINE_ACCESS } from "@eccos/console-contract";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { CONSENT_WORKSPACE_HEADER, WORKSPACE_CHANGED } from "../lib/oauth-scopes";
import { auditEvent } from "../server/audit";
import { CLIENT_METADATA_MAX_BYTES, clientMetadataRefusal } from "./client-metadata-limits";
import { MAX_LIVE_GRANTS, otherLiveGrants, withdrawCodes } from "./oauth-grants";
import { refreshFamilyPerWorkspace } from "./refresh-family";

/** The access-token claim naming the grant's workspace (organization id). */
export const WORKSPACE_CLAIM = "https://eccos.chat/workspace";

const CIMD_TIMEOUT_MS = 5_000;
/** chatgpt.com answers 403 to a request without one (design §8.3). */
export const CIMD_USER_AGENT = "Eccos-CIMD/1.0 (+https://eccos.chat)";

/**
 * The Workers transport for Client ID Metadata Documents (design §3.4).
 *
 * `cimd()` asks its transport to resolve once, pin the address and refuse
 * redirects. A Worker cannot pin a DNS answer, but it has no private network to
 * be rebound into either, and the console runs with the
 * `global_fetch_strictly_public` compatibility flag, so every fetch goes out
 * over the public Internet. Better Auth itself refuses private and reserved
 * address literals before calling this. What is left to the transport: HTTPS
 * only, GET and HEAD only, no credentials in the URL, a redirect is returned
 * to the caller and never followed (which then refuses the document), a time
 * cap, and the same size and field limits as a registration
 * (client-metadata-limits.ts). A document outside them is refused, which fails
 * the authorization with `invalid_client`. Nothing outlives the request's own
 * auth instance.
 */
export const cimdFetch: ClientMetadataResourceFetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.protocol !== "https:") throw new TypeError("Client metadata must be fetched over HTTPS");
  if (request.method !== "GET" && request.method !== "HEAD") {
    throw new TypeError("Client metadata is fetched with GET or HEAD only");
  }
  if (url.username || url.password) throw new TypeError("Client metadata URLs carry no credentials");
  await assertMayResolve(url.href);
  const headers = new Headers(request.headers);
  headers.set("user-agent", CIMD_USER_AGENT);
  const timeout = AbortSignal.timeout(CIMD_TIMEOUT_MS);
  const response = await fetch(url.href, {
    method: request.method,
    headers,
    redirect: "manual",
    signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
  if (Number(response.headers.get("content-length") ?? 0) > CLIENT_METADATA_MAX_BYTES) {
    await response.body?.cancel();
    throw new TypeError("Client metadata document is too large");
  }
  if (!response.body) return response;
  let seen = 0;
  const capped = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > CLIENT_METADATA_MAX_BYTES) controller.error(new TypeError("Client metadata document is too large"));
        else controller.enqueue(chunk);
      },
    }),
  );
  const body = await new Response(capped).text();
  let document: unknown;
  try {
    document = JSON.parse(body);
  } catch {
    document = undefined;
  }
  const refused = response.ok && document !== undefined ? clientMetadataRefusal(document) : undefined;
  if (refused) throw new TypeError(`Client metadata document refused: ${refused.description}`);
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
};

/**
 * Only the authorization endpoint brings in a client it has not seen. Token
 * and revocation also resolve a client id that is a URL, and would otherwise
 * fetch and store any document a caller names, outside the authorization
 * endpoint's rate limit. A document client they know is refreshed as before.
 */
async function assertMayResolve(url: string): Promise<void> {
  let context: ReturnType<typeof getCurrentAuthEndpointContext>;
  try {
    context = getCurrentAuthEndpointContext();
  } catch {
    return;
  }
  if (context.path === "/oauth2/authorize") return;
  const known = await context.context.adapter.findOne({
    model: "oauthClient",
    where: [{ field: "clientId", value: url }],
  });
  if (!known) throw new TypeError("Client metadata documents are resolved only by the authorization endpoint");
}

async function isMember(userId: string, organizationId: string): Promise<boolean> {
  const { context } = getCurrentAuthEndpointContext();
  const member = await context.adapter.findOne({
    model: "member",
    where: [
      { field: "userId", value: userId },
      { field: "organizationId", value: organizationId },
    ],
  });
  return member !== null;
}

/**
 * The session's active workspace, only while the user is still a member of it.
 * `organization/set-active` checks membership when it is set, but a session
 * keeps the id after the user is removed.
 */
async function memberWorkspace(session: Record<string, unknown>): Promise<string | undefined> {
  const id = session.activeOrganizationId;
  if (typeof id !== "string" || !id || typeof session.userId !== "string") return undefined;
  return (await isMember(session.userId, id)) ? id : undefined;
}

/**
 * RFC 6749 §5.2: a grant that can no longer issue tokens is `invalid_grant`,
 * with no detail on why, so the client starts a new authorization.
 */
const invalidGrant = () => new APIError("BAD_REQUEST", { error: "invalid_grant" });

/**
 * Consent is never skipped (contract §9). Better Auth would skip the consent
 * page when a stored consent already covers the client, workspace and scopes,
 * so every authorization request is given `prompt=consent` before Better Auth
 * signs its query: the workspace step, the consent page and every resume carry
 * it, and only `oauth2/consent` removes it, after the person accepted, before
 * it re-enters the authorize endpoint in process. Stored
 * consents and the refresh tokens issued under them are left alone.
 *
 * `prompt=none` cannot be combined with another value. Such a request can
 * never be answered without the person, so Better Auth's
 * `interaction_required` for it is reported as what is missing,
 * `consent_required` (OpenID Connect Core §3.1.2.6).
 */
const AUTHORIZE_PATH = "/oauth2/authorize";

function promptValues(query: Record<string, unknown> | undefined): string[] {
  return typeof query?.prompt === "string" ? query.prompt.split(" ").filter(Boolean) : [];
}

const CONSENT_PATH = "/oauth2/consent";
const TOKEN_PATH = "/oauth2/token";
/** Every grant acts as a person: no client_credentials (no user, no workspace). */
const GRANT_TYPES = ["authorization_code", "refresh_token"] as const;
const CLIENT_AUTHENTICATED_PATHS = new Set([TOKEN_PATH, "/oauth2/revoke"]);
const TOO_MANY_GRANTS = `This workspace already has ${MAX_LIVE_GRANTS} connected agents for your account. Revoke one under Settings → Connected agents, then connect again.`;

async function clientExists(clientId: string): Promise<boolean> {
  const { context } = getCurrentAuthEndpointContext();
  return (await context.adapter.findOne({ model: "oauthClient", where: [{ field: "clientId", value: clientId }] })) !== null;
}

type ConsentContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** The grant a consent request asks for, once its person and workspace are known. */
async function consentGrant(ctx: ConsentContext) {
  const clientId = new URLSearchParams(String(ctx.body?.oauth_query ?? "")).get("client_id");
  const session = await getSessionFromCtx(ctx);
  const workspace = session ? await memberWorkspace(session.session) : undefined;
  if (!clientId || !session || !workspace) return undefined;
  return { userId: session.user.id, workspace, clientId };
}

const authDatabase = (ctx: ConsentContext) => ctx.context.options.database as Parameters<typeof otherLiveGrants>[0];

/**
 * The grant rules Better Auth does not have (contract §9):
 * - Consent is refused with an OAuth error, not a 500, when its client is gone
 *   (the cleanup can delete one between the workspace step and consent).
 * - A person holds at most `MAX_LIVE_GRANTS` live grants per workspace
 *   (oauth-grants.ts); re-consenting to a client already held adds none. The
 *   count before the consent refuses early; the count after it, once this
 *   grant's code is written, is the guarantee: of two consents racing past the
 *   first count, each sees the other's code in the second, and one over the cap
 *   withdraws its code and answers the refusal instead of the redirect.
 * - Allow is refused when the workspace the consent page showed
 *   (`CONSENT_WORKSPACE_HEADER`) is missing or no longer the session's: another
 *   tab moved it, and the page sends the person back to the workspace step.
 * - A grant issued is audited (`agent_grant_issue`), after the limit check:
 *   person, workspace, client and the accepted scopes, never the code.
 * - Token and revocation refuse a URL client id no authorization brought in,
 *   before Better Auth would try to resolve it (`cimdFetch` refuses that fetch
 *   too, for client ids sent another way). Token answers `invalid_grant` to a
 *   document client: no code or refresh token can be its own, and `invalid_client`
 *   would say its document was refused, when nobody has read it.
 */
const grantPolicy = {
  id: "eccos-grant-policy",
  hooks: {
    before: [
      {
        matcher: (ctx: { path?: string }) => ctx.path === CONSENT_PATH,
        handler: createAuthMiddleware(async (ctx) => {
          const clientId = new URLSearchParams(String(ctx.body?.oauth_query ?? "")).get("client_id");
          if (!clientId || !(await clientExists(clientId))) {
            throw new APIError("BAD_REQUEST", {
              error: "invalid_client",
              error_description: "This agent is no longer registered. Start connecting it again from the agent.",
            });
          }
          if (ctx.body?.accept !== true) return;
          const grant = await consentGrant(ctx);
          const shown = ctx.headers?.get(CONSENT_WORKSPACE_HEADER);
          if (grant && shown !== grant.workspace) {
            throw new APIError("BAD_REQUEST", { error: "invalid_request", error_description: WORKSPACE_CHANGED });
          }
          if (grant && (await otherLiveGrants(authDatabase(ctx), grant)) >= MAX_LIVE_GRANTS) {
            throw new APIError("BAD_REQUEST", { error: "access_denied", error_description: TOO_MANY_GRANTS });
          }
        }),
      },
      {
        matcher: (ctx: { path?: string }) => CLIENT_AUTHENTICATED_PATHS.has(ctx.path ?? ""),
        handler: createAuthMiddleware(async (ctx) => {
          const clientId = ctx.body?.client_id;
          if (typeof clientId !== "string" || !URL.canParse(clientId) || (await clientExists(clientId))) return;
          if (ctx.path === TOKEN_PATH && new URL(clientId).protocol === "https:") {
            // Better Auth refuses any other grant type before it looks at the client.
            if (!GRANT_TYPES.some((type) => type === ctx.body?.grant_type)) return;
            throw invalidGrant();
          }
          throw new APIError("BAD_REQUEST", { error: "invalid_client", error_description: "Unknown client" });
        }),
      },
    ],
    after: [
      {
        matcher: (ctx: { path?: string; body?: { accept?: unknown } }) => ctx.path === CONSENT_PATH && ctx.body?.accept === true,
        handler: createAuthMiddleware(async (ctx) => {
          const url = (ctx.context.returned as { url?: unknown } | undefined)?.url;
          if (typeof url !== "string" || !new URL(url).searchParams.has("code")) return;
          const grant = await consentGrant(ctx);
          if (!grant) return;
          if ((await otherLiveGrants(authDatabase(ctx), grant)) >= MAX_LIVE_GRANTS) {
            await withdrawCodes(authDatabase(ctx), grant);
            throw new APIError("BAD_REQUEST", { error: "access_denied", error_description: TOO_MANY_GRANTS });
          }
          const scope = typeof ctx.body?.scope === "string" ? ctx.body.scope : new URLSearchParams(String(ctx.body?.oauth_query ?? "")).get("scope");
          auditEvent({
            action: "agent_grant_issue",
            actorUserId: grant.userId,
            organizationId: grant.workspace,
            accountId: null,
            resource: { scopes: scope ?? "" },
            outcome: "success",
            clientId: grant.clientId,
          });
        }),
      },
    ],
  },
} satisfies BetterAuthPlugin;

type AuthorizeContext = { path?: string; request?: Request; query?: Record<string, unknown>; body?: Record<string, unknown> };

/** The browser's own request only: `oauth2/consent` and the sign-in resume re-enter the authorize endpoint in process, carrying the signed query. */
const isInitialAuthorize = (ctx: AuthorizeContext) =>
  ctx.path === AUTHORIZE_PATH && (!ctx.request || new URL(ctx.request.url).pathname.endsWith(AUTHORIZE_PATH));

/** `scope` with `offline_access` appended, or undefined when it is not a non-empty scope string lacking it. */
function withOfflineAccess(scope: unknown): string | undefined {
  const scopes = typeof scope === "string" ? scope.split(" ").filter(Boolean) : [];
  return scopes.length && !scopes.includes(OFFLINE_ACCESS) ? [...scopes, OFFLINE_ACCESS].join(" ") : undefined;
}

const namesResource = (resource: unknown, mcpResource: string) => [resource].flat().includes(mcpResource);

/**
 * Every MCP grant can renew its one-hour access token. Better Auth issues a refresh token only
 * when the scopes include `offline_access`, which the MCP resource does not advertise (protected
 * resources should not), so a client that follows the spec's scope selection never asks for it.
 * The authorization request for the MCP resource is given it before Better Auth signs the query,
 * and an Allow that names a subset of the scopes (the person unticked one) keeps it. A request
 * without `scope` already gets the client's scopes, which include it: every client, registered or
 * from a metadata document, is stored with all of `MCP_SCOPES`, whatever scope it declares.
 */
function authorizeRequestPolicy(mcpResource: string) {
  return {
    id: "eccos-authorize-request",
    hooks: {
      before: [
        {
          matcher: isInitialAuthorize,
          handler: createAuthMiddleware(async (ctx) => {
            const key = ctx.request?.method === "POST" ? "body" : "query";
            const params = (ctx[key] ?? {}) as Record<string, unknown>;
            const changed: Record<string, string> = {};
            const prompt = promptValues(params);
            if (!prompt.includes("none") && !prompt.includes("consent")) changed.prompt = [...prompt, "consent"].join(" ");
            const scope = withOfflineAccess(params.scope);
            if (scope && namesResource(params.resource, mcpResource)) changed.scope = scope;
            if (Object.keys(changed).length > 0) return { context: { [key]: changed } };
          }),
        },
        {
          matcher: (ctx: AuthorizeContext) => ctx.path === CONSENT_PATH && ctx.body?.accept === true,
          handler: createAuthMiddleware(async (ctx) => {
            const scope = withOfflineAccess(ctx.body?.scope);
            const signed = new URLSearchParams(String(ctx.body?.oauth_query ?? ""));
            const asked = signed.get("scope")?.split(" ").includes(OFFLINE_ACCESS);
            if (scope && asked && signed.getAll("resource").includes(mcpResource)) return { context: { body: { scope } } };
          }),
        },
      ],
      after: [
        {
          matcher: (ctx: AuthorizeContext) =>
            ctx.path === AUTHORIZE_PATH && (promptValues(ctx.query).includes("none") || promptValues(ctx.body).includes("none")),
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned;
            const location = isAPIError(returned)
              ? new Headers(returned.headers).get("location")
              : (returned as { url?: unknown } | undefined)?.url;
            if (typeof location !== "string") return;
            const url = new URL(location, ctx.context.baseURL);
            if (url.searchParams.get("error") !== "interaction_required") return;
            url.searchParams.set("error", "consent_required");
            url.searchParams.set("error_description", "End-User consent is required");
            if (isAPIError(returned)) throw ctx.redirect(url.href);
            return ctx.json({ redirect: true, url: url.href });
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}

/**
 * The authorization server's share of the Better Auth options: spread
 * `plugins` into `createAuth`'s plugin list and pass `disabledPaths` through.
 * `scripts/auth-schema.config.ts` builds the same thing, so the generated
 * migration matches what runs.
 */
export function oauthAuthorizationServer(config: { baseURL: string; mcpResource: string }) {
  return {
    disabledPaths: ["/token"],
    plugins: [
      jwt({ disableSettingJwtHeader: true, jwt: { issuer: new URL(config.baseURL).origin } }),
      mcp({
        resource: config.mcpResource,
        resourceSeedScope: "process",
        loginPage: "/signin",
        signup: { page: "/signup" },
        consentPage: "/oauth/consent",
        scopes: [...MCP_SCOPES],
        grantTypes: [...GRANT_TYPES],
        // Muse refuses less than an hour. Revoking does not wait for it: every request reads the grant again.
        accessTokenExpiresIn: 3600,
        // The fallback to CIMD that Cursor and 2025-era clients need (design §3.4).
        // The provider's default limit caps registrations per address.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // People authorize rarely, and each new metadata-document client id
        // costs a fetch and a row: 10 per minute per address, not 30.
        rateLimit: { authorize: { window: 60, max: 10 } },
        clientRegistrationDefaultApplicationType: "infer",
        postLogin: {
          page: "/oauth/workspace",
          // The person picks the workspace on every authorization; the
          // continuation must then carry an active organization the user is
          // still a member of, or it goes back to the workspace step.
          shouldRedirect: async ({ session, isContinuation }) => !isContinuation || !(await memberWorkspace(session)),
          consentReferenceId: async ({ session }) => {
            const organizationId = session ? await memberWorkspace(session) : undefined;
            if (!organizationId) throw new APIError("BAD_REQUEST", { error: "invalid_request", error_description: "workspace_required" });
            return organizationId;
          },
        },
        customAccessTokenClaims: async ({ user, referenceId }) => {
          if (!user || !referenceId || !(await isMember(user.id, referenceId))) throw invalidGrant();
          return { [WORKSPACE_CLAIM]: referenceId };
        },
      }),
      cimd({ fetchClientMetadataResource: cimdFetch, metadataProfile: "mcp-2026-07-28" }),
      authorizeRequestPolicy(config.mcpResource),
      grantPolicy,
      refreshFamilyPerWorkspace,
    ],
  };
}
