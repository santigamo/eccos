import * as Sentry from "@sentry/cloudflare";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import type { Auth } from "../auth/auth";
import { getAuthForRequest } from "../auth/request-auth";
import { UnauthorizedError, requireAuthContext, requireGatewayPermission } from "../auth/server-auth";
import { ForbiddenError, type Membership, memberRole, resolveMemberships } from "../auth/tenant";
import { resolveLocale } from "../i18n/locales";
import { type ContractTerms, MAX_VERSION_LENGTH, contractTerms } from "../lib/contract";
import { isOwnerRole } from "../lib/member-roles";
import { auditEvent } from "./audit";
import { classifyFailure } from "./classify-failure";
import type { Failure } from "./gateway";

/** Workspaces accept the contract, through one of their owners (docs/auth-tenancy-contract.md, "Contract acceptance"). */

export interface ContractView extends ContractTerms {
  /** The active workspace, when the viewer owns it and nobody has accepted this version for it. */
  pending: { workspace: Membership; inForce: boolean } | null;
}

/** The first acceptance of a version stays: a second one writes nothing. */
export async function recordAcceptance(
  db: D1Database,
  headers: Headers,
  { organizationId, userId, version }: { organizationId: string; userId: string; version: string },
): Promise<void> {
  const locale = resolveLocale(headers.get("cookie"), headers.get("accept-language"));
  const { meta } = await db
    .prepare(
      `INSERT INTO "contractAcceptance" ("organizationId", "version", "userId", "locale", "acceptedAt")
       VALUES (?, ?, ?, ?, ?) ON CONFLICT ("organizationId", "version") DO NOTHING`,
    )
    .bind(organizationId, version, userId, locale, Date.now())
    .run();
  if (meta.changes === 0) return;
  auditEvent({
    action: "contract_accept",
    actorUserId: userId,
    organizationId,
    accountId: null,
    resource: { version, locale },
    outcome: "success",
  });
}

async function ownsWorkspace(auth: Auth, headers: Headers, organizationId: string): Promise<boolean> {
  return isOwnerRole(await memberRole(auth, headers, organizationId));
}

async function pendingAcceptance(request: Request, terms: ContractTerms): Promise<ContractView["pending"]> {
  const auth = getAuthForRequest(request, env);
  const organizationId = await requireGatewayPermission(auth, request, "view");
  if (!(await ownsWorkspace(auth, request.headers, organizationId))) return null;
  const accepted = await env.DB.prepare(`SELECT 1 FROM "contractAcceptance" WHERE "organizationId" = ? AND "version" = ?`)
    .bind(organizationId, terms.version)
    .first();
  if (accepted) return null;
  const workspace = (await resolveMemberships(auth, request.headers)).find((m) => m.id === organizationId);
  return workspace ? { workspace, inForce: Date.now() >= terms.appliesFrom } : null;
}

/** The current contract and whether to ask for it; null while it is off. A failed read asks nobody. */
export const getContract = createServerFn({ method: "GET" }).handler(async (): Promise<ContractView | null> => {
  const terms = contractTerms(env);
  if (!terms) return null;
  const pending = await pendingAcceptance(getRequest(), terms).catch((err: unknown) => {
    // Signed out, or no workspace chosen yet: nobody to ask, and nothing wrong.
    if (!(err instanceof UnauthorizedError || err instanceof ForbiddenError)) Sentry.captureException(err);
    return null;
  });
  return { ...terms, pending };
});

export const acceptContractInput = z
  .object({
    /** What the page showed. Only compared with what the server resolves, never stored. */
    organizationId: z.string().trim().min(1).max(128),
    version: z.string().trim().min(1).max(MAX_VERSION_LENGTH),
  })
  .strict();

/** `recorded` is false when the page showed a version that is no longer the current one: the owner is asked again. */
export const acceptContract = createServerFn({ method: "POST" })
  .validator((input: unknown) => acceptContractInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true; data: { recorded: boolean } } | Failure> => {
    try {
      const request = getRequest();
      const auth = getAuthForRequest(request, env);
      const organizationId = await requireGatewayPermission(auth, request, "view");
      if (organizationId !== data.organizationId) {
        throw new ForbiddenError("session moved to another workspace", "workspace-changed");
      }
      if (!(await ownsWorkspace(auth, request.headers, organizationId))) {
        throw new ForbiddenError("only an owner can accept the contract", "missing-permission");
      }
      const terms = contractTerms(env);
      if (terms?.version !== data.version) return { ok: true, data: { recorded: false } };
      const { session } = await requireAuthContext(auth, request);
      await recordAcceptance(env.DB, request.headers, { organizationId, userId: session.userId, version: terms.version });
      return { ok: true, data: { recorded: true } };
    } catch (err) {
      return classifyFailure(err);
    }
  });
