import { describe, expect, test } from "bun:test";
import { match, type Phase } from "../src";

const ids = (code: string, phase: Phase) => match(code, phase).map((entry) => entry.id);
const first = (code: string, phase: Phase) => {
  const [entry] = match(code, phase);
  if (!entry) throw new Error(`no entry for ${code}`);
  return entry;
};
const lastLabels = (code: string, phase: Phase) => first(code, phase).steps.map((step) => step.path?.en.at(-1));

describe("historical cases", () => {
  test("case-unverified-number-in-test-waba: three blockers in a row, one at a time", () => {
    expect(ids("2655122", "connect")).toEqual(["unverified"]);
    expect(ids("3441060", "connect")).toEqual(["meta-ai"]);
    expect(ids("2655123", "connect")).toEqual(["page"]);
    expect(lastLabels("2655122", "connect")).toEqual(["Unlink", "Add a new phone number"]);
    expect(first("2655122", "connect").steps.map((step) => step.where)).toEqual(["computer", "meta"]);
  });

  test("case-stuck-partner-after-page-link: unlink the Page, remove the partner, wait, reconnect, send a test message", () => {
    const stuck = first("webhooks-stopped", "after-connect");
    expect(stuck.id).toBe("stuck-partner");
    expect(lastLabels("webhooks-stopped", "after-connect")).toEqual(["Remove WhatsApp", "Eccos", undefined, undefined, undefined]);
    // webhook-ok needs an event since the new connection, so the reconnect is followed by a message.
    expect(stuck.steps.slice(-2).map((step) => [step.where, step.path])).toEqual([["meta", undefined], ["app", undefined]]);
    expect(stuck.verify).toBe("webhook-ok");
    expect(stuck.doNotTouch.some((rule) => rule.includes("subscribed_apps"))).toBe(true);
    expect(ids("closed-at-qr", "connect")).toEqual(["qr"]);
  });

  test("case-credit-line-of-previous-provider: check the line, then set your own card as default", () => {
    expect(ids("2593184", "after-connect")).toEqual(["credit-line"]);
    expect(lastLabels("10", "after-connect")).toEqual(["Credit lines", "your WhatsApp account", "Set as default"]);
    expect(first("10", "after-connect").verify).toBe("send-ok");
  });

  test("case-spam-restriction-after-burst: 131005 checks the app's restriction first, and only waits", () => {
    const restriction = first("131005", "after-connect");
    expect(restriction.id).toBe("spam-restriction");
    expect(restriction.steps.map((step) => [step.where, step.path])).toEqual([["app", undefined]]);
  });

  test("case-131005-previous-partner-billing: no restriction in the app, so billing is next", () => {
    expect(ids("131005", "after-connect")).toEqual(["spam-restriction", "previous-partner-billing"]);
    const [, billing] = match("131005", "after-connect");
    expect(billing?.steps.map((step) => step.path?.en.at(-1))).toEqual(["your WhatsApp account", "Set as default"]);
  });

  test("a code only matches in its own phase", () => {
    expect(ids("2655122", "after-connect")).toEqual([]);
    expect(ids("131005", "connect")).toEqual([]);
  });

  test("the console's block codes reach the same kinds", () => {
    expect(ids("131042", "after-connect")).toEqual(["payment-method"]);
    expect(ids("131031", "after-connect")).toEqual(["restricted"]);
    expect(ids("368", "after-connect")).toEqual(["restricted"]);
  });
});
