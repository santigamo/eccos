/**
 * The console enforces `@eccos/auth-baseline`'s role matrix itself, not a copy
 * of it, so the MCP server's tests and the console contract check the same one.
 */

import { describe, expect, test } from "bun:test";
import * as baseline from "@eccos/auth-baseline/permissions";
import { roleAllows } from "../src/auth/identity";
import * as consolePermissions from "../src/auth/permissions";

describe("the console's role matrix is the auth baseline's", () => {
  test.each(["GATEWAY_ACTIONS", "ac", "roles", "owner", "admin", "operator", "viewer"] as const)(
    "%s is the baseline's own object",
    (name) => {
      expect<unknown>(consolePermissions[name]).toBe(baseline[name]);
    },
  );
});

describe("refused actions", () => {
  // One action at a time: a list is refused as soon as one of them is missing.
  test.each(["configure", "administer", "erase"] as const)("viewer is refused %s", (action) => {
    expect(roleAllows("viewer", action)).toBe(false);
  });

  test.each([...consolePermissions.GATEWAY_ACTIONS])("an unknown role is refused %s", (action) => {
    expect(roleAllows("unknown", action)).toBe(false);
  });
});
