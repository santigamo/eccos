import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import type { StorageStamp } from "../../src/relay-storage";

export const TEST_WABA_ID = "WABA_TEST";
export const TEST_ACCOUNT_ID = "test-account";

/** For a spec that writes to a WABA's object without `bootstrapAccount`, which stamps it. */
export const FULL_STORAGE: StorageStamp = { accountId: TEST_ACCOUNT_ID, mode: "full", revision: 0 };

export function gatewayStub() {
  return getGatewayStubForWaba(env, env.META_WABA_ID ?? TEST_WABA_ID);
}

export function metaEnvelope(value: Record<string, unknown>) {
  return {
    object: "whatsapp_business_account",
    entry: [{ id: TEST_WABA_ID, changes: [{ field: "messages", value }] }],
  };
}

/** Test subscriber forwarding target (set in DO config — no env fallback). */
export const SUBSCRIBER_URL = "https://subscriber.test/webhook";
export const SUBSCRIBER_SECRET = "test-subscriber-secret";

/**
 * Bootstraps the account-scoped surface for a test: creates the account in the
 * control plane and registers the WABA/phones under it, so RPC and HTTP (`/v1/*`)
 * operations resolve tenant credentials from the registry. Each test starts from
 * a clean Durable Object (the pool's `reset()` after `afterEach`), so calling
 * this per test is idempotent-in-practice.
 */
export async function bootstrapAccount(
  accountId = TEST_ACCOUNT_ID,
  wabaId = TEST_WABA_ID,
  phones?: Array<{ phoneNumberId: string; displayPhoneNumber?: string }>,
): Promise<{ accountId: string; wabaId: string; apiKey: string }> {
  const usedPhones =
    phones ?? [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }];
  const result = await runInDurableObject(getControlPlaneStub(env), async (cp) => {
    const account = cp.sql.exec("SELECT account_id FROM accounts WHERE account_id = ?", accountId).toArray()[0];
    const created = account ? null : await cp.createAccount({ accountId });
    await cp.registerWaba({ accountId, wabaId, metaAccessToken: "tenant-token", provisioningStatus: "active", phones: usedPhones });
    // A number that has delivered before, so broadcasts and scheduled sends may run.
    cp.sql.exec("UPDATE wabas SET send_state = 'verified' WHERE waba_id = ?", wabaId);
    return created?.apiKey ?? null;
  });
  // The mode a spec's direct writes to the object run in: the routes carry it on each call.
  await getGatewayStubForWaba(env, wabaId).adoptStorage({ ...FULL_STORAGE, accountId });
  return { accountId, wabaId, apiKey: result ?? "ek-account-key" };
}

/** Sets what the control plane holds about the WABA's sending (capabilities.ts). */
export async function setSendState(state: "unverified" | "verified" | "blocked", blockCode: string | null = null, wabaId = TEST_WABA_ID): Promise<void> {
  await runInDurableObject(getControlPlaneStub(env), (cp) => {
    cp.sql.exec("UPDATE wabas SET send_state = ?, send_block_code = ? WHERE waba_id = ?", state, blockCode, wabaId);
  });
}

/**
 * Leaves the gateway's alarm to the test. The pool fires a due alarm on its own, at a moment
 * the test does not control, and that run can overlap one the test starts by hand: something
 * the runtime never does, as it runs one alarm at a time. Held, the pool's firing is a no-op
 * and alarm() only runs through runAlarm() or alarmOf(). Call before anything arms the alarm.
 */
export async function holdAlarms(stub = gatewayStub()): Promise<void> {
  await runInDurableObject(stub, (instance: EccosGateway) => {
    instance.alarm = async () => {};
  });
}

/** Undoes holdAlarms, for a test about the pool firing the alarm itself. */
export async function releaseAlarms(): Promise<void> {
  await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
    delete (instance as { alarm?: unknown }).alarm;
  });
}

/** The gateway's real alarm(), whether or not it is held. */
export function alarmOf(instance: EccosGateway): Promise<void> {
  return Object.getPrototypeOf(instance).alarm.call(instance);
}

/** Runs the gateway's alarm once, clearing the scheduled one first as the runtime does. */
export async function runAlarm(): Promise<void> {
  await runInDurableObject(gatewayStub(), async (instance: EccosGateway, state: DurableObjectState) => {
    await state.storage.deleteAlarm();
    await alarmOf(instance);
  });
}
