/**
 * `ConsoleRPC`: what the console serves `apps/mcp` over a private service binding
 * (packages/console-contract, design § 2.2). The token is a pointer, never evidence: every call
 * re-reads the grant, the live role and the account link, and nothing is cached.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import {
  AGENT_SCOPES,
  type ActorRef,
  type AgentAction,
  type AuthorizeResult,
  type BillingLink,
  type BillingRefusalCode,
  type BillingResult,
  type ConsoleApi,
  type ElevationResult,
  type GrantRefusalCode,
  type MemberRole,
} from "@eccos/console-contract";
import type { GatewayApi } from "@eccos/gateway-contract";
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from "jose";
import { createAuth } from "../auth/auth";
import { authConfigFromEnv } from "../auth/config";
import { highestRole, roleAllows } from "../auth/identity";
import { WORKSPACE_CLAIM } from "../auth/oauth-provider";
import { billingReturnUrl, billingState, checkoutUrl, portalUrl } from "../billing/account";
import { type Billing, billingFor } from "../billing/context";
import { type GrantRef, mayElevate, openElevationRequest, readGrant, spendOnceApproval } from "./agent-grants";
import { auditEvent } from "./audit";
import { authorizeCopilot } from "./copilot-authorize";
import { copilotKey } from "./copilot-jwt";

export interface ConsoleDeps {
  db: D1Database;
  gateway: GatewayApi;
  /** The authorization server's public keys, read in process. */
  jwks(): Promise<JSONWebKeySet>;
  /** The console origin: the token issuer and the host of the approval page. */
  origin: string;
  /** The MCP resource every token must be bound to. */
  resource: string;
  billing: Billing | null;
  now?: () => number;
}

const TOOL_NAME = /^[a-z][a-z_]{0,63}$/;

/** Role actions ∩ scope actions; `send` takes operator+ and `eccos:send`. */
function actionsOf(role: string, scope: string[]): AgentAction[] {
  return Object.entries(AGENT_SCOPES)
    .filter(([name]) => scope.includes(name))
    .map(([, action]) => action)
    .filter((action) => roleAllows(role, action === "send" ? "operate" : action));
}

type Live =
  | { ok: true; role: MemberRole; accountId: string; workspaceName: string | null; elevatedUntil: number | null; scopes: string[]; timeZone: string | null }
  | { ok: false; code: GrantRefusalCode };

/**
 * Steps 2 to 5 of `authorize`, which every other method repeats for the grant it names. The
 * consent is the source of truth: its scopes cap the token's, and a token issued before it was
 * written (`issuedAt`, epoch seconds) belongs to a grant revoked since.
 */
async function liveGrant(deps: ConsoleDeps, grant: GrantRef, check: { accountId?: string; issuedAt?: number } = {}): Promise<Live> {
  const state = await readGrant(deps.db, grant, deps.now?.());
  if (!state.consent || (check.issuedAt !== undefined && check.issuedAt * 1000 < state.consent.createdAt)) return { ok: false, code: "revoked" };
  const role = state.role === null ? null : highestRole(state.role);
  if (!role) return { ok: false, code: "not_a_member" };
  const link = await deps.gateway.getOrganizationAccountLink(grant.organizationId);
  if (link?.status !== "active" || (check.accountId !== undefined && link.accountId !== check.accountId)) return { ok: false, code: "no_account" };
  // An elevation stands only while its user is still owner or admin.
  return { ok: true, role, accountId: link.accountId, workspaceName: state.workspaceName, elevatedUntil: mayElevate(role) ? state.elevatedUntil : null, scopes: state.consent.scopes, timeZone: state.timeZone };
}

const nonEmpty = (value: unknown): value is string => typeof value === "string" && value !== "";

/** A bad token is `invalid_token`; a failure to read the keys or the grant throws, so the caller answers 5xx. */
export async function authorize(deps: ConsoleDeps, resource: string, token: string): Promise<AuthorizeResult> {
  if (resource !== deps.resource) return { ok: false, code: "invalid_token" };
  const keys = createLocalJWKSet(await deps.jwks());
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, keys, {
      issuer: deps.origin,
      audience: resource,
      typ: "at+jwt",
      requiredClaims: ["azp", "sub", "exp", "iat"],
      currentDate: deps.now ? new Date(deps.now()) : undefined,
    }));
  } catch {
    return { ok: false, code: "invalid_token" };
  }
  const { sub, azp, iat } = payload;
  const organizationId = payload[WORKSPACE_CLAIM];
  if (!nonEmpty(sub) || !nonEmpty(azp) || !nonEmpty(organizationId) || typeof iat !== "number") return { ok: false, code: "invalid_token" };
  const grant = { userId: sub, clientId: azp, organizationId };
  const live = await liveGrant(deps, grant, { issuedAt: iat });
  if (!live.ok) return live;
  const scope = (typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : []).filter((name) => live.scopes.includes(name));
  return {
    ok: true,
    actor: { ...grant, accountId: live.accountId, workspaceName: live.workspaceName, role: live.role, actions: actionsOf(live.role, scope), elevatedUntil: live.elevatedUntil, timeZone: live.timeZone },
    audience: resource,
    expiresAt: Number(payload.exp),
    scope,
  };
}

export async function requestElevation(deps: ConsoleDeps, actor: ActorRef, tool: string, args = ""): Promise<ElevationResult> {
  const live = await liveGrant(deps, actor, { accountId: actor.accountId });
  if (!live.ok) return live;
  if (!mayElevate(live.role) || !TOOL_NAME.test(tool)) return { ok: false, code: "forbidden" };
  if (await spendOnceApproval(deps.db, actor, tool, args, deps.now?.())) return { ok: true, request: null };
  const opened = await openElevationRequest(deps.db, actor, tool, args, deps.now?.());
  if (opened.created) {
    auditEvent({
      action: "agent_elevation_request",
      actorUserId: actor.userId,
      organizationId: actor.organizationId,
      accountId: actor.accountId,
      resource: { tool, requestId: opened.requestId },
      outcome: "success",
      via: "mcp",
      clientId: actor.clientId,
    });
  }
  const url = new URL("/agents/approve", deps.origin);
  url.searchParams.set("request", opened.requestId);
  return { ok: true, request: { requestId: opened.requestId, url: url.href, expiresAt: opened.expiresAt } };
}

type BillingGate = { ok: true; billing: Billing } | { ok: false; code: BillingRefusalCode };

/** Billing takes admin or owner, as in the console. */
async function billingGate(deps: ConsoleDeps, actor: ActorRef): Promise<BillingGate> {
  const live = await liveGrant(deps, actor, { accountId: actor.accountId });
  if (!live.ok) return live;
  if (!roleAllows(live.role, "administer")) return { ok: false, code: "forbidden" };
  return deps.billing ? { ok: true, billing: deps.billing } : { ok: false, code: "billing_disabled" };
}

export async function getBilling(deps: ConsoleDeps, actor: ActorRef): Promise<BillingResult> {
  const gate = await billingGate(deps, actor);
  return gate.ok ? { ok: true, billing: await billingState(deps.gateway, actor.accountId) } : gate;
}

export async function startCheckout(deps: ConsoleDeps, actor: ActorRef): Promise<BillingLink> {
  const gate = await billingGate(deps, actor);
  if (!gate.ok) return gate;
  const user = await deps.db.prepare(`SELECT "email" FROM "user" WHERE "id" = ?`).bind(actor.userId).first<{ email: string }>();
  if (!user) return { ok: false, code: "not_a_member" };
  const successUrl = billingReturnUrl(deps.origin, deps.origin);
  const link = await checkoutUrl(gate.billing, { accountId: actor.accountId, email: user.email, successUrl });
  auditEvent({
    action: "funnel_checkout_started",
    actorUserId: actor.userId,
    organizationId: actor.organizationId,
    accountId: actor.accountId,
    outcome: "success",
    via: "mcp",
    clientId: actor.clientId,
  });
  return { ok: true, ...link };
}

export async function openBillingPortal(deps: ConsoleDeps, actor: ActorRef): Promise<BillingLink> {
  const gate = await billingGate(deps, actor);
  if (!gate.ok) return gate;
  const stored = await deps.gateway.getAccountBilling(actor.accountId);
  if (!stored?.customerId) return { ok: false, code: "no_billing_account" };
  return { ok: true, kind: "portal", url: await portalUrl(gate.billing, actor.accountId) };
}

function consoleDeps(env: Cloudflare.Env): ConsoleDeps {
  const config = authConfigFromEnv(env);
  return {
    db: env.DB,
    gateway: env.GATEWAY,
    jwks: async () => (await createAuth(config).api.getJwks()) as JSONWebKeySet,
    origin: new URL(config.baseURL).origin,
    resource: config.mcpResource,
    billing: billingFor(env),
  };
}

/** The `CONSOLE` binding of `apps/mcp` (entrypoint `ConsoleRPC`). */
export class ConsoleRPC extends WorkerEntrypoint<Cloudflare.Env> implements ConsoleApi {
  authorizeCopilot(resource: string, token: string) {
    return authorizeCopilot({ db: this.env.DB, gateway: this.env.GATEWAY, key: copilotKey(this.env) }, resource, token);
  }
  authorize(resource: string, token: string) {
    return authorize(consoleDeps(this.env), resource, token);
  }
  requestElevation(actor: ActorRef, tool: string, args?: string) {
    return requestElevation(consoleDeps(this.env), actor, tool, args);
  }
  getBilling(actor: ActorRef) {
    return getBilling(consoleDeps(this.env), actor);
  }
  startCheckout(actor: ActorRef) {
    return startCheckout(consoleDeps(this.env), actor);
  }
  openBillingPortal(actor: ActorRef) {
    return openBillingPortal(consoleDeps(this.env), actor);
  }
}
