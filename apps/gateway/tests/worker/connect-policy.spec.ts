import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import type { EccosControlPlane } from "../../src/control-plane";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import {
  bootstrapAccount,
  gatewayStub,
  holdAlarms,
  metaEnvelope,
  runAlarm,
  SUBSCRIBER_URL,
  TEST_ACCOUNT_ID,
  TEST_WABA_ID,
} from "./helpers";

const NEW_WABA = "WABA_NEW";
const TOKEN = "EAAtestwabatoken0000000000policy";

function cp<T>(fn: (instance: EccosControlPlane) => T | Promise<T>): Promise<T> {
  return runInDurableObject(getControlPlaneStub(env), fn);
}

function rpc(): GatewayRPC {
  return new GatewayRPC(createExecutionContext(), env);
}

/** Meta with one own-app token that reaches NEW_WABA and its one phone. */
function mockGraph() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/oauth/access_token")) {
      return new Response(JSON.stringify({ access_token: "business-token" }), { status: 200 });
    }
    if (url.includes("/debug_token")) {
      return new Response(
        JSON.stringify({
          data: {
            app_id: "test-app-id",
            is_valid: true,
            granular_scopes: [{ scope: "whatsapp_business_management", target_ids: [NEW_WABA] }],
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes(`/${NEW_WABA}/phone_numbers`)) {
      return new Response(JSON.stringify({ data: [{ id: "PN_NEW", display_phone_number: "+34600000001" }] }), {
        status: 200,
      });
    }
    if (url.includes("/messages")) {
      return new Response(JSON.stringify({ messages: [{ id: "wamid.SENT" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });
}

async function expectNothingNew() {
  await cp((i) => {
    expect(i.sql.exec("SELECT waba_id FROM wabas").toArray()).toEqual([{ waba_id: TEST_WABA_ID }]);
    expect(i.sql.exec("SELECT phone_number_id FROM phones").toArray()).toEqual([{ phone_number_id: "PNID1" }]);
  });
}

function pendingInput(wabaId: string, phones: string[], token = "tenant-token") {
  return {
    accountId: TEST_ACCOUNT_ID,
    wabaId,
    metaAccessToken: token,
    callbackUrl: "https://gateway.example/webhooks/meta",
    phones: phones.map((phoneNumberId) => ({ phoneNumberId })),
  };
}

let apiKey = "";

function v1(method: string, path: string, body: unknown): Promise<Response> {
  return exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const sendText = () => v1("POST", "/messages", { to: "34600000000", type: "text", text: { body: "hi" } });

/** A message, a message on a named phone, a broadcast and a scheduled send. */
async function everySend(): Promise<Response[]> {
  const template = { name: "promo", language: { code: "es" } };
  return [
    await sendText(),
    await v1("POST", "/phones/PNID1/messages", { to: "34600000000", type: "text", text: { body: "hi" } }),
    await v1("POST", "/broadcasts", { template, recipients: [{ to: "34600000000" }] }),
    await v1("PUT", "/scheduled/appt-1", { to: "34600000000", template, sendAt: Date.now() + 3_600_000 }),
  ];
}

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await holdAlarms();
});

afterEach(async () => {
  delete (env as { CONNECT_POLICY_DEFAULT?: string }).CONNECT_POLICY_DEFAULT;
  vi.restoreAllMocks();
  await reset();
});

describe("billing off (self-host)", () => {
  it("is open with no var and no stored policy, and many numbers connect", async () => {
    await cp(async (i) => {
      await i.beginWabaProvisioningBatch([
        pendingInput("WABA_A", ["PN_A1", "PN_A2", "PN_A3"]),
        pendingInput("WABA_B", ["PN_B1", "PN_B2"]),
      ]);
      await i.registerWaba({ ...pendingInput("WABA_C", ["PN_C1"]), provisioningStatus: "active" });
      const resources = i.listAccountResources(TEST_ACCOUNT_ID);
      expect(resources.account).toMatchObject({ billingStatus: "open", canAddNumber: true });
      expect(resources.phones).toHaveLength(7);
      expect(i.getAccountBilling(TEST_ACCOUNT_ID)).toEqual({
        billingStatus: "open",
        explicitStatus: false,
        customerId: null,
        subscriptionId: null,
      });
      expect(i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "open" }).explicitStatus).toBe(true);
      expect(i.listBilledAccounts()).toEqual([]);
    });
  });
});

describe("billing status closed", () => {
  beforeEach(async () => {
    await cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed" }));
  });

  it("the Embedded Signup callback refuses a new number", async () => {
    mockGraph();
    const { url, state } = await rpc().startConnectForAccountId(TEST_ACCOUNT_ID, "https://app.eccos.chat/numbers");
    const handoff = await exports.default.fetch(url, { redirect: "manual" });
    const res = await exports.default.fetch(
      `https://gateway.example/connect?code=oauth-code&state=${encodeURIComponent(state)}`,
      { headers: { cookie: handoff.headers.getSetCookie().join("; ") }, redirect: "manual" },
    );
    expect(res.status).toBe(303);
    expect(new URL(res.headers.get("location") ?? "").searchParams.get("connectError")).toBe(
      "subscription_required",
    );
    await expectNothingNew();
  });

  it("/connect/exchange refuses a new number", async () => {
    mockGraph();
    await cp((i) => i.startConnectState("state-closed", TEST_ACCOUNT_ID, Date.now() + 60_000));
    const res = await exports.default.fetch("https://example.com/connect/exchange", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ code: "oauth-code", state: "state-closed" }),
    });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ ok: false, code: "subscription_required" });
    await expectNothingNew();
  });

  it("a pasted token refuses a new number", async () => {
    mockGraph();
    expect(await rpc().connectWabaWithToken(TEST_ACCOUNT_ID, TOKEN)).toMatchObject({
      ok: false,
      code: "subscription_required",
    });
    await expectNothingNew();
  });

  it("the admin route answers 402 for a new number", async () => {
    const res = await exports.default.fetch(`https://example.com/v1/accounts/${TEST_ACCOUNT_ID}/wabas`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.ECCOS_ADMIN_API_KEY}` },
      body: JSON.stringify({ wabaId: NEW_WABA, meta_access_token: "token", phones: [{ phoneNumberId: "PN_NEW" }] }),
    });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ ok: false, code: "subscription_required" });
    await expectNothingNew();
  });

  it("a new phone on an existing WABA is left out, and the phone it had is re-registered", async () => {
    await cp(async (i) => {
      const result = await i.registerWaba({
        ...pendingInput(TEST_WABA_ID, ["PNID1", "PNID2"], "fresh-token"),
        provisioningStatus: "active",
      });
      expect(result.phones.map((phone) => phone.phoneNumberId)).toEqual(["PNID1"]);
      expect(result.refusedPhones?.map((phone) => phone.phoneNumberId)).toEqual(["PNID2"]);
      expect(result.waba.metaAccessToken).toBe("fresh-token");
    });
    await expectNothingNew();
  });

  it("a reconnect that swaps the number for a new one keeps the old one and adds nothing", async () => {
    await cp(async (i) => {
      const result = await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PN_SWAP"]));
      expect(result.refusedPhones?.map((phone) => phone.phoneNumberId)).toEqual(["PN_SWAP"]);
    });
    await expectNothingNew();
  });

  it("a new WABA with no phone is refused too", async () => {
    await cp(async (i) => {
      await expect(i.beginWabaProvisioning(pendingInput(NEW_WABA, []))).rejects.toThrow("subscription required");
    });
    await expectNothingNew();
  });

  it("a token that sees the existing WABA and a new one refreshes the first and leaves out the second", async () => {
    const graph = mockGraph();
    graph.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/oauth/access_token")) {
        return new Response(JSON.stringify({ access_token: "refreshed-token" }), { status: 200 });
      }
      if (url.includes("/debug_token")) {
        return new Response(
          JSON.stringify({
            data: { granular_scopes: [{ scope: "whatsapp_business_management", target_ids: [TEST_WABA_ID, NEW_WABA] }] },
          }),
          { status: 200 },
        );
      }
      if (url.includes(`/${TEST_WABA_ID}/phone_numbers`)) {
        return new Response(JSON.stringify({ data: [{ id: "PNID1", display_phone_number: "+34600000000" }] }), { status: 200 });
      }
      if (url.includes(`/${NEW_WABA}/phone_numbers`)) {
        return new Response(JSON.stringify({ data: [{ id: "PN_NEW", display_phone_number: "+34600000001" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    const { url, state } = await rpc().startConnectForAccountId(TEST_ACCOUNT_ID, "https://app.eccos.chat/numbers");
    const handoff = await exports.default.fetch(url, { redirect: "manual" });
    const res = await exports.default.fetch(
      `https://gateway.example/connect?code=oauth-code&state=${encodeURIComponent(state)}`,
      { headers: { cookie: handoff.headers.getSetCookie().join("; ") }, redirect: "manual" },
    );
    expect(new URL(res.headers.get("location") ?? "").searchParams.get("connectError")).toBe("subscription_required");
    await expectNothingNew();
    await cp(async (i) => {
      expect((await i.getWabaRecord(TEST_ACCOUNT_ID, TEST_WABA_ID))?.metaAccessToken).toBe("refreshed-token");
    });
  });

  it("re-registering an existing number succeeds", async () => {
    await cp(async (i) => {
      const again = await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"));
      expect(again.phones.map((phone) => phone.phoneNumberId)).toEqual(["PNID1"]);
      // The active WABA is provisioned on the new token, and keeps its own until that succeeds.
      expect((await i.claimWabaProvisioning(TEST_ACCOUNT_ID, TEST_WABA_ID))?.metaAccessToken).toBe("fresh-token");
    });
  });

  it("adoption adds nothing", async () => {
    await cp(async (i) => {
      // Connected without a phone while the account could still add numbers.
      i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "open" });
      await i.beginWabaProvisioning(pendingInput(NEW_WABA, []));
      i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed" });
      const claim = await i.claimWabaProvisioning(TEST_ACCOUNT_ID, NEW_WABA);
      if (!claim) throw new Error("expected a provisioning claim");
      const adopted = await i.adoptWabaPhones({
        accountId: TEST_ACCOUNT_ID,
        wabaId: NEW_WABA,
        revision: claim.revision,
        attempt: claim.attempt,
        phones: [{ phoneNumberId: "PN_NEW", displayPhoneNumber: "" }],
      });
      expect(adopted).toEqual([]);
      expect(i.sql.exec("SELECT phone_number_id FROM phones").toArray()).toEqual([{ phone_number_id: "PNID1" }]);
    });
  });

  it("refuses every send with subscription_required, and Meta is never called", async () => {
    const graph = mockGraph();
    for (const res of await everySend()) {
      expect(res.status).toBe(402);
      expect(await res.json()).toMatchObject({ ok: false, code: "subscription_required" });
    }
    const target = { wabaId: TEST_WABA_ID, phoneNumberId: "PNID1", to: "34600000000" };
    const refused = { ok: false, code: "subscription_required", detail: null };
    expect(await rpc().sendText({ ...target, text: "hi" }, TEST_ACCOUNT_ID)).toEqual(refused);
    expect(await rpc().sendReaction({ ...target, messageId: "wamid.IN", emoji: "👍" }, TEST_ACCOUNT_ID)).toEqual(refused);
    expect(
      await rpc().sendTemplateTest({ ...target, templateName: "promo", languageCode: "es" }, TEST_ACCOUNT_ID),
    ).toEqual(refused);
    expect(graph.mock.calls.some(([input]) => String(input).includes("/messages"))).toBe(false);
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.sql.exec("SELECT COUNT(*) AS n FROM outbound_messages").one().n).toBe(0);
    });
  });

  it("an account opened again sends", async () => {
    mockGraph();
    await cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active" }));
    expect((await sendText()).status).toBe(200);
  });

  it("still receives, and holds forwarding (eccos-dbb3.3)", async () => {
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      instance.saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });
    });
    const graph = mockGraph();

    const body = JSON.stringify(
      metaEnvelope({
        messages: [{ from: "34600000000", id: "wamid.IN", timestamp: "1700000000", type: "text", text: { body: "hello" } }],
      }),
    );
    const inbound = await exports.default.fetch("http://example.com/webhooks/meta", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET) },
      body,
    });
    expect(inbound.status).toBe(200);

    await runAlarm();
    const forwarded = graph.mock.calls.find(
      ([input, init]) => String(input) === SUBSCRIBER_URL && String(init?.body ?? "").includes("wamid.IN"),
    );
    expect(forwarded).toBeUndefined();
    await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
      expect(instance.getCounts().inbound).toBe(1);
    });
  });
});

describe("billing statuses", () => {
  it("paused refuses sends and new numbers", async () => {
    mockGraph();
    await cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "paused" }));
    expect((await sendText()).status).toBe(402);
    await cp(async (i) => {
      await expect(i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"]))).rejects.toThrow("subscription required");
    });
  });

  it.each(["setup", "active", "past_due", "cancelled", "open"] as const)("%s never blocks a send", async (billingStatus) => {
    mockGraph();
    await cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus }));
    for (const res of await everySend()) expect(res.status).not.toBe(402);
  });

  it("past_due and active add a second number; cancelled and setup do not", async () => {
    for (const [billingStatus, adds] of [["past_due", true], ["active", true], ["cancelled", false], ["setup", false]] as const) {
      await cp(async (i) => {
        i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
        expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(adds);
        const added = i.beginWabaProvisioning(pendingInput(`WABA_${billingStatus}`, [`PN_${billingStatus}`]));
        if (adds) expect((await added).phones).toHaveLength(1);
        else await expect(added).rejects.toThrow("subscription required");
      });
    }
  });

  it("rejects a status it does not know", async () => {
    await cp((i) => {
      expect(() => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "trialing" as never })).toThrow("invalid billingStatus");
    });
  });
});

describe("setup, the default with billing on", () => {
  beforeEach(() => {
    (env as { CONNECT_POLICY_DEFAULT?: string }).CONNECT_POLICY_DEFAULT = "closed";
  });

  it("a never-subscribed account that has a number keeps sending but adds no other", async () => {
    mockGraph();
    await cp(async (i) => {
      expect(i.getAccountBilling(TEST_ACCOUNT_ID)).toMatchObject({ billingStatus: "setup", explicitStatus: false });
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account).toMatchObject({ billingStatus: "setup", canAddNumber: false });
      await expect(i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"]))).rejects.toThrow("subscription required");
    });
    expect((await sendText()).status).toBe(200);
    await expectNothingNew();
  });

  it("an account with no number connects its first, and only the first", async () => {
    await cp(async (i) => {
      i.sql.exec("DELETE FROM phones");
      i.sql.exec("DELETE FROM wabas");
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(true);
      const first = await i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_ONE", "PN_TWO"]));
      expect(first.phones.map((phone) => phone.phoneNumberId)).toEqual(["PN_ONE"]);
      expect(first.refusedPhones?.map((phone) => phone.phoneNumberId)).toEqual(["PN_TWO"]);
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(false);
      await expect(i.beginWabaProvisioning(pendingInput("WABA_SECOND", ["PN_THREE"]))).rejects.toThrow(
        "subscription required",
      );
    });
  });

  it("a stored status wins over the default", async () => {
    await cp(async (i) => {
      i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active" });
      expect((await i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"]))).phones).toHaveLength(1);
    });
  });
});

describe("a disconnected number frees the setup slot", () => {
  beforeEach(() => {
    (env as { CONNECT_POLICY_DEFAULT?: string }).CONNECT_POLICY_DEFAULT = "closed";
  });

  const disconnect = (reason: "token_invalid" | "account_disabled" = "token_invalid") =>
    cp((i) => i.markWabaDisconnected(TEST_WABA_ID, reason, null));
  const statusOf = (wabaId: string) =>
    cp((i) => i.sql.exec("SELECT status FROM wabas WHERE waba_id = ?", wabaId).one().status);

  it("a setup account whose only number is disconnected connects a new one", async () => {
    await disconnect();
    await cp(async (i) => {
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(true);
      expect((await i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"]))).phones).toHaveLength(1);
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(false);
    });
  });

  it("reconnects the disconnected number while it is the only one", async () => {
    await disconnect();
    await cp(async (i) => {
      expect((await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"))).phones).toHaveLength(1);
    });
    expect(await statusOf(TEST_WABA_ID)).toBe("pending");
  });

  it("re-registering the live number still works", async () => {
    await cp(async (i) => {
      const again = await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"));
      expect(again.phones.map((phone) => phone.phoneNumberId)).toEqual(["PNID1"]);
      expect(again.refusedPhones).toBeUndefined();
    });
  });

  describe("once a new number is live, the old one cannot come back", () => {
    beforeEach(async () => {
      await disconnect("account_disabled");
      await cp((i) => i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"])));
    });

    it("through Embedded Signup or the admin route", async () => {
      await cp(async (i) => {
        await expect(i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"))).rejects.toThrow(
          "subscription required",
        );
        await expect(i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, [], "fresh-token"))).rejects.toThrow(
          "subscription required",
        );
        await expect(
          i.registerWaba({ ...pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"), provisioningStatus: "active" }),
        ).rejects.toThrow("subscription required");
      });
      expect(await statusOf(TEST_WABA_ID)).toBe("disconnected");
    });

    it("through a re-check", async () => {
      expect(await rpc().reconcileWaba(TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({
        ok: false,
        code: "subscription_required",
      });
      const res = await exports.default.fetch(
        `https://example.com/v1/accounts/${TEST_ACCOUNT_ID}/wabas/${TEST_WABA_ID}/reconcile`,
        { method: "POST", headers: { authorization: `Bearer ${env.ECCOS_ADMIN_API_KEY}` } },
      );
      expect(res.status).toBe(402);
      expect(await res.json()).toMatchObject({ ok: false, code: "subscription_required" });
      expect(await statusOf(TEST_WABA_ID)).toBe("disconnected");
    });

    it("through Meta lifting a ban", async () => {
      expect(await cp((i) => i.reinstateDisabledWaba(TEST_WABA_ID, null))).toBeNull();
      expect(await statusOf(TEST_WABA_ID)).toBe("disconnected");
    });

    it.each(["active", "open"] as const)("but does for an %s account", async (billingStatus) => {
      await cp(async (i) => {
        i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus });
        expect((await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"))).phones).toHaveLength(1);
      });
      expect(await statusOf(TEST_WABA_ID)).toBe("pending");
    });
  });

  describe("a revived WABA keeps no more numbers than the plan allows", () => {
    const addPhone = () =>
      cp((i) => i.sql.exec("INSERT INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, 'PNID2', '')", TEST_WABA_ID));
    const phones = () =>
      cp((i) =>
        i.sql.exec("SELECT phone_number_id FROM phones WHERE waba_id = ? ORDER BY phone_number_id", TEST_WABA_ID).toArray().map((row) => row.phone_number_id),
      );

    it("refuses a handoff naming no phone that would bring back two", async () => {
      await addPhone();
      await disconnect();
      await cp(async (i) => {
        await expect(i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, [], "fresh-token"))).rejects.toThrow("subscription required");
        await expect(
          i.registerWaba({ ...pendingInput(TEST_WABA_ID, [], "fresh-token"), provisioningStatus: "pending" }),
        ).rejects.toThrow("subscription required");
      });
      expect(await statusOf(TEST_WABA_ID)).toBe("disconnected");
      expect(await phones()).toEqual(["PNID1", "PNID2"]);
    });

    it("drops the stored number a registration naming another does not keep", async () => {
      await disconnect();
      const result = await cp((i) =>
        i.registerWaba({ ...pendingInput(TEST_WABA_ID, ["PN_OTHER"], "fresh-token"), provisioningStatus: "active" }),
      );
      expect(result.phones.map((phone) => phone.phoneNumberId)).toEqual(["PN_OTHER"]);
      expect(result.refusedPhones?.map((phone) => phone.phoneNumberId)).toEqual(["PNID1"]);
      expect(await phones()).toEqual(["PN_OTHER"]);
    });

    it("drops the stored number it refuses among the ones named", async () => {
      await addPhone();
      await disconnect();
      const result = await cp((i) =>
        i.registerWaba({ ...pendingInput(TEST_WABA_ID, ["PNID1", "PNID2"], "fresh-token"), provisioningStatus: "active" }),
      );
      expect(result.phones.map((phone) => phone.phoneNumberId)).toEqual(["PNID1"]);
      expect(result.refusedPhones?.map((phone) => phone.phoneNumberId)).toEqual(["PNID2"]);
      expect(await phones()).toEqual(["PNID1"]);
    });
  });

  describe.each(["setup", "cancelled"] as const)("on %s, the only number comes back", (billingStatus) => {
    beforeEach(async () => {
      await disconnect("account_disabled");
      await cp((i) => i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus }));
    });

    it("through a re-check", async () => {
      expect(await rpc().reconcileWaba(TEST_WABA_ID, TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
      expect(await statusOf(TEST_WABA_ID)).not.toBe("disconnected");
    });

    it("through Meta lifting a ban", async () => {
      expect(await cp((i) => i.reinstateDisabledWaba(TEST_WABA_ID, null))).toBe(TEST_ACCOUNT_ID);
      expect(await statusOf(TEST_WABA_ID)).toBe("active");
    });
  });

  it("a cancelled account still reconnects its own number, and adds none", async () => {
    await disconnect();
    await cp(async (i) => {
      i.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "cancelled" });
      expect(i.listAccountResources(TEST_ACCOUNT_ID).account?.canAddNumber).toBe(false);
      expect((await i.beginWabaProvisioning(pendingInput(TEST_WABA_ID, ["PNID1"], "fresh-token"))).phones).toHaveLength(1);
      await expect(i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"]))).rejects.toThrow("subscription required");
    });
  });
});

describe("billing ids", () => {
  it("stores the billing ids, keeps them when omitted, and lists billed accounts with their active numbers", async () => {
    const gateway = rpc();
    await gateway.setAccountBilling(TEST_ACCOUNT_ID, {
      billingStatus: "active",
      customerId: "cust_1",
      subscriptionId: "sub_1",
    });
    await cp((i) => i.beginWabaProvisioning(pendingInput(NEW_WABA, ["PN_NEW"])));
    expect(await gateway.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed" })).toEqual({
      billingStatus: "closed",
      explicitStatus: true,
      customerId: "cust_1",
      subscriptionId: "sub_1",
    });
    expect(await gateway.listBilledAccounts()).toEqual([
      { accountId: TEST_ACCOUNT_ID, subscriptionId: "sub_1", billableNumbers: 1 },
    ]);
  });

  it("writes only while the stored subscription is the expected one, never stores an empty id, and forgets an ended one", async () => {
    const gateway = rpc();
    const first = { billingStatus: "active" as const, customerId: "cust_1", subscriptionId: "sub_1" };
    await gateway.setAccountBilling(TEST_ACCOUNT_ID, first);
    // A stale writer that read another subscription changes nothing.
    expect(
      await gateway.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed", ifSubscriptionId: "sub_0" }),
    ).toEqual({ ...first, explicitStatus: true });
    expect(
      await gateway.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "active", customerId: "", ifSubscriptionId: "sub_1" }),
    ).toEqual({ ...first, explicitStatus: true });
    expect(
      await gateway.setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed", subscriptionId: null }),
    ).toEqual({ billingStatus: "closed", explicitStatus: true, customerId: "cust_1", subscriptionId: null });
    expect(await gateway.listBilledAccounts()).toEqual([]);
  });

  it("an account that does not exist has no billing", async () => {
    expect(await rpc().getAccountBilling("acc-nobody")).toBeNull();
  });
});
