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

  it("labels a tool Read exactly when it is read-only, and Sensitive write when it needs approval, is destructive, sends or forwards", () => {
    const kinds = new Map(rows().map((row) => [row.name, row.kind]));
    for (const tool of TOOLS) {
      const kind = kinds.get(tool.name);
      expect([tool.name, kind === "Read"]).toEqual([tool.name, tool.annotations.readOnlyHint === true]);
      // `send` reaches a real person; a writing `operate` tool forwards stored events to the customer's system.
      const sensitive =
        tool.stepUp || tool.annotations.destructiveHint || tool.action === "send" || (tool.action === "operate" && !tool.annotations.readOnlyHint);
      if (sensitive) expect([tool.name, kind]).toEqual([tool.name, "Sensitive write"]);
    }
  });

  it("names the sensitive tools in prose exactly as the catalog marks them", () => {
    const start = doc.indexOf("\n## Approving sensitive actions");
    expect(start).toBeGreaterThan(-1);
    const end = doc.indexOf("\n## ", start + 1);
    const section = doc.slice(start, end === -1 ? undefined : end);
    const named = [...section.matchAll(/`([a-z][a-z0-9_]*)`/g)].map(([, name]) => name);
    expect(named.sort()).toEqual(TOOLS.filter((tool) => tool.stepUp).map((tool) => tool.name).sort());
  });
});
