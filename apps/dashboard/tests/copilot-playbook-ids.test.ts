import { describe, expect, test } from "bun:test";
import { match, PLAYBOOKS } from "@eccos/copilot-playbooks";
import { BY_CODE, FIXES } from "../src/lib/connect-trouble";

describe("the copilot's playbook follows the console's fix cards", () => {
  test("every fix card has a connect entry with its id", () => {
    const connect = PLAYBOOKS.filter((entry) => entry.phase === "connect").map((entry) => entry.id);
    for (const fix of FIXES) expect(connect).toContain(fix);
  });

  test("every Meta code the console maps to a card triggers that card's entry", () => {
    for (const [code, fix] of Object.entries(BY_CODE)) {
      expect([code, match(code, "connect").map((entry) => entry.id)]).toEqual([code, [fix]]);
    }
  });
});
