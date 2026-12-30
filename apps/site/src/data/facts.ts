/**
 * The product facts the site states more than once, stated once.
 *
 * The FAQ band, the JSON-LD and /llms.txt all read from here. The reason is a
 * failure mode measured on transcribo.es: a hand-written llms.txt kept saying
 * "if we ever charge" months after payments went live, so the file an answer
 * engine quotes contradicted the page a human reads. Anything quotable lives
 * here, once, and every surface derives from it.
 *
 * Prices and data guarantees below are the ones published on the landing
 * (apps/site/src/page-content/landing*.html). Change them together.
 */

export const SITE = {
  url: "https://eccos.chat",
  repo: "https://github.com/santigamo/eccos",
  signup: "https://app.eccos.chat/signup",
  email: "support@eccos.chat",
  provider: "Santiago García Monsalve",
  /** The operator's own address, as in the legal pages. */
  providerEmail: "santi@eccos.chat",
  location: "Manresa (Barcelona), Spain",
  license: "MIT",
  licenseUrl: "https://github.com/santigamo/eccos/blob/main/LICENSE",
} as const;

/** Eccos Cloud tariff, exclusive of VAT. One metric: the connected number. Messages are never billed. */
export const PRICING = {
  currency: "EUR",
  firstNumber: 5,
  /** Hours to finish setting up after the first number starts working, before the subscription is needed. */
  setupWindowHours: 72,
  /** Days after connecting at which a number that never started working is paused, two days after its warning. */
  unstartedPauseDays: 14,
  tiers: [
    { numbers: "1", monthly: 5 },
    { numbers: "2–5", monthly: 3, per: "number" },
    { numbers: "6–15", monthly: 19, flat: true },
    { numbers: "16–50", monthly: 49, flat: true },
    { numbers: "51+", monthly: 49, plusPerNumber: 1 },
  ],
} as const;

export const [first, extra, mid, high, beyond] = PRICING.tiers;

/** Eccos Cloud monthly price in euros for `n` connected numbers, before VAT. */
export function monthlyPrice(n: number): number {
  if (n <= 1) return first.monthly;
  if (n <= 5) return first.monthly + extra.monthly * (n - 1);
  if (n <= 15) return mid.monthly;
  if (n <= 50) return high.monthly;
  return high.monthly + beyond.plusPerNumber * (n - 50);
}

/** Third-party list prices, read on each provider's own pricing page on `verified`. Re-check before changing the date. */
export const MARKET = {
  verified: "2026-12-27",
  twilio: { perMessageUsd: 0.005, source: "https://www.twilio.com/en-us/whatsapp/pricing" },
  twilioSignUp: "https://www.twilio.com/docs/whatsapp/self-sign-up",
  dialog360: { perNumberEur: 49, source: "https://360dialog.com/pricing" },
  kirim: { oneUsd: 3, fiveUsd: 8, source: "https://kirim.dev/" },
  easyCoexistence: { perNumberUsd: 9, source: "https://easycoexistence.com/" },
  dualhook: { oneUsd: 12, fiveUsd: 25, source: "https://dualhook.com/pricing" },
  waia: { oneUsd: 12, fiveUsd: 25, source: "https://waiaconnect.com/en" },
  // Five numbers: the Pro plan ($25, three numbers) plus two extra ones at $10.
  kapso: { freeMessages: 2000, fiveUsd: 25 + 2 * 10, source: "https://kapso.com/pricing" },
  telnyx: { perMessageUsd: 0.004, source: "https://telnyx.com/pricing/whatsapp" },
} as const;

/** Retention and jurisdiction, as published in the landing's data table. */
export const DATA_TERMS = {
  contentRetentionDays: 30,
  contentRetentionMinDays: 7,
  contentRetentionMaxDays: 90,
  conversationRetentionMinDays: 30,
  conversationRetentionMaxDays: 3650,
  jurisdiction: "Cloudflare's European jurisdiction",
} as const;

