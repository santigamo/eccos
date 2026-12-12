import type { WabaAccess } from "./control-plane";
import { effectiveSubscriberConfig } from "./effective-target";
import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";
import { wabaHealth } from "./health";

/** Why the newest forward failed, as a short code: the stored sentence stays internal. */
export type ForwardError = "http_error" | "timeout" | "unreachable";

/** `forwardOne`'s wording for an answer outside 2xx. */
const HTTP_FAILURE = /^subscriber returned (\d{3})\b/;

function forwardFailure(lastError: string | null): { httpStatus: number | null; error: ForwardError | null } {
  if (lastError === null) return { httpStatus: null, error: null };
  const http = HTTP_FAILURE.exec(lastError);
  if (http) return { httpStatus: Number(http[1]), error: "http_error" };
  return { httpStatus: null, error: /timeout|timed out/i.test(lastError) ? "timeout" : "unreachable" };
}

/** `GET /v1/wabas/{wabaId}/health`, from stored state only: nothing here reaches Meta. */
export async function readWabaHealth(env: Env, waba: WabaAccess) {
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
  const { health, reason } = wabaHealth(waba.status, target !== null, scope, reputation.bulkPause !== null, own?.relay ?? null);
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
