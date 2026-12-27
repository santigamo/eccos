import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import type { EccosGateway } from "../../src/gateway";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { runClaim } from "../../src/provisioning";
import { GatewayRPC } from "../../src/rpc";
import { purgeRemovedWabas, purgeWaba } from "../../src/waba-purge";
import { REMOVAL_GRACE_MS } from "../../src/waba-removals";
import { holdAlarms, runAlarm } from "./helpers";

const WABA = "WABA_HANDOVER";
const OLD = "acc-old-owner";
const NEW = "acc-new-owner";
const PHONE = { phoneNumberId: "PN_HANDOVER", displayPhoneNumber: "+34 600 000 201" };

const cp = <T>(fn: (instance: EccosControlPlane) => T | Promise<T>) => runInDurableObject(getControlPlaneStub(env), fn);
const data = <T>(fn: (instance: EccosGateway) => T | Promise<T>) => runInDurableObject(getGatewayStubForWaba(env, WABA), fn);
const rpc = () => new GatewayRPC(createExecutionContext(), env);
const count = (table: string) => data((i) => Number(i.sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).one().n));

const register = (accountId: string) =>
  cp((i) =>
    i.beginWabaProvisioning({ accountId, wabaId: WABA, metaAccessToken: `token-${accountId}`, callbackUrl: "https://gateway.example/webhooks/meta", phones: [PHONE] }),
  );

/** Registers the WABA for `accountId` and runs one provisioning attempt, as Embedded Signup does. */
async function provision(accountId: string): Promise<void> {
  await register(accountId);
  const claim = await cp((i) => i.claimWabaProvisioning(accountId, WABA));
  await runClaim(env, claim!);
}

/** History, a forwarding target and a pending scheduled send, as a working owner leaves them. */
async function useIt(accountId: string): Promise<void> {
  await getGatewayStubForWaba(env, WABA).saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://old-owner.example/hook", SUBSCRIBER_SECRET: "old-secret" });
  await getGatewayStubForWaba(env, WABA).ingest([
    { type: "message", from: "34600000009", messageId: "wamid.OLD", at: Date.now(), phoneNumberId: PHONE.phoneNumberId, messageType: "text", text: "hola" },
  ]);
  await data((i) =>
    i.sql.exec(
      `INSERT INTO scheduled_sends (account_id, key, phone_number_id, recipient, template_name, language, components, status,
         send_at, expires_at, next_attempt_at, attempts, created_at, updated_at)
       VALUES (?, 'later', ?, '34600000009', 'promo', 'es', '[]', 'pending', ?, ?, ?, 0, 1, 1)`,
      accountId,
      PHONE.phoneNumberId,
      Date.now() + 3600_000,
      Date.now() + 7200_000,
      Date.now() + 3600_000,
    ),
  );
}

beforeEach(async () => {
  await holdAlarms(getGatewayStubForWaba(env, WABA));
  await cp(async (i) => {
    await i.createAccount({ accountId: OLD });
    await i.createAccount({ accountId: NEW });
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("a removed WABA's data", () => {
  it("cancels its pending scheduled sends on removal and keeps its history for the grace period", async () => {
    await provision(OLD);
    await useIt(OLD);
    await expect(rpc().removeAccountWaba(WABA, OLD)).resolves.toMatchObject({ ok: true });

    expect(await data((i) => i.sql.exec(`SELECT status FROM scheduled_sends WHERE key = 'later'`).one().status)).toBe("cancelled");
    expect(await count("messages")).toBe(1);
    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBe(OLD);
  });

  it("is wiped, forwarding target and secret included, when another account provisions the WABA", async () => {
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);

    await provision(NEW);

    expect(await count("messages")).toBe(0);
    expect(await count("inbound_events")).toBe(0);
    expect(await count("scheduled_sends")).toBe(0);
    const config = await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: NEW, operational: true });
    expect(config).toMatchObject({ url: null, hasSecret: false });
    expect(await data((i) => i.sql.exec(`SELECT value FROM ops_state WHERE key = 'owner_account'`).one().value)).toBe(NEW);
    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBeNull();
    const [waba] = (await rpc().listAccountResources(NEW)).wabas;
    expect(waba?.status).toBe("active");
  });

  it("is kept when the same account reconnects within the grace period, and never purged after", async () => {
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);

    await provision(OLD);

    expect(await count("messages")).toBe(1);
    expect((await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: OLD, operational: true })).url).toBe("https://old-owner.example/hook");
    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBeNull();
    await cp((i) => i.sql.exec("INSERT INTO waba_removals (waba_id, account_id, removed_at) VALUES (?, ?, 0)", "WABA_OTHER_GONE", OLD));
    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(1);
  });

  it("is purged by the cron once the grace period is over, and not before", async () => {
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);

    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(1);

    await cp((i) => i.sql.exec("UPDATE waba_removals SET removed_at = ?", Date.now() - REMOVAL_GRACE_MS - 1));
    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(0);
    expect((await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: OLD, operational: true })).url).toBeNull();
    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBeNull();
  });

  it("does not wait behind purges that keep failing", async () => {
    const removed = Date.now() - REMOVAL_GRACE_MS;
    await cp((i) => {
      const add = (wabaId: string, removedAt: number, purgeAt: number | null) =>
        i.sql.exec("INSERT INTO waba_removals (waba_id, account_id, removed_at, purge_at) VALUES (?, ?, ?, ?)", wabaId, OLD, removedAt, purgeAt);
      add("WABA_FAILING", removed - 60_000, Date.now() - 1);
      add("WABA_WAITING", removed - 1_000, null);
    });

    expect((await cp((i) => i.claimWabaPurges(1))).map((purge) => purge.wabaId)).toEqual(["WABA_WAITING"]);
  });

  it("cannot be registered while the cron purges it, and a late attempt spares what came after", async () => {
    await provision(OLD);
    await rpc().removeAccountWaba(WABA, OLD);
    await cp((i) => i.sql.exec("UPDATE waba_removals SET removed_at = 0"));
    const [purge] = await cp((i) => i.claimWabaPurges(1));

    await cp((i) => expect(i.beginWabaProvisioning({ accountId: OLD, wabaId: WABA, metaAccessToken: "t", callbackUrl: "https://gateway.example/webhooks/meta", phones: [PHONE] })).rejects.toThrow(/still being deleted/));
    await purgeWaba(env, purge!);
    await provision(OLD);
    await useIt(OLD);
    await purgeWaba(env, purge!);

    expect(await count("messages")).toBe(1);
  });
});

/** As an object written before owners were stamped. */
const forgetOwner = () => data((i) => i.sql.exec("DELETE FROM ops_state WHERE key = 'owner_account'"));

describe("an object with no owner on record", () => {
  /** Removed before removals were recorded. */
  async function orphan(): Promise<void> {
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);
    await forgetOwner();
    await cp((i) => i.sql.exec("DELETE FROM waba_removals"));
  }

  it("is wiped when an account connects the WABA for the first time", async () => {
    await orphan();
    await provision(NEW);
    expect(await count("messages")).toBe(0);
    expect(await count("inbound_events")).toBe(0);
    expect((await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: NEW, operational: true })).url).toBeNull();
  });

  it("is wiped on a first connection when all it holds is a forwarding target, or a contact", async () => {
    const left = [
      () => getGatewayStubForWaba(env, WABA).saveConfig({ SUBSCRIBER_WEBHOOK_URL: "https://old-owner.example/hook" }),
      () => getGatewayStubForWaba(env, WABA).saveConfig({ SUBSCRIBER_SECRET: "old-secret" }),
      () => data((i) => void i.sql.exec("INSERT INTO contacts (wa_id, name, source, updated_at) VALUES ('34600000009', 'Ana', 'live', 1)")),
    ];
    for (const [n, leave] of left.entries()) {
      await leave();
      await provision(NEW);
      expect(await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: NEW, operational: true })).toMatchObject({ url: null, hasSecret: false });
      expect(await count("contacts")).toBe(0);
      await rpc().removeAccountWaba(WABA, NEW);
      await data((i) => i.purge(n + 1));
      await cp((i) => i.sql.exec("DELETE FROM waba_removals"));
    }
  });

  it("is still wiped when the account removed the WABA before its first connection finished, and comes back", async () => {
    await orphan();
    await register(NEW);
    await rpc().removeAccountWaba(WABA, NEW);
    await provision(NEW);
    expect(await count("messages")).toBe(0);
  });

  it("does not become a new owner's by turning relay-only on before it connects", async () => {
    await orphan();
    await register(NEW);
    await rpc().setStorageMode(NEW, "relay");
    await runClaim(env, (await cp((i) => i.claimWabaProvisioning(NEW, WABA)))!);
    // Only the notice of its own connection.
    const queued = await data((i) => i.sql.exec("SELECT payload FROM deliveries").toArray());
    expect(queued.map((row) => JSON.parse(String(row.payload)).events[0].type)).toEqual(["waba_connected"]);
    expect(await count("inbound_events")).toBe(0);
    expect((await getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: NEW, operational: true })).url).toBeNull();
  });

  it("keeps its data when the account that has it connected reconnects, or removes it and comes back", async () => {
    await provision(OLD);
    await useIt(OLD);
    await forgetOwner();
    // An active WABA's reconnect, then one that Meta disconnected.
    for (const status of ["active", "disconnected"]) {
      await forgetOwner();
      await cp((i) => i.sql.exec("UPDATE wabas SET status = ?, provisioning_fingerprint = NULL", status));
      await provision(OLD);
      expect(await count("messages")).toBe(1);
    }
    // A failed retry cleared `provisioned_at`, or the row is from before `last_connected_at`.
    for (const lost of ["provisioned_at = NULL, never_connected = 1", "last_connected_at = NULL, never_connected = 0"]) {
      await forgetOwner();
      await cp((i) => i.sql.exec(`UPDATE wabas SET ${lost}`));
      await rpc().removeAccountWaba(WABA, OLD);
      await provision(OLD);
      expect(await count("messages")).toBe(1);
    }
  });

  it("keeps its data when the account comes back after an operator recorded its removal", async () => {
    await orphan();
    await rpc().recordWabaRemoval(WABA, OLD, Date.now() - 24 * 3600_000);
    await provision(OLD);
    expect(await count("messages")).toBe(1);
  });

  it("is wiped too when the account registered the WABA with `registerWaba`", async () => {
    await orphan();
    await cp((i) => i.registerWaba({ accountId: NEW, wabaId: WABA, metaAccessToken: "token-new", callbackUrl: "https://gateway.example/webhooks/meta", phones: [PHONE], provisioningStatus: "pending" }));
    await runClaim(env, (await cp((i) => i.claimWabaProvisioning(NEW, WABA)))!);
    expect(await count("messages")).toBe(0);
  });

  it("keeps the webhooks held for a new WABA while it connects", async () => {
    await register(NEW);
    await getGatewayStubForWaba(env, WABA).hold(
      PHONE.phoneNumberId,
      [{ type: "message", from: "34600000009", messageId: "wamid.HELD", at: Date.now(), phoneNumberId: PHONE.phoneNumberId, messageType: "text", text: "hola" }],
      { accountId: NEW, mode: "full", revision: 0 },
    );
    await runClaim(env, (await cp((i) => i.claimWabaProvisioning(NEW, WABA)))!);
    expect(await data((i) => i.sql.exec("SELECT id FROM messages").toArray())).toEqual([{ id: "wamid.HELD" }]);
  });

  it("is purged 30 days after its removal once an operator records it, and not before", async () => {
    await orphan();
    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(1);

    const day = 24 * 3600_000;
    await expect(rpc().recordWabaRemoval(WABA, OLD, Date.now() - 29 * day)).resolves.toBe(true);
    await expect(rpc().recordWabaRemoval(WABA, OLD, Date.now() - 31 * day)).resolves.toBe(false);
    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(1);

    await cp((i) => i.sql.exec("DELETE FROM waba_removals"));
    await rpc().recordWabaRemoval(WABA, OLD, Date.now() - 31 * day);
    await purgeRemovedWabas(env);
    expect(await count("messages")).toBe(0);
    expect(await cp((i) => i.removedOwnerOfWaba(WABA))).toBeNull();
  });

  it("cannot be recorded as removed while an account has it, or with a date that is not past", async () => {
    await provision(OLD);
    await expect(rpc().recordWabaRemoval(WABA, OLD, Date.now() - 1)).rejects.toThrow("is registered");
    await rpc().removeAccountWaba(WABA, OLD);
    await cp((i) => i.sql.exec("DELETE FROM waba_removals"));
    for (const at of [Date.now() + 60_000, Math.floor(Date.now() / 1000), 0, Number.NaN]) await expect(rpc().recordWabaRemoval(WABA, OLD, at)).rejects.toThrow("invalid removedAt");
  });

  it("is reported when its queue goes nowhere, and a removed WABA's is not", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mismatches = () => warned.mock.calls.filter(([line]) => String(line).includes("owner-mismatch")).length;
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);
    await runAlarm(getGatewayStubForWaba(env, WABA));
    expect(mismatches()).toBe(0);
    await cp((i) => i.sql.exec("DELETE FROM waba_removals"));
    await runAlarm(getGatewayStubForWaba(env, WABA));
    expect(mismatches()).toBe(1);
  });
});

describe("the forwarding target sent with a registration", () => {
  const URL_1 = "https://new-owner.example/hook";
  const target = () => getGatewayStubForWaba(env, WABA).getSubscriberConfig({ accountId: NEW, operational: true });
  const claim = async () => runClaim(env, (await cp((i) => i.claimWabaProvisioning(NEW, WABA)))!);
  /** Sends one as the admin route does, for the registration the WABA has now unless told otherwise. */
  async function send(entries: Record<string, string>, from: { accountId?: string; registeredAt?: number; accountUrl?: string } = {}): Promise<void> {
    const waba = await cp((i) => i.getWabaById(WABA));
    const registration = { accountId: from.accountId ?? NEW, registeredAt: from.registeredAt ?? waba!.createdAt, active: waba!.status === "active" };
    await getGatewayStubForWaba(env, WABA).saveRegistrationTarget(registration, entries, from.accountUrl ?? null);
  }

  it("outlives the wipe of what an earlier owner left, whatever a late request of that owner brings", async () => {
    await provision(OLD);
    await useIt(OLD);
    await rpc().removeAccountWaba(WABA, OLD);
    // Else the object, still the earlier owner's, takes it at once and the wipe deletes it.
    await forgetOwner();
    await register(NEW);
    const late = () => send({ SUBSCRIBER_WEBHOOK_URL: "https://old-owner.example/late" }, { accountId: OLD, registeredAt: 1 });
    await late();
    await send({ SUBSCRIBER_WEBHOOK_URL: URL_1 }, { accountUrl: "https://new-owner.example/account" });
    await send({ SUBSCRIBER_SECRET: "new-secret" });
    await late();
    const waiting = await data((i) => JSON.parse(String(i.sql.exec("SELECT value FROM ops_state WHERE key = 'registration_target'").one().value)));
    expect(waiting.accountUrl).toBe("https://new-owner.example/account");
    await claim();
    expect(await target()).toMatchObject({ url: URL_1, hasSecret: true });
    expect(await count("messages")).toBe(0);

    await late();
    await send({ SUBSCRIBER_WEBHOOK_URL: "https://new-owner.example/second" });
    await rpc().removeAccountWaba(WABA, NEW);
    await provision(NEW);
    expect(await target()).toMatchObject({ url: "https://new-owner.example/second" });
  });

  it("never replaces a newer one the account set once relay-only made the object its own", async () => {
    await register(NEW);
    await send({ SUBSCRIBER_WEBHOOK_URL: URL_1, SUBSCRIBER_SECRET: "secret-1" });
    await rpc().setStorageMode(NEW, "relay");
    expect(await target()).toMatchObject({ url: URL_1, hasSecret: true });
    await send({ SUBSCRIBER_WEBHOOK_URL: "https://new-owner.example/second" });
    await claim();
    expect(await target()).toMatchObject({ url: "https://new-owner.example/second" });
  });

  it("never reaches another account", async () => {
    await register(NEW);
    await send({ SUBSCRIBER_WEBHOOK_URL: "https://old-owner.example/hook" }, { accountId: OLD });
    await claim();
    expect(await target()).toMatchObject({ url: null });
  });

  it("goes with its registration when the account removes the WABA before it connects", async () => {
    await register(NEW);
    await cp((i) => i.sql.exec("UPDATE wabas SET created_at = created_at - 1000"));
    await send({ SUBSCRIBER_WEBHOOK_URL: "https://abandoned.example/hook", SUBSCRIBER_SECRET: "abandoned" });
    await rpc().removeAccountWaba(WABA, NEW);
    await provision(NEW);
    expect(await target()).toMatchObject({ url: null, hasSecret: false });
  });
});
