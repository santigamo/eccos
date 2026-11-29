import { describe, expect, test } from "bun:test";
import { MetaGraphError } from "../src/meta/connect-api";
import { classifyGraphError } from "../src/meta/graph-error";

const err = (status: number, code: number | null) => new MetaGraphError("op", status, "m", code);

describe("classifyGraphError", () => {
  test("only an allowlist is definitive", () => {
    expect(classifyGraphError(err(400, 10))).toBe("permission");
    expect(classifyGraphError(err(403, 200))).toBe("permission");
    expect(classifyGraphError(err(403, 299))).toBe("permission");
    expect(classifyGraphError(err(401, 190))).toBe("token");
    expect(classifyGraphError(err(401, null))).toBe("token");
    for (const code of [100, 131008, 131009]) expect(classifyGraphError(err(400, code))).toBe("request");
  });

  test("throttling, Meta's own errors and anything unknown may change", () => {
    for (const code of [4, 80007, 130429, 131048, 131056, 133016, 1, 2, 131000, 131016, 300, null]) {
      expect(classifyGraphError(err(400, code))).toBe("transient");
    }
    for (const status of [408, 425, 429, 500, 503]) expect(classifyGraphError(err(status, 10))).toBe("transient");
    expect(classifyGraphError(new Error("timeout"))).toBe("transient");
  });
});
