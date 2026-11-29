import { type BillingNoticeCopy, en } from "../messages/billing-notice/en";
import { monthlyPriceEuros } from "./plan";

/**
 * Why a closed workspace cannot add a number, with the price a checkout started
 * now would charge. Without billing on this console there is no subscription to name.
 */
export function closedNotice(billing: boolean, numbers: number, canManage = true, m: BillingNoticeCopy = en): string {
  if (!billing) return m.closed;
  // No price for a member who cannot start the subscription: it is not theirs to weigh.
  if (!canManage) return m.closedMember;
  const billed = Math.max(1, numbers);
  return m.closedPrice(monthlyPriceEuros(billed), billed);
}

/**
 * A workspace whose billing status blocks sends: sending and forwarding are paused,
 * receiving goes on. `messages` is how many are stored, unknown when the read failed.
 */
export function sendingPausedNotice(billing: boolean, canManage = true, messages?: number | null, m: BillingNoticeCopy = en): string {
  const paused = `${m.paused} ${messages == null ? m.storedUnknown : m.stored(messages)}`;
  if (!billing) return paused;
  return `${paused} ${canManage ? m.subscribeToResume : m.askToSubscribe}`;
}
