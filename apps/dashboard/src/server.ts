import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { createServerEntry, type ServerEntry } from "@tanstack/react-start/server-entry";
import * as Sentry from "@sentry/cloudflare";
import { env, waitUntil } from "cloudflare:workers";
import { isAllowedHost } from "./auth/config";
import { getAuthForRequest } from "./auth/request-auth";
import {
  blockedAuthEndpointResponse,
  isBlockedAuthEndpoint,
} from "./auth/blocked-endpoints";
import { authGate } from "./auth/page-gate";
import { requireGatewayPermission } from "./auth/server-auth";
import { resolveSession } from "./auth/session";
import { parseMediaPath, serveMedia } from "./server/media";
import { absolutizeUnfurlTags } from "./server/unfurl";
import { beginTiming, finishTiming, logPerf } from "./server/timing";
import { withSecurityHeaders } from "./server/security-headers";
import { withSigueClientIp, type SigueProxyEnv } from "./server/sigue-proxy";
import { sentryOptions } from "./lib/sentry";
import { billingFor } from "./billing/context";
import { reconcileBilling } from "./billing/reconcile";
import { deleteUnusedOAuthClients, OAUTH_CLIENT_CLEANUP_CRON } from "./auth/oauth-client-cleanup";
import { billingWebhook } from "./billing/webhook";
import { claimApi } from "./server/claim-api";
import { copilotTokenApi } from "./server/copilot-token";
import { connectLinkApi } from "./server/connect-link-api";
import { connectSessionApi } from "./server/connect-session-api";
import { oauthCrossOriginApi } from "./server/oauth-cross-origin";
import { oauthRequestWithinLimits } from "./server/oauth-request-limits";
import { funnelDeps } from "./server/funnel-mail";
import { runNotConnected } from "./server/funnel-not-connected";
import { runDueRecoveries } from "./server/funnel-recovery";

/**
 * Custom TanStack Start server entry (picked up by convention at `src/server.ts`,
 * and pointed at by `wrangler.jsonc` `main`).
 *
 * Responsibilities, in order:
 * 1. Canonical-host allowlist (contract §6): only the `BETTER_AUTH_URL` host (and
 *    localhost in development) reaches the app. Raw `*.workers.dev`/preview
 *    origins fail closed with 403 — they are not alternate customer paths.
 * 2. Better Auth handler at `/api/auth/*` (identity plane: sessions, sign-up/
 *    sign-in, organization endpoints), minus the slug-bearing organization
 *    endpoints, which are refused before dispatch (contract §9; the reasoning
 *    lives in `auth/blocked-endpoints.ts`). The auth instance is built per
 *    request from the request-scoped bindings — no module-global auth state.
 * 3. Page-level auth gate (contract §10): anonymous page loads are redirected
 *    to `/signin` (with a bounce-back target) except the public auth pages.
 *    Anonymous server-function calls get a serialized redirect instead
 *    (auth/page-gate.ts) and additionally fail closed per-call in
 *    `src/auth/server-auth.ts`; `/assets/*` are public static files.
 */

const startHandler = createStartHandler(defaultStreamHandler);

const forbidden = (): Response =>
  new Response("Forbidden", { status: 403, headers: { "cache-control": "private, no-store" } });

const handleFetch: ServerEntry["fetch"] = async (incoming, opts) => {
  // First, so every reader of `cf-connecting-ip` sees the visitor behind the fallback proxy.
  const request = withSigueClientIp(incoming, env as SigueProxyEnv);
  const url = new URL(request.url);
  if (!isAllowedHost(url.hostname, env.BETTER_AUTH_URL)) {
    return forbidden();
  }
  const { pathname } = url;
  beginTiming(request);
  // Media answers 401 rather than redirecting: an <img> cannot follow a sign-in page.
  const media = parseMediaPath(pathname);
  if (media) {
    const auth = getAuthForRequest(request, env);
    return serveMedia(
      request,
      { organizationFor: (req) => requireGatewayPermission(auth, req, "view"), gateway: env.GATEWAY },
      media.wabaId,
      media.mediaId,
    );
  }
  // Before the session gate: Creem signs the request instead. Off, the path is not handled.
  const billingResponse = billingWebhook(request, pathname, env);
  if (billingResponse) return billingResponse;
  const linkResponse = connectLinkApi(request, pathname, env, waitUntil);
  if (linkResponse) return linkResponse;
  const sessionResponse = connectSessionApi(request, pathname, env);
  if (sessionResponse) return sessionResponse;
  const claimResponse = claimApi(request, pathname, env);
  if (claimResponse) return claimResponse;
  // Answers its own session check with JSON, so it comes before the page gate's redirect.
  const copilotResponse = copilotTokenApi(request, pathname, env);
  if (copilotResponse) return copilotResponse;
  // Refused BEFORE the auth instance is even built: endpoints the console does
  // not serve, among them the slug-bearing organization ones and the OAuth
  // administration surface (auth/blocked-endpoints.ts). The console's own
  // flows use in-process `auth.api.*` and never reach here.
  if (isBlockedAuthEndpoint(pathname)) {
    return blockedAuthEndpointResponse();
  }
  // Before the page gate: the OAuth endpoints MCP clients call cross-origin.
  const oauthResponse = oauthCrossOriginApi(request, pathname, () => getAuthForRequest(request, env));
  if (oauthResponse) return oauthResponse;
  if (pathname.startsWith("/api/auth/")) {
    const limited = await oauthRequestWithinLimits(request, pathname);
    if (limited instanceof Response) return limited;
    const auth = getAuthForRequest(request, env);
    return auth.handler(limited);
  }

  // Page-level auth gate (contract §10); the order of its checks lives in
  // auth/page-gate.ts.
  const gated = await authGate(request, async () => {
    const auth = getAuthForRequest(request, env);
    return (await resolveSession(auth, request)) !== null;
  });
  if (gated) return gated;

  const response = await startHandler(request, opts);
  const report = finishTiming(request);
  if (request.method === "POST" || !pathname.startsWith("/assets/")) {
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    if (report) {
      headers.set("Server-Timing", report.header);
      if (pathname.startsWith("/_serverFn/")) logPerf(pathname, response.status, report);
    }
    return absolutizeUnfurlTags(
      new Response(response.body, { status: response.status, statusText: response.statusText, headers }),
      url.origin,
    );
  }
  return response;
};

/** Every trigger deletes unused OAuth clients and sends the recovery and not-connected emails that are due; any trigger but the hourly one also reconciles billing. */
async function scheduled(controller: ScheduledController): Promise<void> {
  const billing = controller.cron === OAUTH_CLIENT_CLEANUP_CRON ? null : billingFor(env);
  await Promise.all([
    deleteUnusedOAuthClients(env.DB),
    billing && reconcileBilling(billing),
    runDueRecoveries(funnelDeps(env)),
    runNotConnected(funnelDeps(env)),
  ]);
}

export { FunnelMailRPC } from "./server/funnel-rpc";
export { ConsoleRPC } from "./server/console-rpc";

export default Sentry.withSentry(() => sentryOptions, {
  ...createServerEntry({ fetch: async (request, opts) => withSecurityHeaders(await handleFetch(request, opts)) }),
  scheduled,
});
