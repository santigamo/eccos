import { canonicalTimeZone } from "../i18n/time-zones";
import type { Auth } from "./auth";
import { resolveSession } from "./session";

/**
 * Remembers the zone the signed-in user's browser reports, so mail and agents (which have no
 * browser to ask) write times in it. Signed out, or a zone this runtime does not know: nothing is stored.
 */
export async function saveUserTimeZone(auth: Auth, request: Request, value: unknown): Promise<boolean> {
  const zone = canonicalTimeZone(value);
  if (!zone) return false;
  const session = await resolveSession(auth, request);
  if (!session) return false;
  if (session.timeZone === zone) return true;
  const context = await auth.$context;
  await context.internalAdapter.updateUser(session.userId, { timeZone: zone });
  return true;
}
