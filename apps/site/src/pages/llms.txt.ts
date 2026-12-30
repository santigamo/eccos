import type { APIRoute } from "astro";
import { COPY, DATA_TERMS, PAGES, PRICING, SITE } from "../data/product";

/**
 * /llms.txt — the plain-text brief for answer engines and for the agent someone
 * points at this page mid-conversation.
 *
 * It is generated, not written, so it cannot drift from the landing: every fact
 * comes from src/data/product.ts, which is also what the FAQ band and the
 * JSON-LD read. English, because that is the language of the queries this
 * project is found by and of the repository it links to; the Spanish, Italian
 * and Portuguese pages are listed in "Main pages".
 */

const en = COPY.en;

function tariff(): string {
  return PRICING.tiers
    .map((tier) => {
      if ("per" in tier) return `- Numbers ${tier.numbers}: +${tier.monthly} € per number, per month`;
      if ("plusPerNumber" in tier)
        return `- Numbers ${tier.numbers}: ${tier.monthly} €/month plus ${tier.plusPerNumber} € per number above 50`;
      if ("flat" in tier) return `- Numbers ${tier.numbers}: ${tier.monthly} €/month flat`;
      return `- Number ${tier.numbers}: ${tier.monthly} €/month`;
    })
    .join("\n");
}

const body = `# Eccos

> ${en.definition}

## What it is

${en.features.map((f) => `- ${f}`).join("\n")}
- Source: ${SITE.repo} (${SITE.license} licence)
- Provider: ${SITE.provider}, ${SITE.location} — ${SITE.providerEmail}
- Support: ${SITE.email}

## What Eccos is not

${en.isNot.map((n) => `- ${n}`).join("\n")}

## Pricing (Eccos Cloud)

One metric: the connected number. Messages are unlimited on every plan and are
never metered or marked up by Eccos — Meta charges each business directly for
its own conversations, with that business's own payment method.

${tariff()}
- Messages: unlimited, on every plan

Prices exclude VAT. Connect your number first, pay only once it works. Signing up
and connecting the first number need no card. You subscribe once that number works,
meaning its first message is delivered or your software receives its first message,
and from then you have ${PRICING.setupWindowHours} hours to finish setting up. If it never
works, you never pay. A number that has not started working ${PRICING.unstartedPauseDays} days after it was
connected is paused, with a warning two days before. A second number needs the
subscription. Cancel at any time, effective at the end of the period. Payment and invoices are handled by Creem, the merchant of
record. Self-hosting is free under the ${SITE.license} licence.

## Data handling (Eccos Cloud)

- Conversation history, with its media files, is kept forever by default, or for a window you set between ${DATA_TERMS.conversationRetentionMinDays} and ${DATA_TERMS.conversationRetentionMaxDays} days
- The forwarding buffer keeps message content ${DATA_TERMS.contentRetentionDays} days by default, configured by the operator between ${DATA_TERMS.contentRetentionMinDays} and ${DATA_TERMS.contentRetentionMaxDays} days
- Relay-only, turned on by an owner in Settings: no conversations, contacts or files are kept, and each message's content is deleted once your server confirms it, or after 72 hours. Ids, statuses, times and error codes stay 30 to 90 days. Broadcasts, scheduled sends and the console's conversations do not work: https://docs.eccos.chat/relay-only
- Storage is pinned to ${DATA_TERMS.jurisdiction}
- Never cross-referenced between businesses, never sold or shared with data brokers, never used for advertising or to train models
- Per-number erasure is available through the API
- Self-hosted, none of this data reaches us

## Main pages

${PAGES.map((p) => `- [${p.title}](${p.url}) — ${p.answers}`).join("\n")}

## FAQ

${en.faq.map((item) => `### ${item.q}\n\n${item.a}`).join("\n\n")}
`;

export const GET: APIRoute = () =>
  new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
