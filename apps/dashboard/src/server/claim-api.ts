import type { GatewayApi, SecretClaimRefusal } from "@eccos/gateway-contract";
import { CLAIM_API } from "../lib/claim";
import { mayElevate, readGrant } from "./agent-grants";
import { type AttemptLimiter, attemptLimiter } from "./attempt-limit";
import { auditEvent } from "./audit";
import { readCapped } from "./oauth-request-limits";

/**
 * `POST /api/claim` (design § 3.6, contract § 10): redeems a secret an agent asked for, once, as
 * `text/plain`. The token is the only credential, in the body, so a GET, a link preview or a
 * scanner never spends one. A claim resolves only while its creator's grant is alive and they
 * are still owner or admin. A refusal is JSON `{ error }`, so `curl -f` writes nothing.
 */

export interface ClaimDeps {
  gateway: Pick<GatewayApi, "resolveSecretClaim" | "redeemSecretClaim" | "getOrganizationAccountLink">;
  db: D1Database;
  /** Wrong or spent tokens per caller. */
  failures: AttemptLimiter;
}

export type ClaimError = SecretClaimRefusal | "bad_request" | "too_many";

/** A token is 55 characters; the form or JSON around it is far under this. */
const BODY_LIMIT = 1024;
const TOKEN = /^[A-Za-z0-9_-]{11}\.[A-Za-z0-9_-]{43}$/;
const NO_STORE = { "cache-control": "no-store" };
const STATUS: Record<ClaimError, number> = { bad_request: 400, too_many: 429, gone: 410, cancelled: 409, write_failed: 503 };

const refuse = (error: ClaimError) => Response.json({ error }, { status: STATUS[error], headers: NO_STORE });

async function tokenOf(request: Request): Promise<string | null> {
  const type = request.headers.get("content-type") ?? "";
  const bytes = await readCapped(request, BODY_LIMIT).catch(() => undefined);
  if (!bytes) return null;
  const body = new TextDecoder().decode(bytes);
  let token: unknown = null;
  if (!type.includes("application/json")) token = new URLSearchParams(body).get("token");
  else {
    try {
      token = (JSON.parse(body) as { token?: unknown }).token;
    } catch {}
  }
  return typeof token === "string" && TOKEN.test(token) ? token : null;
}

export async function redeemClaim(request: Request, caller: string, deps: ClaimDeps): Promise<Response> {
  if (await deps.failures.spent(caller)) return refuse("too_many");
  const token = await tokenOf(request);
  if (!token) return refuse("bad_request");
  const claim = await deps.gateway.resolveSecretClaim(token);
  // A wrong token, or a spent or expired one, counts toward the limit; a cancelled or failed claim was the person's own.
  if (claim === null || claim === "gone") {
    await deps.failures.strike(caller);
    return refuse("gone");
  }
  if (typeof claim === "string") return refuse(claim);
  const audit = (outcome: "success" | "denied" | "failed", detail?: string, keyId?: string) =>
    auditEvent({
      action: "secret_claim_redeem",
      actorUserId: claim.creatorUserId,
      organizationId: claim.organizationId,
      accountId: claim.accountId,
      resource: { claimId: claim.claimId, kind: claim.kind, ...(claim.kind === "subscriber_secret" ? { wabaId: claim.wabaId } : {}), ...(keyId ? { keyId } : {}) },
      outcome,
      via: "mcp",
      clientId: claim.clientId,
      ...(detail ? { detail } : {}),
    });
  const grant = await readGrant(deps.db, { userId: claim.creatorUserId, clientId: claim.clientId, organizationId: claim.organizationId });
  if (!grant.consent || !mayElevate(grant.role)) {
    audit("denied", "creator_lost_access");
    return refuse("gone");
  }
  // Only an active link resolves a tenant request (docs/auth-tenancy-contract.md).
  const link = await deps.gateway.getOrganizationAccountLink(claim.organizationId);
  if (link?.status !== "active" || link.accountId !== claim.accountId) {
    audit("denied", "no_account");
    return refuse("gone");
  }
  const redeemed = await deps.gateway.redeemSecretClaim(token);
  if (redeemed === null || typeof redeemed === "string") {
    const error = redeemed ?? "gone";
    audit(error === "write_failed" ? "failed" : "denied", error);
    return refuse(error);
  }
  audit("success", undefined, "keyId" in redeemed ? redeemed.keyId : undefined);
  return new Response(redeemed.secret, { headers: { "content-type": "text/plain; charset=utf-8", ...NO_STORE } });
}

const MINUTE_MS = 60_000;

/** The claim API's response for `pathname`, or null when it is another path. */
export function claimApi(
  request: Request,
  pathname: string,
  env: { GATEWAY: GatewayApi; DB: D1Database },
): Promise<Response> | null {
  if (pathname !== CLAIM_API) return null;
  if (request.method !== "POST") return Promise.resolve(new Response("Method Not Allowed", { status: 405, headers: { allow: "POST", ...NO_STORE } }));
  return redeemClaim(request, request.headers.get("cf-connecting-ip") ?? "local", {
    gateway: env.GATEWAY,
    db: env.DB,
    failures: attemptLimiter(env.DB, "secret-claim", 10, 10 * MINUTE_MS),
  });
}
