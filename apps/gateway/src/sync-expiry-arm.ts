import { getControlPlaneStub } from "./control-plane-stub";
import { runBoundedPool } from "./gateway";
import { getGatewayStubForWaba } from "./gateway-stub";

const ARM_CONCURRENCY = 5;

/** The cron's pass over the WABAs' sync expiry alarms: an idle object runs no code until something calls it. */
export async function armSyncExpiries(env: Env, limit = 20): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  const armed: string[] = [];
  await runBoundedPool(await controlPlane.claimSyncExpiries(limit), ARM_CONCURRENCY, async (wabaId) => {
    try {
      await getGatewayStubForWaba(env, wabaId).armSyncExpiry();
      armed.push(wabaId);
    } catch (error) {
      console.warn(JSON.stringify({ level: "warn", area: "history", event: "expiry-arm-failed", wabaId, errorType: error instanceof Error ? error.name : "unknown" }));
    }
  });
  if (armed.length > 0) await controlPlane.markSyncExpiriesArmed(armed);
}
