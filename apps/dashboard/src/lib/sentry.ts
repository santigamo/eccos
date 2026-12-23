import { dropContentBreadcrumb, scrubReport } from "@eccos/core/scrub";

/**
 * Shared by the Worker and the browser. The DSN is baked in at build time
 * (`VITE_SENTRY_DSN`, read from the repo `.env` by the deploy script); unset
 * (the self-host default) disables the SDK. Errors only, no request or user data.
 */
export const sentryOptions = {
  dsn: import.meta.env.VITE_SENTRY_DSN as string | undefined,
  // The SDK ignores `beforeSendTransaction` in its default "stream" mode.
  traceLifecycle: "static" as const,
  // It attaches what a failed listener or timer was called with: the clicked element, names, message text.
  integrations: <T extends { name: string }>(defaults: T[]) => defaults.filter(({ name }) => name !== "BrowserApiErrors"),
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
