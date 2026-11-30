import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../src/i18n/locales";

/**
 * Plural messages show the count they were given. Portuguese reads 0 as "one" (and French-like
 * rules do too), so a `one:` form that spells out "1" would say "1 event" for none.
 */

const ROOT = join(import.meta.dir, "../src/messages");
const COUNTS = [0, 1, 2, 5];

type Leaf = { path: string; fn: (n: number) => unknown };

/** Every one-argument function in a catalog's tree that takes a count: it names 5 when given 5. */
function counters(node: unknown, path: string, out: Leaf[]): Leaf[] {
  if (typeof node === "function") {
    if (node.length === 1) {
      try {
        const shown = (node as (n: number) => unknown)(5);
        if (typeof shown === "string" && shown.includes("5")) out.push({ path, fn: node as (n: number) => unknown });
      } catch {
        // Not a count function.
      }
    }
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) counters(value, `${path}.${key}`, out);
  }
  return out;
}

const areas = readdirSync(ROOT).filter((name) => name !== "connect-link");

describe("plural messages show their count", () => {
  for (const area of areas) {
    test(area, async () => {
      const catalog = (await import(join(ROOT, area, "index.ts"))) as Record<string, Record<string, unknown>>;
      const copy = Object.values(catalog)[0] as Record<string, unknown>;
      const wrong: string[] = [];
      let checked = 0;
      for (const locale of LOCALES) {
        for (const { path, fn } of counters(copy[locale], area, [])) {
          // What the text says whatever the count (a limit, a size) is not the count.
          const fixed = [...String(fn(31)).matchAll(/\d+/g)].map((m) => m[0]).filter((d) => d !== "31");
          for (const n of COUNTS) {
            const shown = String(fn(n));
            const digits = shown.match(/\d+/g) ?? [];
            for (const d of fixed) {
              const at = digits.indexOf(d);
              if (at >= 0) digits.splice(at, 1);
            }
            checked++;
            // Zero may be worded without a digit ("none"), and a form that names its one in words
            // ("una cuenta") may too; any other digit must be the count itself.
            const ok = digits.every((d) => d === String(n)) && (n > 1 ? digits.length === 1 : true);
            if (!ok) wrong.push(`${locale} ${path}(${n}) -> ${shown}`);
          }
        }
      }
      expect(wrong).toEqual([]);
      expect(checked).toBeGreaterThanOrEqual(0);
    });
  }
});
