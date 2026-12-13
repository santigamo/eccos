import { describe, expect, test } from "bun:test";
import { match } from "../src";

const ids = (code: string, phase: "connect" | "after-connect") => match(code, phase).map((entry) => entry.id);

describe("historical cases", () => {
  test("case-unverified-number-in-test-waba: three blockers in a row, one at a time", () => {
    expect(ids("2655122", "connect")).toEqual(["unverified"]);
    expect(ids("3441060", "connect")).toEqual(["meta-ai"]);
    expect(ids("2655123", "connect")).toEqual(["page"]);
    const [unverified] = match("2655122", "connect");
    expect(unverified?.doNotTouch.join(" ")).toContain("Do not delete test numbers");
  });

  test("case-stuck-partner-after-page-link: webhooks stop, reconnect after removing the partner", () => {
    const [stuck] = match("webhooks-stopped", "after-connect");
    expect(stuck?.id).toBe("stuck-partner");
    expect(stuck?.doNotTouch.join(" ")).toContain("Do not reset subscribed_apps");
    expect(stuck?.doNotTouch.join(" ")).toContain("without removing the partner first");
    expect(ids("closed-at-qr", "connect")).toEqual(["qr"]);
  });

  test("case-credit-line-of-previous-provider: the customer cannot remove it, sets their own card as default", () => {
    expect(ids("2593184", "after-connect")).toEqual(["credit-line"]);
    const [line] = match("10", "after-connect");
    expect(line?.doNotTouch.join(" ")).toContain("customers cannot");
    expect(line?.steps.at(-1)?.path?.en).toEqual(["Payment methods", "Set as default"]);
  });

  test("case-spam-restriction-after-burst: 131005 checks the app's restriction first", () => {
    const [first] = match("131005", "after-connect");
    expect(first?.id).toBe("spam-restriction");
    expect(first?.doNotTouch.join(" ")).toContain("lifts by itself");
  });

  test("case-131005-previous-partner-billing: no restriction in the app, so billing is next", () => {
    expect(ids("131005", "after-connect")).toEqual(["spam-restriction", "previous-partner-billing"]);
    const [, billing] = match("131005", "after-connect");
    expect(billing?.steps.at(-1)?.path?.en).toEqual(["Payment methods", "Set as default"]);
    expect(billing?.doNotTouch.join(" ")).toContain("token's scopes");
  });

  test("a code only matches in its own phase", () => {
    expect(ids("2655122", "after-connect")).toEqual([]);
    expect(ids("131005", "connect")).toEqual([]);
  });

  test("the step before a card screen pauses vision", () => {
    for (const [code, entry] of [["10", "credit-line"], ["131042", "payment-method"]] as const) {
      const [found] = match(code, "after-connect");
      expect(found?.id).toBe(entry);
      expect(found?.steps.some((step) => step.privacyPause)).toBe(true);
    }
  });
});
