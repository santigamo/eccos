/**
 * The contract's closed lists, each written once with its type derived from it. The console's
 * tabs and filters show the statuses in this order.
 */

export const BROADCAST_RECIPIENT_STATUSES = ["queued", "sending", "sent", "failed", "unknown", "cancelled"] as const;

export type BroadcastRecipientStatus = (typeof BROADCAST_RECIPIENT_STATUSES)[number];

export const SCHEDULED_STATUSES = ["pending", "sending", "sent", "failed", "unknown", "cancelled"] as const;

export type ScheduledStatus = (typeof SCHEDULED_STATUSES)[number];

/**
 * Meta's account and billing refusals: the number itself may not send. Recipient, window,
 * template and rate errors (`131047`, `131026`, `131049`, `132000`, `130429`) are not here.
 */
export const SEND_BLOCK_CODE_LIST = ["10", "2593184", "131042", "131031", "368"] as const;

export type SendBlockCode = (typeof SEND_BLOCK_CODE_LIST)[number];

/**
 * Why Embedded Signup did not connect a number, as carried back to the console
 * in the return URL. Only this closed vocabulary travels in the query string —
 * a raw Graph error message never lands in browser history. The console owns
 * the operator-facing wording for each code.
 */
export const CONNECT_FAILURE_CODES = [
  /** The OAuth state expired or did not match; nothing was exchanged. */
  "state",
  /** Meta ended the flow without a code (operator cancelled, or app denied). */
  "denied",
  /** Every candidate WABA already belongs to a different Eccos account. */
  "owned",
  /** The Meta login exposed no WhatsApp Business Account at all. */
  "no_waba",
  /** The account may not add numbers; nothing new was registered. */
  "subscription_required",
  /** Anything else, including Graph failures during the exchange. */
  "failed",
] as const;

export type ConnectFailureCode = (typeof CONNECT_FAILURE_CODES)[number];
