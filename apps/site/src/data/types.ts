/**
 * The shapes every language fills in. A language is a `LocaleContent`; the
 * parity test (apps/gateway/tests/site-i18n.test.ts) holds all of them to the
 * same keys, the same counts and the same prices.
 *
 * Strings marked "html" are trusted, hand-written fragments rendered with
 * set:html (links, <strong>, <code>); everything else is plain text.
 */

import type { LOCALES } from "./locales";

export type Locale = (typeof LOCALES)[number];

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqGroup {
  id: string;
  title: string;
  items: FaqItem[];
}

export interface Copy {
  /** One self-contained sentence: the definition an answer engine can quote. */
  definition: string;
  features: string[];
  /** What Eccos is not — the rivals in the same queries are unofficial clients. */
  isNot: string[];
  faq: FaqItem[];
  /** JSON-LD offer description. */
  offerDescription: string;
  /** JSON-LD unit of the price: "connected number". */
  unitText: string;
}

/** Chrome shared by every page: masthead, footer, social card. */
export interface Ui {
  /** Open Graph locale, `es_ES`. */
  ogLocale: string;
  /** Name of the language in its own language, for the switcher. */
  langName: string;
  skip: string;
  primaryNav: string;
  howItWorks: string;
  pricing: string;
  runIt: string;
  yourData: string;
  coexistence: string;
  /** Short nav label. */
  faq: string;
  /** Footer label. */
  faqLong: string;
  logIn: string;
  menu: string;
  /** Accessible name of the language switcher. */
  langLabel: string;
  theme: { label: string; auto: string; light: string; dark: string };
  ogDescription: string;
  ogImageAlt: string;
  disclaimer: string;
  product: string;
  privacy: string;
  terms: string;
  dataDeletion: string;
  legalNotice: string;
  migration: string;
  connect: string;
  /** The "frequently asked" band on the landing. */
  faqBand: { label: string; headingPlain: string; headingPx: string; moreBefore: string; moreLink: string };
}

export interface Table {
  /** Accessible name of the scrolling region. */
  label: string;
  head: string[];
  /** The first cell of each row is the row header. */
  rows: string[][];
}

export interface PricingPageCopy {
  title: string;
  description: string;
  h1: string;
  /** html */
  lede: string;
  tariff: { h2: string; table: Table; note: string };
  examples: { h2: string; table: Table };
  meta: { h2: string; html: string };
  compare: { h2: string; table: Table; html: string };
  selfHost: { h2: string; html: string };
  pay: { h2: string; html: string; cta: string };
}

export interface CoexistenceSection {
  h2: string;
  /** html */
  items?: string[];
  /** html */
  paras: string[];
  /** Label of a closing sign-up button. */
  cta?: string;
}

export interface CoexistencePageCopy {
  title: string;
  description: string;
  h1: string;
  /** html */
  lede: string;
  sections: CoexistenceSection[];
}

/** /coexistence-providers: other providers' facts come from their own pages, on MARKET.verified. */
export interface ProvidersPageCopy {
  title: string;
  description: string;
  h1: string;
  /** html */
  lede: string;
  table: Table;
  /** html */
  note: string;
  sections: CoexistenceSection[];
}

export interface FaqPageText {
  title: string;
  description: string;
  h1: string;
  /** Text before the e-mail address in the lede. */
  ledeBefore: string;
  topics: string;
}

export interface LocaleContent {
  ui: Ui;
  /** The landing's <title> and meta description. */
  landing: { title: string; description: string };
  pricingPage: PricingPageCopy;
  coexistencePage: CoexistencePageCopy;
  providersPage: ProvidersPageCopy;
  faqPageText: FaqPageText;
}

/** A language whose product copy lives in its own module (everything but es and en, which predate it). */
export interface FullLocaleContent extends LocaleContent {
  copy: Copy;
  faqPage: FaqGroup[];
}
