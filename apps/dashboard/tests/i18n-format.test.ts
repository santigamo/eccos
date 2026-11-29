import { describe, expect, test } from "bun:test";
import { formatNumber, formatRelative, plural } from "../src/i18n/format";

describe("Intl in the active locale", () => {
  test("plural picks the locale's form", () => {
    const forms = { one: "one", other: "other" };
    expect(plural("en", 1, forms)).toBe("one");
    expect(plural("es", 2, forms)).toBe("other");
    expect(plural("pt", 0, forms)).toBe("one");
    expect(plural("it", 0, forms)).toBe("other");
  });

  test("numbers and relative times read as the locale writes them", () => {
    expect(formatNumber("en", 1241)).toBe("1,241");
    expect(formatNumber("es", 12410)).toBe("12.410");
    expect(formatRelative("en", -2 * 86_400_000)).toBe("2 days ago");
    expect(formatRelative("es", 3 * 3_600_000)).toBe("dentro de 3 horas");
  });
});
