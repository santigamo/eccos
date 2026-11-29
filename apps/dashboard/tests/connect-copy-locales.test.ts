import { describe, expect, test } from "bun:test";
import { CONNECT_COPY, CONNECT_LANGUAGES, pickConnectLanguage } from "../src/lib/connect-flow/language";
import { en as linkEn } from "../src/lib/connect-link/en";
import { es as linkEs } from "../src/lib/connect-link/es";

/** The structure of a copy module: keys, array lengths and function arities, with every string filled in. */
function shape(value: unknown, path = "copy"): unknown {
  if (typeof value === "string") {
    if (value.trim() === "") throw new Error(`${path} is empty`);
    if (value.includes("—")) throw new Error(`${path} has an em dash`);
    return "string";
  }
  if (typeof value === "function") return `function/${value.length}`;
  if (Array.isArray(value)) return value.map((item, i) => shape(item, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape((value as Record<string, unknown>)[key], `${path}.${key}`)]),
    );
  }
  return typeof value;
}

describe("every locale module carries the same keys as English", () => {
  test.each(CONNECT_LANGUAGES.filter((language) => language !== "en"))("the connect flow in %s", (language) => {
    expect(shape(CONNECT_COPY[language], language)).toEqual(shape(CONNECT_COPY.en, "en"));
    expect(CONNECT_COPY[language].lang).toBe(language);
  });

  test("the connection link in es", () => {
    expect(shape(linkEs, "es")).toEqual(shape(linkEn, "en"));
  });

  test("a translated module is translated, not a copy of English", () => {
    for (const language of CONNECT_LANGUAGES.filter((l) => l !== "en")) {
      expect(CONNECT_COPY[language].start.title).not.toBe(CONNECT_COPY.en.start.title);
      expect(CONNECT_COPY[language].stuck.title).not.toBe(CONNECT_COPY.en.stuck.title);
    }
  });
});

/** Words, not marks: "Number greyed out / Not eligible" is five. */
const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** The budget each key class may spend, from en.ts's header. */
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
  test.each(CONNECT_LANGUAGES)("%s", (language) => {
    const copy = CONNECT_COPY[language];
    const { signupErrors, ...rest } = copy;
    expect(overBudget(rest, language, [])).toEqual([]);
    for (const [code, error] of Object.entries(signupErrors)) {
      expect({ code, sentences: error.body.split(/[.!?](?:\s|$)/).filter((part) => part.trim()).length }).toEqual({ code, sentences: 1 });
    }
  });
});

describe("pickConnectLanguage", () => {
  test("the browser's highest ranked of English, Spanish, Italian and Portuguese", () => {
    expect(pickConnectLanguage("it-IT,it;q=0.9,en;q=0.8")).toBe("it");
    expect(pickConnectLanguage("pt-BR,pt;q=0.9")).toBe("pt");
    expect(pickConnectLanguage("ca-ES,ca;q=0.9,es;q=0.8,en;q=0.7")).toBe("es");
    expect(pickConnectLanguage("en-GB,en;q=0.9,es;q=0.8")).toBe("en");
    expect(pickConnectLanguage("de-DE,fr;q=0.9")).toBe("en");
    expect(pickConnectLanguage(null)).toBe("en");
  });
});
