import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";
import { listPhoneNumbers } from "./meta/connect-api";
import { sendOpsAlert } from "./ops-alert";
import type { StorageStamp } from "./relay-storage";
import { getAppConfig } from "./tenant-config";

/**
 * A number added to an active WABA after onboarding: Meta delivers its messages before Eccos
 * knows it. The webhook holds them in the WABA's Durable Object and, at most once per window,
 * runs this off the response: read the WABA's numbers from Graph with its own token, adopt the
 * new ones the plan allows (`adoptLatePhones` queues `waba_connected`), then release what is
 * held. Batches of a number still unknown are discarded, as before, and the operator is told.
 */
export const PHONE_RECONCILE_EVERY_MS = 15 * 60_000;
/** A reconcile that never ended (the isolate died) stops counting as running after this. */
export const PHONE_RECONCILE_LEASE_MS = 2 * 60_000;
export const PHONE_ALERT_EVERY_MS = 24 * 3600_000;

type Outcome =
  | "adopted"
  | "subscription_required"
  | "registered_elsewhere"
  | "not_listed"
  | "failed"
  | "waba_inactive"
  | "reconnecting";

export async function reconcileWabaPhones(
  env: Env,
  accountId: string,
  wabaId: string,
  phoneNumberId: string,
  startedAt: number,
): Promise<void> {
  const gateway = getGatewayStubForWaba(env, wabaId);
  let outcome: Outcome = "failed";
  let phones: string[] | null = null;
  let storage: StorageStamp | undefined;
  try {
    const cp = getControlPlaneStub(env);
    const access = await cp.phoneReconcileAccess(accountId, wabaId);
    storage = access?.storage;
    if (!access) outcome = "waba_inactive";
    // The reconnect's completion releases what is held, with the phones it brings.
    else if (access.reconnecting) outcome = "reconnecting";
    else {
      const listed = await listPhoneNumbers(getAppConfig(env), wabaId, access.token);
      const result = await cp.adoptLatePhones(
        accountId,
        wabaId,
        listed.map((p) => ({ phoneNumberId: p.id, displayPhoneNumber: p.display_phone_number ?? "" })),
      );
      if (!result) outcome = "waba_inactive";
      else {
        phones = result.phones.map((p) => p.phoneNumberId);
        if (phones.includes(phoneNumberId)) outcome = "adopted";
        else if (result.refused.includes(phoneNumberId)) outcome = "subscription_required";
        else outcome = listed.some((p) => p.id === phoneNumberId) ? "registered_elsewhere" : "not_listed";
      }
    }
  } catch {
    // A failed read leaves the held batches to the next release, which discards an unknown number's.
  }
  const unasked = outcome === "waba_inactive" ? "inactive" : outcome === "reconnecting" ? "reconnecting" : null;
  try {
    const { released, discarded } = await gateway.endPhoneReconcile(startedAt, phones, unasked, storage);
    console.log(JSON.stringify({ event: "waba_phone_reconcile", accountId, wabaId, phoneNumberId, outcome, released, discarded }));
    if (!unasked && outcome !== "adopted" && (await gateway.claimPhoneAlert())) {
      await sendOpsAlert(
        env,
        `Eccos: WABA ${wabaId} (account ${accountId}) gets messages for phone number id ${phoneNumberId}, which Eccos could not adopt: ${outcome}. Its messages are discarded. Logs: waba_phone_reconcile.`,
      );
    }
  } catch {
    console.warn(JSON.stringify({ level: "warn", event: "waba_phone_reconcile_failed", accountId, wabaId, phoneNumberId, outcome }));
  }
}
