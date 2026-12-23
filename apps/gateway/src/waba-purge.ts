import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";
import type { WabaPurge } from "./waba-removals";

/** Deletes everything a removed WABA stored, then its tombstone. */
export async function purgeWaba(env: Env, { wabaId, attempt, storage }: WabaPurge): Promise<void> {
  try {
    await getGatewayStubForWaba(env, wabaId).purge(attempt, storage);
    await getControlPlaneStub(env).clearWabaRemoval(wabaId, attempt);
    console.log(JSON.stringify({ event: "waba_purged", wabaId }));
  } catch (error) {
    // The tombstone stays, so the next cron run tries again.
    console.warn(JSON.stringify({ level: "warn", event: "waba_purge_failed", wabaId, errorType: error instanceof Error ? error.name : "unknown" }));
  }
}

/** The cron's purge of the WABAs due one (`waba-removals.ts`). */
export async function purgeRemovedWabas(env: Env, limit = 10, accountId: string | null = null): Promise<void> {
  for (const purge of await getControlPlaneStub(env).claimWabaPurges(limit, accountId)) await purgeWaba(env, purge);
}
