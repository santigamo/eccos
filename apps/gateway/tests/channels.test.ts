import { describe, expect, test } from "bun:test";
import { type Account, countAccounts, countChannels, type UmamiEvent } from "../../../scripts/channels";

const at = (sessionId: string, event: Partial<UmamiEvent> = {}): UmamiEvent => ({
  id: crypto.randomUUID(),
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

describe("countAccounts", () => {
  const account = (time: string, created: Partial<Account> = {}): Account => ({
    createdAt: `2026-12-23T${time}.000Z`,
    google: false,
    verified: false,
    connected: false,
    paying: false,
    ...created,
  });
  const google = { ...signup, id: "google" };
  const channels = (events: UmamiEvent[], ...accounts: Account[]) =>
    Object.fromEntries([...countAccounts(events, accounts, new Set(["google"]))].map(([name, count]) => [name, count.accounts]));
  const fromChatGPT = at("a", { urlQuery: "utm_source=chatgpt.com" });
  const chatGPT = [fromChatGPT, at("a", signup)];

  test("adds up what the accounts of a channel went on to do", () => {
    const events = [...chatGPT, at("a", { ...signup, createdAt: "2026-12-23T12:00:00.000Z" })];
    const accounts = [
      account("10:05:02", { verified: true, connected: true, paying: true }),
      account("12:00:02", { verified: true, connected: true }),
      account("12:30:00"),
    ];
    expect(Object.fromEntries(countAccounts(events, accounts, new Set()))).toEqual({
      ChatGPT: { accounts: 2, verified: 2, connected: 2, paying: 1 },
      unmatched: { accounts: 1, verified: 0, connected: 0, paying: 0 },
    });
  });

  test("matches only a submit just before the account, give or take the clocks", () => {
    expect(channels(chatGPT, account("10:04:45"))).toEqual({ ChatGPT: 1 });
    expect(channels(chatGPT, account("10:04:30"))).toEqual({ unmatched: 1 });
    expect(channels(chatGPT, account("10:05:31"))).toEqual({ unmatched: 1 });
  });

  test("a source seen after signing up is not what brought the account", () => {
    const later = at("a", { createdAt: "2026-12-23T10:05:01.000Z", referrerDomain: "github.com" });
    expect(channels([at("a", signup), later], account("10:05:02"))).toEqual({ "unknown: console": 1 });
  });

  test("Google goes with Google, from either page, and takes longer than the form", () => {
    for (const eventName of ["signup_submit", "signin_submit"]) {
      const events = [fromChatGPT, at("a", { ...google, eventName })];
      expect(channels(events, account("10:07:59", { google: true }))).toEqual({ ChatGPT: 1 });
      expect(channels(events, account("10:08:01", { google: true }))).toEqual({ unmatched: 1 });
      expect(channels(events, account("10:05:02"))).toEqual({ unmatched: 1 });
    }
    expect(channels(chatGPT, account("10:05:02", { google: true }))).toEqual({ unmatched: 1 });
    const signin = at("a", { ...signup, eventName: "signin_submit" });
    expect(channels([fromChatGPT, signin], account("10:05:02"))).toEqual({ unmatched: 1 });
  });

  test("a repeated submit is one session; two sessions, or two accounts for one submit, are not guessed", () => {
    expect(channels([...chatGPT, at("a", signup)], account("10:05:02"))).toEqual({ ChatGPT: 1 });
    expect(channels([...chatGPT, at("b", signup)], account("10:05:02"))).toEqual({ unmatched: 1 });
    expect(channels(chatGPT, account("10:05:02"), account("10:05:20"))).toEqual({ unmatched: 2 });
    const again = at("a", { ...signup, createdAt: "2026-12-23T10:05:15.000Z" });
    expect(channels([...chatGPT, again], account("10:05:02"), account("10:05:17"))).toEqual({ ChatGPT: 2 });
  });
});
