import { describe, expect, test } from "bun:test";
import { LOCALES, resolveLocale } from "../src/i18n/locales";
import { connectLink } from "../src/messages/connect-link";
import { en } from "../src/messages/connect-link/en";
import { linkIsLive, linkStatusLine } from "../src/lib/connect-link/status";
import { forgetLinkToken, takeLinkToken } from "../src/lib/connect-link/token";

describe("the page's language", () => {
  test("is the shared resolver's: the cookie, then Accept-Language, then English", () => {
    expect(resolveLocale("eccos-locale=it", "es-ES,es")).toBe("it");
    expect(resolveLocale(null, "pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt");
    expect(resolveLocale(null, "it-IT,it;q=0.9")).toBe("it");
    expect(resolveLocale(null, "es-ES,es;q=0.9")).toBe("es");
    expect(resolveLocale("eccos-locale=fr", "fr-FR,fr")).toBe("en");
  });
});

describe("the four languages", () => {
  test.each(LOCALES)("%s reads in its own language, with the inviter named", (locale) => {
    const copy = connectLink[locale];
    expect(copy.lang).toBe(locale);
    expect(copy.gone("Rubén")).toContain("Rubén");
    expect(copy.connected(null, "NACEX")).toContain("NACEX");
    if (locale !== "en") {
      expect(copy.pageTitle).not.toBe(en.pageTitle);
      expect(copy.button).not.toBe(en.button);
    }
  });
});

describe("linkStatusLine", () => {
  const link = { expiresAt: 1, connectedPhone: null, creatorUserId: "user_ruben" };
  test("reads each state the way the dialog says it", () => {
    expect(linkStatusLine({ ...link, state: "pending" })).toBe("Not opened yet");
    expect(linkStatusLine({ ...link, state: "opened" })).toBe("Opened, not finished");
    expect(linkStatusLine({ ...link, state: "connected", connectedPhone: "+34 600 000 222" })).toBe(
      "Connected +34 600 000 222",
    );
    expect(linkStatusLine({ ...link, state: "connected" })).toBe("Connected");
    expect(linkStatusLine({ ...link, state: "expired" })).toBe("Expired");
    expect(linkStatusLine({ ...link, state: "unconfirmed" })).toContain("not confirmed");
    expect(linkIsLive({ ...link, state: "unconfirmed" })).toBe(false);
    expect(linkIsLive({ ...link, state: "opened" })).toBe(true);
    expect(linkIsLive({ ...link, state: "connected" })).toBe(false);
  });
});

describe("takeLinkToken", () => {
  function win(hash: string, stored: string | null = null) {
    const store = new Map<string, string>(stored ? [["eccos.connect-link", stored]] : []);
    const replaced: string[] = [];
    const fake = {
      location: { hash, pathname: "/connect", search: "" },
      history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => void replaced.push(url) },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    return { fake: fake as unknown as Window, replaced };
  }

  test("takes the token out of the address bar and keeps it for a reload", () => {
    const first = win("#abc.def");
    expect(takeLinkToken(first.fake)).toBe("abc.def");
    expect(first.replaced).toEqual(["/connect"]);
    expect(takeLinkToken(win("", "abc.def").fake)).toBe("abc.def");
    expect(takeLinkToken(win("").fake)).toBeNull();
  });

  test("a fragment wins over a stored token and replaces it; a token that answered gone is forgotten", () => {
    const next = win("#new.token", "old.token");
    expect(takeLinkToken(next.fake)).toBe("new.token");
    next.fake.location.hash = "";
    expect(takeLinkToken(next.fake)).toBe("new.token");
    forgetLinkToken(next.fake);
    expect(takeLinkToken(next.fake)).toBeNull();
  });

  test("leaves the address bar clean even when storage refuses", () => {
    const blocked = win("#abc.def");
    (blocked.fake as unknown as { sessionStorage: unknown }).sessionStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("storage is blocked");
      },
    };
    expect(takeLinkToken(blocked.fake)).toBe("abc.def");
    expect(blocked.replaced).toEqual(["/connect"]);
  });
});
