import type { CloudflareOptions } from "@sentry/cloudflare";

/** A URL or a path wherever it sits in a string, or a query string on its own. */
const URL_LIKE = /\/[^\s?#]*(?:[?#]\S*)?|\?[\w.%[\]-]+=\S*/g;
/** 8 to 15 digits on their own, also right after an encoded character ("%2B34600000000"). */
const PHONE_LIKE = /(%(?:25)*?[\da-f]{2}|[^\da-z])\d{8,15}(?![\da-z])/gi;
/** Fields that hold a query string without its URL. */
const BARE_KEYS = new Set(["query_string", "http.query", "url.query"]);
/** Script URLs: their paths stay whole, and equal to each other, so source maps still resolve. */
const SCRIPT_KEYS = new Set(["stacktrace", "debug_meta"]);

/** Copies instead of editing: a console breadcrumb holds the app's own live objects. */
function scrub(value: unknown, isScript: boolean, depth: number): unknown {
  if (typeof value === "string") {
    return value.replace(URL_LIKE, (url) => {
      const path = url.replace(/[?#].*/, "");
      return isScript ? path : path.replace(PHONE_LIKE, "$1[redacted]");
    });
  }
  if (value === null || typeof value !== "object" || depth === 0) return value;
  if (Array.isArray(value)) return value.map((item) => scrub(item, isScript, depth - 1));
  const prototype = Object.getPrototypeOf(value);
  // The SDK turns class instances into plain data before `beforeSend`, which cleans them then.
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !BARE_KEYS.has(key))
      .map(([key, item]) => [key, scrub(item, isScript || SCRIPT_KEYS.has(key), depth - 1)]),
  );
}

function scrubUrls<T>(payload: T): T {
  return scrub(payload, false, 10) as T;
}

/** Shallower: a console breadcrumb can hold a cyclic object, and the SDK cuts its data at this depth anyway. */
function scrubBreadcrumb<T>(breadcrumb: T): T {
  return scrub(breadcrumb, false, 4) as T;
}

/** Errors only, and no request content: headers, bodies, query strings and paths can carry
 * message text, phone numbers or API keys. Unset `SENTRY_DSN` (the self-host default)
 * disables the SDK. */
export function sentryOptions(env: object): CloudflareOptions {
  return {
    dsn: (env as { SENTRY_DSN?: string }).SENTRY_DSN,
    // The SDK ignores `beforeSendTransaction` in its default "stream" mode.
    traceLifecycle: "static",
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: scrubUrls,
    beforeSendTransaction: scrubUrls,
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
