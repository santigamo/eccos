/**
 * Browser side of the opt-in Umami integration (eccos-mlq0.2). Events carry
 * enums and Meta codes only; the one identifier Umami sees is a hashed user id.
 */

import { BEARER_LINK_PATHS } from "../auth/redirect-target";
import type { ConnectFailureCode, SendTestFailureCode } from "@eccos/gateway-contract";
import type { Answer, Check } from "./connect-checklist";
import type { PickedBlocker } from "./connect-trouble";
import { isFinishEvent, type ConnectPath, type SessionEvent } from "./embedded-signup";

/** Where the email verification link lands (signup's `callbackURL`): the first signed-in page. */
export const VERIFIED_PARAM = "verified";

/** What the document needs to load the tracker. Null config ⇒ analytics off. */
export interface AnalyticsConfig {
  scriptUrl: string;
  websiteId: string;
  /** Umami `data-domains`; null counts every hostname. */
  domains: string | null;
  userId: string | null;
}

export const BEFORE_SEND_HOOK = "eccosAnalyticsBeforeSend";

/**
 * Installs the `?nostats` owner opt-out and the `data-before-send` hook.
 *
 * It runs inline before the deferred tracker, serialized with `toString()`, so
 * it must not reference anything outside its own body.
 */
export function installAnalyticsHooks(win: Window, hook: string): void {
  try {
    const nostats = /[?&]nostats(?:=([^&]*))?(?=&|$)/.exec(win.location.search);
    if (nostats?.[1] === "0" || nostats?.[1] === "false") win.localStorage.removeItem("umami.disabled");
    else if (nostats) win.localStorage.setItem("umami.disabled", "1");
  } catch {}

  // Every query parameter in the console is state (OAuth codes, tokens, tenant
  // ids); only the landing's utm_* attribution is worth sending. The fragment
  // never is: on /connect it is the link token.
  const keepUtmOnly = (value: string): string => {
    try {
      const url = new URL(value, win.location.href);
      for (const key of [...url.searchParams.keys()]) {
        if (!key.toLowerCase().startsWith("utm_")) url.searchParams.delete(key);
      }
      url.hash = "";
      return /^[a-z][a-z\d+.-]*:/i.test(value) ? url.href : url.pathname + url.search;
    } catch {
      return value;
    }
  };

  // Umami sends the previous SPA url as the referrer, so it is cleaned too.
  (win as unknown as Record<string, unknown>)[hook] = (
    _type: string,
    payload: Record<string, unknown> | null,
  ) => {
    for (const field of ["url", "referrer"]) {
      const value = payload?.[field];
      if (payload && typeof value === "string" && value) payload[field] = keepUtmOnly(value);
    }
    return payload;
  };
}

export function analyticsBootstrapScript(): string {
  return `(${installAnalyticsHooks.toString()})(window, ${JSON.stringify(BEFORE_SEND_HOOK)});`;
}

export type AuthMethod = "email" | "google";

export interface AnalyticsEventMap {
  signup_submit: { method: AuthMethod };
  signin_submit: { method: AuthMethod };
  connect_choice: { path: ConnectPath };
  es_popup_open: undefined;
  es_finish: undefined;
  es_cancel: { step?: string };
  es_error: { code?: string };
  /** The popup closed with no code. `events` is how many Meta messages arrived: 0 means Meta posted nothing. */
  es_abandon: { step: string; events: number; after: string };
  /** Meta's window closed with no error, and the customer said where they got stuck, or reopened it. */
  es_blocker_picked: { blocker: PickedBlocker };
  /** The start screen's checklist as Meta opened on the Business app path; `skipped` where nothing was picked. */
  es_checklist: Record<Check, Answer | "skipped">;
  connect_outcome: {
    result: "ok" | "skipped" | "cancelled" | "popup_blocked" | "popup_slow" | "unknown" | "no_number" | "provisioning_failed" | ConnectFailureCode;
  };
  /** The connected step's test WhatsApp to the customer's own phone: Meta's receipt, or why it never went. */
  connect_test_outcome: { result: "delivered" | "undelivered" | "error" | SendTestFailureCode };
}

/** A no-op without a tracker (self-host, `?nostats`, ad blocker); never throws. */
export function track<K extends keyof AnalyticsEventMap>(name: K, data?: AnalyticsEventMap[K]): void {
  if (typeof window === "undefined") return;
  try {
    window.umami?.track(name, data);
  } catch {}
}

export function trackSessionEvent(
  event: Pick<SessionEvent, "event" | "currentStep" | "errorCode">,
): void {
  if (isFinishEvent(event.event)) track("es_finish");
  else if (event.event === "CANCEL") track("es_cancel", event.currentStep ? { step: event.currentStep } : {});
  else if (event.event === "ERROR") track("es_error", event.errorCode ? { code: event.errorCode } : {});
}

/**
 * Ties the anonymous visit that led to signing in (the landing, sign-up and sign-in pages) to the
 * user: one `signed_in` event sent without the distinct id, so Umami keeps it in that visit's
 * IP+UA session, carrying the hashed id as data. Analysis joins the two sessions on it. Only where
 * the tracker would send (loaded, not opted out, no Do Not Track, an allowed hostname); `keepalive`
 * lets it outlive the navigation that follows.
 */
export function linkVisit(analytics: AnalyticsConfig | null): void {
  if (!analytics?.userId || !mayLinkVisit() || !allowedHostname(analytics)) return;
  try {
    void fetch(new URL("api/send", analytics.scriptUrl), {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "event",
        payload: {
          website: analytics.websiteId,
          hostname: window.location.hostname,
          url: window.location.pathname,
          name: "signed_in",
          data: { user: analytics.userId },
        },
      }),
    }).catch(() => {});
  } catch {}
}

/** The tracker loaded and its own opt-outs (`?nostats`, Do Not Track) are off. */
export function mayLinkVisit(): boolean {
  if (typeof window === "undefined" || !window.umami) return false;
  try {
    if (window.localStorage.getItem("umami.disabled")) return false;
  } catch {}
  const dnt = (navigator as { doNotTrack?: string | null }).doNotTrack ?? (window as { doNotTrack?: string }).doNotTrack;
  return dnt !== "1" && dnt !== "yes";
}

/** The tracker's `data-domains` gate. */
function allowedHostname(analytics: AnalyticsConfig): boolean {
  const domains = analytics.domains?.split(",").map((domain) => domain.trim()).filter(Boolean) ?? [];
  return domains.length === 0 || domains.includes(window.location.hostname);
}

export interface UmamiTracker {
  track(name: string, data?: unknown): void;
}

declare global {
  interface Window {
    umami?: UmamiTracker;
  }
}

/**
 * The tracker is deferred, so it may not exist yet when React runs. Resolves
 * at once when the document was rendered without analytics (no hook installed).
 */
export function whenUmamiReady(timeoutMs = 10_000): Promise<UmamiTracker | undefined> {
  if (typeof window === "undefined") return Promise.resolve(undefined);
  if (window.umami) return Promise.resolve(window.umami);
  if (!(BEFORE_SEND_HOOK in window)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.umami || Date.now() - started >= timeoutMs) {
        window.clearInterval(timer);
        resolve(window.umami);
      }
    }, 100);
  });
}

/**
 * The tracker a document may load. None on a bearer-link page (connection link, secret claim): its URL
 * fragment is a credential, and the tracker reads the URL before any page code
 * can take the fragment out.
 */
export function analyticsFor(pathname: string, analytics: AnalyticsConfig | null): AnalyticsConfig | null {
  return BEARER_LINK_PATHS.has(pathname) ? null : analytics;
}
