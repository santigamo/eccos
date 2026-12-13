import { describe, expect, test } from "bun:test";
import { LOCALES, match, PLAYBOOKS } from "@eccos/copilot-playbooks";
import { BY_CODE, FIXES } from "../src/lib/connect-trouble";
import { capabilities } from "../src/messages/capabilities";
import { connectFlow } from "../src/messages/connect-flow";
import type { FixCard } from "../src/messages/connect-flow/en";

const entry = (id: string) => PLAYBOOKS.find((e) => e.id === id);
const paths = (id: string, key: "path" | "iphone") => (entry(id)?.steps ?? []).map((step) => step[key]);

describe("the copilot's playbook follows the console", () => {
  test("every fix card has a connect entry with its id", () => {
    for (const fix of FIXES) expect([fix, entry(fix)?.phase]).toEqual([fix, "connect"]);
  });

  test("every Meta code the console maps to a card triggers that card's entry", () => {
    for (const [code, fix] of Object.entries(BY_CODE)) {
      expect([code, match(code, "connect").map((e) => e.id)]).toEqual([code, [fix]]);
    }
  });

  test("a card's path and iPhone path are a step of its entry, in every locale", () => {
    const card = (locale: (typeof LOCALES)[number], fix: (typeof FIXES)[number]): FixCard => connectFlow[locale].cards[fix];
    for (const fix of FIXES) {
      for (const key of ["path", "iphone"] as const) {
        if (!card("en", fix)[key]) continue;
        const fromCards = Object.fromEntries(LOCALES.map((locale) => [locale, card(locale, fix)[key]]));
        const found = paths(fix, key).some((path) => Bun.deepEquals(path, fromCards));
        expect([fix, key, found]).toEqual([fix, key, true]);
      }
    }
  });

  test("a billing or restriction step starts with the labels of the console's fix steps, in every locale", () => {
    const sources = [
      ["credit-line", "credit_line", 2],
      ["previous-partner-billing", "credit_line", 2],
      ["payment-method", "payment", 2],
      ["restricted", "restricted", 1],
    ] as const;
    for (const [id, kind, count] of sources) {
      for (const locale of LOCALES) {
        for (const line of capabilities[locale].fix[kind].steps.slice(0, count)) {
          const labels = line.split(" → ");
          const covered = paths(id, "path").some(
            (path) => path?.[locale].every((label, i) => labels[i]?.startsWith(label)),
          );
          expect([id, locale, line, covered]).toEqual([id, locale, line, true]);
        }
      }
    }
  });
});
