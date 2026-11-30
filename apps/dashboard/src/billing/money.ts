import { formatNumber } from "../i18n/format";
import type { Locale } from "../i18n/locales";

/** A plan price in euros: no decimals for a whole amount (`5 €`), two otherwise. */
export function formatEuros(locale: Locale, euros: number): string {
  return formatNumber(locale, euros, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(euros) ? 0 : 2,
  });
}

/** What Creem charged, in its own currency and the cents it reports. */
export function formatPayment(locale: Locale, amountCents: number, currency: string): string {
  try {
    return formatNumber(locale, amountCents / 100, { style: "currency", currency });
  } catch {
    return `${(amountCents / 100).toFixed(2)} ${currency}`;
  }
}
