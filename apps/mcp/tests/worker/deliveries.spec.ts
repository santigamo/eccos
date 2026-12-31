import type { Client } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  METADATA_URL,
  accountResources,
  activeWaba,
  call,
  connect,
  errorOf,
  gatewayStub,
  grantToken,
  listedTools,
  makeActor,
  postMcp,
  resetStubs,
  toolsCall,
} from "./helpers";
import { RELAY_ONLY_NOTE } from "../../src/tools/storage";
import { CONTENT, T0, relayTrafficFixture, trafficFixture } from "./traffic";

let logLines: string[] = [];

beforeEach(async () => {
  await resetStubs();
  logLines = [];
  vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
    logLines.push(args.map(String).join(" "));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const viewer = () => makeActor({ role: "viewer", actions: ["view"] });
const operator = () => makeActor({ role: "operator", actions: ["view", "operate"] });
const iso = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const audits = () => logLines.map((line) => JSON.parse(line) as Record<string, unknown>).filter((line) => line.area === "audit");
const callsOf = async (method: string) => (await gatewayStub.calls()).filter((entry) => entry.method === method);

async function structuredOf(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await call(client, name, args);
  expect(result.isError).toBeFalsy();
  return result.structuredContent as Record<string, unknown>;
}

describe("deliveries_list", () => {
  it("lists forwards newest first with the error class, the event types and no payload", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "deliveries_list");
    await client.close();

    const rows = result.deliveries as Record<string, unknown>[];
    expect(rows.map((row) => row.id)).toEqual([14, 13, 12, 11, 10]);
    expect(rows[3]).toEqual({
      id: 11,
      phoneNumberId: "111",
      status: "failed",
      attempts: 6,
      lastHttpStatus: 500,
      error: "http_error",
      createdAt: iso(2),
      finishedAt: iso(30),
      nextAttemptAt: null,
      events: { delivered: 1 },
      retryable: true,
    });
    expect(rows[2]).toMatchObject({ status: "pending", error: "timeout", lastHttpStatus: null, nextAttemptAt: iso(40) });
    expect(rows[1]).toMatchObject({ status: "failed", error: "unreachable", events: {}, retryable: false });
    expect(rows[0]).toMatchObject({ status: "held", events: { message: 1, reply: 1 } });
    expect(result).toMatchObject({
      nextCursor: null,
      detail:
        "5 forwards on WABA waba-1. Call delivery_retry with a failed id once the webhook answers 2xx. Call deliveries_retry_failed to retry every failure in a time window.",
      nextTool: "delivery_retry",
    });
    expect(JSON.stringify(result)).not.toContain(CONTENT);
  });

  it("filters by status and pages with a cursor", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const failed = await structuredOf(client, "deliveries_list", { status: "failed", limit: 1 });
    const older = await structuredOf(client, "deliveries_list", { status: "failed", limit: 1, cursor: failed.nextCursor });
    await client.close();

    expect((failed.deliveries as { id: number }[]).map((row) => row.id)).toEqual([13]);
    expect(failed.nextCursor).toBe("13");
    expect((older.deliveries as { id: number }[]).map((row) => row.id)).toEqual([11]);
    expect((await callsOf("listDeliveries"))[0]?.input).toEqual({ wabaId: "waba-1", status: "failed", limit: 1 });
  });

  it("tells a viewer what retrying needs instead of naming a tool it cannot call", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const result = await structuredOf(client, "deliveries_list");
    await client.close();

    expect(result).toMatchObject({
      detail:
        "5 forwards on WABA waba-1. This connection acts for a viewer, and operate needs an operator or above in this workspace. Ask such a person to do this in the Eccos console.",
      nextTool: null,
    });
  });
});

describe("delivery_get", () => {
  it("returns one forward with the wamids it carried, and points a failed one at delivery_retry", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "delivery_get", { deliveryId: 11 });
    await client.close();

    expect(result).toEqual({
      wabaId: "waba-1",
      delivery: expect.objectContaining({ id: 11, status: "failed", messageIds: ["wamid.OUT1"] }),
      detail: "Every attempt failed. Call delivery_retry with a failed id once the webhook answers 2xx.",
      nextTool: "delivery_retry",
    });
  });

  it("points held events at held_events_replay for an owner, and says a redacted one cannot be retried", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(makeActor()));
    const held = await structuredOf(client, "delivery_get", { deliveryId: 14 });
    const redacted = await structuredOf(client, "delivery_get", { deliveryId: 13 });
    await client.close();

    expect(held).toMatchObject({ nextTool: "held_events_replay", delivery: { messageIds: ["wamid.IN5", "wamid.IN6"] } });
    expect(redacted).toMatchObject({ detail: "Every attempt failed, and Eccos no longer keeps its events, so it cannot be retried.", nextTool: null, delivery: { messageIds: [] } });
    expect(JSON.stringify([held, redacted])).not.toContain(CONTENT);
  });

  it("names each wamid once when a batch carries several statuses of one send", async () => {
    const fixture = trafficFixture();
    const row = fixture.deliveries?.["waba-1"]?.find((candidate) => candidate.id === 11);
    if (row) row.payload = JSON.stringify({ events: [{ type: "delivered", transportMessageId: "wamid.OUT1" }, { type: "read", transportMessageId: "wamid.OUT1" }] });
    await gatewayStub.seed("acct-a", fixture);
    const client = await connect(await grantToken(viewer()));
    const result = await structuredOf(client, "delivery_get", { deliveryId: 11 });
    await client.close();

    expect(result).toMatchObject({ delivery: { messageIds: ["wamid.OUT1"], events: { delivered: 1, read: 1 } } });
  });

  it("refuses an id the WABA does not have", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(viewer()));
    const text = errorOf(await call(client, "delivery_get", { deliveryId: 99 }));
    await client.close();

    expect(text).toBe("WABA waba-1 has no forward 99. Call deliveries_list to see its ids.");
  });
});

describe("delivery_retry", () => {
  it("queues a failed forward again, audited with the WABA and the id", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const actor = operator();
    const client = await connect(await grantToken(actor, ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "delivery_retry", { deliveryId: 11 });
    const after = await structuredOf(client, "delivery_get", { deliveryId: 11 });
    await client.close();

    expect(result).toEqual({
      status: "queued",
      wabaId: "waba-1",
      deliveryId: 11,
      previousStatus: "failed",
      detail: "Queued for another attempt. Call delivery_get with this id in a minute to see whether it landed.",
      nextTool: "delivery_get",
    });
    expect(after).toMatchObject({ delivery: { status: "pending", attempts: 0 } });
    expect(audits()).toEqual([
      expect.objectContaining({
        action: "delivery_retry",
        actorUserId: actor.userId,
        accountId: "acct-a",
        resource: { wabaId: "waba-1", deliveryId: 11 },
        outcome: "success",
        detail: "failed",
      }),
    ]);
  });

  it("does not send a delivered forward again", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const text = errorOf(await call(client, "delivery_retry", { deliveryId: 10 }));
    const after = await structuredOf(client, "delivery_get", { deliveryId: 10 });
    await client.close();

    expect(text).toBe(
      "Forward 10 is delivered, so it is not sent again: that would put a second copy in the customer's system. Only a failed forward is retried.",
    );
    expect(after).toMatchObject({ delivery: { status: "delivered" } });
    expect(audits().map((line) => [line.outcome, line.detail])).toEqual([["failed", "delivered"]]);
  });

  it("does not retry a pending forward, which the drain may deliver at any moment", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const text = errorOf(await call(client, "delivery_retry", { deliveryId: 12 }));
    await client.close();

    expect(text).toBe(
      "Forward 12 is pending, so it is not sent again: that would put a second copy in the customer's system. Only a failed forward is retried.",
    );
    expect(audits().map((line) => [line.outcome, line.detail])).toEqual([["failed", "pending"]]);
  });

  it("refuses a missing or redacted forward, audited as failed", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const missing = errorOf(await call(client, "delivery_retry", { deliveryId: 99 }));
    const redacted = errorOf(await call(client, "delivery_retry", { deliveryId: 13 }));
    await client.close();

    expect(missing).toBe("WABA waba-1 has no forward 99. Call deliveries_list to see its ids.");
    expect(redacted).toBe("Forward 13 cannot be retried: Eccos no longer keeps its events, so only its metadata remains.");
    expect(audits().map((line) => [line.outcome, line.detail, line.resource])).toEqual([
      ["failed", "not_found", { wabaId: "waba-1", deliveryId: 99 }],
      ["failed", "redacted", { wabaId: "waba-1", deliveryId: 13 }],
    ]);
  });
});

describe("delivery_retry on a held forward", () => {
  it("is refused for an operator, who cannot release what a paused workspace held, and the forward stays held", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const text = errorOf(await call(client, "delivery_retry", { deliveryId: 14 }));
    const after = await structuredOf(client, "delivery_get", { deliveryId: 14 });
    await client.close();

    expect(text).toBe(
      "Forward 14 is held while the workspace is paused for billing, so it cannot be retried on its own. This connection acts for an operator, and administer needs an admin or above in this workspace. Ask such a person to do this in the Eccos console.",
    );
    expect(after).toMatchObject({ delivery: { status: "held" } });
    expect(audits().map((line) => [line.outcome, line.detail, line.resource])).toEqual([["failed", "held", { wabaId: "waba-1", deliveryId: 14 }]]);
  });

  it("points an owner at held_events_replay", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(makeActor()));
    const text = errorOf(await call(client, "delivery_retry", { deliveryId: 14 }));
    await client.close();

    expect(text).toBe(
      "Forward 14 is held while the workspace is paused for billing, so it cannot be retried on its own. Once the workspace is resumed, call held_events_replay to forward what it held.",
    );
  });
});

describe("deliveries_retry_failed", () => {
  it("queues the failures inside the window and counts the redacted ones", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const result = await structuredOf(client, "deliveries_retry_failed", { from: iso(0), to: iso(10) });
    const held = await structuredOf(client, "delivery_get", { deliveryId: 14 });
    await client.close();

    expect(result).toEqual({
      status: "queued",
      wabaId: "waba-1",
      requeued: 1,
      skippedRedacted: 1,
      detail: "1 failed forward queued again; 1 could not be, as Eccos no longer keeps their events. Call deliveries_list in a minute to see them land.",
      nextTool: "deliveries_list",
    });
    expect((await callsOf("retryFailedDeliveries"))[0]?.input).toEqual({ from: T0, to: T0 + 600_000 });
    // Only failed forwards move: the held one inside the window stays held.
    expect(held).toMatchObject({ delivery: { status: "held" } });
    expect(audits()).toEqual([
      expect.objectContaining({
        action: "deliveries_retry_failed",
        resource: { wabaId: "waba-1", from: iso(0), to: iso(10), requeued: 1, skippedRedacted: 1 },
        outcome: "success",
      }),
    ]);
  });

  it("refuses a window that ends before it starts or spans more than 30 days, and a time that is not one", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const backwards = errorOf(await call(client, "deliveries_retry_failed", { from: iso(10), to: iso(0) }));
    const tooLong = errorOf(await call(client, "deliveries_retry_failed", { from: iso(0), to: iso(30 * 24 * 60 + 1) }));
    const garbage = await call(client, "deliveries_retry_failed", { from: "yesterday", to: iso(0) });
    const local = await call(client, "deliveries_retry_failed", { from: "2026-12-01T09:00:00", to: iso(10) });
    await client.close();

    expect(backwards).toBe("from is after to. Call again with from before to.");
    expect(tooLong).toBe("The window spans more than 30 days. Call again with at most 30 days between from and to, one window at a time.");
    expect(garbage.isError).toBe(true);
    expect(local.isError).toBe(true);
    expect(await callsOf("retryFailedDeliveries")).toEqual([]);
    expect(audits().map((line) => line.detail)).toEqual(["invalid_window", "window_too_long"]);
  });

  it("audits the window in one ISO form, whatever offset the call used", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    await structuredOf(client, "deliveries_retry_failed", { from: "2026-12-01T10:00:00+01:00", to: "2026-12-02" });
    await client.close();

    expect(audits()[0]).toMatchObject({ resource: { wabaId: "waba-1", from: iso(0), to: "2026-12-02T00:00:00.000Z" } });
  });
});

describe("held_events_replay", () => {
  it("forwards the held events for an owner, audited with the count", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const client = await connect(await grantToken(makeActor()));
    const result = await structuredOf(client, "held_events_replay");
    await client.close();

    expect(result).toEqual({ status: "queued", replayed: 2, detail: "2 held events queued for the webhook.", nextTool: null });
    expect(audits()).toEqual([expect.objectContaining({ action: "held_events_replay", resource: { replayed: 2 }, outcome: "success" })]);
  });

  it("sends a paused workspace to billing first", async () => {
    await gatewayStub.seed("acct-a", { ...trafficFixture(), replayHeld: { ok: false, code: "subscription_required" } });
    const client = await connect(await grantToken(makeActor()));
    const text = errorOf(await call(client, "held_events_replay"));
    await client.close();

    expect(text).toBe(
      "The workspace is still paused for billing, so held events would only be held again. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them. Once they have, call billing_get to confirm.",
    );
    expect(audits()).toEqual([expect.objectContaining({ outcome: "failed", detail: "subscription_required", resource: { replayed: null } })]);
  });
});

describe("held_events_replay on a suspended workspace", () => {
  it("says only Eccos support can lift it, audited with the code", async () => {
    await gatewayStub.seed("acct-a", { ...trafficFixture(), replayHeld: { ok: false, code: "account_suspended" } });
    const client = await connect(await grantToken(makeActor()));
    const text = errorOf(await call(client, "held_events_replay"));
    await client.close();

    expect(text).toBe("Eccos suspended this workspace, so nothing is forwarded. The person should contact Eccos support.");
    expect(audits()).toEqual([expect.objectContaining({ outcome: "failed", detail: "account_suspended" })]);
  });
});

describe("delivery tools in a relay-only workspace", () => {
  beforeEach(() => gatewayStub.seed("acct-a", relayTrafficFixture()));

  it("the reads say why a forward's events are missing", async () => {
    const client = await connect(await grantToken(viewer()));
    const listed = await structuredOf(client, "deliveries_list", { status: "delivered" });
    const delivered = await structuredOf(client, "delivery_get", { deliveryId: 10 });
    const emptied = await structuredOf(client, "delivery_get", { deliveryId: 13 });
    await client.close();

    expect(listed).toMatchObject({ deliveries: [{ id: 10, events: {}, retryable: false }], detail: `1 forward on WABA waba-1. ${RELAY_ONLY_NOTE}` });
    expect(delivered).toMatchObject({ delivery: { messageIds: [] }, detail: `The webhook answered 2xx. Eccos no longer keeps its events. ${RELAY_ONLY_NOTE}` });
    expect(emptied.detail).toBe(`Every attempt failed, and Eccos no longer keeps its events, so it cannot be retried. ${RELAY_ONLY_NOTE}`);
  });

  it("the retries still queue what is left, and say why the rest cannot be retried", async () => {
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const refused = errorOf(await call(client, "delivery_retry", { deliveryId: 13 }));
    const window = await structuredOf(client, "deliveries_retry_failed", { from: iso(0), to: iso(10) });
    await client.close();

    expect(refused).toBe(`Forward 13 cannot be retried: Eccos no longer keeps its events, so only its metadata remains. ${RELAY_ONLY_NOTE}`);
    expect(window).toMatchObject({
      requeued: 1,
      skippedRedacted: 1,
      detail: `1 failed forward queued again; 1 could not be, as Eccos no longer keeps their events. ${RELAY_ONLY_NOTE} Call deliveries_list in a minute to see them land.`,
    });
  });
});

describe("when the storage mode cannot be read", () => {
  it("a retry that already queued still says how many", async () => {
    await gatewayStub.seed("acct-a", relayTrafficFixture());
    await gatewayStub.fail("getStorageMode", "unavailable");
    const client = await connect(await grantToken(operator(), ["eccos:view", "eccos:operate"]));
    const window = await structuredOf(client, "deliveries_retry_failed", { from: iso(0), to: iso(10) });
    await client.close();

    expect(window).toMatchObject({ requeued: 1, skippedRedacted: 1 });
  });
});

describe("roles and scopes", () => {
  it("lists the reads for a viewer and the retries for an operator, and replay only for an admin or owner", async () => {
    const viewerClient = await connect(await grantToken(viewer()));
    const operatorClient = await connect(await grantToken(makeActor({ role: "operator", actions: ["view", "operate", "send"] })));
    const viewerTools = await listedTools(viewerClient);
    const operatorTools = await listedTools(operatorClient);
    await viewerClient.close();
    await operatorClient.close();

    expect(viewerTools.filter((name) => /deliver|held/.test(name))).toEqual(["deliveries_list", "delivery_get"]);
    expect(operatorTools.filter((name) => /deliver|held/.test(name))).toEqual(["deliveries_list", "deliveries_retry_failed", "delivery_get", "delivery_retry"]);
  });

  it("refuses a retry for a viewer as an audited tool error, and challenges a grant without eccos:operate", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    const refused = await postMcp(toolsCall("delivery_retry", { deliveryId: 11 }), { token: await grantToken(viewer()) });
    const body = (await refused.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]?.text).toMatch(/acts for a viewer, and operate needs an operator/);

    const challenged = await postMcp(toolsCall("delivery_retry", { deliveryId: 11 }), { token: await grantToken(makeActor(), ["eccos:view"]) });
    expect(challenged.status).toBe(403);
    expect(challenged.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:operate", resource_metadata="${METADATA_URL}"`,
    );
    expect(await callsOf("retryDelivery")).toEqual([]);
  });
});

describe("delivery tools across workspaces", () => {
  it("refuse another workspace's WABA, and read only their own WABA's delivery ids", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    await gatewayStub.seed("acct-b", { resources: accountResources("acct-b", [activeWaba("waba-b", "acct-b", ["900"])]), deliveries: { "waba-b": [] } });
    const client = await connect(await grantToken(makeActor({ organizationId: "org-b", accountId: "acct-b", elevatedUntil: Date.now() + 600_000 })));
    const foreign = { wabaId: "waba-1" };
    const texts = [
      errorOf(await call(client, "deliveries_list", foreign)),
      errorOf(await call(client, "delivery_get", { ...foreign, deliveryId: 11 })),
      errorOf(await call(client, "delivery_retry", { ...foreign, deliveryId: 11 })),
      errorOf(await call(client, "deliveries_retry_failed", { ...foreign, from: iso(0), to: iso(10) })),
    ];
    const ownGet = errorOf(await call(client, "delivery_get", { deliveryId: 11 }));
    const ownRetry = errorOf(await call(client, "delivery_retry", { deliveryId: 11 }));
    const replay = await structuredOf(client, "held_events_replay");
    await client.close();

    for (const text of texts) expect(text).toBe("WABA waba-1 is not connected to this workspace. Its WABAs are: waba-b. Call numbers_list to see them.");
    expect(ownGet).toBe("WABA waba-b has no forward 11. Call deliveries_list to see its ids.");
    expect(ownRetry).toBe("WABA waba-b has no forward 11. Call deliveries_list to see its ids.");
    expect(replay).toMatchObject({ replayed: 0, detail: "Nothing was held." });
    expect((await gatewayStub.calls()).filter((entry) => entry.accountId === "acct-a")).toEqual([]);
  });

  it("read nothing foreign through a cursor taken from another workspace", async () => {
    await gatewayStub.seed("acct-a", trafficFixture());
    await gatewayStub.seed("acct-b", { resources: accountResources("acct-b", [activeWaba("waba-b", "acct-b", ["900"])]), deliveries: { "waba-b": [] } });
    const client = await connect(await grantToken(makeActor({ organizationId: "org-b", accountId: "acct-b" })));
    const result = await structuredOf(client, "deliveries_list", { cursor: "15" });
    await client.close();

    expect(result).toMatchObject({ wabaId: "waba-b", deliveries: [], nextCursor: null });
    expect((await gatewayStub.calls()).filter((entry) => entry.accountId === "acct-a")).toEqual([]);
  });
});
