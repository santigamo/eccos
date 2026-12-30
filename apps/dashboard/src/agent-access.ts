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
import { authConfigFromEnv } from "./auth/config";
import { getAuthForRequest } from "./auth/request-auth";
import { getSessionOnce } from "./auth/request-memo";
import { requireGatewayPermission } from "./auth/server-auth";
import { UnauthorizedError } from "./auth/session";
import { stepUpRefusal } from "./auth/step-up";
import { ForbiddenError } from "./auth/tenant";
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

export type ApprovalView =
  | {
      state: "pending";
      clientName: string;
      workspaceName: string;
      tool: string;
      /** The arguments the agent asked with, or null when they were not kept and only 24 hours can be approved. */
      args: { name: string; value: string }[] | null;
    }
  | { state: "gone" };

export type ApproveResult = { ok: true; until: number } | { ok: false; reason: StepUpReason | "gone" | "forbidden" };

const requestInput = z.object({ requestId: z.string().uuid() }).strict();
const approveInput = requestInput.extend({ once: z.boolean() });
const clientInput = z.object({ clientId: z.string().trim().min(1).max(2048), organizationId: z.string().trim().min(1).max(128) }).strict();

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
  return row && row.userId === userId && row.elevatedUntil === null && row.onceUntil === null && row.expiresAt > Date.now() ? row : null;
}

/** Characters that hide or reorder text: an argument must not read as another one. */
const DECEPTIVE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const escaped = (character: string) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`;

/** Each argument as JSON, so an empty string, spaces and `"false"` read as what they are. */
const argsOf = (json: string) =>
  json === ""
    ? null
    : Object.entries(JSON.parse(json) as Record<string, unknown>).map(([name, value]) => ({ name, value: JSON.stringify(value).replace(DECEPTIVE, escaped) }));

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
    return { state: "pending", clientName: names?.client || row.clientId, workspaceName: names?.workspace || row.organizationId, tool: row.tool, args: argsOf(row.arguments) };
  });

/** Only the grant's own user, still owner or admin; with TOTP set up, a code from the last 15 minutes. */
export const approveAgentRequest = createServerFn({ method: "POST" })
  .validator((input: unknown) => approveInput.parse(input))
  .handler(async ({ data }): Promise<ApproveResult> => {
    const { userId, session } = await signedIn();
    const row = await openRequestOf(userId, data.requestId);
    if (!row) return { ok: false, reason: "gone" };
    const grant = await readGrant(env.DB, row);
    if (!grant.consent) return { ok: false, reason: "gone" };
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
    const until = await approveElevationRequest(env.DB, row.id, data.once);
    if (until === null) return { ok: false, reason: "gone" };
    audit("success", data.once ? "once" : "all");
    return { ok: true, until };
  });

export interface ConnectedAgent {
  clientId: string;
  name: string;
  connectedAt: number;
  elevatedUntil: number | null;
}

export interface ConnectedAgents {
  /** The workspace listed: End and Revoke name it, and are refused once the session has moved on. */
  organizationId: string;
  agents: ConnectedAgent[];
  /** This deployment's MCP server (`MCP_RESOURCE`), the URL an agent connects to. */
  serverUrl: string;
}

/** The grants this user holds on the active workspace. An elevation shows only while their role may elevate. */
export const listConnectedAgents = createServerFn({ method: "GET" }).handler(async (): Promise<ConnectedAgents> => {
  const request = getRequest();
  const organizationId = await requireGatewayPermission(getAuthForRequest(request, env), request, "view");
  const { userId } = await signedIn();
  const [member, consents] = await env.DB.batch<{ role?: string; clientId?: string; name?: string; createdAt?: string | number; until?: number | null }>([
    env.DB.prepare(`SELECT "role" AS role FROM "member" WHERE "userId" = ? AND "organizationId" = ?`).bind(userId, organizationId),
    env.DB.prepare(
      `SELECT c."clientId" AS clientId, COALESCE(o."name", c."clientId") AS name, c."createdAt" AS createdAt,
              (SELECT MAX(e."elevatedUntil") FROM "agentElevation" e
                WHERE e."userId" = c."userId" AND e."clientId" = c."clientId" AND e."organizationId" = c."referenceId") AS until
         FROM "oauthConsent" c LEFT JOIN "oauthClient" o ON o."clientId" = c."clientId"
        WHERE c."userId" = ? AND c."referenceId" = ?
        ORDER BY c."createdAt" DESC`,
    ).bind(userId, organizationId),
  ]);
  const elevates = mayElevate(member?.results[0]?.role ?? null);
  const now = Date.now();
  return {
    organizationId,
    agents: (consents?.results ?? []).map((row) => ({
      clientId: String(row.clientId),
      name: String(row.name),
      connectedAt: new Date(row.createdAt ?? 0).getTime(),
      elevatedUntil: elevates && row.until != null && row.until > now ? row.until : null,
    })),
    serverUrl: authConfigFromEnv(env).mcpResource,
  };
});

/** This deployment's MCP server (`MCP_RESOURCE`), for the AI agents page; null when it has none. */
export const getMcpServerUrl = createServerFn({ method: "GET" }).handler(async (): Promise<string | null> => {
  await signedIn();
  try {
    return authConfigFromEnv(env).mcpResource;
  } catch {
    return null;
  }
});

/** The user's grant on the workspace the page showed, refused when the session has since moved to another (another tab). */
async function ownGrant({ clientId, organizationId: shown }: z.infer<typeof clientInput>): Promise<GrantRef> {
  const request = getRequest();
  const organizationId = await requireGatewayPermission(getAuthForRequest(request, env), request, "view");
  if (organizationId !== shown) throw new ForbiddenError("session moved to another workspace", "workspace-changed");
  const { userId } = await signedIn();
  return { userId, clientId, organizationId };
}

export const endAgentElevation = createServerFn({ method: "POST" })
  .validator((input: unknown) => clientInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const grant = await ownGrant(data);
    await endElevation(env.DB, grant).run();
    auditEvent({ action: "agent_elevation_end", actorUserId: grant.userId, organizationId: grant.organizationId, accountId: null, outcome: "success", clientId: grant.clientId });
    return { ok: true };
  });

/** Deletes the consent and revokes everything issued under it: the agent's next request is refused. */
export const revokeConnectedAgent = createServerFn({ method: "POST" })
  .validator((input: unknown) => clientInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const grant = await ownGrant(data);
    await revokeGrant(env.DB, grant);
    auditEvent({ action: "agent_grant_revoke", actorUserId: grant.userId, organizationId: grant.organizationId, accountId: null, outcome: "success", clientId: grant.clientId });
    return { ok: true };
  });
