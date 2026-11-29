import { describe, expect, test } from "bun:test";
import { closedAt, helpContext, helpMailto, otherBlockers, pickerOrder, troubleFor } from "../src/lib/connect-trouble";

const meta = (code: string) => ({
  tone: "meta" as const,
  code,
  error: { title: "t", body: "b", refs: `Meta error ${code} · session s1` },
});

describe("troubleFor", () => {
  test("Meta's codes open their own screens, anything else the generic report", () => {
    expect(troubleFor(meta("3441067"))).toBe("provider");
    expect(troubleFor(meta("3441069"))).toBe("regular-app");
    expect(troubleFor(meta("3441075"))).toBe("pin");
    expect(troubleFor(meta("3441060"))).toBe("meta-ai");
    expect(troubleFor(meta("2655122"))).toBe("unverified");
    expect(troubleFor(meta("2655123"))).toBe("page");
    expect(troubleFor(meta("2655082"))).toBe("page");
    expect(troubleFor(meta("4563004"))).toBe("pairing");
    expect(troubleFor(meta("2655145"))).toBe("meta");
  });

  test("a close at the QR step leads with its fix; any other close asks what Meta showed", () => {
    expect(troubleFor({ tone: "notice", text: "x", step: "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE" })).toBe("closed-qr");
    expect(troubleFor({ tone: "notice", text: "x", step: "ASSET_SELECTION" })).toBe("closed");
  });

  test("the browser's refusal, a closed window and a failure each have a screen", () => {
    expect(troubleFor({ tone: "blocked", text: "x" })).toBe("popup");
    expect(troubleFor({ tone: "notice", text: "x" })).toBe("closed");
    expect(troubleFor({ tone: "error", text: "x" })).toBe("error");
  });

  test("a window that may be behind this one is not a problem yet", () => {
    expect(troubleFor({ tone: "slow", text: "x" })).toBeNull();
    expect(troubleFor(null)).toBeNull();
  });
});

describe("blockers Meta shows one at a time", () => {
  test("a card names the other ties to clear now, never its own", () => {
    expect(otherBlockers("meta-ai")).toEqual(["page", "unverified", "provider"]);
    expect(otherBlockers("pairing")).toEqual(["meta-ai", "page", "unverified", "provider"]);
  });

  test("the picker lists every option once, something else last; a quick close leads with the login and a slip", () => {
    const slow = pickerOrder(120_000);
    expect(slow).toEqual(pickerOrder(undefined));
    expect(slow[0]).toBe("unverified");
    expect(new Set(slow).size).toBe(8);
    const quick = pickerOrder(12_000);
    expect(quick.slice(0, 2)).toEqual(["login", "mistake"]);
    expect([...quick].sort()).toEqual([...slow].sort());
    expect(quick.at(-1)).toBe("other");
    expect(pickerOrder(30_000)).toEqual(slow);
  });
});

describe("help to the founder", () => {
  test("names the screen Meta's window closed on only when it is known", () => {
    expect(closedAt({ tone: "notice", text: "x", step: "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE" })).toBe(
      "Closed at the QR code screen",
    );
    expect(closedAt({ tone: "notice", text: "x", step: "PHONE_NUMBER_SETUP" })).toBeNull();
  });

  test("the context carries the path, the step, and Meta's references", () => {
    expect(helpContext({ path: "business-app", stage: "Connect", feedback: meta("3441067") })).toEqual([
      "Path: WhatsApp Business app",
      "Stopped at: Connect",
      "Meta error 3441067 · session s1",
    ]);
    expect(helpContext({ path: "business-app", stage: "Connect", feedback: { tone: "notice", text: "x" }, picked: "page" })).toContain(
      "Said Meta showed: page",
    );
    expect(helpContext({ path: null, stage: "Get ready", feedback: null })).toEqual([
      "Path: not chosen yet",
      "Stopped at: Get ready",
    ]);
  });

  test("the mail goes to the founder with the words first, then the context", () => {
    const href = helpMailto("It showed a red message.", ["Path: New number"]);
    expect(href.startsWith("mailto:santi@eccos.chat?")).toBe(true);
    expect(decodeURIComponent(href.split("body=")[1] ?? "")).toBe("It showed a red message.\n\nPath: New number");
  });
});
