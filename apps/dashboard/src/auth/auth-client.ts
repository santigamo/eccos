/**
 * Better Auth client for the dashboard UI (eccos-0x0.4, contract §5).
 *
 * The client is only a convenience for forms (sign-in/sign-up/reset) and
 * session reads in the browser; every authorization decision stays
 * server-side. Mirrors the server organization plugin configuration so
 * custom roles infer correctly on the client.
 */

import { createAuthClient } from "better-auth/react";
import { organizationClient, twoFactorClient } from "better-auth/client/plugins";
import type { BetterAuthClientPlugin } from "better-auth/client";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import type { enrollmentProof } from "./enrollment-proof";
import { ac, owner, admin, operator, viewer } from "./permissions";

/** Types `authClient.twoFactor.sendEnableCode` from the server plugin. */
const enrollmentProofClient = {
  id: "enrollment-proof",
  $InferServerPlugin: {} as ReturnType<typeof enrollmentProof>,
  // The client sends a call with no body as GET; a Google-only account's call has none.
  pathMethods: { "/two-factor/send-enable-code": "POST" },
} satisfies BetterAuthClientPlugin;

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : undefined,
  // Looked up per call, not captured once, so a fetch installed after this
  // module loads (Sentry's instrumentation, a test's stub) is the one used.
  fetchOptions: { customFetchImpl: (input, init) => fetch(input, init) },
  plugins: [
    organizationClient({
      ac,
      roles: { owner, admin, operator, viewer },
    }),
    twoFactorClient(),
    enrollmentProofClient,
    // On a page opened by an OAuth authorization, adds its signed query to
    // sign-in, sign-up and two-factor calls, whose answer then carries the
    // `url` to continue at (oauth-provider.ts).
    oauthProviderClient(),
  ],
});
