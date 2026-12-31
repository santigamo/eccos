import { deliver, NUMBERS_PATH, type FunnelDeps } from "./funnel-mail";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The note goes out the day after sign-up, and never to a workspace older than a week. */
export const NOT_CONNECTED_DELAY_MS = DAY_MS;
export const NOT_CONNECTED_WINDOW_MS = 7 * DAY_MS;
/** The first send, clear of the New Year holidays: Monday 4 January 2027, 09:00 in Madrid. */
export const NOT_CONNECTED_FROM = Date.UTC(2027, 0, 4, 8);

/**
 * From the cron: one note to whoever signed up and never tried to connect a number. An owner with
 * any other funnel email, in any of their workspaces, is left out: they tried, or had this one.
 */
export async function runNotConnected(deps: FunnelDeps): Promise<void> {
  const now = deps.now?.() ?? Date.now();
  if (now < NOT_CONNECTED_FROM) return;
  const { results } = await deps.db
    .prepare(
      `SELECT o."id" AS organizationId, m."userId" AS userId FROM "organization" o
       JOIN "member" m ON m."organizationId" = o."id" AND m."role" LIKE '%owner%'
       JOIN "user" u ON u."id" = m."userId" AND u."emailVerified" = 1
       WHERE o."createdAt" > ? AND o."createdAt" <= ? AND NOT EXISTS (
         SELECT 1 FROM "member" mine JOIN "funnelMail" f ON f."organizationId" = mine."organizationId"
         WHERE mine."userId" = m."userId"
           AND NOT (f."organizationId" = o."id" AND f."kind" = 'not_connected' AND f."settledAt" IS NULL))
       ORDER BY o."createdAt"`,
    )
    .bind(new Date(now - NOT_CONNECTED_WINDOW_MS).toISOString(), new Date(now - NOT_CONNECTED_DELAY_MS).toISOString())
    .all<{ organizationId: string; userId: string }>();
  const written = new Set<string>();
  for (const { organizationId, userId } of results) {
    if (written.has(userId)) continue;
    try {
      const link = await deps.gateway.getOrganizationAccountLink(organizationId);
      if (link?.status !== "active") continue;
      const [{ wabas }, connectLink] = await Promise.all([
        deps.gateway.listAccountResources(link.accountId),
        deps.gateway.getConnectLink(link.accountId),
      ]);
      // A link in someone's hands or already used; once it expires unused, the next runs look again.
      if (wabas.length || (connectLink && connectLink.state !== "expired")) continue;
      written.add(userId);
      await deliver(deps, { accountId: link.accountId, organizationId, kind: "not_connected" }, "funnel-not-connected", () => ({ url: new URL(NUMBERS_PATH, deps.origin).href }));
    } catch (err) {
      console.error(
        JSON.stringify({ level: "error", area: "funnel-mail", event: "not-connected-failed", error: err instanceof Error ? err.name : "unknown" }),
      );
    }
  }
}
