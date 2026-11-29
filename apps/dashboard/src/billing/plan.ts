import type { BillingStatus } from "@eccos/gateway-contract";
import type { Locale } from "../i18n/locales";
import { type BillingCopy, en } from "../messages/billing/en";
import { formatEuros } from "./money";

/** Monthly price in euros for a count of connected numbers. An account pays for at least one. */
export function monthlyPriceEuros(numbers: number): number {
  const n = Math.max(1, Math.floor(numbers));
  if (n <= 5) return 5 + 3 * (n - 1);
  if (n <= 15) return 19;
  if (n <= 50) return 49;
  return 49 + (n - 50);
}

/** What one number costs inside the per-number tier (up to five); null once a flat tier prices them together. */
export function numberPriceEuros(index: number, numbers: number): number | null {
  if (numbers > 5) return null;
  return index === 0 ? 5 : 3;
}

/** "Adding a third number would add 3 €, so 11 € per month." */
export function nextNumberNote(numbers: number, locale: Locale = "en", m: BillingCopy["plan"] = en.plan): string {
  if (numbers === 0) return m.firstCosts(formatEuros(locale, monthlyPriceEuros(1)));
  const next = monthlyPriceEuros(numbers + 1);
  const added = next - monthlyPriceEuros(numbers);
  if (added === 0) return m.keeps(numbers, formatEuros(locale, next));
  return m.adds(numbers, formatEuros(locale, added), formatEuros(locale, next));
}

/** Where the price stops growing next; null past the last flat tier. */
export function tierNote(numbers: number, locale: Locale = "en", m: BillingCopy["plan"] = en.plan): string | null {
  const euros = (n: number) => formatEuros(locale, n);
  if (numbers <= 5) return m.tierFive(euros(19));
  if (numbers < 15) return m.tierFifteen(euros(19), euros(49));
  if (numbers < 50) return m.tierFifty(euros(49), euros(1));
  return null;
}

/** An ended subscription is forgotten; one that still exists is managed in its portal, never paid for twice. */
export function subscriptionEnded(status: string): boolean {
  return status === "canceled" || status === "expired";
}

/**
 * The account's status for a Creem subscription status; null for one Creem has not
 * documented, which leaves the stored status as it is. A failed payment is retried
 * (`past_due`, `unpaid`) and never blocks: Creem cancels once the retries run out.
 */
export function statusForSubscription(status: string): BillingStatus | null {
  switch (status) {
    case "active":
    case "paid":
    // No trial is offered any more; one started before still counts as paid.
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "scheduled_cancel":
      return "cancelled";
    case "paused":
      return "paused";
    case "canceled":
    case "expired":
      return "closed";
    default:
      return null;
  }
}
