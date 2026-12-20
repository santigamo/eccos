import { describe, expect, it } from "vitest";
import doc from "../../../docs/src/content/docs/mcp.md?raw";
import { TOOLS } from "../../src/tools";
import { toolActions } from "../../src/tools/registry";

/** The public tool catalog's rows: name, the scopes it needs (without `eccos:`), whether it needs approval, its kind. */
function rows() {
  const start = doc.indexOf("\n## Tool catalog");
  const end = doc.indexOf("\n## ", start + 1);
  expect(start).toBeGreaterThan(-1);
  return doc
    .slice(start, end === -1 ? undefined : end)
    .split("\n")
    .map((line) => line.match(/^\| `([a-z][a-z0-9_]*)` \| ([a-z +]+) \| (Yes|No) \| (Read|Write|Sensitive write) \| .+ \|$/))
    .filter((match) => match !== null)
    .map(([, name = "", scopes = "", approval, kind = ""]) => ({
      name,
      scopes: scopes.split("+").map((s) => s.trim()).sort(),
      stepUp: approval === "Yes",
      kind,
    }));
}

const catalog = () => rows().map(({ kind: _, ...row }) => row);

describe("docs: the tool catalog in apps/docs mcp.md", () => {
  it("lists every tool the server ships, once, with its scopes and approval", () => {
    const shipped = TOOLS.map((tool) => ({ name: tool.name, scopes: toolActions(tool).sort(), stepUp: tool.stepUp }));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    expect(catalog().sort(byName)).toEqual(shipped.sort(byName));
  });

  it("labels each tool's kind as the tool declares it: Read if read-only, Sensitive write if sensitive, else Write", () => {
    const kinds = new Map(rows().map((row) => [row.name, row.kind]));
    for (const tool of TOOLS) {
      // A read-only tool cannot also be sensitive.
      expect([tool.name, Boolean(tool.annotations.readOnlyHint && tool.sensitive)]).toEqual([tool.name, false]);
      const declared = tool.annotations.readOnlyHint ? "Read" : tool.sensitive ? "Sensitive write" : "Write";
      expect([tool.name, kinds.get(tool.name)]).toEqual([tool.name, declared]);
    }
  });

  it("declares every sending or destructive tool sensitive", () => {
    const loose = TOOLS.filter((tool) => (tool.action === "send" || tool.annotations.destructiveHint) && !tool.sensitive);
    expect(loose.map((tool) => tool.name)).toEqual([]);
  });

  it("names the tools that need approval in prose exactly as the catalog marks them", () => {
    const start = doc.indexOf("\n## Approving sensitive actions");
    expect(start).toBeGreaterThan(-1);
    const end = doc.indexOf("\n## ", start + 1);
    const section = doc.slice(start, end === -1 ? undefined : end);
    const named = [...section.matchAll(/`([a-z][a-z0-9_]*)`/g)].map(([, name]) => name);
    expect(named.sort()).toEqual(TOOLS.filter((tool) => tool.stepUp).map((tool) => tool.name).sort());
  });
});
