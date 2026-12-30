import type { Client } from "@modelcontextprotocol/client";
import { beforeEach, describe, expect, it } from "vitest";
import { accountResources, activeWaba, call, connect, errorOf, gatewayStub, grantToken, listedTools, makeActor, resetStubs, wabaIn } from "./helpers";
import { RELAY_ONLY_NOTE } from "../../src/tools/storage";
import { CONTENT, T0, relayTrafficFixture, trafficFixture } from "./traffic";

beforeEach(resetStubs);

const viewer = () => makeActor({ role: "viewer", actions: ["view"] });
const iso = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

async function list(client: Client, args: Record<string, unknown>) {
  const result = await call(client, "messages_list", args);
  expect(result.isError).toBeFalsy();
  return result.structuredContent as { messages: Record<string, unknown>[]; nextCursor: string | null; detail: string; nextTool: string | null };
}

const callsOf = async (method: string) => (await gatewayStub.calls()).filter((entry) => entry.method === method);

describe("messages_list", () => {
  it("lists outbound sends newest first with their status trail and Meta's error, and no content", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const result = await list(client, { direction: "outbound" });
    await client.close();

    expect(result.messages.map((row) => row.id)).toEqual([3, 2, 1]);
    expect(result.messages[2]).toEqual({
      id: 1,
      direction: "outbound",
      type: "template",
      messageId: "wamid.OUT1",
      phoneNumberId: "111",
      contact: "34600111222",
      at: iso(1),
      status: "sent",
      errorCode: null,
      errorTitle: null,
      template: "order_update",
      trail: [
        { type: "sent", at: new Date(T0 + 61_000).toISOString(), errorCode: null },
        { type: "delivered", at: iso(2), errorCode: null },
      ],
      deliveryId: null,
      forwardStatus: null,
    });
    expect(result.messages[1]).toMatchObject({ type: "text", status: "failed", errorCode: "131030", errorTitle: "Recipient phone number not in allowed list", messageId: null });
    expect(result).toMatchObject({ nextCursor: null, detail: "3 outbound messages on WABA waba-1.", nextTool: null });
    expect(JSON.stringify(result)).not.toContain(CONTENT);
  });

  it("follows one send by its wamid, as template_send_test points to", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const found = await list(client, { direction: "outbound", messageId: "wamid.OUT1" });
    const failed = await list(client, { direction: "outbound", messageId: "wamid.OUT3" });
    const missing = await list(client, { direction: "outbound", messageId: "wamid.NOPE" });
    await client.close();

    expect(found.messages.map((row) => row.messageId)).toEqual(["wamid.OUT1"]);
    expect(found.detail).toBe(`Latest receipt: delivered at ${iso(2)}.`);
    expect(failed.detail).toBe(`Latest receipt: failed at ${iso(3)}.`);
    expect(missing).toMatchObject({ messages: [], detail: "WABA waba-1 has no send with messageId wamid.NOPE." });
    expect((await callsOf("readOutboundMessage")).map((entry) => entry.accountId)).toEqual(["acct-a", "acct-a", "acct-a"]);
    expect(await callsOf("listOutbound")).toEqual([]);
  });

  it("puts a delivered after the sent of the same second, whichever arrived first", async () => {
    const traffic = trafficFixture();
    const at = T0 + 60_000;
    const receipt = (type: string) => ({ type, at, errorCode: null, deliveryStatus: null, deliveryAttempts: null });
    for (const row of traffic.outbound?.["waba-1"] ?? []) row.trail = [receipt("delivered"), receipt("sent")];
    await gatewayStub.seed("acct-a", traffic);
    const client = await connect(await grantToken(viewer()));
    const found = await list(client, { direction: "outbound", messageId: "wamid.OUT1" });
    await client.close();

    expect(found.detail).toBe(`Latest receipt: delivered at ${new Date(at).toISOString()}.`);
  });

  it("lists inbound events with the customer's number and their forward, pointing at a failed forward", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const result = await list(client, { direction: "inbound" });
    await client.close();

    expect(result.messages.map((row) => [row.id, row.type, row.messageId, row.contact, row.deliveryId, row.forwardStatus])).toEqual([
      [5, "scheduled_failed", null, "34600555666", null, null],
      [4, "reply", "wamid.IN4", "34600999888", null, null],
      [3, "failed", "wamid.OUT3", null, 12, "pending"],
      [2, "delivered", "wamid.OUT1", null, 11, "failed"],
      [1, "message", "wamid.IN1", "34600111222", 10, "delivered"],
    ]);
    // Meta's details never leave: a known code gets Meta's static title, an unknown one none.
    expect(result.messages[2]).toMatchObject({ errorCode: "131047", errorTitle: "Re-engagement message", trail: null, template: null });
    expect(result.messages[0]).toMatchObject({ errorCode: "999001", errorTitle: null });
    expect(result).toMatchObject({
      detail: "5 inbound messages on WABA waba-1. Some were not forwarded to the webhook. Call deliveries_list with status failed to see why and retry them.",
      nextTool: "deliveries_list",
    });
    expect(JSON.stringify(result)).not.toContain(CONTENT);
  });

  it("passes type and forward status to the gateway, and filters by contact, wamid and time here", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const delivered = await list(client, { direction: "inbound", type: "message", status: "delivered" });
    const byContact = await list(client, { direction: "outbound", contact: "+34 600 111 222" });
    const byWamid = await list(client, { direction: "inbound", messageId: "wamid.OUT3" });
    const window = await list(client, { direction: "outbound", since: iso(2), until: iso(2) });
    const images = await list(client, { direction: "outbound", type: "image" });
    await client.close();

    expect(delivered.messages.map((row) => row.id)).toEqual([1]);
    expect((await callsOf("listInbound"))[0]?.input).toMatchObject({ wabaId: "waba-1", type: "message", deliveryStatus: "delivered" });
    expect(byContact.messages.map((row) => row.id)).toEqual([3, 1]);
    expect(byWamid.messages.map((row) => row.id)).toEqual([3]);
    expect(window.messages.map((row) => row.id)).toEqual([2]);
    expect(images.messages.map((row) => row.id)).toEqual([3]);
  });

  it("applies the other filters to the send a wamid names", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const kept = await list(client, { direction: "outbound", messageId: "wamid.OUT1", phoneNumberId: "111", contact: "34600111222", since: iso(0), until: iso(1) });
    const misses = [
      await list(client, { direction: "outbound", messageId: "wamid.OUT1", contact: "34600999888" }),
      await list(client, { direction: "outbound", messageId: "wamid.OUT1", status: "failed" }),
      await list(client, { direction: "outbound", messageId: "wamid.OUT1", type: "text" }),
      await list(client, { direction: "outbound", messageId: "wamid.OUT1", since: iso(2) }),
      await list(client, { direction: "outbound", messageId: "wamid.OUT1", phoneNumberId: "222" }),
    ];
    await client.close();

    expect(kept.messages.map((row) => row.id)).toEqual([1]);
    for (const miss of misses) {
      expect(miss).toMatchObject({ messages: [], detail: "WABA waba-1 has no send with messageId wamid.OUT1 that matches the other filters." });
    }
  });

  it("refuses a window that ends before it starts, and a time without a timezone", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const backwards = errorOf(await call(client, "messages_list", { direction: "outbound", since: iso(2), until: iso(1) }));
    const local = await call(client, "messages_list", { direction: "outbound", since: "2026-12-01T09:00:00" });
    const offset = await list(client, { direction: "outbound", since: "2026-12-01T10:02:00+01:00" });
    const day = await list(client, { direction: "outbound", until: "2026-12-01" });
    await client.close();

    expect(backwards).toBe("since is after until. Call again with since before until.");
    expect(local.isError).toBe(true);
    expect(offset.messages.map((row) => row.id)).toEqual([3, 2]);
    expect(day.messages).toEqual([]);
  });

  it("ends a filtered page without a cursor when its last match is the oldest row", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const result = await list(client, { direction: "outbound", contact: "34600111222", limit: 2 });
    await client.close();

    expect(result.messages.map((row) => row.id)).toEqual([3, 1]);
    expect(result).toMatchObject({ nextCursor: null, detail: "2 outbound messages on WABA waba-1." });
  });

  it("pages with a cursor", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const first = await list(client, { direction: "outbound", limit: 2 });
    const second = await list(client, { direction: "outbound", limit: 2, cursor: first.nextCursor });
    await client.close();

    expect(first).toMatchObject({ nextCursor: "2", detail: "2 outbound messages on WABA waba-1. Pass nextCursor for older ones." });
    expect(first.messages.map((row) => row.id)).toEqual([3, 2]);
    expect(second.messages.map((row) => row.id)).toEqual([1]);
    expect(second.nextCursor).toBeNull();
  });

  it("stops a filtered scan after five reads and says how to go on", async () => {
    const fixture = trafficFixture();
    const row = fixture.outbound?.["waba-1"]?.[0];
    fixture.outbound = { "waba-1": Array.from({ length: 600 }, (_, index) => ({ ...row, id: index + 1, recipient: "34600000000" }) as never) };
    await gatewayStub.seed("acct-a", fixture);
    const client = await connect(await grantToken(viewer()));
    const result = await list(client, { direction: "outbound", contact: "34600111222" });
    await client.close();

    expect(result).toMatchObject({
      messages: [],
      nextCursor: "101",
      detail: "0 outbound messages on WABA waba-1. More rows were checked than one call reads; pass nextCursor to keep looking.",
    });
    expect(await callsOf("listOutbound")).toHaveLength(5);
  });

  it("refuses a status that does not apply to the direction", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const outbound = errorOf(await call(client, "messages_list", { direction: "outbound", status: "held" }));
    const inbound = errorOf(await call(client, "messages_list", { direction: "inbound", status: "sent" }));
    await client.close();

    expect(outbound).toBe('status "held" does not apply to outbound messages; use one of sent, failed.');
    expect(inbound).toBe('status "sent" does not apply to inbound messages; use one of pending, delivered, failed, held.');
  });

  it("refuses a WABA with no traffic yet", async () => {
    await gatewayStub.seed("acct-a", { resources: accountResources("acct-a", [wabaIn("pending", "waba-p", "acct-a", ["1"])]) });
    const client = await connect(await grantToken(viewer()));
    const text = errorOf(await call(client, "messages_list", { direction: "inbound" }));
    await client.close();

    expect(text).toBe("WABA waba-p is pending, not active, so it has no messages or forwards yet. Call numbers_list to see why and what to do.");
    expect(await callsOf("listInbound")).toEqual([]);
  });

  it("is listed for a viewer", async () => {
    const client = await connect(await grantToken(viewer()));
    expect(await listedTools(client)).toContain("messages_list");
    await client.close();
  });
});

describe("messages_list in a relay-only workspace", () => {
  it("lists the metadata that is kept, with no customer, and says why the rest is missing", async () => {
    await gatewayStub.seed("acct-a", relayTrafficFixture());
    const client = await connect(await grantToken(viewer()));
    const outbound = await list(client, { direction: "outbound" });
    const inbound = await list(client, { direction: "inbound" });
    const found = await list(client, { direction: "outbound", messageId: "wamid.OUT1" });
    const missing = await list(client, { direction: "outbound", messageId: "wamid.NOPE" });
    await client.close();

    expect(outbound.messages.map((row) => [row.messageId, row.contact, row.status, row.errorCode, row.template])).toEqual([
      ["wamid.OUT3", null, "sent", null, null],
      [null, null, "failed", "131030", null],
      ["wamid.OUT1", null, "sent", null, null],
    ]);
    expect(inbound.messages.map((row) => [row.type, row.messageId, row.contact])).toEqual([
      ["scheduled_failed", null, null],
      ["reply", "wamid.IN4", null],
      ["failed", "wamid.OUT3", null],
      ["delivered", "wamid.OUT1", null],
      ["message", "wamid.IN1", null],
    ]);
    expect(outbound.detail).toBe(`3 outbound messages on WABA waba-1. ${RELAY_ONLY_NOTE}`);
    expect(inbound).toMatchObject({ detail: expect.stringContaining(`5 inbound messages on WABA waba-1. ${RELAY_ONLY_NOTE} Some were not forwarded`), nextTool: "deliveries_list" });
    expect(found.detail).toBe(`Latest receipt: delivered at ${iso(2)}. ${RELAY_ONLY_NOTE}`);
    expect(missing.detail).toBe(`WABA waba-1 has no send with messageId wamid.NOPE. ${RELAY_ONLY_NOTE}`);
  });

  it.each([
    [{ direction: "outbound", contact: "34600111222" }, "outbound", "contact"],
    [{ direction: "outbound", contact: "34600111222", messageId: "wamid.OUT1" }, "outbound", "contact"],
    [{ direction: "inbound", contact: "34600111222" }, "inbound", "contact"],
    [{ direction: "outbound", type: "template" }, "outbound", "type"],
    [{ direction: "outbound", contact: "34600111222", type: "template" }, "outbound", "contact or type"],
  ])("refuses a filter on what is not kept instead of answering an empty list: %j", async (args, direction, field) => {
    await gatewayStub.seed("acct-a", relayTrafficFixture());
    const client = await connect(await grantToken(viewer()));
    const text = errorOf(await call(client, "messages_list", args));
    await client.close();

    expect(text).toBe(`${RELAY_ONLY_NOTE} So ${direction} messages cannot be filtered by ${field}; call again without ${field.includes(" or ") ? "them" : "it"}.`);
  });

  it("still filters inbound events by type", async () => {
    await gatewayStub.seed("acct-a", relayTrafficFixture());
    const client = await connect(await grantToken(viewer()));
    const result = await list(client, { direction: "inbound", type: "reply" });
    await client.close();

    expect(result.messages.map((row) => row.id)).toEqual([4]);
  });
});

describe("messages_list across workspaces", () => {
  it("refuses another workspace's WABA and wamid without reading or naming its data", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    await gatewayStub.seed("acct-b", { resources: accountResources("acct-b", [activeWaba("waba-b", "acct-b", ["900"])]) });
    const client = await connect(await grantToken(makeActor({ organizationId: "org-b", accountId: "acct-b" })));
    const texts = [
      errorOf(await call(client, "messages_list", { direction: "outbound", wabaId: "waba-1" })),
      errorOf(await call(client, "messages_list", { direction: "inbound", wabaId: "waba-1" })),
      errorOf(await call(client, "messages_list", { direction: "outbound", wabaId: "waba-1", messageId: "wamid.OUT1" })),
    ];
    const own = await list(client, { direction: "outbound", messageId: "wamid.OUT1" });
    await client.close();

    for (const text of texts) expect(text).toBe("WABA waba-1 is not connected to this workspace. Its WABAs are: waba-b. Call numbers_list to see them.");
    expect(own).toMatchObject({ messages: [], detail: "WABA waba-b has no send with messageId wamid.OUT1." });
    expect((await gatewayStub.calls()).filter((entry) => entry.accountId === "acct-a")).toEqual([]);
  });

  it("reads nothing foreign through a cursor taken from another workspace", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    await gatewayStub.seed("acct-b", { ...trafficFixture("acct-b", "waba-b"), inbound: { "waba-b": [] }, outbound: { "waba-b": [] } });
    const client = await connect(await grantToken(makeActor({ organizationId: "org-b", accountId: "acct-b" })));
    const inbound = await list(client, { direction: "inbound", cursor: "4" });
    const outbound = await list(client, { direction: "outbound", cursor: "3" });
    await client.close();

    expect([inbound.messages, outbound.messages]).toEqual([[], []]);
    expect((await gatewayStub.calls()).filter((entry) => entry.accountId === "acct-a")).toEqual([]);
  });
});
