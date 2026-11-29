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
      expect(CONNECT_COPY[language].ready.title).not.toBe(CONNECT_COPY.en.ready.title);
      expect(CONNECT_COPY[language].trouble.picker.title).not.toBe(CONNECT_COPY.en.trouble.picker.title);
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
