import { beforeEach, describe, expect, it } from "vitest";
import { connect, grantToken, makeActor, resetStubs } from "./helpers";

beforeEach(resetStubs);

/**
 * tools/list is in every agent's context on every turn. Measured as JSON characters: 49,534 for
 * the first 20 tools before the descriptions were trimmed, 41,669 after, 41,801 once webhook_get read
 * the account's webhook, 52,986 with the six message and delivery tools. Raise a ceiling only
 * for a reason a tool's caller needs.
 */
const TOTAL_CEILING = 53_000;
const TOOL_CEILING = 3_900;

describe("tools/list size", () => {
  it("stays under its ceilings, per tool and in total", async () => {
    const client = await connect(await grantToken(makeActor()));
    const { tools } = await client.listTools();
    await client.close();

    expect(tools.filter((tool) => JSON.stringify(tool).length > TOOL_CEILING).map((tool) => tool.name)).toEqual([]);
    expect(JSON.stringify(tools).length).toBeLessThanOrEqual(TOTAL_CEILING);
  });
});
