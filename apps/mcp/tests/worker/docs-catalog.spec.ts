import { describe, expect, it } from "vitest";
import doc from "../../../docs/src/content/docs/mcp.md?raw";
import { TOOLS } from "../../src/tools";
import { toolActions } from "../../src/tools/registry";

/** The public tool catalog's rows: name, the scopes it needs (without `eccos:`), whether it needs approval. */
function catalog() {
  const start = doc.indexOf("\n## Tool catalog");
  const end = doc.indexOf("\n## ", start + 1);
  expect(start).toBeGreaterThan(-1);
  return doc
    .slice(start, end === -1 ? undefined : end)
    .split("\n")
    .map((line) => line.match(/^\| `([a-z_]+)` \| ([a-z +]+) \| (Yes|No) \|/))
    .filter((match) => match !== null)
    .map(([, name = "", scopes = "", approval]) => ({ name, scopes: scopes.split("+").map((s) => s.trim()).sort(), stepUp: approval === "Yes" }));
}

describe("docs: the tool catalog in apps/docs mcp.md", () => {
  it("lists every tool the server ships, once, with its scopes and approval", () => {
    const shipped = TOOLS.map((tool) => ({ name: tool.name, scopes: toolActions(tool).sort(), stepUp: tool.stepUp }));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    expect(catalog().sort(byName)).toEqual(shipped.sort(byName));
  });

  it("names the sensitive tools in prose exactly as the catalog marks them", () => {
    const section = doc.slice(doc.indexOf("## Approving sensitive actions"), doc.indexOf("## Claiming an API key"));
    const named = TOOLS.filter((tool) => section.includes(`\`${tool.name}\``)).map((tool) => tool.name);
    expect(named.sort()).toEqual(TOOLS.filter((tool) => tool.stepUp).map((tool) => tool.name).sort());
  });
});
