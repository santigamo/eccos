import type { CloudflareOptions } from "@sentry/cloudflare";
import { dropContentBreadcrumb, scrubReport } from "@eccos/core/scrub";

/** Errors only, and no request content: headers, bodies, query strings and paths can carry
 * message text, phone numbers or API keys. Unset `SENTRY_DSN` (the self-host default)
 * disables the SDK. */
export function sentryOptions(env: object): CloudflareOptions {
  return {
    dsn: (env as { SENTRY_DSN?: string }).SENTRY_DSN,
    // The SDK ignores `beforeSendTransaction` in its default "stream" mode.
    traceLifecycle: "static",
    beforeBreadcrumb: dropContentBreadcrumb,
    beforeSend: scrubReport,
    beforeSendTransaction: scrubReport,
    // Every switch is stated: the SDK collects whatever is left out.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
  };
}
