export interface MemberWithoutTwoFactor {
  id: string;
  name: string;
  email: string;
}

/** The workspace's members who have not turned on two-factor. A null flag is one never set up. */
export async function membersWithoutTwoFactor(db: D1Database, organizationId: string): Promise<MemberWithoutTwoFactor[]> {
  const { results } = await db
    .prepare(
      `SELECT m."id" AS id, u."name" AS name, u."email" AS email
       FROM "member" m JOIN "user" u ON u."id" = m."userId"
       WHERE m."organizationId" = ? AND COALESCE(u."twoFactorEnabled", 0) = 0 ORDER BY u."email"`,
    )
    .bind(organizationId)
    .all<MemberWithoutTwoFactor>();
  return results;
}
