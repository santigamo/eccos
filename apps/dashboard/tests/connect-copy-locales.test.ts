import { describe, expect, test } from "bun:test";
import { LOCALES, cookieLocale, localeCookie, preferredLanguage, resolveLocale } from "../src/i18n/locales";
import { connectFlow } from "../src/messages/connect-flow";
import { connectLink } from "../src/messages/connect-link";

/** Key parity for every catalog, this one included, lives in tests/i18n-catalogs.test.ts. */

const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

test("the connect flow and the connection link use no em dash", () => {
  const modules = [...Object.values(connectFlow), ...Object.values(connectLink)];
  expect(modules.flatMap(strings).filter((s) => s.includes("—"))).toEqual([]);
});

describe("a translated connect flow is translated, not a copy of English", () => {
  test.each(LOCALES.filter((locale) => locale !== "en"))("%s", (locale) => {
    expect(connectFlow[locale].lang).toBe(locale);
    expect(connectFlow[locale].start.title).not.toBe(connectFlow.en.start.title);
    expect(connectFlow[locale].stuck.title).not.toBe(connectFlow.en.stuck.title);
  });
});

/** Words, not marks: "Number greyed out / Not eligible" is five. */
const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** The budget each key class may spend, from messages/connect-flow/en.ts's header. */
const LIMITS: Record<string, number> = { title: 7, line: 12, warn: 12, label: 5, action: 4, detail: 40 };

function overBudget(value: unknown, path: string, out: string[]): string[] {
  if (Array.isArray(value)) value.forEach((item, i) => overBudget(item, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      const limit = /title$/i.test(key) ? LIMITS.title : LIMITS[key];
      if (typeof item === "string" && limit !== undefined && words(item) > limit) out.push(`${path}.${key} (${words(item)} > ${limit})`);
      if ((key === "path" || key === "iphone") && Array.isArray(item)) {
        if (item.length > 4) out.push(`${path}.${key} has ${item.length} chips`);
        for (const chip of item) if (words(chip) > 5) out.push(`${path}.${key}: "${chip}"`);
      }
      overBudget(item, `${path}.${key}`, out);
    }
  }
  return out;
}

describe("the connect flow stays within its word budget", () => {
  test.each(LOCALES)("%s", (locale) => {
    const { signupErrors, ...rest } = connectFlow[locale];
    expect(overBudget(rest, locale, [])).toEqual([]);
    for (const [code, error] of Object.entries(signupErrors)) {
      expect({ code, sentences: error.body.split(/[.!?](?:\s|$)/).filter((part) => part.trim()).length }).toEqual({ code, sentences: 1 });
    }
  });
});

describe("what follows a lost Meta window stays within the same budget", () => {
  test.each(LOCALES)("%s", (locale) => {
    const { lost } = connectLink[locale];
    expect(overBudget(lost, locale, [])).toEqual([]);
    expect(overBudget(connectFlow[locale].lost, locale, [])).toEqual([]);
    for (const told of [lost.told, connectFlow[locale].lost.told]) expect(words(told.detail)).toBeLessThanOrEqual(16);
    expect(words(lost.told.again("Ana"))).toBeLessThanOrEqual(8);
  });
});

describe("the console's locale", () => {
  test("the browser's highest ranked of English, Spanish, Italian and Portuguese", () => {
    expect(preferredLanguage("it-IT,it;q=0.9,en;q=0.8", LOCALES)).toBe("it");
    expect(preferredLanguage("pt-BR,pt;q=0.9", LOCALES)).toBe("pt");
    expect(preferredLanguage("ca-ES,ca;q=0.9,es;q=0.8,en;q=0.7", LOCALES)).toBe("es");
    expect(preferredLanguage("en-GB,en;q=0.9,es;q=0.8", LOCALES)).toBe("en");
    expect(preferredLanguage("de-DE,fr;q=0.9", LOCALES)).toBe("en");
    expect(preferredLanguage(null, LOCALES)).toBe("en");
  });

  test("an explicit choice in the cookie wins over the browser's languages", () => {
    expect(resolveLocale("theme=x; eccos-locale=pt", "es-ES,es")).toBe("pt");
    expect(resolveLocale("eccos-locale=fr", "es-ES,es")).toBe("es");
    expect(resolveLocale(null, null)).toBe("en");
    expect(cookieLocale(localeCookie("it", true).split(";")[0])).toBe("it");
    expect(localeCookie("es", false)).not.toContain("Secure");
  });
});
