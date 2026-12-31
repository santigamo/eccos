import { beforeEach, describe, expect, it } from "vitest";
import listing from "../../server.json";
import { TOOLS as REGISTRY } from "../../src/tools";
import { connect, grantToken, makeActor, resetStubs } from "./helpers";

beforeEach(resetStubs);

const TOOLS = {
  api_key_create: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  api_key_revoke: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  api_keys_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  billing_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  connect_link_create: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  connect_session_create: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  connect_link_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  deliveries_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  deliveries_retry_failed: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  delivery_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  delivery_retry: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  held_events_replay: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  messages_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  number_recheck: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  numbers_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  number_reference_set: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  number_health_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  template_create: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  template_delete: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  template_edit: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  template_send_test: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  templates_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  webhook_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  webhook_resubscribe: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  workspace_get: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
};

describe("tool inventory", () => {
  it("lists every tool for an owner, with honest annotations", async () => {
    const client = await connect(await grantToken(makeActor()));
    const { tools } = await client.listTools();
    await client.close();

    expect(Object.fromEntries(tools.map(({ name, annotations: { title: _, ...hints } = {} }) => [name, hints]).sort())).toEqual(TOOLS);
    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(tool.annotations?.title).toBe(tool.title);
      expect(tool.description?.length ?? 0).toBeGreaterThan(120);
      expect(tool.outputSchema).toBeDefined();
    }
  });

  it("describes each tool by what it does: no other tool named, no order to the model", () => {
    for (const { name, description } of REGISTRY) {
      const others = REGISTRY.filter((tool) => tool.name !== name && description.includes(tool.name)).map((tool) => tool.name);
      expect([name, others]).toEqual([name, []]);
      expect(description, name).not.toMatch(/\b(you|your|call (it|this)|use it|run the|confirm (with|first))\b/i);
    }
  });

  it("introduces itself as the listing in server.json does", async () => {
    const client = await connect(await grantToken(makeActor()));
    const info = client.getServerVersion();
    await client.close();

    expect(info).toEqual({ name: "eccos", title: listing.title, version: listing.version, websiteUrl: listing.websiteUrl, icons: listing.icons });
  });

  it("gives every tool's success output a detail and a nextTool", () => {
    const shapes = REGISTRY.map((tool) => {
      const { detail, nextTool } = tool.outputSchema.shape as Record<string, { safeParse(value: unknown): { success: boolean } } | undefined>;
      return {
        tool: tool.name,
        detail: [detail?.safeParse("x").success, detail?.safeParse(undefined).success],
        nextTool: [nextTool?.safeParse("numbers_list").success, nextTool?.safeParse(null).success, nextTool?.safeParse(undefined).success],
      };
    });
    expect(shapes).toEqual(REGISTRY.map((tool) => ({ tool: tool.name, detail: [true, false], nextTool: [true, true, false] })));
  });

  it("audits every tool that is not read-only", () => {
    expect(REGISTRY.filter((tool) => tool.annotations.readOnlyHint !== true && !tool.audit).map((tool) => tool.name)).toEqual([]);
  });

  it("tells every client how to start, what URLs are for and that sends cost money", async () => {
    const client = await connect(await grantToken(makeActor()));
    const instructions = client.getInstructions();
    await client.close();

    expect(instructions).toMatch(/workspace_get first and follow its nextTool/);
    expect(instructions).toMatch(/URLs in results are for a person to open .*never fetch them/);
    expect(instructions).toMatch(/Sends reach real phones .* confirm with the person/);
  });

  it("names workspace_get in the instructions only to a connection that lists it", async () => {
    const client = await connect(await grantToken(makeActor({ actions: ["administer"] }), ["eccos:administer"]));
    const instructions = client.getInstructions();
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    await client.close();

    expect(names).not.toContain("workspace_get");
    expect(instructions).not.toMatch(/workspace_get/);
    expect(instructions).toMatch(/^Every result's detail and nextTool say what to do next\./);
  });

  it("takes no account or organization id in any input", async () => {
    const client = await connect(await grantToken(makeActor()));
    const { tools } = await client.listTools();
    await client.close();

    for (const tool of tools) {
      expect(Object.keys(tool.inputSchema.properties ?? {}).filter((key) => /account|organi[sz]ation|org|tenant/i.test(key))).toEqual([]);
    }
  });

  it("puts exactly the design § 3.3 step-up tools behind elevation", async () => {
    const client = await connect(await grantToken(makeActor()));
    const { tools } = await client.listTools();
    await client.close();

    const approvalShaped = tools.filter((tool) => JSON.stringify(tool.outputSchema).includes("approval_required")).map((tool) => tool.name);
    expect(approvalShaped.sort()).toEqual(["api_key_create", "api_key_revoke", "connect_link_create", "connect_session_create", "webhook_resubscribe"]);
  });

  it("lists only the view tools for a viewer whose token carries every scope", async () => {
    const client = await connect(await grantToken(makeActor({ role: "viewer", actions: ["view"] })));
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    await client.close();

    expect(names).toEqual(["deliveries_list", "delivery_get", "messages_list", "number_health_get", "numbers_list", "templates_list", "workspace_get"]);
  });
});
