import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { lastModified as gitLastModified } from "../../scripts/last-modified.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const lastModified = (...paths) => gitLastModified(here, ...paths);

// Every page renders through the layout, and the landings also render the FAQ
// out of the product data — so a change to those changes the document a crawler
// fetches, not just the source tree.
const SHELL = ["src/layouts/SiteLayout.astro"];
const LEGAL_SHELL = [...SHELL, "src/components/LegalDocument.astro"];
const LANDING_SHELL = [
  ...SHELL,
  "src/components/Faq.astro",
  "src/components/LandingSchema.astro",
  "src/data/product.ts",
  "src/data/facts.ts",
  "src/data/types.ts",
];

const LOCALES = ["es", "en", "it", "pt"];
const DEFAULT_LOCALE = "es";
const LANDING_CONTENT = { es: "landing.es.html", en: "landing.html", it: "landing.it.html", pt: "landing.pt.html" };

// The marketing pages exist once per language. Their copy is the locale module
// (and, for the landing, its own HTML fragment); the page shell is shared.
const LASTMOD = {};
for (const locale of LOCALES) {
  const prefix = locale === DEFAULT_LOCALE ? "" : `/${locale}`;
  const content = `src/data/locales/${locale}.ts`;
  LASTMOD[prefix || "/"] = lastModified(
    `src/page-content/${LANDING_CONTENT[locale]}`,
    content,
    "src/components/LandingPage.astro",
    ...LANDING_SHELL,
  );
  LASTMOD[`${prefix}/pricing`] = lastModified(content, "src/components/PricingPage.astro", "src/data/facts.ts", ...SHELL);
  LASTMOD[`${prefix}/coexistence`] = lastModified(content, "src/components/CoexistencePage.astro", "src/data/facts.ts", ...SHELL);
  LASTMOD[`${prefix}/coexistence-providers`] = lastModified(content, "src/components/ProvidersPage.astro", "src/data/facts.ts", ...SHELL);
  LASTMOD[`${prefix}/faq`] = lastModified(content, "src/components/FaqPage.astro", "src/data/faq.ts", "src/data/product.ts", ...SHELL);
}
Object.assign(LASTMOD, {
  "/migrate": lastModified("src/page-content/migrate.html", "src/pages/migrate.astro", ...SHELL),
  "/privacy": lastModified("src/legal/privacy.en.md", "src/pages/privacy.astro", ...LEGAL_SHELL),
  "/privacy/es": lastModified("src/legal/privacy.es.md", "src/pages/privacy/es.astro", ...LEGAL_SHELL),
  "/terms": lastModified("src/legal/terms-1.1.en.md", "src/pages/terms.astro", ...LEGAL_SHELL),
  "/terms/es": lastModified("src/legal/terms-1.1.es.md", "src/pages/terms/es.astro", ...LEGAL_SHELL),
  "/legal": lastModified("src/page-content/legal.html", "src/pages/legal.astro", ...SHELL),
  "/data-deletion": lastModified(
    "src/page-content/data-deletion.html",
    "src/pages/data-deletion.astro",
    ...SHELL,
  ),
});

export default defineConfig({
  site: "https://eccos.chat",
  output: "static",
  i18n: {
    locales: LOCALES,
    defaultLocale: DEFAULT_LOCALE,
    routing: {
      prefixDefaultLocale: false,
    },
  },
  // The sitemap is the other half of robots.txt: without it a crawler has to
  // guess that /en, /it and /pt exist at all. `i18n` makes each page declare its
  // alternate-language twins, which is what stops the four
  // landings from reading as duplicates, and `lastmod` is the recrawl signal —
  // the only way a crawler learns that a page it already has was rewritten.
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: DEFAULT_LOCALE,
        // The same codes as the pages' own hreflang.
        locales: Object.fromEntries(LOCALES.map((l) => [l, l])),
      },
      // /llms.txt is a brief for answer engines, and /terms/<version> is a fixed address: the current text again, or an old one.
      filter: (page) => !page.endsWith("/llms.txt") && !/\/terms\/\d/.test(page),
      serialize(item) {
        const path = new URL(item.url).pathname.replace(/\/$/, "") || "/";
        const lastmod = LASTMOD[path];
        if (lastmod) item.lastmod = lastmod.toISOString();
        return item;
      },
    }),
  ],
  trailingSlash: "never",
  compressHTML: false,
  build: {
    format: "directory",
  },
});
