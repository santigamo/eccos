import type { BillingStatus, GatewayApi } from "@eccos/gateway-contract";
import type { Auth } from "../auth/auth";
import { authConfigFromEnv } from "../auth/config";
import { getAuthForRequest } from "../auth/request-auth";
import { resolveSession } from "../auth/session";
import { ForbiddenError, requirePermission } from "../auth/tenant";
import { type AttemptLimiter, attemptLimiter } from "./attempt-limit";
import { auditEvent } from "./audit";
import { COPILOT_TOKEN_API, SHOWN_WORKSPACE_HEADER } from "../lib/copilot";
import { type CopilotKey, copilotKey, signCopilotToken } from "./copilot-jwt";

/**
 * `POST /api/copilot/token` (docs/auth-tenancy-contract.md, "Support copilot"): the signed-in
 * console hands the support widget a host token for the workspace the session resolves. Each
 * mint starts one copilot session and counts against the account's quota. Refusals are JSON
 * `{ error: code }`; with the copilot off the path does not exist.
 */

const QUOTA_WINDOW_MS = 30 * 24 * 60 * 60_000;
/** One copilot session's span (its 20-minute cap and some slack), fixed from its first mint. */
const SESSION_REUSE_MS = 25 * 60_000;
const DEFAULT_QUOTA = { setup: 3, paid: 10 };
/** A paying account gets the paid quota; setup, and a paused or closed one, the setup quota. */
const PAID: readonly BillingStatus[] = ["active", "past_due", "cancelled", "open"];

export interface CopilotMintDeps {
  auth: Auth;
  db: D1Database;
  gateway: Pick<GatewayApi, "getOrganizationAccountLink" | "getAccountBilling">;
  key: CopilotKey;
  /** The console's own origins: a mint is a same-origin POST. */
  trustedOrigins: string[];
  quota: { setup: number; paid: number };
  /** Mint requests per user, quota aside. */
  mints: AttemptLimiter;
  now?: () => number;
}

const NO_STORE = { "cache-control": "private, no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

/**
 * Counts this session start unless the account used its quota in the window; false when it had.
 * Every socket of one console session (panel, picture-in-picture, reconnects, reloads) mints again,
 * so mints for the same `sid` within a fixed window from its first one count once.
 */
async function countSession(deps: CopilotMintDeps, row: { id: string; accountId: string; organizationId: string; userId: string; sessionId: string }, limit: number, now: number) {
  const since = now - QUOTA_WINDOW_MS;
  const sameSession = `SELECT 1 FROM "copilotSession" WHERE "accountId" = ? AND "sessionId" = ? AND "createdAt" > ?`;
  const reuseSince = now - SESSION_REUSE_MS;
  const [, , counted] = await deps.db.batch([
    deps.db.prepare(`DELETE FROM "copilotSession" WHERE "accountId" = ? AND "createdAt" <= ?`).bind(row.accountId, since),
    deps.db
      .prepare(
        `INSERT INTO "copilotSession" ("id", "accountId", "organizationId", "userId", "sessionId", "createdAt")
         SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (${sameSession})
           AND (SELECT COUNT(*) FROM "copilotSession" WHERE "accountId" = ? AND "createdAt" > ?) < ?`,
      )
      .bind(row.id, row.accountId, row.organizationId, row.userId, row.sessionId, now, row.accountId, row.sessionId, reuseSince, row.accountId, since, limit),
    deps.db.prepare(`${sameSession} LIMIT 1`).bind(row.accountId, row.sessionId, reuseSince),
  ]);
  return (counted?.results.length ?? 0) > 0;
}

export async function mintCopilotToken(request: Request, deps: CopilotMintDeps): Promise<Response> {
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST", ...NO_STORE } });
  if (!deps.trustedOrigins.includes(request.headers.get("origin") ?? "")) return json({ error: "forbidden" }, 403);
  const session = await resolveSession(deps.auth, request);
  if (!session) return json({ error: "unauthorized" }, 401);
  if (await deps.mints.strike(session.userId)) return json({ error: "too_many" }, 429);
  let organizationId: string;
  try {
    organizationId = await requirePermission(deps.auth, request.headers, undefined, "view");
  } catch (error) {
    if (error instanceof ForbiddenError) return json({ error: error.reason }, 403);
    throw error;
  }
  if (request.headers.get(SHOWN_WORKSPACE_HEADER) !== organizationId) return json({ error: "workspace-changed" }, 403);
  const link = await deps.gateway.getOrganizationAccountLink(organizationId);
  if (link?.status !== "active") return json({ error: "no_account" }, 403);
  const { accountId } = link;
  const billing = await deps.gateway.getAccountBilling(accountId);
  const limit = billing && PAID.includes(billing.billingStatus) ? deps.quota.paid : deps.quota.setup;
  const now = deps.now?.() ?? Date.now();
  const minted = await signCopilotToken(deps.key, { sub: session.userId, org: organizationId, sid: session.sessionId }, now);
  const audit = { action: "copilot_session_start", actorUserId: session.userId, organizationId, accountId } as const;
  const counted = await countSession(deps, { id: minted.jti, accountId, organizationId, userId: session.userId, sessionId: session.sessionId }, limit, now);
  if (!counted) {
    auditEvent({ ...audit, outcome: "denied", detail: "quota_exceeded" });
    return json({ error: "quota_exceeded" }, 429);
  }
  auditEvent({ ...audit, outcome: "success" });
  return json({ token: minted.token, expiresAt: minted.expiresAt });
}

const quotaOf = (value: string | undefined, fallback: number) => {
  const parsed = value?.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
};

/** The copilot token API's response for `pathname`, or null when it is another path or the copilot is off. */
export function copilotTokenApi(request: Request, pathname: string, env: Cloudflare.Env): Promise<Response> | null {
  if (pathname !== COPILOT_TOKEN_API) return null;
  const key = copilotKey(env);
  if (!key) return null;
  return mintCopilotToken(request, {
    auth: getAuthForRequest(request, env),
    db: env.DB,
    gateway: env.GATEWAY,
    key,
    trustedOrigins: authConfigFromEnv(env).trustedOrigins,
    quota: { setup: quotaOf(env.COPILOT_QUOTA_SETUP, DEFAULT_QUOTA.setup), paid: quotaOf(env.COPILOT_QUOTA_PAID, DEFAULT_QUOTA.paid) },
    mints: attemptLimiter(env.DB, "copilot-token", 30, 10 * 60_000),
  });
}
