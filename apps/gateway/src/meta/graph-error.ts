import { metaErrorCodes } from "@eccos/core/send";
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

/** The transient codes of a failed send: Meta faltered or throttled the number, never the recipient or template. */
const TRANSIENT_SEND_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016]);

/**
 * Whether a stored send error (`outbound_messages.error`) counts against gateway health:
 * no Meta code (a timeout, a network error, a 5xx without a Graph body) or a code above.
 * Recipient, window, template and account refusals never do.
 */
export function isTransientSendError(errorJson: string | null): boolean {
  let body: unknown = null;
  try {
    body = errorJson ? JSON.parse(errorJson) : null;
  } catch {}
  const { errorCode } = metaErrorCodes(body);
  return errorCode === null || TRANSIENT_SEND_CODES.has(errorCode);
}
