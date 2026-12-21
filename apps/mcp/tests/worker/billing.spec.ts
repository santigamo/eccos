import { beforeEach, describe, expect, it } from "vitest";
import {
  METADATA_URL,
  call,
  connect,
  consoleStub,
  errorOf,
  gatewayStub,
  grantToken,
  listedTools,
  makeActor,
  postMcp,
  resetStubs,
  toolsCall,
} from "./helpers";

beforeEach(resetStubs);

const admin = () => makeActor({ role: "admin", actions: ["view", "configure", "administer"] });
const CLOSED = {
  ok: true,
  billing: { billingStatus: "setup", canAddNumber: false, numbers: 0, monthlyEuros: 0, hasCustomer: false, explicitStatus: false },
} as const;
const OPEN = {
  ok: true,
  billing: { billingStatus: "active", canAddNumber: true, numbers: 2, monthlyEuros: 30, hasCustomer: true, explicitStatus: false },
} as const;

describe("billing_get", () => {
  it("says a subscription is needed and sends the person to the console's Billing page", async () => {
    await consoleStub.setBilling("acct-a", CLOSED);
    const client = await connect(await grantToken(admin()));
    const result = await call(client, "billing_get");
    await client.close();

    expect(result.structuredContent).toEqual({
      enabled: true,
      connectPolicy: "closed",
      status: "setup",
      numbers: 0,
      monthlyEuros: 0,
      hasBillingAccount: false,
      detail:
        "A subscription is required before a number can be added; numbers already connected keep sending. 0 numbers are billed, 0 euros a month. A workspace owner or admin subscribes on the console's Billing page (http://localhost:3000/billing), in a browser; you cannot do it for them. Once they have, call billing_get to confirm.",
      nextTool: "billing_get",
    });
  });

  it("reports an open workspace and its price", async () => {
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(admin()));
    const result = await call(client, "billing_get");
    await client.close();

    expect(result.structuredContent).toMatchObject({
      enabled: true,
      connectPolicy: "open",
      status: "active",
      detail: "Numbers can be added. 2 numbers are billed, 30 euros a month.",
      nextTool: null,
    });
  });

  it("answers plainly when the deployment runs without billing", async () => {
    const client = await connect(await grantToken(admin()));
    const result = await call(client, "billing_get");
    await client.close();

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      enabled: false,
      connectPolicy: null,
      status: null,
      numbers: null,
      monthlyEuros: null,
      hasBillingAccount: null,
      detail: "This deployment runs without billing, so no subscription is needed.",
      nextTool: null,
    });
  });

  it.each([
    ["forbidden", /^Billing is visible only to owners and admins/],
    ["revoked", /^This agent's connection to Eccos was revoked/],
    ["not_a_member", /no longer a member of the workspace/],
  ] as const)("explains a %s refusal", async (code, text) => {
    await consoleStub.setBilling("acct-a", { ok: false, code });
    const client = await connect(await grantToken(admin()));
    expect(errorOf(await call(client, "billing_get"))).toMatch(text);
    await client.close();
  });

  it("is not listed for an operator, and challenges a grant without eccos:administer", async () => {
    const operator = await connect(await grantToken(makeActor({ role: "operator", actions: ["view", "operate", "send"] })));
    const names = await listedTools(operator);
    await operator.close();
    expect(names).not.toContain("billing_get");

    const response = await postMcp(toolsCall("billing_get"), { token: await grantToken(admin(), ["eccos:view", "eccos:configure"]) });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer realm="OAuth", error="insufficient_scope", scope="eccos:administer", resource_metadata="${METADATA_URL}"`,
    );
    expect(await consoleStub.billingCalls()).toEqual([]);
  });

  it("needs only eccos:administer: a grant without eccos:view lists and runs it, since it reads nothing at view", async () => {
    await consoleStub.setBilling("acct-a", OPEN);
    const client = await connect(await grantToken(makeActor({ role: "admin", actions: ["administer"] }), ["eccos:administer"]));
    const names = await listedTools(client);
    const result = await call(client, "billing_get");
    await client.close();

    expect(names).toContain("billing_get");
    expect(names).not.toContain("numbers_list");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ enabled: true, connectPolicy: "open" });
    expect(await gatewayStub.calls()).toEqual([]);
  });

  it("asks the console about the actor's own account only", async () => {
    await consoleStub.setBilling("acct-a", CLOSED);
    await consoleStub.setBilling("acct-b", OPEN);
    const actor = admin();
    const client = await connect(await grantToken(actor));
    const result = await call(client, "billing_get");
    await client.close();

    expect(result.structuredContent).toMatchObject({ connectPolicy: "closed" });
    expect(await consoleStub.billingCalls()).toEqual([
      { userId: actor.userId, organizationId: "org-a", accountId: "acct-a", clientId: "client-1" },
    ]);
    expect(await gatewayStub.calls()).toEqual([]);
  });
});

describe("billing in the console", () => {
  it("is no tool: an agent never gets a checkout or billing portal link", async () => {
    await consoleStub.setBillingLink("acct-a", "startCheckout", { ok: true, kind: "checkout", url: "https://creem.example/checkout/ch_1" });
    const client = await connect(await grantToken(admin()));
    const names = await listedTools(client);
    await expect(call(client, "billing_link_create")).rejects.toThrow(/Tool billing_link_create not found/);
    await client.close();

    expect(names).toContain("billing_get");
    expect(names).not.toContain("billing_link_create");
    expect(await consoleStub.billingLinkCalls()).toEqual([]);
  });
});
