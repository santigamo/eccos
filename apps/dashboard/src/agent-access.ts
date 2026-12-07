/**
 * The person's side of an agent's grant (design § 3.3, task 1.4 and 1.4a): approving the
 * sensitive actions an agent asked for, and the agents connected to the active workspace, with
 * End and Revoke. Every call reads the signed-in session; an agent never reaches these.
 */

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { StepUpReason } from "@eccos/auth-baseline/step-up";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { getAuthForRequest } from "./auth/request-auth";
import { getSessionOnce } from "./auth/request-memo";
import { requireGatewayPermission } from "./auth/server-auth";
import { UnauthorizedError } from "./auth/session";
import { stepUpRefusal } from "./auth/step-up";
import {
  approveElevationRequest,
  endElevation,
  type GrantRef,
  mayElevate,
  readElevationRequest,
  readGrant,
  revokeGrant,
} from "./server/agent-grants";
import { auditEvent } from "./server/audit";

export type ApprovalView = { state: "pending"; clientName: string; workspaceName: string; tool: string } | { state: "gone" };

export type ApproveResult = { ok: true; until: number } | { ok: false; reason: StepUpReason | "gone" | "forbidden" };

const requestInput = z.object({ requestId: z.string().uuid() }).strict();
const clientInput = z.object({ clientId: z.string().trim().min(1).max(2048) }).strict();

async function signedIn() {
  const request = getRequest();
  const session = await getSessionOnce(getAuthForRequest(request, env), request.headers);
  const userId = session?.user?.id;
  if (!session?.session || typeof userId !== "string") throw new UnauthorizedError();
  return { userId, session };
}

/** A request this user may still answer: theirs, unanswered and unexpired. Anyone else's reads as gone. */
async function openRequestOf(userId: string, requestId: string) {
  const row = await readElevationRequest(env.DB, requestId);
  return row && row.userId === userId && row.elevatedUntil === null && row.expiresAt > Date.now() ? row : null;
}

export const getAgentApproval = createServerFn({ method: "GET" })
  .validator((input: unknown) => requestInput.parse(input))
  .handler(async ({ data }): Promise<ApprovalView> => {
    const { userId } = await signedIn();
    const row = await openRequestOf(userId, data.requestId);
    if (!row) return { state: "gone" };
    const names = await env.DB.prepare(
      `SELECT (SELECT "name" FROM "oauthClient" WHERE "clientId" = ?) AS client, (SELECT "name" FROM "organization" WHERE "id" = ?) AS workspace`,
    )
      .bind(row.clientId, row.organizationId)
      .first<{ client: string | null; workspace: string | null }>();
    return { state: "pending", clientName: names?.client || row.clientId, workspaceName: names?.workspace || row.organizationId, tool: row.tool };
  });

/** Only the grant's own user, still owner or admin, with a second factor from the last 15 minutes. */
export const approveAgentRequest = createServerFn({ method: "POST" })
  .validator((input: unknown) => requestInput.parse(input))
  .handler(async ({ data }): Promise<ApproveResult> => {
    const { userId, session } = await signedIn();
    const row = await openRequestOf(userId, data.requestId);
    if (!row) return { ok: false, reason: "gone" };
    const grant = await readGrant(env.DB, row);
    if (!grant.consented) return { ok: false, reason: "gone" };
    const audit = (outcome: "success" | "denied", detail?: string) =>
      auditEvent({
        action: "agent_elevation_approve",
        actorUserId: row.userId,
        organizationId: row.organizationId,
        accountId: null,
        resource: { requestId: row.id, tool: row.tool },
        outcome,
        clientId: row.clientId,
        ...(detail ? { detail } : {}),
      });
    if (!mayElevate(grant.role)) {
      audit("denied", "forbidden");
      return { ok: false, reason: "forbidden" };
    }
    const refusal = stepUpRefusal(session as Parameters<typeof stepUpRefusal>[0]);
    if (refusal) return { ok: false, reason: refusal };
    const until = await approveElevationRequest(env.DB, row.id);
    if (until === null) return { ok: false, reason: "gone" };
    audit("success");
    return { ok: true, until };
  });

export interface ConnectedAgent {
  clientId: string;
  name: string;
  connectedAt: number;
  elevatedUntil: number | null;
}

/** The grants this user holds on the active workspace. */
export const listConnectedAgents = createServerFn({ method: "GET" }).handler(async (): Promise<ConnectedAgent[]> => {
  const request = getRequest();
  const organizationId = await requireGatewayPermission(getAuthForRequest(request, env), request, "view");
  const { userId } = await signedIn();
  const { results } = await env.DB.prepare(
    `SELECT c."clientId" AS clientId, COALESCE(o."name", c."clientId") AS name, c."createdAt" AS createdAt,
            (SELECT MAX(e."elevatedUntil") FROM "agentElevation" e
              WHERE e."userId" = c."userId" AND e."clientId" = c."clientId" AND e."organizationId" = c."referenceId") AS until
       FROM "oauthConsent" c LEFT JOIN "oauthClient" o ON o."clientId" = c."clientId"
      WHERE c."userId" = ? AND c."referenceId" = ?
      ORDER BY c."createdAt" DESC`,
  )
    .bind(userId, organizationId)
    .all<{ clientId: string; name: string; createdAt: string | number; until: number | null }>();
  const now = Date.now();
  return results.map((row) => ({
    clientId: row.clientId,
    name: row.name,
    connectedAt: new Date(row.createdAt).getTime(),
    elevatedUntil: row.until !== null && row.until > now ? row.until : null,
  }));
});

async function ownGrant(clientId: string): Promise<GrantRef> {
  const request = getRequest();
  const organizationId = await requireGatewayPermission(getAuthForRequest(request, env), request, "view");
  const { userId } = await signedIn();
  return { userId, clientId, organizationId };
}

export const endAgentElevation = createServerFn({ method: "POST" })
  .validator((input: unknown) => clientInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const grant = await ownGrant(data.clientId);
    await endElevation(env.DB, grant).run();
    auditEvent({ action: "agent_elevation_end", actorUserId: grant.userId, organizationId: grant.organizationId, accountId: null, outcome: "success", clientId: grant.clientId });
    return { ok: true };
  });

/** Deletes the consent and revokes its refresh tokens: the agent's next request is refused. */
export const revokeConnectedAgent = createServerFn({ method: "POST" })
  .validator((input: unknown) => clientInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const grant = await ownGrant(data.clientId);
    await revokeGrant(env.DB, grant);
    auditEvent({ action: "agent_grant_revoke", actorUserId: grant.userId, organizationId: grant.organizationId, accountId: null, outcome: "success", clientId: grant.clientId });
    return { ok: true };
  });
