import { isLocale, type Locale } from "../i18n/locales";

/** Who a connection link speaks for: the admin who made it and their workspace. */
export interface LinkPeople {
  workspace: string;
  inviter: string;
  inviterEmail: string;
  /** The creator's stored language, for the mail sent to them; absent when none is stored. */
  inviterLocale?: Locale;
}

const MAY_CONNECT = new Set(["owner", "admin"]);

/**
 * Null once the creator is no longer an owner or admin of the workspace, so a
 * link stops working with the access that made it.
 */
export async function linkPeople(db: D1Database, organizationId: string, userId: string): Promise<LinkPeople | null> {
  const row = await db
    .prepare(
      `SELECT u."name" AS inviter, u."email" AS email, u."locale" AS locale, o."name" AS workspace, m."role" AS role
       FROM "member" m JOIN "user" u ON u."id" = m."userId" JOIN "organization" o ON o."id" = m."organizationId"
       WHERE m."organizationId" = ? AND m."userId" = ?`,
    )
    .bind(organizationId, userId)
    .first<{ inviter: string; email: string; locale: string | null; workspace: string; role: string }>();
  if (!row || !row.role.split(",").some((role) => MAY_CONNECT.has(role.trim()))) return null;
  return { workspace: row.workspace, inviter: row.inviter.trim() || row.workspace, inviterEmail: row.email, ...(isLocale(row.locale) ? { inviterLocale: row.locale } : {}) };
}

/** The workspace a connect session connects to, by its organization; null when it is gone. */
export async function workspaceName(db: D1Database, organizationId: string): Promise<string | null> {
  const row = await db.prepare(`SELECT "name" FROM "organization" WHERE "id" = ?`).bind(organizationId).first<{ name: string }>();
  return row?.name ?? null;
}
