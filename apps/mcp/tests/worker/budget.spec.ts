import { beforeEach, describe, expect, it } from "vitest";
import { connect, grantToken, makeActor, resetStubs } from "./helpers";

beforeEach(resetStubs);

/**
 * Measured as JSON characters, for an owner who sees all 26 tools. An LLM host sends each tool's
 * name, title, description, inputSchema and annotations to the model on every turn: 25,395 with the
 * six message and delivery tools. outputSchema stays on the wire for typed and code-mode clients
 * (design § 4), so the full tools/list is held to a looser ceiling: 53,028 then. Raise a ceiling
 * only for a reason a tool's caller needs. The prompt's rose by 1,100 for the title repeated in
 * annotations, where Claude's directory looks for it.
 */
const PROMPT_CEILING = 26_600;
const TOTAL_CEILING = 58_500;
const TOOL_CEILING = 3_900;

describe("tools/list size", () => {
  it("stays under its ceilings: what the model reads, per tool and in total", async () => {
    const client = await connect(await grantToken(makeActor()));
    const { tools } = await client.listTools();
    await client.close();
    const prompt = tools.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));

    expect(JSON.stringify(prompt).length).toBeLessThanOrEqual(PROMPT_CEILING);
    expect(tools.filter((tool) => JSON.stringify(tool).length > TOOL_CEILING).map((tool) => tool.name)).toEqual([]);
    expect(JSON.stringify(tools).length).toBeLessThanOrEqual(TOTAL_CEILING);
  });
});
