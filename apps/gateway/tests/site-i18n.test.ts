import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { CONTENT, LOCALES } from "../../site/src/data/locales";
import { FAQ_PAGE } from "../../site/src/data/faq";
import { COPY, MARKET, first, extra, mid, high, beyond, monthlyPrice } from "../../site/src/data/product";

// The marketing site ships in four languages. Spanish and English predate the
// others, so every other language is held to them: the same sections, keys,
// counts, links and prices, so a page cannot quietly lose a section or a price
// in translation. The built pages' hreflang sets are checked by
// scripts/check-site-links.sh.

const others = LOCALES.filter((l) => l !== "en");
const landings: Record<string, string> = {
  es: "landing.es.html",
  en: "landing.html",
  it: "landing.it.html",
  pt: "landing.pt.html",
};
const landing = (locale: string) =>
  readFileSync(new URL(`../../site/src/page-content/${landings[locale]}`, import.meta.url), "utf8");

/** The shape of a value: object keys recursively, array lengths, and that strings are filled in. */
function shape(value: unknown, path = ""): string[] {
  if (typeof value === "string") return [value.trim() ? `${path}:string` : `${path}:EMPTY`];
  if (Array.isArray(value)) return [`${path}[${value.length}]`, ...value.flatMap((v, i) => shape(v, `${path}[${i}]`))];
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => shape(v, `${path}.${k}`));
  return [`${path}:${typeof value}`];
}

/** Whether a text writes `n` as a euro amount, in any of the languages' conventions: "5 €", "€5", "€ 5". */
const hasEuro = (text: string, n: number) =>
  new RegExp(`(?:€[ \u00a0]?${n}(?![\d.,]?\d)|(?<![\d.,])${n}[ \u00a0]?€)`).test(text);
const chrome = (l: "en") => {
  const { ui, landing, faqPageText, pricingPage, coexistencePage, providersPage } = CONTENT[l];
  return { ui, landing, faqPageText, pricingPage, coexistencePage, providersPage };
};
/** The same page whatever its language: /en/faq is /faq, and the Spanish legal texts live at /terms/es and /privacy/es. */
const unprefixed = (href: string) => href.replace(/^\/(?:en|it|pt)(?=\/|$)/, "").replace(/^(\/(?:terms|privacy))\/es$/, "$1");
const strip = (html: string) => html.replace(/<[^>]*>/g, " ");

describe("site languages", () => {
  it("lists the four languages, Spanish first", () => {
    expect(LOCALES).toEqual(["es", "en", "it", "pt"]);
  });

  for (const locale of others) {
    describe(locale, () => {
      it("has the same chrome, page and landing keys as English", () => {
        expect(shape(chrome(locale as "en"))).toEqual(shape(chrome("en")));
      });

      it("has the same product copy shape as English", () => {
        expect(shape(COPY[locale])).toEqual(shape(COPY.en));
      });

      it("has the same FAQ groups and question counts as English", () => {
        const groups = (l: string) => FAQ_PAGE[l as "en"].map((g) => [g.id, g.items.length]);
        expect(groups(locale)).toEqual(groups("en"));
        for (const group of FAQ_PAGE[locale]) {
          for (const item of group.items) expect(item.q.trim() && item.a.trim()).toBeTruthy();
        }
      });

      it("reuses the landing's questions on the FAQ page by reference", () => {
        const onLanding = (l: "en") => FAQ_PAGE[l].map((g) => g.items.map((i) => COPY[l].faq.indexOf(i)));
        expect(onLanding(locale as "en")).toEqual(onLanding("en"));
      });

      it("states the tariff's prices on the pricing page and in the FAQ", () => {
        const page = CONTENT[locale].pricingPage;
        const tariff = page.tariff.table.rows.map((r) => r.join(" | ")).join("\n");
        for (const n of [first.monthly, extra.monthly, mid.monthly, high.monthly, beyond.plusPerNumber]) {
          expect(hasEuro(tariff, n)).toBe(true);
          expect(hasEuro(COPY[locale].faq[2].a, n)).toBe(true);
        }
        const examples = page.examples.table.rows.map((r) => r[1]).join("\n");
        for (const n of [1, 3, 5, 10, 30, 60]) expect(hasEuro(examples, monthlyPrice(n))).toBe(true);
        expect(page.examples.table.rows.map((r) => r[0])).toEqual(["1", "3", "5", "10", "30", "60"]);
        expect(hasEuro(page.compare.table.rows.flat().join(" | "), MARKET.dialog360.perNumberEur * 10)).toBe(true);
      });

      it("states the same figures as English in every row of the provider comparison", () => {
        const figures = (l: "en") =>
          CONTENT[l].providersPage.table.rows.map((row) => row.map((cell) => (cell.match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]/g, ""))));
        expect(figures(locale as "en")).toEqual(figures("en"));
      });

      it("links the same destinations as English from every page", () => {
        const hrefs = (html: string) =>
          [...html.matchAll(/href="([^"]+)"/g)].map((m) => unprefixed(m[1])).sort();
        const pages = (l: "en") => [
          CONTENT[l].pricingPage.lede,
          CONTENT[l].pricingPage.meta.html,
          CONTENT[l].pricingPage.compare.html,
          CONTENT[l].pricingPage.selfHost.html,
          CONTENT[l].pricingPage.pay.html,
          ...CONTENT[l].coexistencePage.sections.flatMap((s) => [...(s.items ?? []), ...s.paras]),
          CONTENT[l].providersPage.lede,
          CONTENT[l].providersPage.note,
          ...CONTENT[l].providersPage.sections.flatMap((s) => [...(s.items ?? []), ...s.paras]),
        ];
        expect(hrefs(pages(locale as "en").join("\n"))).toEqual(hrefs(pages("en").join("\n")));
      });
    });
  }

  // Two claims the FAQ made that the product contradicts: relay-only turns storage
  // off, and the data processing agreement is the annex accepted with the terms.
  // "On request" is only wrong about the agreement: the send limit is raised that way.
  describe("storage and data processing agreement answers", () => {
    const claims = {
      en: {
        cannotTurnOff: /(?:cannot|can't|can not) be (?:switched|turned) off/i,
        onRequest: /on request/i,
        terms: /https:\/\/eccos\.chat\/terms(?!\/)/,
      },
      es: {
        cannotTurnOff: /no se puede desactivar/i,
        onRequest: /si lo pides|(?:bajo|a) petición/i,
        terms: /https:\/\/eccos\.chat\/terms\/es\b/,
      },
      it: {
        cannotTurnOff: /non si può disattivare/i,
        onRequest: /su richiesta/i,
        terms: /https:\/\/eccos\.chat\/terms(?!\/)/,
      },
      pt: {
        cannotTurnOff: /não pode ser (?:desligado|desativado)/i,
        onRequest: /sob (?:pedido|solicitação)/i,
        terms: /https:\/\/eccos\.chat\/terms(?!\/)/,
      },
    };

    for (const locale of LOCALES) {
      const items = () => FAQ_PAGE[locale].flatMap((g) => g.items);

      it(`${locale} says storage can be turned off, and links how`, () => {
        for (const { a } of items()) expect(a).not.toMatch(claims[locale].cannotTurnOff);
        expect(items().filter((i) => i.a.includes("https://docs.eccos.chat/relay-only"))).toHaveLength(1);
      });

      it(`${locale} says the agreement comes with the terms, not on request`, () => {
        const agreement = items().filter((i) => /\b28\b/.test(i.q));
        expect(agreement).toHaveLength(1);
        expect(agreement[0].a).not.toMatch(claims[locale].onRequest);
        expect(agreement[0].a).toMatch(claims[locale].terms);
      });
    }
  });

  // English only. Both deployments are live during the move: without these steps
  // a customer answers twice, sends twice, receives nothing or loses files.
  describe("Cloud to self-host guide", () => {
    const html = readFileSync(new URL("../../site/src/page-content/migrate.html", import.meta.url), "utf8");
    const step = (n: number) => html.match(new RegExp(`<h2>Step ${n}:[\\s\\S]*?</section>`))?.[0] ?? "";

    it("says Cloud still forwards, how to drop duplicates and how to tell the new deployment's events", () => {
      expect(step(3)).toMatch(/Without coexistence, Cloud keeps forwarding until you remove the number/);
      expect(step(3)).toMatch(/With coexistence, Cloud stops receiving and sending as soon as you disconnect/);
      expect(step(3)).toContain("<code>messageId</code>");
      expect(step(3)).toContain("<code>transportMessageId</code>");
      expect(step(4)).toMatch(/verify with the new secret/);
    });

    it("sets the forwarding target on Workers", () => {
      expect(step(3)).toContain("<strong>Forwarding URL</strong>");
      expect(step(3)).toContain("<strong>Signing secret</strong>");
    });

    it("warns that Bun ignores Idempotency-Key", () => {
      expect(step(3)).toMatch(/Bun ignores <code>Idempotency-Key<\/code>/);
    });

    it("downloads the new media files before removing the numbers", () => {
      const download = step(5).indexOf("download the media files");
      expect(download).toBeGreaterThan(-1);
      expect(download).toBeLessThan(step(5).indexOf("Remove your numbers"));
    });
  });

  describe("landing fragments", () => {
    const tags = (html: string) => {
      const counts: Record<string, number> = {};
      for (const m of html.matchAll(/<([a-z][a-z0-9]*)/g)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
      return counts;
    };
    const attrs = (html: string, name: string) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => m[1]);

    for (const locale of others) {
      it(`${locale} keeps the English landing's structure, ids and links`, () => {
        const html = landing(locale);
        const en = landing("en");
        expect(html).toContain("<!-- faq -->");
        expect(tags(html)).toEqual(tags(en));
        expect(attrs(html, "id")).toEqual(attrs(en, "id"));
        expect(attrs(html, "class")).toEqual(attrs(en, "class"));
        expect(attrs(html, "href").map(unprefixed)).toEqual(attrs(en, "href").map(unprefixed));
      });

      it(`${locale} states the same euro prices as the English landing`, () => {
        const euros = (html: string) =>
          [...strip(html).matchAll(/(\d[\d.,]*)\s?€|€\s?(\d[\d.,]*)/g)].map((m) => (m[1] ?? m[2]).replace(/[.,]$/, "")).sort();
        expect(euros(landing(locale))).toEqual(euros(landing("en")));
      });
    }

    it("points each language's landing at its own pages", () => {
      for (const locale of ["en", "it", "pt"]) {
        const hrefs = attrs(landing(locale), "href");
        expect(hrefs).toContain(`/${locale}/pricing`);
        expect(hrefs).toContain(`/${locale}/coexistence`);
      }
    });
  });
});
