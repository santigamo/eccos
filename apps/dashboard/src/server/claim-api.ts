import type { GatewayApi } from "@eccos/gateway-contract";
import { CLAIM_API } from "../lib/claim";
import { mayElevate, readGrant } from "./agent-grants";
import { type AttemptLimiter, attemptLimiter } from "./attempt-limit";
import { auditEvent } from "./audit";

/**
 * `POST /api/claim` (design § 3.6, contract § 10): redeems a secret an agent asked for, once, as
 * `text/plain`. The token is the only credential, in the body, so a GET, a link preview or a
 * scanner never spends one. A claim resolves only while its creator's grant is alive and they
 * are still owner or admin. A refusal is JSON `{ error }`, so `curl -f` writes nothing.
 */

export interface ClaimDeps {
  gateway: Pick<GatewayApi, "resolveSecretClaim" | "redeemSecretClaim">;
  db: D1Database;
  /** Wrong or spent tokens per caller. */
  failures: AttemptLimiter;
}

export type ClaimError = "bad_request" | "too_many" | "gone" | "cancelled" | "write_failed";

const TOKEN = /^[A-Za-z0-9_-]{11}\.[A-Za-z0-9_-]{43}$/;
const NO_STORE = { "cache-control": "no-store" };
const STATUS: Record<ClaimError, number> = { bad_request: 400, too_many: 429, gone: 410, cancelled: 409, write_failed: 503 };

const refuse = (error: ClaimError) => Response.json({ error }, { status: STATUS[error], headers: NO_STORE });

async function tokenOf(request: Request): Promise<string | null> {
  const type = request.headers.get("content-type") ?? "";
  const body = await request.text().catch(() => "");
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
  if (!claim) {
    await deps.failures.strike(caller);
    return refuse("gone");
  }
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
  if (!grant.consented || !mayElevate(grant.role)) {
    audit("denied", "creator_lost_access");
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
