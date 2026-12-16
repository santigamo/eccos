import { describe, expect, test } from "bun:test";
import { clock, dateTime, exactUtc, formatNumber, formatRelative, longDate, plural } from "../src/i18n/format";
import { canonicalTimeZone, cookieTimeZone, timeZoneCookie } from "../src/i18n/time-zones";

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

describe("dates in the viewer's zone", () => {
  const at = Date.UTC(2026, 11, 14, 10, 42, 5);

  test("the same instant reads in each zone and language", () => {
    expect(dateTime("es", "Europe/Madrid", at)).toBe("14 dic 2026, 11:42");
    expect(dateTime("es", "Europe/Madrid", at, true)).toBe("14 dic 2026, 11:42:05");
    expect(dateTime("pt", "America/Sao_Paulo", at)).toContain("07:42");
    expect(clock("en", "America/Sao_Paulo", at)).toBe("07:42");
    expect(clock("it", "Europe/Madrid", at, true)).toBe("11:42:05");
    expect(longDate("en", "Pacific/Kiritimati", Date.UTC(2026, 11, 14, 23))).toBe("15 Dec 2026");
  });

  test("the exact instant stays UTC, without milliseconds", () => {
    expect(exactUtc(at + 123)).toBe("2026-12-14T10:42:05Z");
  });
});

describe("the time zone cookie", () => {
  test("reads a zone the runtime knows, and nothing else", () => {
    expect(cookieTimeZone("a=1; eccos-tz=Europe%2FMadrid")).toBe("Europe/Madrid");
    expect(cookieTimeZone("eccos-tz=Mars%2FOlympus")).toBeUndefined();
    expect(cookieTimeZone("eccos-tz=%E0%A4%A")).toBeUndefined();
    expect(cookieTimeZone(null)).toBeUndefined();
  });

  test("writes what it reads back", () => {
    const cookie = timeZoneCookie("America/Sao_Paulo", true);
    expect(cookieTimeZone(cookie.split(";")[0])).toBe("America/Sao_Paulo");
    expect(cookie).toContain("; Secure");
  });

  test("keeps only IANA zones, spelled canonically", () => {
    expect(canonicalTimeZone("UTC")).toBe("UTC");
    expect(canonicalTimeZone("europe/madrid")).toBe("Europe/Madrid");
    expect(canonicalTimeZone("+02:00")).toBeNull();
    expect(canonicalTimeZone("-05:30")).toBeNull();
    expect(canonicalTimeZone("")).toBeNull();
    expect(canonicalTimeZone(42)).toBeNull();
  });

  test("a malformed cookie does not hide a later valid one", () => {
    expect(cookieTimeZone("eccos-tz=%E0%A4%A; eccos-tz=Europe%2FRome")).toBe("Europe/Rome");
  });
});
