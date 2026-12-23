import type { WabaHealthReport } from "@eccos/gateway-contract";
import { forwardFailure } from "@eccos/gateway-contract/forward-failure";
import type { WabaAccess } from "./control-plane";
import { effectiveSubscriberConfig } from "./effective-target";
import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";
import { wabaHealth } from "./health";

/** `GET /v1/wabas/{wabaId}/health`, from stored state only: nothing here reaches Meta. */
export async function readWabaHealth(env: Env, waba: WabaAccess): Promise<WabaHealthReport> {
  const stub = getGatewayStubForWaba(env, waba.wabaId);
  const caller = { accountId: waba.accountId, operational: waba.status === "active" || waba.status === "disconnected" };
  const controlPlane = getControlPlaneStub(env);
  const [config, scope, reputation] = await Promise.all([
    effectiveSubscriberConfig(env, stub, caller),
    controlPlane.forwardingScope(waba.accountId),
    controlPlane.wabaReputation(waba.wabaId),
  ]);
  const target = config.source ?? null;
  const own = await stub.healthFor(caller, target !== null);
  const { health, reason } = wabaHealth(waba.status, target !== null, scope, waba.suspended, reputation.bulkPause !== null, own?.relay ?? null);
  const last = config.lastForward;
  return {
    wabaId: waba.wabaId,
    health,
    reason,
    status: waba.status,
    target,
    lastForward: last && {
      status: last.status,
      ok: last.status === "delivered",
      queuedAt: last.createdAt,
      finishedAt: last.finishedAt,
      ...forwardFailure(last.lastError),
    },
    held: own?.held.events ?? 0,
    sendState: waba.capabilities.send.status,
    blockCode: waba.capabilities.send.blockCode,
    bulkPause: reputation.bulkPause,
    quality: reputation.quality,
  };
}
