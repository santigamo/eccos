import { MetaGraphError } from "./connect-api";

/**
 * What a Graph error says about the call that got it, for callers that must
 * tell a definitive "no" from an answer that may change (coexistence syncs,
 * the daily WABA check). Only an explicit allowlist counts as definitive:
 *
 * - `permission`: `#10` or `#200`-`#299`. Meta refused this app the action.
 * - `token`: `#190` or HTTP 401. The token is invalid or expired.
 * - `request`: `#100`, `#131008`, `#131009`. Meta rejected the request's shape,
 *   which is most likely an Eccos bug.
 * - `transient`: everything else, including throttling (`#4`, `#80007`,
 *   `#130429`, `#131048`, `#131056`, `#133016`, HTTP 408/425/429), Meta's own
 *   errors (`#1`, `#2`, `#131000`, `#131016`), 5xx, timeouts and network errors.
 */
export type GraphErrorClass = "permission" | "token" | "request" | "transient";

const REQUEST_CODES = new Set([100, 131008, 131009]);

export function classifyGraphError(error: unknown): GraphErrorClass {
  if (!(error instanceof MetaGraphError)) return "transient";
  const { status, code } = error;
  if (status < 400 || status >= 500 || status === 408 || status === 425 || status === 429) return "transient";
  if (code === 190 || status === 401) return "token";
  if (code === 10 || (code !== null && code >= 200 && code < 300)) return "permission";
  if (code !== null && REQUEST_CODES.has(code)) return "request";
  return "transient";
}
