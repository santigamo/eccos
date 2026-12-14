import { describe, expect, it } from "vitest";
import { metaErrorTitle } from "../../src/tools/meta-errors";

describe("metaErrorTitle", () => {
  it("titles a known code and nothing else, prototype keys included", () => {
    expect(metaErrorTitle("131056")).toBe("Too many messages to this customer");
    expect(metaErrorTitle("999999")).toBeNull();
    expect(metaErrorTitle("toString")).toBeNull();
    expect(metaErrorTitle(null)).toBeNull();
  });
});
