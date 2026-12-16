import { expect, test } from "bun:test";
import { ownerOf } from "../src/meta/waba-owner";

test("an owner name is cut at 80 characters without a trailing space or a split character", () => {
  expect(ownerOf({ id: "1", name: `${"A".repeat(79)} B` })).toEqual({ id: "1", name: "A".repeat(79) });
  expect(ownerOf({ id: "1", name: `${"A".repeat(79)}😀😀` })?.name).toBe(`${"A".repeat(79)}😀`);
});
