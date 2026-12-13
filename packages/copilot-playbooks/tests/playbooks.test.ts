import { describe, expect, test } from "bun:test";
import { LOCALES, PLAYBOOKS, playbookSchema } from "../src";

const pauses = (id: string) =>
  PLAYBOOKS.find((entry) => entry.id === id)?.steps.flatMap((step, i) => (step.privacyPause ? [i] : [])) ?? [];

describe("playbook", () => {
  test("every entry passes the schema", () => {
    for (const entry of PLAYBOOKS) expect(playbookSchema.parse(entry)).toEqual(entry);
  });

  test("ids are unique", () => {
    const ids = PLAYBOOKS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every path has the same number of labels in every locale", () => {
    for (const entry of PLAYBOOKS) {
      for (const step of entry.steps) {
        for (const path of [step.path, step.iphone]) {
          if (!path) continue;
          for (const locale of LOCALES) expect([entry.id, path[locale].length]).toEqual([entry.id, path.en.length]);
        }
      }
    }
  });

  test("an unverified locale is never English, and only on entries with paths", () => {
    for (const entry of PLAYBOOKS.filter((e) => e.unverifiedLocales)) {
      expect(entry.unverifiedLocales).not.toContain("en");
      expect(entry.steps.some((step) => step.path)).toBe(true);
    }
  });

  test("vision pauses on the step right before a card screen, and on the password screen itself", () => {
    const cardEntries = ["credit-line", "previous-partner-billing", "payment-method"];
    for (const id of cardEntries) {
      const steps = PLAYBOOKS.find((entry) => entry.id === id)?.steps ?? [];
      const card = steps.findIndex((step) => step.path?.en[0] === "Payment methods");
      expect([id, card > 0, pauses(id)]).toEqual([id, true, [card - 1]]);
    }
    // Logging in at facebook.com is the password screen.
    expect(pauses("login")).toEqual([0]);
    const paused = PLAYBOOKS.filter((entry) => pauses(entry.id).length).map((entry) => entry.id);
    expect(paused.sort()).toEqual([...cardEntries, "login"].sort());
  });
});
