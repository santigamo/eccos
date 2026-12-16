import { describe, expect, test } from "bun:test";
import { clientFacts } from "../src/server/client-facts";

const facts = (ua: string, hints: Record<string, string> = {}) => clientFacts(new Headers({ "user-agent": ua, ...hints }));

describe("clientFacts", () => {
  test("names the browser, the system and whether it is a phone", () => {
    const cases: [string, ReturnType<typeof clientFacts>][] = [
      [
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        { browser: "chrome", os: "macos", mobile: false },
      ],
      [
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        { browser: "safari", os: "ios", mobile: true },
      ],
      [
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
        { browser: "chrome", os: "ios", mobile: true },
      ],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        { browser: "edge", os: "windows", mobile: false },
      ],
      [
        "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
        { browser: "samsung", os: "android", mobile: true },
      ],
      ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", { browser: "firefox", os: "linux", mobile: false }],
      [
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/492.0.0.38.107;]",
        { browser: "in-app", os: "ios", mobile: true },
      ],
      [
        "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 358.0.0.0",
        { browser: "in-app", os: "android", mobile: true },
      ],
      ["", { browser: "other", os: "other", mobile: false }],
    ];
    for (const [ua, expected] of cases) expect(facts(ua)).toEqual(expected);
  });

  test("a Chromium browser's Client Hints settle the system and the form factor", () => {
    const reduced = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    expect(facts(reduced, { "sec-ch-ua-platform": '"Android"', "sec-ch-ua-mobile": "?0" })).toEqual({
      browser: "chrome",
      os: "android",
      mobile: false,
    });
    expect(facts(reduced, { "sec-ch-ua-platform": '"Chrome OS"', "sec-ch-ua-mobile": "?0" })).toMatchObject({ os: "linux" });
  });

  test("a platform hint naming an object property falls back to the User-Agent", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    for (const platform of ['"constructor"', '"__proto__"', '"toString"']) {
      expect(facts(mac, { "sec-ch-ua-platform": platform }).os).toBe("macos");
    }
  });

  test("never hands back the User-Agent itself", () => {
    const ua = "Mozilla/5.0 (Macintosh) Secret/1.2.3 Safari/605";
    expect(JSON.stringify(facts(ua))).not.toContain("Secret");
  });
});
