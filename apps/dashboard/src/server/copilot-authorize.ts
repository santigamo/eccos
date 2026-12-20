import type { CopilotAuthorizeResult } from "@eccos/console-contract";
import type { GatewayApi } from "@eccos/gateway-contract";
import { highestRole } from "../auth/identity";
import { STEP_UP_WINDOW_SECONDS, stepUpDeadline } from "../auth/step-up";
import { canonicalTimeZone } from "../i18n/time-zones";
import { type CopilotKey, verifyCopilotToken } from "./copilot-jwt";

export interface CopilotAuthorizeDeps {
  db: D1Database;
  gateway: Pick<GatewayApi, "getOrganizationAccountLink">;
  /** Null while the copilot is off: every token is refused. */
  key: CopilotKey | null;
  now?: () => number;
}

const INVALID = { ok: false, code: "invalid_token" } as const;

const epochMs = (value: unknown) =>
  value instanceof Date || typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : Number.NaN;

/**
 * The token is a pointer, never evidence: the session it names must still stand (sign-out ends
 * the copilot too), and membership, role, the account link and the session's step-up are read
 * live. Eccos decides the account; the host never names one.
 */
export async function authorizeCopilot(deps: CopilotAuthorizeDeps, resource: string, token: string): Promise<CopilotAuthorizeResult> {
  const now = deps.now?.() ?? Date.now();
  if (!deps.key || resource !== deps.key.resource) return INVALID;
  const claims = await verifyCopilotToken(deps.key, token, now);
  if (!claims) return INVALID;
  const [session, member] = await deps.db.batch<{ userId?: string; expiresAt?: unknown; stepUpAt?: unknown; twoFactorEnabled?: unknown; timeZone?: unknown; role?: string }>([
    deps.db
      .prepare(
        `SELECT s."userId" AS userId, s."expiresAt" AS expiresAt, s."stepUpAt" AS stepUpAt, u."twoFactorEnabled" AS twoFactorEnabled, u."timeZone" AS timeZone
         FROM "session" s JOIN "user" u ON u."id" = s."userId" WHERE s."id" = ?`,
      )
      .bind(claims.sid),
    deps.db.prepare(`SELECT "role" AS role FROM "member" WHERE "userId" = ? AND "organizationId" = ?`).bind(claims.sub, claims.org),
  ]);
  const live = session?.results[0];
  if (live?.userId !== claims.sub || !(epochMs(live.expiresAt) > now)) return INVALID;
  const role = member?.results[0]?.role ? highestRole(member.results[0].role) : null;
  if (!role) return { ok: false, code: "not_a_member" };
  const link = await deps.gateway.getOrganizationAccountLink(claims.org);
  if (link?.status !== "active") return { ok: false, code: "no_account" };
  // Two-factor is optional: without it there is nothing to prove, so the step-up stands.
  const deadline = live.twoFactorEnabled
    ? stepUpDeadline({ session: { stepUpAt: live.stepUpAt } })
    : now + STEP_UP_WINDOW_SECONDS * 1000;
  return {
    ok: true,
    actor: {
      userId: claims.sub,
      organizationId: claims.org,
      accountId: link.accountId,
      role,
      sessionId: claims.sid,
      stepUpUntil: deadline > now ? deadline : null,
      timeZone: canonicalTimeZone(live.timeZone),
    },
    expiresAt: claims.exp,
  };
}
