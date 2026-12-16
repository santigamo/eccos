import { describe, expect, test } from "bun:test";
import { daysLeft, earlyAccessMessage, timeLeft, weekdayTime } from "../src/lib/setup-window";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("hour countdowns, rounded down", () => {
  test("41h59m reads 1 d 17 h, never 42 hours", () => {
    expect(timeLeft(42 * HOUR - MINUTE)).toBe("1 d 17 h left");
    expect(timeLeft(HOUR + 59 * MINUTE)).toBe("1 h left");
    expect(timeLeft(59.5 * MINUTE)).toBe("59 min left");
    expect(timeLeft(10_000)).toBe("1 min left");
  });

});

describe("whole-day deadlines round up", () => {
  test("exactly 5 days reads 5 days", () => {
    expect(daysLeft(5 * DAY)).toBe("5 days left");
    expect(earlyAccessMessage(5 * DAY, 0)).toBe("Early access ends in 5 days. Subscribe to keep sending.");
  });

  test("4 d 23 h still reads 5 days", () => {
    expect(daysLeft(5 * DAY - HOUR)).toBe("5 days left");
    expect(earlyAccessMessage(5 * DAY - HOUR, 0)).toBe("Early access ends in 5 days. Subscribe to keep sending.");
  });

  test("less than a day reads 1 day", () => {
    expect(daysLeft(23 * HOUR)).toBe("1 day left");
    expect(earlyAccessMessage(MINUTE, 0)).toBe("Early access ends in 1 day. Subscribe to keep sending.");
  });
});

describe("deadlines", () => {
  const at = Date.UTC(2026, 10, 28, 9, 42);

  test("the day and the time in the viewer's zone, never labelled", () => {
    expect(weekdayTime(at)).toBe("Sat 28 Nov at 09:42");
    expect(weekdayTime(at, "America/Sao_Paulo")).toBe("Sat 28 Nov at 06:42");
  });
});
