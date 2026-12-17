import { isNotFound, isRedirect } from "@tanstack/react-router";
import { type ErrorCopy, en } from "../messages/errors/en";
import { errorReading } from "./logs";
import type {
  CreateTemplateFailureCode,
  EditTemplateFailureCode,
  Failure,
  ManualConnectFailureCode,
  SendTestFailureCode,
  SendTextFailureCode,
} from "../server/gateway";

/**
 * What the console says about a `{ ok: false }` (eccos-k5a).
 *
 * One mapping, keyed on the failure's `kind` / `reason` — the codes the server
 * boundary set from the thrown error's TYPE. Nothing here reads
 * `failure.error`, so no screen can drift back into guessing a cause from a
 * message: an authorization refusal never claims the gateway is down, and the
 * gateway is only blamed when the transport actually failed.
 *
 * Every function takes the active locale's messages (messages/errors) as its
 * last argument, English where a caller has not passed them. The sentences live
 * in the catalog; this module only chooses which one.
 *
 * Type-only import, so this module stays free of `cloudflare:workers` and can
 * be exercised directly under plain `bun test`.
 */
export interface FailureCopy {
  /** What happened, in the console's own words. */
  title: string;
  /** One sentence: what it means, and what the operator can do next. */
  detail: string;
  /** The one link that takes the next step, rendered by `FailureActionLink`. */
  action?: FailureAction;
}

/** Where a failure's next step leads; `FailureActionLink` resolves each to its href. */
export type FailureActionTarget = "billing" | "numbers" | "templates" | "support" | "meta-billing" | "meta-account" | "meta-apps";

export interface FailureAction {
  label: string;
  to: FailureActionTarget;
}

/**
 * For a log page's `loader(...).catch(loaderFailure)`. A loader that throws
 * hands the page to the error boundary, which drops Refresh with it and stops
 * Live on a transient blip. A throw that got past the server function's own
 * boundary is the network or the request, so it reads as unreachable;
 * redirects and not-founds belong to the router and pass through.
 */
export function loaderFailure(err: unknown): Failure {
  if (isRedirect(err) || isNotFound(err)) throw err;
  return { ok: false, kind: "unreachable", error: err instanceof Error ? err.message : String(err) };
}

/** `m` is the active locale's failure messages (messages/errors); English where a caller has not migrated yet. */
export function failureCopy(failure: Failure, m: ErrorCopy["failure"] = en.failure): FailureCopy {
  if (failure.kind === "unauthenticated") return m.unauthenticated;
  if (failure.kind === "forbidden") {
    const reason = failure.reason ?? "other";
    // A refusal with no reason code of its own: the server's own words, rather than an invented cause.
    return reason === "other" ? { title: m.forbidden.other.title, detail: failure.error } : m.forbidden[reason];
  }
  // Transport or RPC failure: the one case where blaming the gateway is a
  // statement of fact, so the underlying message is the detail.
  return { title: m.unreachable.title, detail: failure.error };
}

/**
 * For the customer-facing setup screens: the console's own sentence when it has
 * one, `fallback` when the only words are the server's (an unreachable gateway,
 * a refusal with no reason code). Raw provider text never reaches a customer.
 */
export function friendlyFailure(failure: Failure, fallback: string, m: ErrorCopy["failure"] = en.failure): string {
  const { detail } = failureCopy(failure, m);
  return detail === failure.error ? fallback : detail;
}

/**
 * What the console says about a refused template test send.
 *
 * Same discipline as {@link failureCopy}: keyed on the closed
 * `SendTestFailureCode` the gateway decided, never on Meta's message text. The
 * `detail` is Graph's own sentence and is only ever shown as a secondary line —
 * it explains, it never discriminates.
 */
export function sendTestFailureCopy(
  code: SendTestFailureCode,
  detail: string | null,
  m: ErrorCopy["send"] = en.send,
): FailureCopy {
  if (code === "graph") return { ...m.graph, detail: detail ?? m.graph.detail };
  return m[code];
}

/**
 * What the console says about a refused free-text send. The window refusal is
 * the only code of its own; every other one reads as the template send reads it.
 */
export function sendTextFailureCopy(code: SendTextFailureCode, detail: string | null, m: ErrorCopy["send"] = en.send): FailureCopy {
  return code === "window_closed" ? m.window_closed : sendTestFailureCopy(code, detail, m);
}

/**
 * What the console says about a refused template creation.
 *
 * Same discipline as {@link sendTestFailureCopy}: keyed on the closed
 * `CreateTemplateFailureCode` the gateway decided, never on Meta's message
 * text, which only ever appears as a secondary line.
 */
export function createTemplateFailureCopy(
  code: CreateTemplateFailureCode,
  detail: string | null,
  m: ErrorCopy["createTemplate"] = en.createTemplate,
): FailureCopy {
  return code === "graph" ? { title: m.graph.title, detail: detail ?? m.graph.detail } : m[code];
}

export function editTemplateFailureCopy(
  code: EditTemplateFailureCode,
  detail: string | null,
  m: ErrorCopy["editTemplate"] = en.editTemplate,
): FailureCopy {
  return code === "graph" ? { title: m.graph.title, detail: detail ?? m.graph.detail } : m[code];
}

/**
 * What the console says about a refused pasted-token connection (eccos-up9).
 *
 * Same discipline as {@link sendTestFailureCopy}: keyed on the closed
 * `ManualConnectFailureCode` the gateway decided, never on Meta's message text.
 *
 * The `foreign_app` sentence is the one that carries the whole design of this
 * surface. The form is honest rather than hidden — no deployment flag can tell
 * a workable token from an unworkable one, because workability is a property of
 * the TOKEN — so the operator who cannot use it learns that here, in the
 * console's own words, together with the flow that does work for them.
 *
 * `no_access` and `no_phone` only ever follow an id the operator supplied;
 * `no_waba` never does — the panel relies on that to know when to ask and when
 * not to ask again. `no_access` ends with Meta's sentence, the one thing here
 * the console did not write.
 */
export function tokenConnectFailureCopy(
  code: ManualConnectFailureCode,
  detail: string | null,
  m: ErrorCopy["tokenConnect"] = en.tokenConnect,
): FailureCopy {
  if (code === "no_access") return { title: m.no_access.title, detail: m.no_access.detail(detail) };
  if (code === "failed") return { title: m.failed.title, detail: detail ?? m.failed.detail };
  return m[code];
}

/** Meta's error code for a free-text send outside the 24-hour window: the one failure a template resolves. */
export const WINDOW_CLOSED_CODE = "131047";

/** The console's words for a Meta error code it knows; null for any other. */
export function knownMetaError(code: string | null, m: ErrorCopy["meta"] = en.meta): FailureCopy | null {
  return (code && (m.codes as Record<string, FailureCopy | undefined>)[code]) || null;
}

/**
 * The console's reading of a Meta error, for a send Meta refused or a message it
 * later reported as `failed`. Checked against Meta's Cloud API error-code
 * reference. `message` is Meta's own sentence, the fallback for a code it has no
 * copy for.
 */
export function metaErrorCopy(code: string | null, message: string | null = null, m: ErrorCopy["meta"] = en.meta): FailureCopy {
  const known = knownMetaError(code, m);
  if (known) return known;
  return {
    title: m.unknown.title,
    detail: message ?? (code ? m.unknown.noDescription : m.unknown.noReason),
    action: m.unknown.action,
  };
}

/**
 * The Messages Error cell. A refused send stores Meta's envelope; one that failed
 * after Meta accepted it has only its trail's `failed` event. A stored error without a code
 * (Meta gave none, or the send never reached Meta) keeps its own words, unlabelled.
 */
export function outboundErrorReading(
  raw: string | null,
  failed: { errorCode: string | null; errorMessage?: string | null } | undefined,
  m: ErrorCopy["meta"] = en.meta,
): { code: string | null; title: string | null; detail: string; reason: string } | null {
  if (!raw && !failed) return null;
  const reading = raw ? errorReading(raw) : null;
  if (reading && !reading.code) return { code: null, title: null, detail: reading.text, reason: reading.text };
  const code = reading ? reading.code : (failed?.errorCode ?? null);
  const message = reading ? reading.text : (failed?.errorMessage ?? null);
  const copy = metaErrorCopy(code, message, m);
  return { code, title: copy.title, detail: copy.detail, reason: metaReason(code, message, m) };
}

/** A failure in a few words, for a log row: the console's title for a code it knows, else Meta's own sentence. */
export function metaReason(code: string | null, message: string | null, m: ErrorCopy["meta"] = en.meta): string {
  return knownMetaError(code, m)?.title ?? (message?.trim() || m.unknown.title);
}
