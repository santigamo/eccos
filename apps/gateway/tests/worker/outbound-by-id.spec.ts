import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const ORG_ID = "org_by_id";
const org = { organizationId: ORG_ID, wabaId: TEST_WABA_ID };
const rpc = () => new GatewayRPC(createExecutionContext(), env);

beforeEach(async () => {
  await bootstrapAccount();
  await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PNID2" }]);
  await runInDurableObject(getControlPlaneStub(env), async (cp: EccosControlPlane) => {
    cp.sql.exec(
      "INSERT INTO organization_accounts (organization_id, account_id, status, created_at) VALUES (?, ?, 'active', ?)",
      ORG_ID,
      TEST_ACCOUNT_ID,
      Date.now(),
    );
  });
  await runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), async (i: EccosGateway) => {
    i.logOutbound("wamid.REPLY", "34600000001", "{}", "sent", null, "api", "PNID1");
    // A sibling phone's broadcast: far more than one page of newer rows.
    for (let n = 0; n < 60; n++) i.logOutbound(`wamid.B${n}`, `3460000${n}`, "{}", "sent", null, "api", "PNID9");
    i.ingest([{ type: "delivered", transportMessageId: "wamid.REPLY", at: 1_700_000_005_000 }]);
  });
  await runInDurableObject(getGatewayStubForWaba(env, "WABA_OTHER"), async (i: EccosGateway) => {
    i.logOutbound("wamid.FOREIGN", "34600000002", "{}", "sent", null, "api", "PNID2");
  });
});

afterEach(async () => {
  await reset();
});

describe("readOutboundMessage", () => {
  it("reads one row by its wamid, with its trail, however many rows are newer", async () => {
    const page = (await rpc().readOutbound(org, {})).data;
    expect(page.some((r) => r.transport_message_id === "wamid.REPLY")).toBe(false);

    const { scope, data } = await rpc().readOutboundMessage(org, { messageId: "wamid.REPLY" });
    expect(scope).toMatchObject({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID });
    expect(data).toMatchObject({ transport_message_id: "wamid.REPLY", status: "sent", phone_number_id: "PNID1" });
    expect(data?.trail?.map((e) => e.type)).toEqual(["delivered"]);
  });

  it("is null for a wamid the WABA has no row for", async () => {
    expect((await rpc().readOutboundMessage(org, { messageId: "wamid.NONE" })).data).toBeNull();
  });

  it("never reads another account's row", async () => {
    await expect(
      rpc().readOutboundMessage({ ...org, wabaId: "WABA_OTHER" }, { messageId: "wamid.FOREIGN" }),
    ).rejects.toThrow(/WABA "WABA_OTHER" is not owned by account/);
    expect((await rpc().readOutboundMessage(org, { messageId: "wamid.FOREIGN" })).data).toBeNull();
  });

  it("requires the WABA: an omitted or blank one never falls back to the account's default", async () => {
    await expect(rpc().readOutboundMessage({ organizationId: ORG_ID } as typeof org, { messageId: "wamid.REPLY" })).rejects.toThrow(
      "wabaId is required",
    );
    await expect(rpc().readOutboundMessage({ ...org, wabaId: " " }, { messageId: "wamid.REPLY" })).rejects.toThrow(
      "wabaId is required",
    );
  });

  it("requires a message id", async () => {
    await expect(rpc().readOutboundMessage(org, { messageId: " " })).rejects.toThrow("messageId is required");
  });

  it("is a point lookup on the transport index", async () => {
    await runInDurableObject(getGatewayStubForWaba(env, TEST_WABA_ID), async (i: EccosGateway) => {
      const plan = i.sql
        .exec(
          `EXPLAIN QUERY PLAN SELECT id, transport_message_id, recipient, phone_number_id, request, status, error, created_at
           FROM outbound_messages WHERE transport_message_id = ? ORDER BY id DESC LIMIT 1`,
          "x",
        )
        .toArray()
        .map((row) => String(row.detail));
      expect(plan.join(" ")).toContain("idx_outbound_transport");
    });
  });
});
