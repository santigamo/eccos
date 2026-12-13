import { getControlPlaneStub } from "./control-plane-stub";
import { runBoundedPool } from "./gateway";
import { getGatewayStubForWaba } from "./gateway-stub";
import { type AlertFacts, proactiveAlertsOn } from "./proactive-alerts";
import { withTimeout } from "./with-timeout";

const PROBE_CONCURRENCY = 6;
const PROBE_TIMEOUT_MS = 5_000;

/**
 * The cron's proactive-alert pass: reads each eligible active WABA's data plane, then lets
 * the control plane raise and clear. A WABA whose read fails keeps its data-plane alerts as
 * they were until the next tick. Off, nothing is read.
 */
export async function scanProactiveAlerts(env: Env): Promise<void> {
  if (!proactiveAlertsOn(env)) return;
  const controlPlane = getControlPlaneStub(env);
  const facts: Record<string, AlertFacts> = {};
  await runBoundedPool(await controlPlane.proactiveAlertProbes(), PROBE_CONCURRENCY, async ({ accountId, wabaId, accountTarget }) => {
    const read = getGatewayStubForWaba(env, wabaId).alertFacts({ accountId, operational: true }, accountTarget);
    const found = await withTimeout(read, PROBE_TIMEOUT_MS).catch(() => null);
    if (found) facts[wabaId] = found;
  });
  await controlPlane.runProactiveAlerts(facts);
}
