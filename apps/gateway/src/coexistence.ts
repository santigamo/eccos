/**
 * Coexistence onboarding policy (eccos-vss).
 *
 * A number onboarded through Embedded Signup with
 * `featureType: "whatsapp_business_app_onboarding"` keeps living in the
 * customer's WhatsApp Business app; Meta calls this *coexistence*. For that
 * flow — and only that flow — a Tech Provider owes Meta two extra actions after
 * the handoff, on top of the `subscribed_apps` subscription the saga already
 * performs:
 *
 *  1. initiate **contacts synchronisation**, and
 *  2. initiate **message-history synchronisation within 24 hours**.
 *
 * Meta's stated remedy for missing the 24-hour window is that the customer must
 * be **offboarded** — there is no "sync it later". That makes the deadline a
 * piece of durable state, not a comment: a WABA whose window has closed is a
 * WABA an operator has to act on, and it must never be indistinguishable from a
 * fully provisioned one.
 *
 * Meta also allows each sync **exactly once** per phone number. A duplicate is
 * error `2593107`: Meta says only that the maximum number of syncs was exceeded
 * and that repeating one needs the customer to offboard and onboard again. It
 * does not break the onboarding; Eccos settles it as `already_synced` (below).
 * What a retry does destroy is the knowledge of whether the first sync ran, so
 * the dangerous move is trying again rather than giving up too early. The states
 * below distinguish "issued" from "confirmed", and an issued-but-unanswered sync
 * is terminal.
 *
 * A sync Meta *refuses* is different: already spent (`2593107`, e.g. a number
 * that coexisted with another provider first), history sharing turned off
 * (`2593109`), or no permission (`#10`, `#200`-`#299`). That is an answer, not a lost one, and the number works
 * without the data, so it is recorded as unavailable, the other sync still runs,
 * and the onboarding completes (eccos-7lg, eccos-ce3q).
 *
 * Eccos initiates both syncs because it keeps what they deliver: the history and
 * contacts Meta sends back arrive as webhooks and are stored with the rest of
 * the account's conversations. The state this module governs is only the
 * provisioning side — what was initiated, when, by when it must be, and what
 * Meta answered.
 *
 * This module is pure (no I/O, no Meta, no storage) so the whole policy is
 * testable on its own; the HTTP shape lives in `src/meta/smb-app-data.ts`.
 */

/**
 * How a WABA came to be registered. `coexistence` means the WhatsApp Business
 * app onboarding flow; `standard` is every other path (the admin registration
 * endpoint, and any future ordinary Cloud API onboarding).
 *
 * Recorded per WABA rather than per phone because that is the granularity the
 * provisioning saga leases and retries on, and because `/connect` registers
 * exactly the numbers of one onboarding handoff.
 *
 * This records the onboarding Eccos *requested*. What Meta actually did is a
 * separate fact, read back from the phone number itself and kept in
 * `verifiedOnboardingType` — see `verifiedOnboardingTypeFrom` below. The two are
 * deliberately not collapsed into one field: the request is what the flow asked
 * for and the verification is what came of it, and an onboarding where they
 * disagree is precisely the case an operator needs to be able to see.
 */
export type WabaOnboardingType = "standard" | "coexistence";

export const WABA_ONBOARDING_TYPES: readonly WabaOnboardingType[] = [
  "standard",
  "coexistence",
];

export function isWabaOnboardingType(value: unknown): value is WabaOnboardingType {
  return value === "standard" || value === "coexistence";
}

/**
 * What Meta reports about a business phone number, as read from
 * `GET /<PHONE_NUMBER_ID>?fields=is_on_biz_app,platform_type`. Both fields are
 * nullable because a field Meta does not return is a fact we do not have, and
 * that is not the same as a `false`.
 */
export interface PhoneNumberOnboardingEvidence {
  isOnBizApp: boolean | null;
  platformType: string | null;
}

/**
 * The `platform_type` Meta reports for a number that can use Cloud API.
 * Verbatim from "Onboard WhatsApp Business app users" → *Check onboarding
 * status*: *"If `is_on_biz_app` is `true` and `platform_type` is `CLOUD_API`,
 * the business phone number is able to use Cloud API and the WhatsApp Business
 * app"*.
 */
export const COEXISTENCE_PLATFORM_TYPE = "CLOUD_API";

/**
 * Turn what Meta reports about a phone number into the onboarding type it
 * actually has. This is the *evidence* half of the pair described on
 * `WabaOnboardingType`, and it exists because the request half turned out to be
 * a lie: `/connect` hands Meta `featureType: "whatsapp_business_app_onboarding"`
 * inside `extras` on a server-side OAuth dialog URL, and `extras` is documented
 * only as an `FB.login()` option — observed on 2026-09-01 to be ignored by the
 * dialog, so every number that came through it completed the ordinary Cloud API
 * flow while Eccos recorded it as coexistence.
 *
 * Both conditions are required, and anything short of both reads as `standard`.
 * That asymmetry is deliberate and it is the whole safety property: the only
 * action gated on this answer is the `smb_app_data` sync, which Meta allows
 * **once** per phone number and whose documented remedy for a wrong call is
 * offboarding the customer. A missing or unrecognised field therefore must not
 * be optimistically read as coexistence — absence of evidence has to mean "do
 * not spend the one allowed call", never "probably fine".
 *
 * The cost of that choice, stated plainly: if Meta ever stops returning
 * `is_on_biz_app` for genuine coexistence numbers, this declines syncs that were
 * actually owed. That failure is visible (`not_coexistence`, with the observed
 * values recorded) and recoverable by a new onboarding; the opposite failure is
 * neither.
 */
export function verifiedOnboardingTypeFrom(
  evidence: PhoneNumberOnboardingEvidence,
): WabaOnboardingType {
  return evidence.isOnBizApp === true && evidence.platformType === COEXISTENCE_PLATFORM_TYPE
    ? "coexistence"
    : "standard";
}

/**
 * Operator-facing wording for a number Eccos onboarded as coexistence and Meta
 * says is not one. Not a failure of provisioning — the number works, it is an
 * ordinary Cloud API number — but the syncs it was recorded as owing were never
 * issued and never will be, and nobody should be waiting for message history
 * that is not coming.
 */
export const NOT_COEXISTENCE_ERROR =
  "Meta reports this number is not a WhatsApp Business app (coexistence) number, so the contacts and message-history syncs were not requested; the number works as an ordinary Cloud API number";

/**
 * Where a WABA stands on the coexistence synchronisation Meta requires.
 *
 * - `not_applicable` — not a coexistence onboarding; nothing is owed.
 * - `pending` — owed, not yet initiated, and the window is still open.
 * - `initiated` — both contacts and message history have been initiated.
 * - `unconfirmed` — a sync was issued and Meta never confirmed it. Terminal:
 *   each sync is allowed once, so it cannot be safely retried.
 * - `unavailable` — every sync is settled and Meta refused at least one
 *   (see `SyncUnavailableReason`). Terminal, and not a
 *   failure: the number works, the refused data is just not coming.
 * - `not_coexistence` — Eccos recorded a coexistence onboarding and Meta says
 *   the number is not one, so nothing was issued and nothing is owed. Terminal,
 *   but *not* a failure: the number is a working Cloud API number.
 * - `expired` — the 24-hour window closed with the history sync not initiated.
 *   Terminal: Meta's remedy is offboarding the customer.
 */
export type CoexistenceSyncStatus =
  | "not_applicable"
  | "pending"
  | "initiated"
  | "unconfirmed"
  | "unavailable"
  | "not_coexistence"
  | "expired";

/**
 * Durable coexistence state of one WABA.
 *
 * The two timestamps are `*StartedAt`, not `*SyncedAt`, and the distinction is
 * the whole safety property. Meta allows each sync exactly once per phone
 * number; a second attempt is error `2593107` (maximum syncs exceeded), which
 * Meta says can only be redone through offboarding and a new onboarding. So
 * the moment Eccos is *about to* call is the moment it records — before the
 * request goes out — and a recorded start is never re-attempted,
 * whatever the response was or failed to be. Acceptance is the separate fact,
 * carried by the request id Meta returns.
 */
export interface CoexistenceState {
  onboardingType: WabaOnboardingType;
  /**
   * The onboarding Meta says the number actually has, or null while it has not
   * been read yet. Sticky once written: it is a fact about a completed
   * onboarding, not a status that moves.
   */
  verifiedOnboardingType: WabaOnboardingType | null;
  status: CoexistenceSyncStatus;
  /** Epoch ms by which message history must have been initiated; null when nothing is owed. */
  deadlineAt: number | null;
  /** Epoch ms the contacts sync request was *issued*; null while it never has been. */
  contactsStartedAt: number | null;
  /** Meta's support reference for the accepted contacts sync, or null. */
  contactsRequestId: string | null;
  /** Epoch ms the message-history sync request was *issued*; null while it never has been. */
  historyStartedAt: number | null;
  /** Meta's support reference for the accepted history sync, or null. */
  historyRequestId: string | null;
  /** Last failure reason for the sync step, or null. */
  error: string | null;
}

/**
 * Meta's window: message-history synchronisation must be initiated within 24
 * hours of the coexistence onboarding, otherwise the customer must be
 * offboarded.
 */
export const HISTORY_SYNC_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Leave the last stretch of the window to the operator rather than to a retry.
 *
 * Spending the single allowed call at 23h59m is a coin flip: it has to reach
 * Meta *and* be accepted before the window shuts, there is no second try, and
 * nothing is left afterwards but offboarding. Past this margin the step stops
 * and hands the operator an explicit failure while there is still time to act.
 */
export const HISTORY_SYNC_DEADLINE_MARGIN_MS = 30 * 60 * 1000;

/** Deadline for a coexistence onboarding that happened at `onboardedAt`. */
export function historySyncDeadline(onboardedAt: number): number {
  return onboardedAt + HISTORY_SYNC_WINDOW_MS;
}

/** True once the window has closed — nothing can be initiated any more. */
export function historySyncWindowExpired(
  deadlineAt: number | null,
  now: number,
): boolean {
  return deadlineAt !== null && now >= deadlineAt;
}

/**
 * True while enough of the window is left to be worth spending the one allowed
 * call. A missing deadline is treated as "no window", i.e. always worth it — the
 * caller only reaches this for a coexistence WABA, which always has one.
 */
export function historySyncWorthAttempting(
  deadlineAt: number | null,
  now: number,
): boolean {
  if (deadlineAt === null) return true;
  return now < deadlineAt - HISTORY_SYNC_DEADLINE_MARGIN_MS;
}

/** Milliseconds left in the window; 0 once it has closed. */
export function historySyncTimeRemainingMs(
  deadlineAt: number | null,
  now: number,
): number {
  if (deadlineAt === null) return 0;
  return Math.max(0, deadlineAt - now);
}

/**
 * The one message an operator has to be able to act on: the window is gone and
 * Meta's remedy is offboarding. Kept as an exported constant so the tests and
 * the runbook quote the same words. The console does not show it to customers.
 */
export const HISTORY_SYNC_EXPIRED_ERROR =
  "coexistence message-history sync window expired (24h); Meta requires offboarding this customer and onboarding it again";

/**
 * The other terminal outcome, and the reason it is terminal.
 *
 * Meta allows each sync exactly once. Once a request has been issued, no answer
 * — a 5xx, a timeout, a dropped connection — proves Meta did not process it, and
 * a retry that turns out to be a duplicate is error `2593107`, which the saga
 * records as `already_synced`, hiding whether the sync ever ran. A lost `200`
 * left alone costs nothing; retried, it costs that knowledge. So the step stops,
 * and says so.
 */
export const SYNC_UNCONFIRMED_ERROR =
  "coexistence sync was issued but not confirmed by Meta and cannot be safely retried (each sync is allowed once); offboard this customer and onboard it again";

/**
 * Raised (and never retried) when the window has closed, or has so little left
 * that spending the one allowed call would be a gamble. Distinct from a
 * transport failure so
 * the saga can mark it terminal instead of backing off into the deadline.
 */
export class HistorySyncWindowExpiredError extends Error {
  readonly deadlineAt: number;
  /** True when the window is genuinely over, false when it is only past the retry margin. */
  readonly closed: boolean;

  constructor(deadlineAt: number, closed: boolean) {
    super(HISTORY_SYNC_EXPIRED_ERROR);
    this.name = "HistorySyncWindowExpiredError";
    this.deadlineAt = deadlineAt;
    this.closed = closed;
  }
}

/**
 * The coexistence status a WABA should carry, given what has been issued, what
 * Meta confirmed, and where the clock is. Pure, so the saga and the storage
 * layer cannot disagree about what "done" means.
 *
 * The order of the checks is the policy:
 *  - both answered → `initiated`, or `unavailable` if Meta refused either,
 *    permanently, even long past the deadline: the deadline is about
 *    *initiating* the sync, and having done it in time cannot be undone by the
 *    clock moving on;
 *  - anything issued but unconfirmed → `unconfirmed`, terminal, because the
 *    once-only rule forbids trying again;
 *  - Meta says this is not a coexistence number → `not_coexistence`. This sits
 *    **before** the deadline check on purpose: a WABA that owes nothing must
 *    never age into `expired` and send an operator off to offboard a customer
 *    over a sync that was correctly never issued;
 *  - nothing issued and the window gone → `expired`;
 *  - otherwise still `pending`.
 */
export function coexistenceSyncStatus(input: {
  onboardingType: WabaOnboardingType;
  verifiedOnboardingType?: WabaOnboardingType | null;
  contactsStartedAt: number | null;
  contactsRequestId: string | null;
  historyStartedAt: number | null;
  historyRequestId: string | null;
  deadlineAt: number | null;
  now: number;
}): CoexistenceSyncStatus {
  if (input.onboardingType !== "coexistence") return "not_applicable";
  const contactsDone = input.contactsRequestId !== null;
  const historyDone = input.historyRequestId !== null;
  if (contactsDone && historyDone) {
    return syncUnavailableReason(input.contactsRequestId) ||
      syncUnavailableReason(input.historyRequestId)
      ? "unavailable"
      : "initiated";
  }
  const spentUnconfirmed =
    (input.contactsStartedAt !== null && !contactsDone) ||
    (input.historyStartedAt !== null && !historyDone);
  if (spentUnconfirmed) return "unconfirmed";
  if (input.verifiedOnboardingType === "standard") return "not_coexistence";
  if (historySyncWindowExpired(input.deadlineAt, input.now)) return "expired";
  return "pending";
}

/**
 * May the saga still issue a sync for this WABA?
 *
 * False for a non-coexistence onboarding (it owes nothing), for one Meta has
 * told us is not a coexistence number, for one already fully synchronised, and
 * — critically — for one that has already issued a request without
 * confirmation. That last case is what keeps the once-only rule: a spent sync is
 * never re-attempted, so no retry can ever turn into Meta's `2593107`.
 *
 * The verified-type check means the Graph read happens once per WABA and every
 * later attempt short-circuits here, rather than re-asking Meta a question that
 * has already been answered.
 */
export function coexistenceSyncOutstanding(state: {
  onboardingType: WabaOnboardingType;
  verifiedOnboardingType?: WabaOnboardingType | null;
  contactsStartedAt: number | null;
  contactsRequestId: string | null;
  historyStartedAt: number | null;
  historyRequestId: string | null;
}): boolean {
  if (state.onboardingType !== "coexistence") return false;
  if (state.verifiedOnboardingType === "standard") return false;
  const pendingContacts = state.contactsStartedAt === null;
  const pendingHistory = state.historyStartedAt === null;
  return pendingContacts || pendingHistory;
}

/**
 * True when a request was issued and never confirmed — the state that must fail
 * the WABA terminally rather than back off into another attempt.
 */
export function coexistenceSyncSpentUnconfirmed(state: {
  onboardingType: WabaOnboardingType;
  contactsStartedAt: number | null;
  contactsRequestId: string | null;
  historyStartedAt: number | null;
  historyRequestId: string | null;
}): boolean {
  if (state.onboardingType !== "coexistence") return false;
  return (
    (state.contactsStartedAt !== null && state.contactsRequestId === null) ||
    (state.historyStartedAt !== null && state.historyRequestId === null)
  );
}

/**
 * Why Meta refused a sync in a way that settles it: `already_synced` is
 * `2593107` (the number's one sync was spent before, possibly by another
 * provider), `history_sharing_off` is `2593109`, `not_permitted` is a
 * permission refusal (`#10`, `#200`-`#299`, `#135000`), recorded by the saga or
 * by an operator.
 */
export type SyncUnavailableReason = "already_synced" | "history_sharing_off" | "not_permitted";

const SYNC_UNAVAILABLE_REASONS: readonly SyncUnavailableReason[] = [
  "already_synced",
  "history_sharing_off",
  "not_permitted",
];

/**
 * A refusal is stored in the sync's request-id column under this prefix, so a
 * settled-by-refusal sync reads as answered — never as issued-and-unanswered —
 * with no extra column. Same precedent as the `accepted` placeholder. Meta's
 * own answer follows a `|`, and is as sticky as the request id it sits in.
 */
const SYNC_UNAVAILABLE_PREFIX = "unavailable:";
const META_ANSWER_MAX = 300;

export function syncUnavailableMarker(reason: SyncUnavailableReason, metaAnswer?: string): string {
  const answer = metaAnswer ? `|${metaAnswer.slice(0, META_ANSWER_MAX)}` : "";
  return `${SYNC_UNAVAILABLE_PREFIX}${reason}${answer}`;
}

function parseMarker(requestId: string | null): { reason: SyncUnavailableReason; answer: string | null } | null {
  if (!requestId?.startsWith(SYNC_UNAVAILABLE_PREFIX)) return null;
  const rest = requestId.slice(SYNC_UNAVAILABLE_PREFIX.length);
  const bar = rest.indexOf("|");
  const reason = (bar === -1 ? rest : rest.slice(0, bar)) as SyncUnavailableReason;
  if (!SYNC_UNAVAILABLE_REASONS.includes(reason)) return null;
  return { reason, answer: bar === -1 ? null : rest.slice(bar + 1) };
}

/** The refusal recorded in a request-id column, or null for a real acceptance. */
export function syncUnavailableReason(requestId: string | null): SyncUnavailableReason | null {
  return parseMarker(requestId)?.reason ?? null;
}

const SYNC_LABEL = { contacts: "contacts", history: "message-history" } as const;

const UNAVAILABLE_BECAUSE: Record<SyncUnavailableReason, string> = {
  already_synced: "Meta reports it was already performed for this number",
  history_sharing_off: "the business has history sharing turned off",
  not_permitted: "Meta refused it with a permission error",
};

/**
 * Operator-facing wording for the syncs Meta refused, or null when it refused
 * none. Names each unavailable sync, why, and Meta's own answer when it was
 * recorded; the console builds its own customer wording from the request ids.
 */
export function syncUnavailableError(requestIds: {
  contactsRequestId: string | null;
  historyRequestId: string | null;
}): string | null {
  const parts = (["contacts", "history"] as const).flatMap((kind) => {
    const refusal = parseMarker(requestIds[`${kind}RequestId`]);
    if (!refusal) return [];
    const answer = refusal.answer ? ` (${refusal.answer})` : "";
    return [`${SYNC_LABEL[kind]} sync unavailable: ${UNAVAILABLE_BECAUSE[refusal.reason]}${answer}`];
  });
  return parts.length === 0 ? null : `${parts.join("; ")}. The number is connected without that data`;
}

/**
 * Raised when a sync has been spent without confirmation. Terminal by
 * construction: there is no attempt left to make.
 */
export class SyncUnconfirmedError extends Error {
  constructor() {
    super(SYNC_UNCONFIRMED_ERROR);
    this.name = "SyncUnconfirmedError";
  }
}
