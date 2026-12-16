import type { ConnectSessionGrant, GatewayApi } from "@eccos/gateway-contract";
import { CONNECT_SESSION_API, type LinkView, type SessionOutcome } from "../lib/connect-link/api";
import { connectAudit } from "../lib/connect-result";
import { type EmbeddedSignupConfig, embeddedSignupConfig, sessionEventResource, validateSessionEvent } from "../lib/embedded-signup";
import { type AttemptLimiter, attemptLimiter } from "./attempt-limit";
import { auditEvent } from "./audit";
import { type ClientFacts, clientFacts } from "./client-facts";
import { exchangeOutcome } from "./connect-link-api";
import { workspaceName } from "./connect-link-people";

/**
 * The connect page's API for a platform's connect session (`POST /v1/connect-sessions`): its
 * customer runs Embedded Signup here, through Meta's SDK, because that is the only way to reach
 * the WhatsApp Business app flow. The session's OAuth state is the only credential; the account
 * comes from the gateway, and no answer carries an account, organization or WABA id.
 */

export interface ConnectSessionDeps {
  gateway: Pick<GatewayApi, "resolveConnectSession" | "exchangeConnectSessionCode" | "recordConnectFailure">;
  workspace(organizationId: string): Promise<string | null>;
  /** Unknown states per caller. */
  failures: AttemptLimiter;
  /** Session events per caller: each one writes an audit line. */
  events: AttemptLimiter;
  signup: EmbeddedSignupConfig | null;
  /** The caller's browser, coarsely, for the session events' audit lines. */
  client: ClientFacts;
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

const GONE_VIEW: LinkView = { status: "gone", inviter: null };

function audit(grant: Pick<ConnectSessionGrant, "accountId" | "organizationId">, resource: Record<string, string | number | null>, outcome: "success" | "failed", detail?: string) {
  auditEvent({
    action: "connect_session",
    actorUserId: "platform",
    organizationId: grant.organizationId,
    accountId: grant.accountId,
    resource,
    outcome,
    ...(detail ? { detail } : {}),
  });
}

async function view(state: string, caller: string, deps: ConnectSessionDeps): Promise<Response> {
  const grant = await deps.gateway.resolveConnectSession(state);
  const workspace = grant && (await deps.workspace(grant.organizationId));
  if (!grant || !workspace) return (await deps.failures.strike(caller)) ? json({ error: "too many attempts" }, 429) : json(GONE_VIEW);
  return json({
    status: "ready",
    workspace,
    // Nobody invited the customer: whatever the page would tell the inviter, it tells the workspace.
    inviter: workspace,
    closed: !grant.canAddNumber,
    signup: deps.signup,
    session: true,
    back: grant.back,
  } satisfies LinkView);
}

async function exchange(state: string, code: unknown, caller: string, deps: ConnectSessionDeps): Promise<Response> {
  if (typeof code !== "string" || code.trim() === "" || code.length > 2048) return json({ error: "bad request" }, 400);
  // Read first, for the audit line: the exchange spends the state.
  const grant = await deps.gateway.resolveConnectSession(state);
  let answered: Awaited<ReturnType<ConnectSessionDeps["gateway"]["exchangeConnectSessionCode"]>>;
  try {
    answered = await deps.gateway.exchangeConnectSessionCode(state, code);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", area: "connect-session", action: "exchange", error: err instanceof Error ? err.name : "unknown" }));
    // No answer is not a failure: the number may have been registered, so the customer must not retry.
    return json({ outcome: "unknown" } satisfies SessionOutcome);
  }
  if (!answered) return (await deps.failures.strike(caller)) ? json({ error: "too many attempts" }, 429) : json({ outcome: "gone" } satisfies SessionOutcome);
  const { result, back } = answered;
  if (grant) {
    const logged = connectAudit(result);
    audit(
      grant,
      result.ok ? { step: "exchange", wabaId: result.waba_id, connected: result.connected.length, status: result.status } : { step: "exchange", code: result.code },
      logged.outcome,
      logged.detail,
    );
  }
  return json({ ...exchangeOutcome(result), ...(back ? { back } : {}) } satisfies SessionOutcome);
}

async function event(state: string, input: unknown, caller: string, deps: ConnectSessionDeps): Promise<Response> {
  let parsed: ReturnType<typeof validateSessionEvent>;
  try {
    parsed = validateSessionEvent(input);
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const grant = await deps.gateway.resolveConnectSession(state);
  if (!grant) return (await deps.failures.strike(caller)) ? json({ error: "too many attempts" }, 429) : json({});
  if (await deps.events.strike(caller)) return json({});
  auditEvent({
    action: "connect_session_event",
    actorUserId: "platform",
    organizationId: grant.organizationId,
    accountId: grant.accountId,
    resource: { via: "connect_session", ...sessionEventResource(parsed), ...deps.client },
    outcome: parsed.errorCode ? "failed" : "success",
  });
  if (parsed.errorCode) await deps.gateway.recordConnectFailure(grant.accountId, parsed.errorCode, parsed.sessionId ?? null).catch(() => {});
  return json({});
}

export async function handleConnectSession(action: string, body: unknown, caller: string, deps: ConnectSessionDeps): Promise<Response> {
  const input = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const state = input.state;
  if (typeof state !== "string" || state.trim() === "" || state.length > 128) return json({ error: "bad request" }, 400);
  try {
    if (action === "view") return await view(state, caller, deps);
    if (action === "exchange") return await exchange(state, input.code, caller, deps);
    if (action === "event") return await event(state, input.event, caller, deps);
    return json({ error: "bad request" }, 400);
  } catch (err) {
    console.error(
      JSON.stringify({ level: "error", area: "connect-session", action, error: err instanceof Error ? err.name : "unknown" }),
    );
    return json({ error: "unavailable" }, 502);
  }
}

type ConnectSessionEnv = {
  GATEWAY: ConnectSessionDeps["gateway"];
  DB: D1Database;
  META_APP_ID?: string;
  META_ES_CONFIG_ID?: string;
  META_GRAPH_VERSION?: string;
};

const MINUTE_MS = 60 * 1000;

/** Null when the request is not for this API. Answered before the session gate: the state is the credential. */
export function connectSessionApi(request: Request, pathname: string, env: ConnectSessionEnv): Promise<Response> | null {
  if (!pathname.startsWith(CONNECT_SESSION_API)) return null;
  if (request.method !== "POST") return Promise.resolve(json({ error: "method not allowed" }, 405));
  return request
    .json()
    .catch(() => null)
    .then((body) =>
      handleConnectSession(pathname.slice(CONNECT_SESSION_API.length), body, request.headers.get("cf-connecting-ip") ?? "local", {
        gateway: env.GATEWAY,
        workspace: (organizationId) => workspaceName(env.DB, organizationId),
        failures: attemptLimiter(env.DB, "connect-session", 10, 10 * MINUTE_MS),
        events: attemptLimiter(env.DB, "connect-session-event", 120, 10 * MINUTE_MS),
        signup: embeddedSignupConfig(env),
        client: clientFacts(request.headers),
      }),
    );
}
