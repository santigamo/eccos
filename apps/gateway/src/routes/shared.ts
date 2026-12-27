import type { Context } from "hono";
import { ACCOUNT_SUSPENDED, SUSPENDED_SEND_ERROR } from "../account-suspension";
import { SEND_REFUSED_ERROR, SUBSCRIPTION_REQUIRED } from "../connect-policy";
import { getControlPlaneStub } from "../control-plane-stub";
import { repeatRead } from "../repeat-read";
import type { RequestAccount } from "../tenant-auth";
import { watchGraph } from "../token-health";
import { WABA_SUSPENDED, WABA_SUSPENDED_SEND_ERROR } from "../waba-suspension";

export type Bindings = Env;
export type AppEnv = { Bindings: Bindings; Variables: { account: RequestAccount } };
export type AppContext = Context<AppEnv>;

export function requestedWabaId(c: { req: { param(name: string): string } }): string {
  const wabaId = c.req.param("wabaId");
  if (!wabaId) throw new Error("WABA route is required");
  return wabaId;
}

export function wabaForSend(env: Env, accountId: string, wabaId: string) {
  return repeatRead("getWabaForSend", async () => getControlPlaneStub(env).getWabaForSend(accountId, wabaId));
}

/** What a send gets, with HTTP 402, while the account's billing status blocks sends. */
export const SEND_REFUSED = { ok: false, error: SEND_REFUSED_ERROR, code: SUBSCRIPTION_REQUIRED } as const;

/** What a send gets, with HTTP 403, while the operator suspends the account. */
export const SEND_SUSPENDED = { ok: false, error: SUSPENDED_SEND_ERROR, code: ACCOUNT_SUSPENDED } as const;

/** As above, while the operator suspends this WABA alone. */
export const SEND_WABA_SUSPENDED = { ok: false, error: WABA_SUSPENDED_SEND_ERROR, code: WABA_SUSPENDED } as const;

// --- Structured logging ------------------------------------------------------
//
// Minimal single-line JSON logs, one per notable route outcome, viewable via
// `wrangler tail` or the Cloudflare dashboard (Workers Logs / observability is
// already enabled in wrangler.jsonc). Every line carries a correlation id so a
// single request can be traced across log lines even without a log pipeline.
//
// SAFETY: `meta` may only carry ids, counts, booleans, and enum-like strings
// (event types, HTTP methods, key names). Never pass message bodies, full
// phone numbers, tokens, API keys, or signatures — see CLAUDE.md ("never log
// or write secrets").
export type LogMeta = Record<string, string | number | boolean | null | undefined>;

/** `cf-ray` ties a log line back to the edge request Cloudflare already tracks;
 * falls back to a random id for local/dev requests where the header is absent. */
export function correlationId(c: { req: { header(name: string): string | undefined } }): string {
  return c.req.header("cf-ray") ?? crypto.randomUUID();
}

export function logEvent(event: string, cid: string, status: number, meta: LogMeta = {}): void {
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
  console.log(
    JSON.stringify({ time: new Date().toISOString(), level, event, correlationId: cid, status, ...meta }),
  );
}

export const watched = (c: AppContext, wabaId: string) =>
  watchGraph(c.env, (work) => c.executionCtx.waitUntil(work), wabaId);
