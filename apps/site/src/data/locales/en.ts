import { DATA_TERMS, MARKET, PRICING, SITE, first, extra, mid, high, beyond, monthlyPrice } from "../facts";
import type { LocaleContent } from "../types";

const eur = (n: number) => `€${n}`;
const verified = new Date(MARKET.verified).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const metaDoc =
  "https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users";
const usd = (n: number) => `$${n}`;
const price = PRICING.firstNumber;

export const en: LocaleContent = {
  ui: {
    ogLocale: "en_US",
    langName: "English",
    skip: "Skip to content",
    primaryNav: "Primary",
    howItWorks: "How it works",
    pricing: "Pricing",
    runIt: "Run it",
    yourData: "Your data",
    coexistence: "Coexistence",
    faq: "FAQ",
    faqLong: "FAQ",
    logIn: "Log in",
    menu: "Menu",
    langLabel: "Language",
    theme: { label: "Theme", auto: "auto", light: "light", dark: "dark" },
    ogDescription:
      "Numbers stay answerable from the phone while your automation sends through the API. Priced per connected number, messages unlimited. Self-host it, or let us run it.",
    ogImageAlt: "Eccos, an open-source WhatsApp gateway",
    disclaimer:
      "Eccos is an independent project and is not affiliated with, endorsed by, or sponsored by Meta Platforms. WhatsApp is a trademark of Meta.",
    product: "Product",
    privacy: "Privacy",
    terms: "Terms",
    dataDeletion: "Data deletion",
    legalNotice: "Legal notice",
    migration: "Migration",
    connect: "Connect",
    faqBand: {
      label: "Frequently asked",
      headingPlain: "What people ask ",
      headingPx: "before connecting",
      moreBefore: "More answers, on the API, Meta and GDPR, are in the ",
      moreLink: "full FAQ",
    },
  },
  landing: {
    title: "Eccos · open-source WhatsApp Business API gateway, priced per number",
    description:
      "An open-source WhatsApp gateway on the official WhatsApp Business API (Meta Cloud API). Flat price per connected number from €5 a month, no per-message fee or markup, coexistence with the WhatsApp Business app built in. Self-host it free, or let us run it.",
  },
  faqPageText: {
    title: "Eccos FAQ: pricing, Meta, the API and GDPR",
    description:
      "Answers to what people ask before signing up for Eccos: what the price includes, what Meta charges, when you start paying, coexistence with the WhatsApp Business app, the API, webhooks and GDPR.",
    h1: "Frequently asked questions",
    ledeBefore: "What people ask us before connecting a number, grouped by topic. If your question is not here, write to ",
    topics: "Topics",
  },
  pricingPage: {
    title: "Eccos pricing: WhatsApp Business API from €5 per number, no per-message fees",
    description: `Eccos Cloud costs €${first.monthly} a month for the first WhatsApp number, €${monthlyPrice(5)} for five and €${monthlyPrice(10)} for ten, with unlimited messages and no markup on Meta's fees. Self-hosting is free. Compared with Twilio, 360dialog and the Cloud API used directly.`,
    h1: "Eccos pricing: the WhatsApp Business API per number, with no per-message fees",
    lede: `Eccos Cloud costs <strong>${eur(first.monthly)} a month for the first WhatsApp number</strong>, ${eur(monthlyPrice(5))} for five and ${eur(monthlyPrice(10))} for ten. Messages are unlimited on every plan: Eccos charges no per-message fee and adds no markup to Meta's fees, and Meta bills each business directly for its own conversations. Self-hosting the same ${SITE.license}-licensed code is free.`,
    tariff: {
      h2: "The Eccos Cloud tariff",
      table: {
        label: "Eccos Cloud tariff",
        head: ["Connected numbers", "Per month, before VAT"],
        rows: [
          ["The first number", eur(first.monthly)],
          ["Numbers 2 to 5", `+${eur(extra.monthly)} per number`],
          ["6 to 15 numbers", `${eur(mid.monthly)} flat`],
          ["16 to 50 numbers", `${eur(high.monthly)} flat`],
          ["More than 50", `${eur(high.monthly)} + ${eur(beyond.plusPerNumber)} per number past 50`],
          ["Messages", "Unlimited, on every plan"],
        ],
      },
      note: "The only metric is the connected number. Inbound, outbound, templates, media and the replies your team types on the phone are not counted.",
    },
    examples: {
      h2: "What you pay for your numbers",
      table: {
        label: "Price examples",
        head: ["WhatsApp numbers", "Eccos Cloud per month"],
        rows: [1, 3, 5, 10, 30, 60].map((n) => [String(n), eur(monthlyPrice(n))]),
      },
    },
    meta: {
      h2: "What you pay Meta",
      html: "WhatsApp's fees are charged by Meta, not by Eccos. Each business connects its own WhatsApp Business Account with its own payment method, and Meta bills it for template messages by country and category (marketing, utility, authentication). Replies inside the 24-hour customer service window are free up to 1,000 per number each month; Meta charges for them after that. Eccos is a Tech Provider, and Meta does not let Tech Providers bill message usage: that is why there is no meter, no markup and no balance to top up here.",
    },
    compare: {
      h2: "Compared with other ways to use the WhatsApp Business API",
      table: {
        label: "Price comparison",
        head: ["Option", "Provider fee", "Ten numbers, 20,000 messages a month"],
        rows: [
          ["Eccos Cloud", `${eur(first.monthly)} for the first number, tiered after; no per-message fee`, eur(monthlyPrice(10))],
          ["Eccos self-hosted", "Free (MIT); you pay your own infrastructure", "€0 to Eccos"],
          ["Meta's Cloud API, direct", "No fee; you build and run the integration", "€0 in fees"],
          ["360dialog", `€${MARKET.dialog360.perNumberEur} per number a month, no message markup`, eur(MARKET.dialog360.perNumberEur * 10)],
          ["Twilio", `$${MARKET.twilio.perMessageUsd} per message, inbound or outbound, no fixed fee`, `$${MARKET.twilio.perMessageUsd * 20000}`],
        ],
      },
      html: `List prices read on each provider's own pricing page (<a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a>) on ${verified}; Meta's fees are extra in every case. Price is not everything: 360dialog and Twilio are companies with support teams and service-level agreements, and Eccos is an open-source project run by one person. What Eccos offers in exchange is per-number pricing, <a href="/en/coexistence">coexistence with the WhatsApp Business app</a>, storage in ${DATA_TERMS.jurisdiction} and a <a href="/migrate">documented exit to your own server</a>.`,
    },
    selfHost: {
      h2: "What self-hosting costs",
      html: `Nothing to Eccos: the code is the same and the licence is ${SITE.license}. On Cloudflare you pay the $5 a month Workers plan that Durable Objects require, and up to about half a million events a month that fee is the whole bill. The Bun binary, or Docker, on any server gives you a smaller gateway for one number: it sends, receives and forwards, with no console. Self-hosting, you bring your own Meta app; on Eccos Cloud you use ours, already approved. The code and the guides are on <a href="${SITE.repo}" rel="noreferrer">GitHub</a>.`,
    },
    pay: {
      h2: "When you pay, and cancelling",
      html: `Connect your number first, and pay only once it works. You sign up and connect your first number with no card. It works when its first message is delivered or your software receives its first message from Eccos, and from then you have ${PRICING.setupWindowHours} hours to finish setting up and subscribe; if you do not, the number is paused until you do. If it never works, you never pay. A number that has not started working ${PRICING.unstartedPauseDays} days after you connect it is paused, with a warning two days before. A second number needs the subscription. You can cancel at any time, effective at the end of the paid period. Payment and invoices are handled by Creem as merchant of record. The full conditions are in the <a href="/terms">terms</a>.`,
      cta: "Create your account",
    },
  },
  coexistencePage: {
    title: "WhatsApp coexistence: the Business app and the API on one number — Eccos",
    description: `What WhatsApp coexistence is, how to connect a number you already use in the WhatsApp Business app to the official API without taking it off the phone, what your backend receives and the limits Meta sets. With Eccos, from €${price} a month per number.`,
    h1: "WhatsApp coexistence: the Business app and the API on one number",
    lede: `WhatsApp coexistence is Meta's official way to connect a number that is already used in the WhatsApp Business app to the WhatsApp Business API (the Cloud API) <strong>without taking it off the phone</strong>. The team keeps answering by hand in the app, your software sends and receives through the API on that same number, and Eccos forwards both sides of the conversation to your backend. Eccos supports coexistence on every plan, from €${price} a month per number, and self-hosted on Cloudflare Workers too.`,
    sections: [
      {
        h2: "How to connect a number with coexistence on Eccos",
        items: [
          `Create your account at <a href="${SITE.signup}">app.eccos.chat</a> and open <strong>Numbers</strong>.`,
          `Connect the number with Meta's Embedded Signup and choose <strong>"In WhatsApp Business"</strong>. The other option, for new numbers, takes a number that is on WhatsApp today off the app.`,
          "Eccos asks Meta to synchronise contacts and chat history inside the 24 hours Meta allows for it, and stores them with the rest of your conversations.",
          "Under <strong>Webhooks</strong>, set your backend's URL. From then on it receives every event for the number, HMAC-signed and retried.",
        ],
        paras: [
          "The business does not need to create a Meta app or become a Tech Provider: it uses the Eccos app, which Meta has already reviewed and approved. Self-hosting Eccos, the Meta app and that approval are your own.",
        ],
      },
      {
        h2: "What your backend receives",
        items: [
          "<strong>Customer messages</strong>, as on any API number.",
          "<strong>What the team types on the phone</strong>: text arrives as an <code>echo</code> event and everything else (photos, voice notes, documents, tapped buttons, edits and deleted messages) as <code>message_echo</code>.",
          "<strong>Delivery and read statuses</strong>, including for messages sent from the app.",
        ],
        paras: [
          'So your system sees the whole conversation, not only what it sent: it can skip a reminder when the front desk has already replied by hand. The shape of every event is in the <a href="https://docs.eccos.chat/event-reference">event reference</a>.',
        ],
      },
      {
        h2: "Requirements and limits set by Meta",
        items: [
          "It has to be the <strong>WhatsApp Business</strong> app, version 2.24.17 or higher. Personal WhatsApp does not qualify.",
          "A number in coexistence has a fixed throughput of <strong>20 messages per second</strong> through the API.",
          "History is synchronised for one-to-one chats from the last <strong>180 days</strong>; media files only from the last 14 days. Group chats are not synchronised.",
          "In the app, disappearing messages, view-once messages and live location are turned off, and broadcast lists become read-only.",
          "The app has to be opened on the primary phone now and then: Meta disconnects the number after about 14 days of inactivity.",
          "Messages sent from the app stay free; messages sent through the API are paid to Meta at its Cloud API rates.",
        ],
        paras: [
          `These are Meta's conditions, the same with any provider, taken from its <a href="${metaDoc}" rel="noreferrer">coexistence documentation</a> on 16 November 2026.`,
        ],
      },
      {
        h2: "What it costs",
        paras: [
          `On Eccos Cloud, €${price} a month for the first number and less for each one after it, with unlimited messages: the replies your team types on the phone are neither counted nor charged. The full tariff is on the <a href="/en/pricing">pricing page</a>. How that compares with the other providers is in the <a href="/en/coexistence-providers">comparison</a>.`,
        ],
        cta: "Create your account",
      },
    ],
  },
  providersPage: {
    title: "WhatsApp coexistence providers compared: prices and limits",
    description: `Nine providers, and Meta directly, for using the WhatsApp API on a number you keep on your phone. List prices read on each provider's own page on ${verified}, what each is good for and what to check first.`,
    h1: "WhatsApp coexistence providers compared",
    lede: `To connect WhatsApp to your own CRM or app <strong>and keep answering from the WhatsApp Business app</strong>, you need a provider that supports <a href="/en/coexistence">coexistence</a>. For one to five numbers, kirim.dev is the cheapest one we found. Eccos costs ${eur(first.monthly)} for the first number, is open source and can be moved to your own server. We make Eccos, so check us too: the sources are linked under the table.`,
    table: {
      label: "WhatsApp coexistence providers compared",
      head: ["Provider", "One number, per month", "Five numbers, per month", "Provider's fee per message", "Worth knowing"],
      rows: [
        ["Eccos Cloud", eur(first.monthly), eur(monthlyPrice(5)), "None", "Open source, with a documented move to your own server. Run by one person"],
        ["kirim.dev", usd(MARKET.kirim.oneUsd), usd(MARKET.kirim.fiveUsd), "None", "The lowest price here for one to five numbers"],
        ["easyCoexistence", usd(MARKET.easyCoexistence.perNumberUsd), usd(MARKET.easyCoexistence.perNumberUsd * 5), "None", "Connects other channels too"],
        ["Dualhook", usd(MARKET.dualhook.oneUsd), usd(MARKET.dualhook.fiveUsd), "None", "Meta sends messages straight to your server. Stores none"],
        ["WAIA Connect", usd(MARKET.waia.oneUsd), usd(MARKET.waia.fiveUsd), "None", "14-day trial without a card"],
        ["Kapso", "$0, up to 2,000 messages", usd(MARKET.kapso.fiveUsd), "None within the plan's messages", "Team inbox and AI agents included"],
        ["360dialog", eur(MARKET.dialog360.perNumberEur), eur(MARKET.dialog360.perNumberEur * 5), "None", "24/7 support with a first-response commitment"],
        ["Telnyx", "No fixed fee", "No fixed fee", usd(MARKET.telnyx.perMessageUsd), "You pay per use"],
        ["Twilio", "No fixed fee", "No fixed fee", usd(MARKET.twilio.perMessageUsd), "Its sign-up guide asks you to delete the WhatsApp account first: it does not fit if you want to keep the app"],
        ["Meta directly", "No fixed fee", "No fixed fee", "None", "You have to be a Solution Partner or Tech Provider yourself"],
      ],
    },
    note: `Prices before tax, in the currency each provider publishes, read on ${verified}: <a href="${MARKET.kirim.source}" rel="noreferrer">kirim.dev</a>, <a href="${MARKET.easyCoexistence.source}" rel="noreferrer">easyCoexistence</a>, <a href="${MARKET.dualhook.source}" rel="noreferrer">Dualhook</a>, <a href="${MARKET.waia.source}" rel="noreferrer">WAIA Connect</a>, <a href="${MARKET.kapso.source}" rel="noreferrer">Kapso</a>, <a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.telnyx.source}" rel="noreferrer">Telnyx</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a> and its <a href="${MARKET.twilioSignUp}" rel="noreferrer">sign-up guide</a>. Meta's own message fees are extra with all of them.`,
    sections: [
      {
        h2: "Which one fits you",
        items: [
          "<strong>The lowest price for a few numbers</strong>: kirim.dev.",
          `<strong>Open source, data stored in the EU and a way out to your own server</strong>: Eccos. From six to fifteen numbers it costs ${eur(mid.monthly)} in total.`,
          "<strong>No copy of your messages at the provider</strong>: Dualhook, or Eccos with <a href=\"https://docs.eccos.chat/relay-only\">relay-only</a> turned on.",
          "<strong>A company with a support team behind it</strong>: 360dialog.",
          "<strong>An inbox and AI agents ready to use</strong>: Kapso.",
        ],
        paras: [],
      },
      {
        h2: "What to ask any provider before you connect",
        items: [
          "Do the messages your team types on the phone reach your webhook? Without them your CRM only sees half the conversation.",
          "Does it import the chat history? Meta allows it only in the first 24 hours after connecting.",
          "What does it keep, where and for how long?",
          "How do you leave, and what do you lose when you do?",
          "Who answers when something breaks, and how fast?",
        ],
        paras: [
          "The limits Meta sets are the same with all of them. They are on the <a href=\"/en/coexistence\">coexistence page</a>.",
        ],
      },
      {
        h2: "Try it with your own number",
        paras: [
          "You connect your first number to Eccos without a card and pay only once it works. If your CRM is on Supabase, there is a <a href=\"https://docs.eccos.chat/supabase\">step-by-step guide</a> with the code.",
        ],
        cta: "Create your account",
      },
    ],
  },
};
