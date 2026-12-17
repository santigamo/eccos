import { describe, expect, test } from "bun:test";
import { closedAt, helpContext, helpMailto, otherBlockers, troubleFor } from "../src/lib/connect-trouble";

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
    expect(troubleFor(meta("4563004"))).toBe("qr");
    expect(troubleFor(meta("1690114"))).toBe("portfolio-limit");
    expect(troubleFor(meta("2655145"))).toBe("meta");
  });

  test("a close at the QR step opens the access-code card; any other close asks where they got stuck", () => {
    expect(troubleFor({ tone: "notice", text: "x", step: "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE" })).toBe("qr");
    expect(troubleFor({ tone: "notice", text: "x", step: "ASSET_SELECTION" })).toBe("stuck");
  });

  test("the browser's refusal, a closed window and a failure each have a screen", () => {
    expect(troubleFor({ tone: "blocked", text: "x" })).toBe("popup");
    expect(troubleFor({ tone: "notice", text: "x" })).toBe("stuck");
    expect(troubleFor({ tone: "error", text: "x" })).toBe("error");
  });

  test("a window Eccos lost to the browser has its own screen, and a late FINISH goes straight to lost-finished", () => {
    expect(troubleFor({ tone: "notice", text: "x", lost: { afterMs: 2400, focused: true } })).toBe("lost");
    expect(troubleFor({ tone: "notice", text: "x", lost: { afterMs: 45_000, focused: true, finished: true } })).toBe("lost-finished");
  });

  test("a window that may be behind this one is not a problem yet", () => {
    expect(troubleFor({ tone: "slow", text: "x" })).toBeNull();
    expect(troubleFor(null)).toBeNull();
  });
});

describe("blockers Meta shows one at a time", () => {
  test("a blocker's card links the other ties, never its own; other cards link none", () => {
    expect(otherBlockers("meta-ai")).toEqual(["page", "provider", "unverified"]);
    expect(otherBlockers("qr")).toEqual([]);
  });
});

describe("help to the founder", () => {
  test("names the screen Meta's window closed on only when it is known", () => {
    expect(closedAt({ tone: "notice", text: "x", step: "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE" })).toBe(
      "Closed at the QR code screen",
    );
    expect(closedAt({ tone: "notice", text: "x", step: "PHONE_NUMBER_SETUP" })).toBeNull();
  });

  test("says when Eccos lost Meta's window, how soon, whether this page had focus, and whether FINISH arrived", () => {
    const lost = (afterMs: number, focused: boolean, finished?: boolean) =>
      helpContext({ path: "business-app", stage: "Meta", feedback: { tone: "notice", text: "x", lost: { afterMs, focused, ...(finished ? { finished } : {}) } } });
    expect(lost(2400, true)).toContain("Lost Meta's window 2.4 s after opening, no Meta message");
    expect(lost(31_000, false)).toContain("Lost Meta's window 31.0 s after opening, no Meta message, page without focus");
    const lateFinish = lost(45_000, true, true);
    expect(lateFinish).toContain("Lost Meta's window 45.0 s after opening, Meta sent FINISH after close");
    expect(lateFinish.join("\n")).not.toContain("no Meta message");
    expect(lost(45_000, false, true)).toContain("Lost Meta's window 45.0 s after opening, Meta sent FINISH after close, page without focus");
    expect(
      helpContext({ path: "business-app", stage: "Meta", feedback: { tone: "notice", text: "x", silentClose: { afterMs: 35_000, focused: true } } }),
    ).toContain("Closed 35.0 s after opening, no Meta message");
  });

  test("the context carries the path, the step, and Meta's references", () => {
    expect(helpContext({ path: "business-app", stage: "Connect", feedback: meta("3441067") })).toEqual([
      "Path: WhatsApp Business app",
      "Stopped at: Connect",
      "Meta error 3441067 · session s1",
    ]);
    expect(helpContext({ path: "business-app", stage: "Connect", feedback: { tone: "notice", text: "x" }, picked: "page" })).toContain(
      "Last screen: page",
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
