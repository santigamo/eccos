import { isLocale, type Locale } from "../i18n/locales";
import type { Auth } from "./auth";
import { resolveSession } from "./session";

/**
 * Remembers the language the signed-in user just chose, so mail no request triggers
 * (the funnel emails) is written in it. The cookie stays the source of truth for
 * rendering; this is only what mail reads. Signed out, or a language the console does
 * not speak: nothing is stored.
 */
export async function saveUserLocale(auth: Auth, request: Request, locale: unknown): Promise<boolean> {
  if (!isLocale(locale)) return false;
  const session = await resolveSession(auth, request);
  if (!session) return false;
  const context = await auth.$context;
  await context.internalAdapter.updateUser(session.userId, { locale: locale satisfies Locale });
  return true;
}
