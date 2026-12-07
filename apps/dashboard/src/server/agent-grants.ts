/**
 * An agent's grant as the console reads it on every use (design § 2.2, § 3.3): the consent row
 * for (user, client, workspace), the user's live role there, and the grant's elevation. Shared
 * by ConsoleRPC, the approval page, the claim API and Connected agents, so all four answer the
 * same question the same way.
 */

import { roleAllows } from "../auth/identity";

export interface GrantRef {
  userId: string;
  clientId: string;
  organizationId: string;
}

export const ELEVATION_MS = 24 * 60 * 60_000;
export const ELEVATION_REQUEST_MS = 10 * 60_000;

export interface GrantState {
  /** The consent row exists: the grant has not been revoked. */
  consented: boolean;
  /** The live role in the workspace, or null when the user is no longer a member. */
  role: string | null;
  /** Epoch ms of the live elevation, or null. Never a lapsed one. */
  elevatedUntil: number | null;
}

/** Owner or admin: the roles that may approve sensitive actions and redeem the secrets they mint. */
export const mayElevate = (role: string | null) => role !== null && roleAllows(role, "administer");

export async function readGrant(db: D1Database, grant: GrantRef, now = Date.now()): Promise<GrantState> {
  const [consent, member, elevation] = await db.batch<{ found?: number; role?: string; until?: number | null }>([
    db
      .prepare(`SELECT 1 AS found FROM "oauthConsent" WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ?`)
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db.prepare(`SELECT "role" AS role FROM "member" WHERE "userId" = ? AND "organizationId" = ?`).bind(grant.userId, grant.organizationId),
    db
      .prepare(
        `SELECT MAX("elevatedUntil") AS until FROM "agentElevation" WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ?`,
      )
      .bind(grant.userId, grant.clientId, grant.organizationId),
  ]);
  const until = elevation?.results[0]?.until ?? null;
  return {
    consented: Boolean(consent?.results[0]),
    role: member?.results[0]?.role ?? null,
    elevatedUntil: until !== null && until > now ? until : null,
  };
}

export interface ElevationRow extends GrantRef {
  id: string;
  tool: string;
  expiresAt: number;
  elevatedUntil: number | null;
}

/** The grant's pending approval request, or a new one. One is pending per grant at a time. */
export async function openElevationRequest(db: D1Database, grant: GrantRef, tool: string, now = Date.now()) {
  const pending = await db
    .prepare(
      `SELECT "id", "expiresAt" FROM "agentElevation"
        WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ? AND "elevatedUntil" IS NULL AND "expiresAt" > ?
        ORDER BY "expiresAt" DESC LIMIT 1`,
    )
    .bind(grant.userId, grant.clientId, grant.organizationId, now)
    .first<{ id: string; expiresAt: number }>();
  if (pending) return { requestId: pending.id, expiresAt: pending.expiresAt, created: false };
  const requestId = crypto.randomUUID();
  const expiresAt = now + ELEVATION_REQUEST_MS;
  await db
    .prepare(
      `INSERT INTO "agentElevation" ("id", "userId", "clientId", "organizationId", "tool", "createdAt", "expiresAt")
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(requestId, grant.userId, grant.clientId, grant.organizationId, tool, now, expiresAt)
    .run();
  return { requestId, expiresAt, created: true };
}

export async function readElevationRequest(db: D1Database, requestId: string): Promise<ElevationRow | null> {
  return db
    .prepare(
      `SELECT "id", "userId", "clientId", "organizationId", "tool", "expiresAt", "elevatedUntil" FROM "agentElevation" WHERE "id" = ?`,
    )
    .bind(requestId)
    .first<ElevationRow>();
}

/** Approves a pending, unexpired request: the elevation's end, or null when it was already answered or has expired. */
export async function approveElevationRequest(db: D1Database, requestId: string, now = Date.now()): Promise<number | null> {
  const until = now + ELEVATION_MS;
  const result = await db
    .prepare(`UPDATE "agentElevation" SET "elevatedUntil" = ? WHERE "id" = ? AND "elevatedUntil" IS NULL AND "expiresAt" > ?`)
    .bind(until, requestId, now)
    .run();
  return result.meta.changes === 1 ? until : null;
}

/** Ends the grant's elevation and drops its pending requests. */
export function endElevation(db: D1Database, grant: GrantRef): D1PreparedStatement {
  return db
    .prepare(`DELETE FROM "agentElevation" WHERE "userId" = ? AND "clientId" = ? AND "organizationId" = ?`)
    .bind(grant.userId, grant.clientId, grant.organizationId);
}

/**
 * Revokes the grant: the consent row goes, and so do its refresh tokens, since deleting the
 * consent alone does not stop a refresh (design § 8.1). The next MCP request is refused.
 */
export async function revokeGrant(db: D1Database, grant: GrantRef, now = Date.now()): Promise<void> {
  await db.batch([
    db
      .prepare(`DELETE FROM "oauthConsent" WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ?`)
      .bind(grant.userId, grant.clientId, grant.organizationId),
    db
      .prepare(
        `UPDATE "oauthRefreshToken" SET "revoked" = ? WHERE "userId" = ? AND "clientId" = ? AND "referenceId" = ? AND "revoked" IS NULL`,
      )
      .bind(new Date(now).toISOString(), grant.userId, grant.clientId, grant.organizationId),
    endElevation(db, grant),
  ]);
}
