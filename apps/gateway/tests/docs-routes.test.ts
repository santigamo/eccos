import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { codeSpans, tableRows } from "./docs-md";

// The public docs' overview lists the API's routes by hand. This test reads the routes the gateway
// registers from its source, so the table fails until it follows a new or removed /v1 route.

const src = new URL("../src/", import.meta.url);
const sources = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts"))
  .map((file) => readFileSync(new URL(file, src), "utf8"))
  .join("\n");
const rows = tableRows(readFileSync(new URL("../../docs/src/content/docs/index.md", import.meta.url), "utf8"), "| Route");

/** `METHOD /v1/path`, parameters as the docs write them; the operator's /v1/accounts routes are not public. */
const registered = [...sources.matchAll(/\.(get|post|put|patch|delete)\(\s*"(\/v1\/[^"]*)"/g)]
  .map(([, method, path]) => `${method!.toUpperCase()} ${path!.replace(/:(\w+)/g, "{$1}")}`)
  .filter((route) => !/ \/v1\/accounts(\/|$)/.test(route));

describe("index.md route table", () => {
  it("lists exactly the public /v1 routes the gateway registers", () => {
    expect(rows.map(([route]) => codeSpans(route!)[0]!).sort()).toEqual(registered.sort());
  });

  it("links every route to its page", () => {
    for (const [route, page] of rows) expect(page, route).toMatch(/\]\(\//);
  });

  // A path built from a constant, or a router mounted under a prefix, would be missed above. The
  // checks on `app` hold only while every router is called that.
  it("registers every route in a form this test can read", () => {
    const unreadable =
      /(?<!\bconst app = )\bnew \w*Hono\b|\bapp\.(?:get|post|put|patch|delete)\(\s*(?!")|\bapp\.(?:on|all)\(|\.basePath\(|\.route\(\s*(?!"\/",)/g;
    expect(sources.match(unreadable)).toBeNull();
  });
});
