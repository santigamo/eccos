import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../src/i18n/locales";

/**
 * Every message catalog under src/messages/<area>/index.ts: each locale carries
 * English's keys, array lengths and function arities, with every string filled in.
 * A new area is checked as soon as its index.ts exists.
 */

const MESSAGES = join(import.meta.dir, "../src/messages");

/** Catalogs that speak fewer locales on purpose, and the ones they speak. */
const PARTIAL: Record<string, readonly string[]> = {
  // The public connection-link page is read by businesses, in English or Spanish (CLAUDE.md, Rules).
  connectLink: ["en", "es"],
};

/** The structure of a message module: keys, array lengths and function arities. */
function shape(value: unknown, path: string, strings: string[] = []): unknown {
  if (typeof value === "string") {
    if (value.trim() === "") throw new Error(`${path} is empty`);
    strings.push(value);
    return "string";
  }
  if (typeof value === "function") return `function/${value.length}`;
  if (Array.isArray(value)) return value.map((item, i) => shape(item, `${path}[${i}]`, strings));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape((value as Record<string, unknown>)[key], `${path}.${key}`, strings)]),
    );
  }
  return typeof value;
}

const catalogs: [string, Record<string, unknown>][] = [];
for (const area of readdirSync(MESSAGES)) {
  const exports = (await import(join(MESSAGES, area, "index.ts"))) as Record<string, unknown>;
  for (const [name, value] of Object.entries(exports)) {
    if (value && typeof value === "object" && "en" in value) catalogs.push([name, value as Record<string, unknown>]);
  }
}

describe("every catalog speaks every locale, with English's keys", () => {
  test("there are catalogs to check", () => {
    expect(catalogs.length).toBeGreaterThan(1);
  });

  test.each(catalogs)("%s", (name, catalog) => {
    expect(Object.keys(catalog).sort()).toEqual([...(PARTIAL[name] ?? LOCALES)].sort());
    const english: string[] = [];
    const reference = shape(catalog.en, `${name}.en`, english);
    for (const locale of Object.keys(catalog).filter((l) => l !== "en")) {
      const strings: string[] = [];
      expect(shape(catalog[locale], `${name}.${locale}`, strings)).toEqual(reference);
      // Brand names and Meta's own labels stay; most of the rest must not be English.
      const same = strings.filter((s, i) => s === english[i] && /\p{L}{4,}/u.test(s)).length;
      expect({ locale, untranslated: same / strings.length < 0.25 }).toEqual({ locale, untranslated: true });
    }
  });
});
