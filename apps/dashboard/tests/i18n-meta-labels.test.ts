import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Spanish names Meta's business portfolio the way Meta's own UI does: «portfolio comercial». */
const MESSAGES = join(import.meta.dir, "../src/messages");
const SITE = join(import.meta.dir, "../../site/src");

const wording = (file: string) => {
  const text = readFileSync(file, "utf8");
  return { file, porfolio: /porfolio/i.test(text), empresarial: /portfolios?\s+(?:empresarial|de\s+empresa)/i.test(text) };
};

const consoleCatalogs = readdirSync(MESSAGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(MESSAGES, entry.name, "es.ts"));

// Some site files mix languages; neither pattern is right in any of them (Portuguese writes «portfólio»).
const siteSources = readdirSync(SITE, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(?:ts|astro|html)$/.test(path))
  .map((path) => join(SITE, path));

test("the console's Spanish catalogs and the site say portfolio, never porfolio", () => {
  for (const file of [...consoleCatalogs, ...siteSources]) {
    expect(wording(file)).toEqual({ file, porfolio: false, empresarial: false });
  }
  expect(consoleCatalogs.length).toBeGreaterThan(1);
  expect(siteSources.some((file) => file.endsWith("faq.ts"))).toBe(true);
});
