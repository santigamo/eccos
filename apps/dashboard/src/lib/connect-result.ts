import type { ConnectExchangeResult, ConnectFailureCode } from "@eccos/gateway-contract";
import { type ErrorCopy, en } from "../messages/errors/en";

/** The coexistence screen where Meta refuses a number without enough Business app activity. */
export const QR_CODE_STEP = "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE";

/** The Embedded Signup error codes the console explains, from Meta's Embedded Signup error table. */
export type SignupErrorCode =
  | "3441067"
  | "3441069"
  | "3441070"
  | "3441072"
  | "3441090"
  | "3441071"
  | "3441075"
  | "2655145"
  | "2655123"
  | "2655082"
  | "3441093"
  | "2494064";

/** A Meta signup error as the customer reads it: what happened, then what to do. */
export type SignupErrorCopy = { title: string; body: string };

const PAGE_LINKED: SignupErrorCopy = {
  title: "A Facebook Page is linked to this number",
  body: "In Meta Business Suite, remove the Page under Settings, Accounts, Pages, or use another number.",
};

export const SIGNUP_ERRORS: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": {
    title: "Another business portfolio holds this number",
    body: "Usually your previous WhatsApp provider. Ask them to release the number, then start again.",
  },
  "3441069": {
    title: "This number is on the regular WhatsApp app",
    body: "Move it to the WhatsApp Business app and choose the Business app option, or use another number.",
  },
  "3441070": {
    title: "This number is in use on WhatsApp",
    body: "If it is on the Business app, start again with the Business app option. Otherwise use another number, or delete its WhatsApp account first.",
  },
  "3441072": {
    title: "This number is on the WhatsApp Business app",
    body: "Start again and choose the Business app option, or use a number that is not on the app.",
  },
  "3441090": {
    title: "Another account in your portfolio holds this number",
    body: "Remove it from that WhatsApp Business account in WhatsApp Manager, then start again.",
  },
  "3441071": {
    title: "Your Facebook account needs two-factor authentication",
    body: "The portfolio that owns this number requires it. Turn it on in Facebook's security settings, then start again.",
  },
  "3441075": {
    title: "Two-step verification is on for this number",
    body: "This is the number's WhatsApp PIN, not your Facebook login. Turn it off, then start again.",
  },
  "2655145": {
    title: "Meta has restricted your Facebook account",
    body: "Review the restriction in Meta's Business Support Home, or ask someone else in your business to connect the number.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "This number is still being disconnected",
    body: "That can take from a few minutes to more than a day. Try again later, or use another number.",
  },
  "2494064": {
    title: "This number is registered elsewhere on WhatsApp",
    body: "It may be on the WhatsApp app or with another API provider. Remove it there first, or use another number.",
  },
};

export const UNKNOWN_SIGNUP_ERROR_TITLE = "Meta didn't connect the number";

export function isSignupErrorCode(code: string | undefined): code is SignupErrorCode {
  return code !== undefined && Object.hasOwn(SIGNUP_ERRORS, code);
}

/** The neutral notice for a window closed with no error, worded for the screen it was closed on. */
export function connectCancelledMessage(step?: string, m: ErrorCopy = en): string {
  return step === QR_CODE_STEP ? m.connect.cancelledAtQr : m.connect.cancelled;
}

/** An error Meta's window reported, with its references: the session id is what Meta's support asks for. */
export type ReportedSignupError = SignupErrorCopy & { refs: string };

export function signupErrorRefs(code: string, sessionId?: string): string {
  return sessionId ? `Meta error ${code} · session ${sessionId}` : `Meta error ${code}`;
}

/** Null when Meta reported no code: that close is a plain cancel. */
export function reportedSignupError(
  step?: string,
  error?: { code?: string; sessionId?: string },
): ReportedSignupError | null {
  const code = error?.code;
  if (!code) return null;
  const copy = isSignupErrorCode(code)
    ? SIGNUP_ERRORS[code]
    : { title: UNKNOWN_SIGNUP_ERROR_TITLE, body: connectCancelledMessage(step) };
  return { ...copy, refs: signupErrorRefs(code, error.sessionId) };
}

/** What the connect view does with an Embedded Signup exchange. */
export type ConnectVerdict =
  /**
   * Land on /numbers, where the real state shows. Never a retry: a second
   * Embedded Signup re-onboards the number and re-asks Meta for once-only
   * syncs, and an unanswered coexistence sync (the usual cause of failed
   * provisioning) is recovered by an operator from the row, not by the customer.
   */
  | {
      navigate: true;
      outcome: "ok" | "no_number" | "provisioning_failed";
      /** Accounts owned by another workspace that were left out. */
      skipped: number;
    }
  | {
      navigate: false;
      outcome: ConnectFailureCode;
      /** With `owned`: the user's other workspace that holds the number, to switch to. */
      workspace?: OwnerWorkspace;
    };

/** A workspace of this user that already holds the WhatsApp Business Account. */
export type OwnerWorkspace = { id: string; name: string };

/** An exchange answer as the browser gets it: `owned` names the holding workspace only when the user is in it. */
export type BrowserExchangeResult =
  | Extract<ConnectExchangeResult, { ok: true }>
  | (Omit<Extract<ConnectExchangeResult, { ok: false }>, "ownerOrganizationIds"> & { ownerWorkspace?: OwnerWorkspace });

/**
 * Drops the gateway's holder ids, which may be another customer's, and keeps
 * the one workspace (other than this one) the user is a member of, if any.
 */
export function forBrowser(
  result: ConnectExchangeResult,
  memberships: readonly OwnerWorkspace[],
  currentOrganizationId: string,
): BrowserExchangeResult {
  if (result.ok) return result;
  const { ownerOrganizationIds = [], ...failure } = result;
  const owner = memberships.find((m) => m.id !== currentOrganizationId && ownerOrganizationIds.includes(m.id));
  return owner ? { ...failure, ownerWorkspace: { id: owner.id, name: owner.name } } : failure;
}

/**
 * Failed provisioning is checked before an empty `connected` list so both
 * orderings of a bad result land the same way. A WABA with no phone number is
 * registered anyway; /numbers explains it, as the redirect path does.
 */
export function judgeExchange(result: ConnectExchangeResult & { ownerWorkspace?: OwnerWorkspace }): ConnectVerdict {
  if (!result.ok) {
    const workspace = result.code === "owned" ? result.ownerWorkspace : undefined;
    return workspace ? { navigate: false, outcome: result.code, workspace } : { navigate: false, outcome: result.code };
  }
  const outcome =
    result.status === "failed"
      ? "provisioning_failed"
      : result.connected.length === 0
        ? "no_number"
        : "ok";
  return { navigate: true, outcome, skipped: result.warnings?.length ?? 0 };
}

/** Where a landed exchange goes: the numbers page, flagging skipped accounts and refused new numbers. */
export function returnPathFor(base: string, skipped: number, subscriptionRequired = false): string {
  const params = [
    ...(skipped > 0 ? [`connectSkipped=${skipped}`] : []),
    ...(subscriptionRequired ? ["connectError=subscription_required"] : []),
  ];
  return params.length > 0 ? `${base}?${params.join("&")}` : base;
}

/**
 * The log line for an exchange, from the same verdict the console acts on, so
 * the two cannot drift: anything but a clean connect is `failed`.
 */
export function connectAudit(result: ConnectExchangeResult): {
  outcome: "success" | "failed";
  detail?: string;
} {
  const verdict = judgeExchange(result);
  if (verdict.outcome === "ok") return { outcome: "success" };
  return { outcome: "failed", detail: result.ok ? verdict.outcome : result.error };
}

/** Rounded so the timing says "how long" without being a fingerprint. */
export function secondsBucket(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return "<10s";
  if (s < 30) return "<30s";
  if (s < 120) return "<2m";
  if (s < 600) return "<10m";
  return "10m+";
}

/**
 * For a window we hold: after `ms`, calls `onBehind` if it is still open and
 * this page still has focus, which means it opened behind this one.
 */
export function watchWindow(popup: Pick<Window, "closed">, onBehind: () => void, ms: number): () => void {
  const timer = setTimeout(() => {
    if (!popup.closed && document.hasFocus()) onBehind();
  }, ms);
  return () => clearTimeout(timer);
}

/**
 * For a window we cannot see: calls `onSlow` unless this window is left within `ms`: Meta's popup takes
 * focus (`blur`), or opens as a tab and hides this page. It never says "blocked".
 */
export function watchPopup(onSlow: () => void, ms: number): () => void {
  const opened = () => {
    if (document.visibilityState === "hidden") stop();
  };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener("blur", stop);
    document.removeEventListener("visibilitychange", opened);
  };
  const timer = setTimeout(() => {
    stop();
    onSlow();
  }, ms);
  window.addEventListener("blur", stop);
  document.addEventListener("visibilitychange", opened);
  return stop;
}
