import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  reset,
  runInDurableObject,
} from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload } from "@eccos/core/signature";
import { EccosControlPlane } from "../../src/control-plane";
import type { EccosGateway } from "../../src/gateway";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { runClaim } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import { alarmOf, FULL_STORAGE, holdAlarms } from "./helpers";

const WABA = "WABA_ACCOUNT_HOOK";
const A = "acc-hook-a";
const B = "acc-hook-b";
const PHONE = {
  phoneNumberId: "PN_ACCOUNT_HOOK",
  displayPhoneNumber: "+34 600 000 301",
};
const A_URL = "https://a.example/hook";
const B_URL = "https://b.example/hook";
const LOCAL_URL = "https://local.example/hook";

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) =>
  runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) =>
  runInDurableObject(getGatewayStubForWaba(env, WABA), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const drain = () =>
  runInDurableObject(
    getGatewayStubForWaba(env, WABA),
    async (i: EccosGateway, state: DurableObjectState) => {
      await state.storage.deleteAlarm();
      await alarmOf(i);
    },
  );
const deliveries = () =>
  data((i) =>
    i.sql.exec("SELECT status, attempts FROM deliveries ORDER BY id").toArray(),
  );
const owner = () =>
  data(
    (i) =>
      i.sql
        .exec(`SELECT value FROM ops_state WHERE key = 'owner_account'`)
        .toArray()[0]?.value ?? null,
  );

let forwarded: Array<{ url: string; body: string; signature: string | null }>;

/** Registered active with no ownership claim: a Durable Object as they were before `claimOwner`. */
async function registerUnclaimed(accountId: string): Promise<void> {
  await cp((i) =>
    i.registerWaba({
      accountId,
      wabaId: WABA,
      metaAccessToken: `token-${accountId}`,
      provisioningStatus: "active",
      phones: [PHONE],
    }),
  );
}

/** Registers the WABA for `accountId` and runs one provisioning attempt, as Embedded Signup does. */
async function provision(accountId: string): Promise<void> {
  await cp((i) =>
    i.beginWabaProvisioning({
      accountId,
      wabaId: WABA,
      metaAccessToken: `token-${accountId}`,
      callbackUrl: "https://gateway.example/webhooks/meta",
      phones: [PHONE],
    }),
  );
  await runClaim(
    env,
    (await cp((i) => i.claimWabaProvisioning(accountId, WABA)))!,
  );
}

async function ingest(id: string): Promise<void> {
  await getGatewayStubForWaba(env, WABA).ingest([
    {
      type: "message",
      from: "34600000009",
      messageId: `wamid.${id}`,
      at: Date.now(),
      phoneNumberId: PHONE.phoneNumberId,
      messageType: "text",
      text: "hola",
    },
  ], { ...FULL_STORAGE, accountId: A });
}

beforeEach(async () => {
  forwarded = [];
  await holdAlarms(getGatewayStubForWaba(env, WABA));
  await cp(async (i) => {
    for (const accountId of [A, B]) {
      await i.createAccount({ accountId });
      // These specs count the event batches; account-notices.spec.ts covers the notices.
      i.setAccountNotices(accountId, false);
    }
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if ([A_URL, B_URL, LOCAL_URL].includes(url)) {
      forwarded.push({
        url,
        body: String(init?.body),
        signature: new Headers(init?.headers).get("x-eccos-signature"),
      });
    }
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("the account webhook", () => {
  it("stores the secret sealed, never returns it, and treats an identical write as no change", async () => {
    await expect(
      rpc().setAccountWebhook({ url: A_URL, secret: "a-secret" }, A),
    ).resolves.toMatchObject({ ok: true, changed: true });

    expect(await rpc().getAccountWebhook(A)).toEqual({
      url: A_URL,
      hasSecret: true,
      history: true,
      notices: false,
    });
    const stored = await cp(
      (i) =>
        i.sql
          .exec("SELECT webhook_secret FROM accounts WHERE account_id = ?", A)
          .one().webhook_secret,
    );
    expect(stored).toMatch(/^ecs1\./);
    expect(JSON.stringify(await rpc().getAccountWebhook(A))).not.toContain(
      "a-secret",
    );

    await expect(
      rpc().setAccountWebhook({ url: A_URL, secret: "a-secret" }, A),
    ).resolves.toMatchObject({ changed: false });
    await expect(
      rpc().setAccountWebhook({ url: A_URL }, A),
    ).resolves.toMatchObject({ changed: false });
    await expect(
      rpc().setAccountWebhook({ url: A_URL, secret: "" }, A),
    ).rejects.toThrow(/empty string/);
    await expect(
      rpc().setAccountWebhook({ url: "http://a.example/hook" }, A),
    ).rejects.toThrow();
    expect(await rpc().getAccountWebhook(B)).toEqual({
      url: null,
      hasSecret: false,
      history: true,
      notices: false,
    });
  });

  it("is where a WABA without its own target forwards, signed with the account's secret", async () => {
    await provision(A);
    await ingest("ONE");
    const wake = await data((i) => vi.spyOn(i.ctx.storage, "setAlarm"));
    await rpc().setAccountWebhook({ url: A_URL, secret: "a-secret" }, A);

    expect(wake).toHaveBeenCalled();
    await drain();

    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toMatchObject({
      url: A_URL,
      signature: await signPayload(forwarded[0]!.body, "a-secret"),
    });
    expect(await rpc().getSubscriberConfig(WABA, A)).toMatchObject({
      url: A_URL,
      hasSecret: true,
      source: "account",
    });
    expect(await rpc().hasSubscriber(WABA, A)).toBe(true);
  });

  it("is overridden by the WABA's own URL and secret as a pair", async () => {
    await provision(A);
    await rpc().setAccountWebhook({ url: A_URL, secret: "a-secret" }, A);
    await getGatewayStubForWaba(env, WABA).saveConfig({
      SUBSCRIBER_WEBHOOK_URL: LOCAL_URL,
    });
    await ingest("ONE");

    await drain();

    expect(forwarded).toEqual([
      expect.objectContaining({ url: LOCAL_URL, signature: null }),
    ]);
    expect(await rpc().getSubscriberConfig(WABA, A)).toMatchObject({
      url: LOCAL_URL,
      hasSecret: false,
      source: "waba",
    });
  });

  it("retries in a minute when the control plane cannot answer, spending no attempt", async () => {
    await provision(A);
    await rpc().setAccountWebhook({ url: A_URL, secret: "a-secret" }, A);
    await ingest("ONE");
    vi.spyOn(EccosControlPlane.prototype, "forwardingRoute").mockRejectedValue(
      new Error("control plane down"),
    );

    const before = Date.now();
    await drain();

    expect(forwarded).toHaveLength(0);
    expect(await deliveries()).toEqual([{ status: "pending", attempts: 0 }]);
    expect(await data((i) => i.forwardCircuit())).toMatchObject({
      failures: 0,
      openUntil: 0,
    });
    const alarm = await data((i) => i.ctx.storage.getAlarm());
    expect(alarm).toBeGreaterThanOrEqual(before + 60_000);
  });
});

describe("the drain's owner guard", () => {
  it("sends nothing to the next account while it waits for its claim", async () => {
    await provision(A);
    await rpc().setAccountWebhook({ url: A_URL }, A);
    await ingest("A_ONE");
    await rpc().removeAccountWaba(WABA, A);
    await cp((i) =>
      i.beginWabaProvisioning({
        accountId: B,
        wabaId: WABA,
        metaAccessToken: "token-b",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [PHONE],
      }),
    );
    await rpc().setAccountWebhook({ url: B_URL }, B);
    await getGatewayStubForWaba(env, WABA).saveConfig({
      SUBSCRIBER_WEBHOOK_URL: B_URL,
    });

    await drain();

    expect(forwarded).toHaveLength(0);
    expect(await deliveries()).toEqual([{ status: "pending", attempts: 0 }]);
    // No fast re-arm: the slow retention tick only.
    expect(await data((i) => i.ctx.storage.getAlarm())).toBeGreaterThan(
      Date.now() + 30 * 60_000,
    );
  });

  it("keeps forwarding for an object created before claimOwner, and stamps its owner", async () => {
    await registerUnclaimed(A);
    await rpc().setAccountWebhook({ url: A_URL }, A);
    await ingest("ONE");
    expect(await owner()).toBeNull();

    await drain();

    expect(forwarded).toEqual([expect.objectContaining({ url: A_URL })]);
    expect(await owner()).toBe(A);
  });

  it("does not stamp an unclaimed object another account removed", async () => {
    await registerUnclaimed(A);
    await ingest("A_ONE");
    await rpc().removeAccountWaba(WABA, A);
    await registerUnclaimed(B);
    await rpc().setAccountWebhook({ url: B_URL }, B);

    await drain();

    expect(forwarded).toHaveLength(0);
    expect(await owner()).toBeNull();
  });

  it("keeps the first account's removal when the next one removes the WABA before its claim", async () => {
    await provision(A);
    await rpc().removeAccountWaba(WABA, A);
    await cp((i) =>
      i.beginWabaProvisioning({
        accountId: B,
        wabaId: WABA,
        metaAccessToken: "token-b",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [PHONE],
      }),
    );
    await rpc().removeAccountWaba(WABA, B);

    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBe(A);
  });

  it("keeps forwarding for an unclaimed object whose WABA is disconnected", async () => {
    await registerUnclaimed(A);
    await cp((i) =>
      i.sql.exec(
        "UPDATE wabas SET status = 'disconnected' WHERE waba_id = ?",
        WABA,
      ),
    );
    await rpc().setAccountWebhook({ url: A_URL }, A);
    await ingest("ONE");

    await drain();

    expect(forwarded).toEqual([expect.objectContaining({ url: A_URL })]);
  });

  it("neither shows nor takes a WABA's own target from the next account before its claim", async () => {
    await provision(A);
    await getGatewayStubForWaba(env, WABA).saveConfig({
      SUBSCRIBER_WEBHOOK_URL: A_URL,
    });
    await rpc().removeAccountWaba(WABA, A);
    await cp((i) =>
      i.beginWabaProvisioning({
        accountId: B,
        wabaId: WABA,
        metaAccessToken: "token-b",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [PHONE],
      }),
    );

    expect(await rpc().getSubscriberConfig(WABA, B)).toMatchObject({
      url: null,
      lastForward: null,
      source: null,
    });
    await expect(
      rpc().setSubscriberConfig({ url: B_URL }, WABA, B),
    ).rejects.toThrow(/not connected to the account yet/);
    expect(await data((i) => i.getConfigValue("SUBSCRIBER_WEBHOOK_URL"))).toBe(
      A_URL,
    );
  });
});

describe("clearing a WABA's own target", () => {
  it("drains its backlog to the account target at once", async () => {
    await provision(A);
    await rpc().setAccountWebhook({ url: A_URL }, A);
    await rpc().setSubscriberConfig({ url: LOCAL_URL }, WABA, A);
    await ingest("ONE");
    const armed = await data((i) => vi.spyOn(i.ctx.storage, "setAlarm"));

    await rpc().setSubscriberConfig({ url: null, secret: null }, WABA, A);

    expect(armed).toHaveBeenCalled();
  });
});
