import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";

/** The cron's purge of WABAs removed more than the grace period ago (`waba-removals.ts`). */
export async function purgeRemovedWabas(env: Env, limit = 10): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  for (const wabaId of await controlPlane.dueWabaPurges(limit)) {
    try {
      await getGatewayStubForWaba(env, wabaId).purge();
      await controlPlane.clearWabaRemoval(wabaId);
      console.log(JSON.stringify({ event: "waba_purged", wabaId }));
    } catch (error) {
      // The tombstone stays, so the next run tries again.
      console.warn(JSON.stringify({ level: "warn", event: "waba_purge_failed", wabaId, errorType: error instanceof Error ? error.name : "unknown" }));
    }
  }
}
