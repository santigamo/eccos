/**
 * The second factor for a Google sign-in (contract §8).
 *
 * Better Auth's two-factor plugin only challenges the password sign-ins, so a
 * Google callback would hand an enrolled account a session without its code.
 * This hook turns that session into the plugin's own challenge: the session
 * is deleted, the `two_factor` cookie and its records are set as the plugin
 * sets them (plugins/two-factor/index.mjs, re-read at better-auth 1.7.27; the
 * thing to re-read on a bump), and the browser lands on /signin to enter the
 * code. `verify-totp` then mints the session and `step-up-guard.ts` stamps it.
 *
 * Sign-in with a bare Google ID token is refused: the console never sends one,
 * and its JSON answer would need a second challenge path.
 */

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { VERIFIED_PARAM } from "../lib/analytics";
import { TWO_FACTOR_PARAM } from "./redirect-target";

/** The two-factor plugin's cookie name and default challenge lifetime. */
const TWO_FACTOR_COOKIE = "two_factor";
const CHALLENGE_SECONDS = 600;

/** Where the challenge lands: /signin, keeping the page (or the agent authorization) the sign-in was for. */
export function challengeURL(destination: string | null | undefined, baseURL: string): string {
  const target = new URL(destination || "/", baseURL);
  // The code step links the visit itself (`finishSignIn`), so the landing must not link it again.
  target.searchParams.delete(VERIFIED_PARAM);
  const query = new URLSearchParams({ [TWO_FACTOR_PARAM]: "1" });
  if (target.pathname === "/api/auth/oauth2/authorize") {
    for (const [key, value] of target.searchParams) query.append(key, value);
  } else if (target.origin === new URL(baseURL).origin) {
    query.set("redirect", target.pathname + target.search);
  }
  return `/signin?${query}`;
}

export function socialTwoFactor() {
  return {
    id: "social-two-factor",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/social",
          handler: createAuthMiddleware(async (ctx) => {
            if (ctx.body?.idToken) {
              throw new APIError("BAD_REQUEST", { code: "ID_TOKEN_SIGN_IN_DISABLED", message: "sign in through the redirect flow" });
            }
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === "/callback/:id",
          handler: createAuthMiddleware(async (ctx) => {
            const minted = ctx.context.newSession;
            if (!minted?.user.twoFactorEnabled) return;
            deleteSessionCookie(ctx, true);
            await ctx.context.internalAdapter.deleteSession(minted.session.token);
            ctx.context.setNewSession(null);

            const identifier = `2fa-${generateRandomString(20)}`;
            const expiresAt = new Date(Date.now() + CHALLENGE_SECONDS * 1000);
            await ctx.context.internalAdapter.createVerificationValue({ value: minted.user.id, identifier, expiresAt });
            await ctx.context.internalAdapter.createVerificationValue({ value: "0", identifier: `2fa-attempts-${identifier}`, expiresAt });
            const cookie = ctx.context.createAuthCookie(TWO_FACTOR_COOKIE, { maxAge: CHALLENGE_SECONDS });
            await ctx.setSignedCookie(cookie.name, identifier, ctx.context.secret, cookie.attributes);

            const returned = ctx.context.returned;
            const destination = isAPIError(returned) ? new Headers(returned.headers).get("location") : null;
            throw ctx.redirect(challengeURL(destination, new URL(ctx.context.baseURL).origin));
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
