/**
 * Better Auth instance factory for the customer dashboard.
 *
 * The identity plane (users, sessions, organizations) lives in the dedicated
 * auth D1 database — see docs/auth-tenancy-contract.md §2/§3. This factory is
 * request-scoped: the Worker calls it inside the fetch handler with the
 * request's bindings; there is NO module-global auth state (contract §5).
 *
 * Database: the built-in Kysely adapter accepts a Cloudflare D1 database
 * binding in the Worker and a bun:sqlite Database in local tests — both are
 * supported SQLite drivers, so the same configuration serves both targets.
 */

import { betterAuth, type GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";
import { authIpAddress, authRateLimit } from "@eccos/auth-baseline/rate-limit";
import { organization, twoFactor } from "better-auth/plugins";
import {
  AUTH_LINK_EXPIRY_SECONDS,
  deriveIdempotencyKey,
  extractTokenFromUrl,
  mailLocale,
  MailProviderError,
  MailUndeliverableError,
  recipientDomain,
  type MailSender,
  type MailTemplate,
  type SendOutcome,
} from "./mail";
import { enrollmentProof, type TwoFactorMail } from "./enrollment-proof";
import { mail as mailCopy } from "../messages/mail";
import type { Locale } from "../i18n/locales";
import { oauthAuthorizationServer } from "./oauth-provider";
import { ac, owner, admin, operator, viewer } from "./permissions";
import { signupOrphanGuard } from "./signup-orphans";
import { socialTwoFactor } from "./social-two-factor";
import { STEP_UP_WINDOW_SECONDS } from "./step-up";
import { stepUpGuard, stepUpOrganizationHooks } from "./step-up-guard";
import type { AttemptLimiter } from "../server/attempt-limit";
import { INVITATION_RATE_LIMITED } from "../lib/members-copy";
import { INVITATION_LIFETIME_DAYS } from "../lib/invitation-expiry";

/**
 * Build the accept-invitation link for the dashboard UI.
 *
 * The invitations route is `createFileRoute("/invitations")` and reads the
 * invitation id from the `?id=` query param (src/routes/invitations.tsx) —
 * there is no `/invitations/:id` route. A path-segment link would dead-end:
 * anonymous invitees bounce to /signin?redirect=/invitations/<id> and after
 * sign-in the redirect targets a non-existent route (eccos-omv).
 *
 * The link is a pointer, not a capability: acceptance still requires the
 * signed-in matching verified identity (contract §7), enforced by the auth
 * API and re-checked by the route.
 */
export function buildInvitationAcceptLink(baseURL: string, invitationId: string): string {
  return `${baseURL.replace(/\/$/, "")}/invitations?id=${encodeURIComponent(invitationId)}`;
}

/**
 * ─── Per-flow mail policy ────────────────────────────────────────────────────
 *
 * The mail adapter reports an outcome; the POLICY of what to do with it lives
 * here, at the call sites, because the three flows genuinely differ. They are
 * exported as named functions so each decision can be tested on its own — and
 * because the reasoning below is the actual deliverable, not the four lines of
 * code under it.
 *
 * A NOTE ON WHERE THESE THROWS SURFACE (re-read at better-auth 1.7.27): sign-up,
 * forgot password, and create-invitation all wrap the send in
 * `ctx.context.runInBackgroundOrAwait` (dist/context/create-context.mjs:215),
 * which awaits the promise inside a try/catch and merely LOGS a rejection. So
 * a throw from this layer does NOT currently reach the sign-up or invitation
 * response. `POST /send-verification-email` would re-throw it
 * (dist/api/routes/email-verification.mjs:117), which is why the resend path
 * swallows instead (`applyResendVerificationPolicy`). Since 1.7.21 this is
 * better-auth's stated behavior for sign-up, not an accident: a thrown
 * `sendVerificationEmail` is logged and the sign-up succeeds. The policy is
 * written to the contract anyway: it is correct where the throw does surface,
 * and the structured log below is the durable record everywhere else. See
 * docs/auth-email-delivery.md.
 */

/** What a policy needs in order to log without ever touching a token. */
export interface MailPolicyContext {
  template: MailTemplate;
  /** Full address — only its DOMAIN is ever logged. */
  to: string;
  /** Already a SHA-256 digest, so it is safe to log verbatim. */
  idempotencyKey: string;
}

/**
 * The one structured event that records a send was ever in doubt.
 *
 * NEVER logs the URL: it carries an action-capable token, and mail.ts documents
 * that invariant. The recipient's domain, the template, and the (hashed) key
 * are what an operator needs to correlate a complaint with a send.
 */
function logMailEvent(
  event: "send-unresolved" | "send-undeliverable",
  ctx: MailPolicyContext,
  extra?: Record<string, string>,
): void {
  console.warn(
    JSON.stringify({
      level: "warn",
      area: "auth-mail",
      event,
      template: ctx.template,
      toDomain: recipientDomain(ctx.to),
      idempotencyKey: ctx.idempotencyKey,
      ...extra,
    }),
  );
}

/**
 * `unresolved` (504) — never throws, at ANY call site.
 *
 * The status is terminal and permanently unresolvable: it cannot be retried
 * (a replay under the same key returns the stored status) and it cannot be
 * polled (delivery events correlate by a provider message id that is null
 * exactly when the outcome is unknown). Failing the user's flow over a message
 * that probably arrived would be worse than the doubt itself, and the
 * check-your-inbox screen already offers a resend. So: log, and continue.
 */
function handleUnresolved(ctx: MailPolicyContext): void {
  logMailEvent("send-unresolved", ctx);
}

/**
 * Sign-up / verification. An undeliverable address is SURFACED.
 *
 * Safe because an existing account short-circuits before any send happens, so
 * this discloses the deliverability of a freshly typed address — not
 * membership. And the dominant cause is the user's own typo, which only they
 * can fix; swallowing it would leave them staring at a "check your inbox"
 * screen for an inbox that does not exist.
 */
export function applyVerificationSendPolicy(
  outcome: SendOutcome,
  ctx: MailPolicyContext,
): void {
  if (outcome.status === "unresolved") {
    handleUnresolved(ctx);
    return;
  }
  if (outcome.status === "undeliverable") {
    logMailEvent("send-undeliverable", ctx, { reason: outcome.reason });
    throw new MailUndeliverableError(outcome.reason);
  }
}

/**
 * Password reset. An undeliverable address is NEVER surfaced.
 *
 * `sendResetPassword` only runs for accounts that EXIST — better-auth returns
 * the same generic response for an unknown address without calling this at all
 * (dist/api/routes/password.mjs: the `!user` branch simulates the work and
 * returns early). So any observable difference here is a membership oracle:
 * "undeliverable" would mean "this address has an account", and silence would
 * mean it does not. Swallow it, log it, keep the generic response.
 */
export function applyResetSendPolicy(
  outcome: SendOutcome,
  ctx: MailPolicyContext,
): void {
  if (outcome.status === "unresolved") {
    handleUnresolved(ctx);
    return;
  }
  if (outcome.status === "undeliverable") {
    logMailEvent("send-undeliverable", ctx, { reason: outcome.reason });
  }
}

/**
 * Verification resend. Same rule as reset: POST /send-verification-email takes
 * any address and only sends for an existing unverified account
 * (dist/api/routes/email-verification.mjs), so a thrown error there answers 500
 * for real accounts and 200 for unknown ones. Undeliverable is swallowed here,
 * and a provider failure in `sendVerificationEmail` below. That makes the
 * status code neutral; response time is not (better-auth's 500 ms floor only
 * pads fast calls). The check-your-inbox screen shows the address, so a typo
 * stays visible to its owner.
 */
export const applyResendVerificationPolicy = applyResetSendPolicy;

/** A provider failure on resend: logged as an error, never thrown (see above). */
function logResendProviderFailure(ctx: MailPolicyContext, error: MailProviderError): void {
  console.error(
    JSON.stringify({
      level: "error",
      area: "auth-mail",
      event: "send-failed",
      template: ctx.template,
      toDomain: recipientDomain(ctx.to),
      idempotencyKey: ctx.idempotencyKey,
      kind: error.kind,
      ...(error.httpStatus ? { httpStatus: error.httpStatus } : {}),
    }),
  );
}

/** True when better-auth is sending the verification mail for the resend endpoint, not for sign-up or sign-in. */
export function isVerificationResend(request: Request | undefined): boolean {
  return request ? new URL(request.url).pathname.endsWith("/send-verification-email") : false;
}

/**
 * Invitation. An undeliverable address is SURFACED to the inviter.
 *
 * No enumeration concern: the inviter is authenticated, typed the address
 * themselves, and is the only person who can correct it. A silently dropped
 * invitation is the worst outcome here — the inviter believes it went out and
 * waits for an acceptance that can never come.
 */
export function applyInvitationSendPolicy(
  outcome: SendOutcome,
  ctx: MailPolicyContext,
): void {
  if (outcome.status === "unresolved") {
    handleUnresolved(ctx);
    return;
  }
  if (outcome.status === "undeliverable") {
    logMailEvent("send-undeliverable", ctx, { reason: outcome.reason });
    throw new MailUndeliverableError(outcome.reason);
  }
}

/** Minimal user shape of Better Auth's verification/reset email callbacks. */
interface MailCallbackUser {
  email: string;
  name: string;
  /** The language the user last chose, when they have (`user.locale`). */
  locale?: unknown;
}

interface MailCallbackData {
  user: MailCallbackUser;
  url: string;
  token: string;
}

/** Request-scoped inputs for building the auth instance. */
export interface AuthConfig {
  /** D1 binding in the Worker; bun:sqlite in tests. */
  database: unknown;
  /** Auth secret (>= 32 chars). Required; fail closed without it. */
  secret: string;
  /** Canonical origin from BETTER_AUTH_URL (or http://localhost:3000). */
  baseURL: string;
  /** Origin allowlist for cross-origin auth requests (contract §6). */
  trustedOrigins: string[];
  /** Application-owned email adapter (contract §8). */
  mail: MailSender;
  /** The MCP resource (MCP_RESOURCE): the audience of every access token this server issues. */
  mcpResource: string;
  /**
   * The language the request asked for (its cookie, else its `Accept-Language`), when it asked
   * for one. Mail sent within the request is written in it; `getAuthForRequest` sets it.
   */
  requestLocale?: Locale;
  /** The Google OAuth client; without one there is no Google sign-in. */
  google?: { clientId: string; clientSecret: string };
  /** Caps invitation sends per inviter. `authConfigFromEnv` always sets it; hand-built test configs may not. */
  invitationLimiter?: AttemptLimiter;
}

function assertValidConfig(config: AuthConfig): void {
  if (!config.secret || config.secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be set (at least 32 characters)");
  }
  if (!config.baseURL) {
    throw new Error("Auth baseURL is required");
  }
  if (!config.mcpResource) {
    throw new Error("The MCP resource is required");
  }
}

/**
 * Both go to the account's own verified address. A code that cannot arrive is
 * surfaced, as a verification mail's is: the setup cannot go on without it. A
 * notification follows a change that already happened, so it is only logged.
 * The key never carries the code itself.
 */
function twoFactorMail(mail: MailSender, requestLocale: Locale | undefined): TwoFactorMail {
  const send = async (
    template: "two-factor-code" | "two-factor-changed",
    user: MailCallbackUser,
    variables: Record<string, string>,
    unique: string,
    policy: typeof applyVerificationSendPolicy,
  ) => {
    const idempotencyKey = await deriveIdempotencyKey(template, user.email, unique);
    const outcome = await mail.sendTemplate({ template, locale: mailLocale(requestLocale, user.locale), to: user.email, variables, idempotencyKey });
    policy(outcome, { template, to: user.email, idempotencyKey });
  };
  return {
    code: (user, code, unique) => send("two-factor-code", user, { name: user.name, code }, unique, applyVerificationSendPolicy),
    changed: (user, change) =>
      send(
        "two-factor-changed",
        user,
        { name: user.name, change: mailCopy[mailLocale(requestLocale, user.locale)].twoFactorChange[change] },
        `${change}:${crypto.randomUUID()}`,
        applyResetSendPolicy,
      ),
  };
}

/**
 * An address Google has not verified gets no session, as a password sign-up's does not
 * (contract §7). Checked here, on the stored user, and not with the provider's own
 * `requireEmailVerification`: that one reads the user as it was before linking verified it,
 * and so refuses an unverified sign-up that Google has just verified.
 */
async function refuseUnverified(context: GenericEndpointContext, userId: string): Promise<void> {
  const user = await context.context.internalAdapter.findUserById(userId);
  if (!user?.emailVerified) {
    throw new APIError("FORBIDDEN", { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" });
  }
}

export function createAuth(config: AuthConfig) {
  assertValidConfig(config);

  const secureCookies = config.baseURL.startsWith("https://");
  const authorizationServer = oauthAuthorizationServer(config);

  // NOTE: no explicit `BetterAuthOptions` annotation — the return-type
  // inference of `betterAuth` (and the plugin endpoints exposed on `auth.api`,
  // e.g. the organization plugin's listOrganizations/hasPermission) depends on
  // the literal options shape.
  const options = {
    // Cast: the Kysely adapter accepts every SQLite-ish driver (D1 in the
    // Worker, bun:sqlite in tests); `unknown` in AuthConfig keeps this factory
    // decoupled from the caller's driver type.
    database: config.database as never,
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    disabledPaths: authorizationServer.disabledPaths,
    socialProviders: config.google ? { google: { ...config.google, prompt: "select_account" as const } } : {},
    // A Google sign-in joins the account with the same address when Google has verified it.
    // Google is deliberately not a trusted provider: trust would also link an address Google
    // has NOT verified onto someone else's account. An unverified local account (a sign-up whose
    // mail was never opened) is linked too, and loses its password (the account hook below).
    account: { accountLinking: { enabled: true, requireLocalEmailVerified: false } },
    // The language mail is written in when no request says one. Written by the hooks below and
    // by `saveUserLocale`, never by a client (`input: false`); null until the first of those.
    // The time zone mail and agents write times in, from the browser (`saveUserTimeZone`).
    user: {
      additionalFields: {
        locale: { type: "string" as const, required: false, input: false },
        timeZone: { type: "string" as const, required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // At sign-up: the language the sign-up request asked for.
          before: async (user: Record<string, unknown>) =>
            config.requestLocale ? { data: { ...user, locale: config.requestLocale } } : { data: user },
        },
      },
      account: {
        create: {
          // Whoever chose an unverified account's password never proved the address, so it goes
          // when Google proves it; kept, it would open the account Google just verified.
          before: async (account: { userId: string; providerId: string }, context: GenericEndpointContext | null) => {
            if (account.providerId === "credential" || !context) return;
            // The internal adapter: a new Google user is created inside a transaction.
            const { internalAdapter } = context.context;
            const user = await internalAdapter.findUserById(account.userId);
            const password = user && !user.emailVerified && (await internalAdapter.findCredentialAccount(account.userId));
            if (password) await internalAdapter.deleteAccount(password.id);
          },
        },
      },
      session: {
        create: {
          // At sign-in: a user without a language gets the one the request asked for.
          // One conditional UPDATE: the hook sees the session, not the user, so asking whether
          // the language is set would cost a read as well. A failure here never blocks sign-in.
          before: async (session: { userId: string }, context: GenericEndpointContext | null) => {
            if (context?.path === "/callback/:id") await refuseUnverified(context, session.userId);
            if (!config.requestLocale || !context) return;
            try {
              await context.context.adapter.updateMany({
                model: "user",
                where: [
                  { field: "id", value: session.userId },
                  { field: "locale", value: null },
                ],
                update: { locale: config.requestLocale },
              });
            } catch (error) {
              console.warn(
                JSON.stringify({ level: "warn", area: "auth", event: "locale-backfill-failed", error: error instanceof Error ? error.name : "unknown" }),
              );
            }
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      // Server-side password policy (eccos-ya5): previously only the client
      // enforced minLength={8}. better-auth 1.7.2 exposes the policy as
      // `emailAndPassword.minPasswordLength` (no top-level `password` key, no
      // `requireStrongPassword` in this version) — default 8, max 128.
      // The D1 adapter rejects shorter passwords at sign-up with
      // PASSWORD_TOO_SHORT, so the rule holds server-side regardless of UI.
      minPasswordLength: 10,
      // Explicit, not inherited: the reset screen tells the reader how long the
      // link lasts, so the lifetime is a shared constant rather than whatever
      // better-auth defaults to this release (see AUTH_LINK_EXPIRY_SECONDS).
      resetPasswordTokenExpiresIn: AUTH_LINK_EXPIRY_SECONDS,
      // Reset links point at the canonical origin; delivery goes through the
      // application-owned mail adapter.
      sendResetPassword: async (data: MailCallbackData) => {
        const { user, url, token } = data;
        // Key off the token that is actually IN the message, taken from the
        // URL better-auth built. `data.token` is the identical value (the URL
        // is built from it) and stands in only if the URL shape ever changes —
        // never the URL itself, which contains the token.
        const resetToken = extractTokenFromUrl(url, "reset-password") ?? token;
        const idempotencyKey = await deriveIdempotencyKey(
          "reset-password",
          user.email,
          resetToken,
        );
        const outcome = await config.mail.sendTemplate({
          template: "reset-password",
          locale: mailLocale(config.requestLocale, user.locale),
          to: user.email,
          variables: { name: user.name, url },
          idempotencyKey,
        });
        applyResetSendPolicy(outcome, {
          template: "reset-password",
          to: user.email,
          idempotencyKey,
        });
      },
    },
    // Session rules (contract §5/§8): 7-day expiry matches the previous
    // behavior; freshness window = 15 minutes for the step-up policy.
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      freshAge: STEP_UP_WINDOW_SECONDS,
    },
    // Distributed rate limiting (contract §8), shared with
    // @eccos/auth-baseline. Counters key on caller IP + path, never on the
    // target email: recipient-side budgets belong to the mail layer.
    rateLimit: authRateLimit,
    emailVerification: {
      // A verified email is required before any organization or membership use
      // (contract §7).
      sendOnSignUp: true,
      // Same reason as resetPasswordTokenExpiresIn above: the check-your-inbox
      // screen quotes this duration, so it cannot be an implicit default.
      expiresIn: AUTH_LINK_EXPIRY_SECONDS,
      // Clicking the verification link signs the account in, instead of landing
      // it on a password prompt it filled in ninety seconds earlier.
      //
      // WHY THIS IS SAFE HERE, AND WHERE THE SAFETY ACTUALLY COMES FROM. The
      // verification token is a STATELESS JWT (better-auth's
      // `createEmailVerificationToken` is `signJWT`, not a stored row): nothing
      // consumes it, nothing revokes it, and it stays cryptographically valid
      // for the full hour however many times it is replayed. What makes the
      // link one-shot is not the token but the ORDER of the handler — the
      // `user.emailVerified` branch returns before the auto-sign-in block ever
      // runs (re-read at better-auth 1.7.27, api/routes/email-verification.mjs,
      // the check at :279 vs. the session mint at :289). So the link mints exactly one
      // session, and only while the account is still unverified. If a future
      // upgrade reorders those two, this option silently becomes a replayable
      // magic link — that is the thing to re-read on a better-auth bump.
      //
      // Two conditions this relies on, both already true: the session cookie is
      // SameSite=Lax (`advanced.defaultCookieAttributes` below), which is what
      // lets a top-level click out of a mail client set it at all — Strict
      // would not survive the redirect; and sign-up passes `callbackURL: "/"`,
      // where the root loader sends a session with no organization on to
      // /onboarding, or the page it was sent from (an invitation link), or the
      // agent authorization it was opened for (pending-authorization.ts).
      //
      // The failure mode worth naming is a corporate link scanner that fetches
      // the URL before the human does. It degrades gracefully rather than
      // locking anyone out: the scanner burns the verification, its Set-Cookie
      // lands in an HTTP client that discards it, and the real click hits the
      // already-verified branch and goes to sign-in with the password the user
      // just chose.
      //
      // NOT to be extended to `emailAndPassword.autoSignIn` (a session BEFORE
      // verification), which contradicts `requireEmailVerification` above and
      // contract §7. This path calls `internalAdapter.createSession` directly,
      // so it never passes through the twoFactor sign-in hook: the session it
      // mints carries no `stepUpAt` and therefore never passes step-up
      // (`step-up.ts`), whatever the account's enrollment.
      autoSignInAfterVerification: true,
      sendVerificationEmail: async (data: MailCallbackData, request?: Request) => {
        const { user, url, token } = data;
        // Same rule as the reset flow: the key derives from the real token in
        // the message, so a framework retry replays and dedupes, while a
        // user-initiated resend mints a fresh token and genuinely sends.
        const verificationToken = extractTokenFromUrl(url, "verify-email") ?? token;
        const idempotencyKey = await deriveIdempotencyKey(
          "verify-email",
          user.email,
          verificationToken,
        );
        const resend = isVerificationResend(request);
        const ctx: MailPolicyContext = { template: "verify-email", to: user.email, idempotencyKey };
        let outcome: SendOutcome;
        try {
          outcome = await config.mail.sendTemplate({
            template: "verify-email",
            locale: mailLocale(config.requestLocale, user.locale),
            to: user.email,
            variables: { name: user.name, url },
            idempotencyKey,
          });
        } catch (error) {
          if (!resend || !(error instanceof MailProviderError)) throw error;
          logResendProviderFailure(ctx, error);
          return;
        }
        (resend ? applyResendVerificationPolicy : applyVerificationSendPolicy)(outcome, ctx);
      },
    },
    plugins: [
      signupOrphanGuard(),
      // TOTP for owner/admin step-up before sensitive actions (contract §8).
      // The issuer is the account name an authenticator app shows.
      // `allowPasswordless`: an account without a password (Google only) enrolls with the
      // mailed code alone; one with a password is still asked for it.
      twoFactor({ issuer: "Eccos", allowPasswordless: true }),
      stepUpGuard(),
      socialTwoFactor(),
      // After the guard: an enrolled caller is asked for step-up first.
      enrollmentProof(twoFactorMail(config.mail, config.requestLocale)),
      organization({
        ac,
        roles: { owner, admin, operator, viewer },
        // Organization deletion is disabled in v1 (contract §4/§9): no
        // offboarding saga exists yet, so /organization/delete is rejected.
        disableOrganizationDeletion: true,
        // Invitations only go to verified identities (contract §7).
        requireEmailVerificationOnInvitation: true,
        // Long enough for a small business to open the mail after a weekend.
        invitationExpiresIn: INVITATION_LIFETIME_DAYS * 24 * 60 * 60,
        organizationHooks: {
          // Step-up on invitations and member changes (contract §4), after
          // Better Auth's own organization and role checks.
          ...stepUpOrganizationHooks,
          // Every invitation comes through here: the console's server functions
          // call the plugin in process, and its HTTP route is blocked
          // (blocked-endpoints.ts). The cap lives in the plugin so it holds
          // for any future caller too. Step-up first: a refused invitation
          // spends none of the inviter's allowance.
          beforeCreateInvitation: async ({ inviter }) => {
            await stepUpOrganizationHooks.beforeCreateInvitation();
            if (await config.invitationLimiter?.strike(inviter.id)) {
              throw new APIError("TOO_MANY_REQUESTS", {
                code: INVITATION_RATE_LIMITED,
                message: "Too many invitations sent. Try again later.",
              });
            }
          },
        },
        // Invitation delivery through the application-owned mail adapter; the
        // link carries the invitation id (accepted by signed-in matching
        // identity via /api/auth/organization/accept-invitation).
        //
        // "RESEND INVITATION" MUST BE CANCEL-PLUS-RECREATE (`resendInvitation`
        // in src/members.ts) — never Better Auth's reuse-the-same-invitation
        // resend.
        //
        // The idempotency key is sha256("invite-member:" + email +
        // ":" + invitation.id). Better Auth's re-invite path keeps the SAME
        // invitation id and only extends `expiresAt`
        // (dist/plugins/organization/routes/crud-invites.mjs:150), so the
        // payload is byte-identical under an identical key and the provider
        // dedupes it into `duplicate`: the mail SILENTLY NEVER SENDS, and the
        // console would report success. Cancelling and creating a new
        // invitation mints a new id, hence a new key, hence a real send.
        sendInvitationEmail: async ({ invitation, organization, inviter }) => {
          const acceptLink = buildInvitationAcceptLink(config.baseURL, invitation.id);
          // The invitation id IS the unique element of this payload (there is
          // no token: the link is a pointer, and acceptance re-checks the
          // signed-in identity), so it plays the role the token plays above.
          const idempotencyKey = await deriveIdempotencyKey(
            "invite-member",
            invitation.email,
            invitation.id,
          );
          const outcome = await config.mail.sendTemplate({
            template: "invite-member",
            // The invitee is not a user yet: the language is the inviter's.
            locale: mailLocale(config.requestLocale, (inviter.user as MailCallbackUser).locale),
            to: invitation.email,
            variables: {
              accept_url: acceptLink,
              inviter_email: inviter.user.email,
              inviter_name: inviter.user.name,
              workspace: organization.name,
            },
            idempotencyKey,
          });
          applyInvitationSendPolicy(outcome, {
            template: "invite-member",
            to: invitation.email,
            idempotencyKey,
          });
        },
      }),
      // The OAuth authorization server for the MCP resource (contract §9).
      ...authorizationServer.plugins,
    ],
    advanced: {
      // Native joins: one statement for session+user and for member+organization
      // instead of fallback queries (each D1 round trip is ~55 ms).
      // validateSchema: createAuth() runs per request and 1.7.3+ introspects the
      // schema on every new instance (D1 falls back to ~2 PRAGMAs per table, and
      // each auth call awaits it). 1.7.22 moved the check to first use, but it
      // is still once per instance, so it stays off here (re-read at 1.7.27).
      // Schema drift is guarded by migrations + tests.
      database: { joins: true, validateSchema: false },
      // Explicit production posture: origin validation MUST run regardless of
      // NODE_ENV (Better Auth otherwise skips it in test environments).
      disableOriginCheck: false,
      // HttpOnly is Better Auth's default; SameSite=Lax is the CSRF-safe default
      // for a single-origin app. Explicit here per contract §5.
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax" as const,
        secure: secureCookies,
      },
      // Keys every auth route's bucket on cf-connecting-ip (eccos-g5h).
      ipAddress: authIpAddress,
    },
  };

  return betterAuth(options);
}

export type Auth = ReturnType<typeof createAuth>;
