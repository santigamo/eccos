import { describe, expect, test } from "bun:test";
import { countChannels, type UmamiEvent } from "../../../scripts/channels";

const at = (sessionId: string, event: Partial<UmamiEvent> = {}): UmamiEvent => ({
  sessionId,
  createdAt: "2026-12-23T10:00:00.000Z",
  hostname: "eccos.chat",
  urlQuery: "",
  referrerDomain: null,
  eventName: null,
  city: "Lisbon",
  ...event,
});
const signup = { hostname: "app.eccos.chat", eventName: "signup_submit", createdAt: "2026-12-23T10:05:00.000Z" };
const week = (events: UmamiEvent[]) => Object.fromEntries(countChannels(events).get("2026-12-21") ?? []);

describe("countChannels", () => {
  test("a sign-up belongs to what brought the session, not to our own links or Google's sign-in", () => {
    const events = [
      at("a", { ...signup, urlQuery: "utm_source=eccos.chat&utm_medium=landing", referrerDomain: "eccos.chat" }),
      at("a", { ...signup, eventName: null, referrerDomain: "accounts.google.com" }),
      at("a", { ...signup, eventName: "signin_submit", referrerDomain: "creem.io" }),
      at("a", { hostname: "docs.eccos.chat", urlQuery: "UTM_Source=chatgpt.com", createdAt: "2026-12-23T10:06:00.000Z" }),
    ];
    expect(week(events)).toEqual({ ChatGPT: { visits: 1, signups: 1 } });
  });

  test("tells an unknown source on the site from a sign-up straight in the console", () => {
    expect(week([at("a"), at("b", signup)])).toEqual({
      "unknown: site": { visits: 1, signups: 0 },
      "unknown: console": { visits: 0, signups: 1 },
    });
  });

  test("names each channel, and any other referrer by its domain", () => {
    const channels = ["l.meta.ai", "google.com", "google.com.br", "bing.com", "t.co", "twitter.com", "github.com", "mail.google.com", "mail.yahoo.com"].map(
      (referrerDomain) => Object.keys(week([at("a", { referrerDomain })]))[0],
    );
    expect(channels).toEqual(["other AI", "search", "search", "search", "X", "X", "GitHub", "mail.google.com", "mail.yahoo.com"]);
  });

  test("leaves out data centers, the console's own use and visitors who sign in", () => {
    const events = [
      at("bot", { city: "Ashburn" }),
      at("user", { hostname: "app.eccos.chat" }),
      at("back"),
      at("back", { hostname: "app.eccos.chat", eventName: "signin_submit" }),
    ];
    expect(countChannels(events).size).toBe(0);
  });

  test("a session counts in the week it began, Sunday included", () => {
    const events = [at("a", { createdAt: "2026-12-27T23:59:00.000Z" }), at("a", { ...signup, createdAt: "2026-12-28T00:01:00.000Z" })];
    expect([...countChannels(events).keys()]).toEqual(["2026-12-21"]);
  });
});
