/**
 * Where an anonymous visitor goes back to after signing in (eccos-myfq).
 *
 * Only the console's own pages qualify: a server-function URL, an API path, a
 * static file or an unknown path is not somewhere to land after sign-in, and
 * an absolute or protocol-relative URL is an open redirect. Anything else is
 * dropped and the caller falls back to "/".
 */

import { matchesRoute } from "../lib/route-pattern";

/** Pages reachable without a session (contract §10). */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/signin",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/connect",
  "/claim",
]);

/** Public pages that serve a signed-in visitor too, instead of sending them into the console. */
export const SESSION_NEUTRAL_PATHS: ReadonlySet<string> = new Set(["/reset-password", "/connect", "/claim"]);

/** Public pages opened by a bearer link whose URL fragment is the credential: no app chrome and no tracker. */
export const BEARER_LINK_PATHS: ReadonlySet<string> = new Set(["/connect", "/claim"]);

/**
 * The app pages a sign-in may return to — every route in `routeTree.gen.ts`
 * except the public auth pages, which a signed-in user is bounced off anyway.
 * `tests/auth-pages.test.ts` fails if this drifts from the route tree.
 */
export const REDIRECTABLE_PAGES: ReadonlySet<string> = new Set([
  "/",
  "/agents/approve",
  "/ai-agents",
  "/api-keys",
  "/billing",
  "/broadcasts",
  "/broadcasts/$broadcastId",
  "/broadcasts/new",
  "/scheduled",
  "/conversations",
  "/deliveries",
  "/events",
  "/invitations",
  "/members",
  "/messages",
  "/numbers",
  "/numbers/attach-token",
  "/oauth/consent",
  "/oauth/workspace",
  "/onboarding",
  "/settings",
  "/setup",
  "/templates",
  "/templates/new",
  "/templates/$name",
  "/webhooks",
  "/workspaces/new",
]);

function isRedirectablePath(pathname: string): boolean {
  return REDIRECTABLE_PAGES.has(pathname) || [...REDIRECTABLE_PAGES].some((page) => matchesRoute(page, pathname));
}

export function safeRedirectTarget(value: string | undefined): string | undefined {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return undefined;
  if (value.includes("\\")) return undefined;
  // C0 controls and DEL, scanned by code unit: Biome forbids control
  // characters in a regex, and a scan states the intent just as well.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return undefined;
  }
  const end = value.search(/[?#]/);
  const path = end === -1 ? value : value.slice(0, end);
  const pathname = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (!isRedirectablePath(pathname)) return undefined;
  return end === -1 ? pathname : pathname + value.slice(end);
}

/** The /signin query flag that opens the code step of a Google sign-in (`social-two-factor.ts`). */
export const TWO_FACTOR_PARAM = "two_factor";

function withRedirect(page: string, target: string | undefined): string {
  const redirect = safeRedirectTarget(target);
  return redirect ? `${page}?redirect=${encodeURIComponent(redirect)}` : page;
}

/** The sign-in page, carrying `target` as its bounce-back only when it is safe. */
export function signInHref(target: string | undefined): string {
  return withRedirect("/signin", target);
}

/** The sign-up page, carrying `target` through verification the same way. */
export function signUpHref(target: string | undefined): string {
  return withRedirect("/signup", target);
}
