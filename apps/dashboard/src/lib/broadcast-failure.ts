import type { BulkSendRefusal, CreateBroadcastFailureCode } from "@eccos/gateway-contract";
import { type BroadcastsCopy, en } from "../messages/broadcasts/en";
import { BULK_REFUSAL_LINE } from "./capabilities";

/** The console's own refusal: a workspace in its unpaid setup window starts no broadcast from here. */
export type ConsoleBroadcastFailureCode =
  | CreateBroadcastFailureCode
  | "setup_window";

export type BroadcastAction =
  | "edit"
  | "retry"
  | "template"
  | "broadcasts"
  | "reload"
  | "numbers";

export interface BroadcastFailureCopy {
  title: string;
  /** The gateway's own words, shown in mono beneath, when they help. */
  detail: string | null;
  actions: BroadcastAction[];
}

/**
 * Every refusal said in the operator's terms, and what they can do next (the API's answer never drives UI).
 * `refusals` is the active language's line for a number that may not send in bulk (messages/capabilities).
 */
export function broadcastFailureCopy(
  failure: {
    code: ConsoleBroadcastFailureCode;
    detail: string | null;
    invalid?: unknown[];
    templateStatus?: string;
  },
  context: { template: string; sender: string; maxRunning: number },
  m: BroadcastsCopy = en,
  refusals: Record<BulkSendRefusal, string> = BULK_REFUSAL_LINE,
): BroadcastFailureCopy {
  const f = m.failure;
  switch (failure.code) {
    case "invalid_recipients": {
      // The gateway names at most 100 rows.
      const refused = failure.invalid?.length ?? 0;
      return { title: f.invalidRecipients(refused, refused >= 100), detail: null, actions: ["edit"] };
    }
    case "invalid_request":
      return { title: f.invalidRequest, detail: failure.detail, actions: ["edit"] };
    case "subscription_required":
      return { title: f.subscriptionRequired, detail: null, actions: [] };
    case "account_suspended":
      return { title: f.accountSuspended, detail: null, actions: [] };
    case "waba_suspended":
      return { title: f.wabaSuspended, detail: null, actions: [] };
    case "bulk_paused":
      return { title: f.bulkPaused(failure.detail), detail: null, actions: [] };
    case "relay_only":
      return { title: f.relayOnly, detail: null, actions: [] };
    case "setup_window":
      return { title: f.setupWindow, detail: null, actions: [] };
    case "no_phone":
      return { title: f.noPhone(context.sender), detail: null, actions: ["edit"] };
    case "too_many_running":
      return { title: f.tooManyRunning(context.maxRunning), detail: null, actions: ["broadcasts", "retry"] };
    case "too_large":
      return { title: f.tooLarge, detail: null, actions: ["edit"] };
    case "template_not_approved":
      return {
        title: f.templateNotApproved(context.template, failure.templateStatus ?? null),
        detail: null,
        actions: ["template", "edit"],
      };
    case "template_not_found":
      return { title: f.templateNotFound(context.template), detail: null, actions: ["template", "edit"] };
    case "template_unsupported":
      return { title: f.templateUnsupported(context.template), detail: failure.detail, actions: ["edit"] };
    case "parameter_mismatch":
      return { title: f.parameterMismatch, detail: null, actions: ["reload"] };
    case "key_reused":
      return { title: f.keyReused, detail: null, actions: ["broadcasts", "edit"] };
    case "templates_unreachable":
      return { title: f.templatesUnreachable, detail: null, actions: ["retry"] };
    case "send_not_verified":
    case "send_blocked":
      return { title: `${refusals[failure.code]} ${f.nothingSent}`, detail: null, actions: ["numbers"] };
  }
}

/** After a send with no answer: kept on the page through any edit, because a changed list is a new key. */
export const EARLIER_ATTEMPT = en.failure.earlierAttempt;

/** No answer at all: the key is kept, so trying again cannot start a second broadcast. */
export function noAnswer(m: BroadcastsCopy = en): BroadcastFailureCopy {
  return { title: m.failure.noAnswer, detail: null, actions: ["retry"] };
}

export const NO_ANSWER: BroadcastFailureCopy = noAnswer();
