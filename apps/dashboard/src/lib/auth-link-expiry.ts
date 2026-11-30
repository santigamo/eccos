import type { Locale } from "../i18n/locales";

/**
 * How long a verification or password-reset link stays valid, in seconds.
 *
 * Pinned here and imported by both sides because the number is a promise made
 * out loud: the check-your-inbox screen, the expired-link notice and the emails
 * tell the reader how long they have. Better Auth's defaults happen to be the
 * same 3600s, but a default is not a contract (see ../auth/auth.ts, which passes
 * this to both options).
 */
export const AUTH_LINK_EXPIRY_SECONDS = 60 * 60;

/** The same duration, written in each language. The screens and the emails read this one table. Keep it in step with the seconds. */
export const AUTH_LINK_EXPIRY: Record<Locale, string> = {
  en: "one hour",
  es: "una hora",
  it: "un'ora",
  pt: "uma hora",
};
