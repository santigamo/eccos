/**
 * An agent's grant as the console reads it on every use (design § 2.2, § 3.3): the consent row
 * for (user, client, workspace), the user's live role there, and the grant's elevation. Shared
 * by ConsoleRPC, the approval page, the claim API and Connected agents, so all four answer the
 * same question the same way.
 */

import type { ActorRef } from "@eccos/console-contract";
import { roleAllows } from "../auth/identity";
import { canonicalTimeZone } from "../i18n/time-zones";
import { DELETE_CODES } from "../auth/oauth-grants";

export type GrantRef = Omit<ActorRef, "accountId">;

export const ELEVATION_MS = 24 * 60 * 60_000;
export const ELEVATION_REQUEST_MS = 10 * 60_000;
/** How long an approval for one call waits for that call. */
export const ONCE_MS = 10 * 60_000;
/** Longer arguments are not kept, so that call can only be approved with the rest, for 24 hours. */
const MAX_ARGUMENTS = 2000;

export interface Consent {
  /** The scopes the person last accepted: a token never carries more. */
  scopes: string[];
  /** Epoch ms the consent was first written; a re-consent keeps it, a revoke and reconnect does not. */
  createdAt: number;
}

export interface GrantState {
  /** The consent, or null when the grant was revoked (or its row cannot be read). */
  consent: Consent | null;
  /** The live role in the workspace, or null when the user is no longer a member. */
  role: string | null;
  /** The workspace's name, or null when the user is no longer a member. */
  workspaceName: string | null;
  /** Epoch ms of the live elevation, or null. Never a lapsed one. */
  elevatedUntil: number | null;
  /** The zone the user's browser last reported (`user.timeZone`), or null when unknown. */
  timeZone: string | null;
}

/** Owner or admin: the roles that may approve sensitive actions and redeem the secrets they mint. */
export const mayElevate = (role: string | null) => role !== null && roleAllows(role, "administer");

/** Better Auth stores the scopes as a JSON array and dates as ISO strings; anything else fails closed. */
function consentOf(row: { scopes?: unknown; createdAt?: unknown } | undefined): Consent | null {
  if (!row) return null;
  let scopes: unknown;
  try {
    scopes = JSON.parse(String(row.scopes));
  } catch {
    return null;
  }
  const createdAt = typeof row.createdAt === "number" ? row.createdAt : Date.parse(String(row.createdAt));
  if (!Array.isArray(scopes) || !scopes.every((scope) => typeof scope === "string") || !Number.isFinite(createdAt)) return null;
  return { scopes, createdAt };
}

export async function readGrant(db: D1Database, grant: GrantRef, now = Date.now()): Promise<GrantState> {
  const [consent, member, elevation, user] = await db.batch<{ scopes?: unknown; createdAt?: unknown; role?: string; workspaceName?: string; until?: number | null; timeZone?: unknown }>([
    db
      .prepare(`SELECT "scopes", "createdAt" FROM "oauthConsent" WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ?`)
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db
      .prepare(
        `SELECT m."role" AS role, o."name" AS workspaceName FROM "member" m LEFT JOIN "organization" o ON o."id" = m."organizationId"
          WHERE m."userId" = ? AND m."organizationId" = ?`,
      )
      .bind(grant.userId, grant.organizationId),
    db
      .prepare(
        `SELECT MAX("elevatedUntil") AS until FROM "agentElevation" WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ?`,
      )
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db.prepare(`SELECT "timeZone" AS timeZone FROM "user" WHERE "id" = ?`).bind(grant.userId),
  ]);
  const until = elevation?.results[0]?.until ?? null;
  const timeZone = user?.results[0]?.timeZone;
  return {
    consent: consentOf(consent?.results[0]),
    role: member?.results[0]?.role ?? null,
    workspaceName: member?.results[0]?.workspaceName ?? null,
    elevatedUntil: until !== null && until > now ? until : null,
    timeZone: canonicalTimeZone(timeZone),
  };
}

export interface ElevationRow extends GrantRef {
  id: string;
  tool: string;
  /** The call's arguments as JSON, or '' when they were not kept. */
  arguments: string;
  expiresAt: number;
  elevatedUntil: number | null;
  onceUntil: number | null;
}

const kept = (args: string) => (args.length <= MAX_ARGUMENTS ? args : "");

/** Spends the approval a person gave this one call. The delete decides between parallel calls: one runs. */
export async function spendOnceApproval(db: D1Database, grant: GrantRef, tool: string, args: string, now = Date.now()): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM "agentElevation" WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ? AND "tool" = ? AND "arguments" = ? AND "onceUntil" > ?`,
    )
    .bind(grant.userId, grant.clientId, grant.organizationId, tool, args, now)
    .run();
  return result.meta.changes > 0;
}

/**
 * The call's pending approval request, or a new one. One is pending per grant, tool and arguments:
 * the partial unique index decides between parallel calls, after this grant's expired requests
 * are dropped.
 */
export async function openElevationRequest(db: D1Database, grant: GrantRef, tool: string, args: string, now = Date.now()) {
  const id = crypto.randomUUID();
  const where = `"userId" = ? AND "clientId" = ? AND "organizationId" = ? AND "elevatedUntil" IS NULL AND "onceUntil" IS NULL`;
  const keys = [grant.userId, grant.clientId, grant.organizationId];
  const [, inserted, pending] = await db.batch<{ id: string; expiresAt: number }>([
    db.prepare(`DELETE FROM "agentElevation" WHERE ${where} AND "expiresAt" <= ?`).bind(...keys, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO "agentElevation" ("id", "userId", "clientId", "organizationId", "tool", "arguments", "createdAt", "expiresAt")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, ...keys, tool, kept(args), now, now + ELEVATION_REQUEST_MS),
    db.prepare(`SELECT "id", "expiresAt" FROM "agentElevation" WHERE ${where} AND "tool" = ? AND "arguments" = ?`).bind(...keys, tool, kept(args)),
  ]);
  const row = pending?.results[0];
  if (!row) throw new Error("elevation request not stored");
  return { requestId: row.id, expiresAt: row.expiresAt, created: inserted?.meta.changes === 1 };
}

export async function readElevationRequest(db: D1Database, requestId: string): Promise<ElevationRow | null> {
  return db
    .prepare(
      `SELECT "id", "userId", "clientId", "organizationId", "tool", "arguments", "expiresAt", "elevatedUntil", "onceUntil" FROM "agentElevation" WHERE "id" = ?`,
    )
    .bind(requestId)
    .first<ElevationRow>();
}

/**
 * Approves a pending, unexpired request, for its one call or for every sensitive action: the
 * approval's end, or null when it was already answered, has expired, or its arguments were not kept.
 */
export async function approveElevationRequest(db: D1Database, requestId: string, once: boolean, now = Date.now()): Promise<number | null> {
  const until = now + (once ? ONCE_MS : ELEVATION_MS);
  const result = await db
    .prepare(
      `UPDATE "agentElevation" SET ${once ? `"onceUntil" = ?` : `"arguments" = '', "elevatedUntil" = ?`}
        WHERE "id" = ? AND "elevatedUntil" IS NULL AND "onceUntil" IS NULL AND "expiresAt" > ?${once ? ` AND "arguments" <> ''` : ""}`,
    )
    .bind(until, requestId, now)
    .run();
  return result.meta.changes === 1 ? until : null;
}

/** Drops every elevation and request a member holds in a workspace, once their role may no longer elevate. */
export function dropMemberElevations(db: D1Database, userId: string, organizationId: string): Promise<unknown> {
  return db.prepare(`DELETE FROM "agentElevation" WHERE "userId" = ? AND "organizationId" = ?`).bind(userId, organizationId).run();
}

/** Ends the grant's elevation and drops its pending requests. */
export function endElevation(db: D1Database, grant: GrantRef): D1PreparedStatement {
  return db
    .prepare(`DELETE FROM "agentElevation" WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ?`)
    .bind(grant.userId, grant.clientId, grant.organizationId);
}

/**
 * Revokes the grant: the consent row goes, and so does everything that could still mint a token
 * under it, since deleting the consent alone does not stop a refresh (design § 8.1): its
 * unexchanged codes, and every refresh token, including ones a rotation already revoked, whose
 * stored replay would otherwise answer inside the reuse window. The tokens are deleted, not
 * marked, so none is answered as reuse (auth/refresh-family.ts). The next MCP request is refused.
 */
export async function revokeGrant(db: D1Database, grant: GrantRef): Promise<void> {
  await db.batch([
    db
      .prepare(`DELETE FROM "oauthConsent" WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ?`)
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db
      .prepare(`DELETE FROM "oauthRefreshToken" WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ?`)
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db.prepare(DELETE_CODES).bind(grant.userId, grant.organizationId, grant.clientId),
    endElevation(db, grant),
  ]);
}
