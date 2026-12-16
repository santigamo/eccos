import { describe, expect, it } from "vitest";
import { isoAt, isoTime } from "../../src/tools/time";

const WINTER = Date.UTC(2026, 11, 14, 10, 42, 5, 120);
const SUMMER = Date.UTC(2026, 6, 14, 10, 42, 5, 120);

describe("isoAt", () => {
  it("writes the instant on the person's clock, with its offset", () => {
    expect(isoAt(WINTER, "Europe/Madrid")).toBe("2026-12-14T11:42:05.120+01:00");
    expect(isoAt(SUMMER, "Europe/Madrid")).toBe("2026-07-14T12:42:05.120+02:00");
    expect(isoAt(WINTER, "America/Sao_Paulo")).toBe("2026-12-14T07:42:05.120-03:00");
    expect(isoAt(WINTER, "Asia/Kolkata")).toBe("2026-12-14T16:12:05.120+05:30");
  });

  it("stays the exact instant across a day boundary", () => {
    const late = Date.UTC(2026, 11, 31, 23, 30);
    expect(isoAt(late, "Europe/Madrid")).toBe("2027-01-01T00:30:00.000+01:00");
    expect(Date.parse(isoAt(late, "Pacific/Honolulu"))).toBe(late);
  });

  it("takes the offset in force on each side of a DST change", () => {
    const beforeSpring = Date.UTC(2026, 2, 29, 0, 59, 59);
    expect(isoAt(beforeSpring, "Europe/Madrid")).toBe("2026-03-29T01:59:59.000+01:00");
    expect(isoAt(beforeSpring + 1000, "Europe/Madrid")).toBe("2026-03-29T03:00:00.000+02:00");
    // 02:30 happens twice on 25 Oct; the offset tells them apart.
    expect(isoAt(Date.UTC(2026, 9, 25, 0, 30), "Europe/Madrid")).toBe("2026-10-25T02:30:00.000+02:00");
    expect(isoAt(Date.UTC(2026, 9, 25, 1, 30), "Europe/Madrid")).toBe("2026-10-25T02:30:00.000+01:00");
  });

  it("is UTC without a zone, or with one the runtime does not know", () => {
    expect(isoAt(WINTER, null)).toBe("2026-12-14T10:42:05.120Z");
    expect(isoAt(WINTER, "Mars/Olympus")).toBe("2026-12-14T10:42:05.120Z");
    expect(isoTime(null, "Europe/Madrid")).toBeNull();
  });
});
