import type { SubscriberConfig } from "@eccos/gateway-contract";
import { getControlPlaneStub } from "./control-plane-stub";
import type { EccosGateway, TargetCaller } from "./gateway";

/** The WABA's forwarding as it drains: its own target, else the account's (`EccosGateway.drainTarget`). */
export async function effectiveSubscriberConfig(
  env: Env,
  stub: DurableObjectStub<EccosGateway>,
  caller: TargetCaller,
): Promise<SubscriberConfig> {
  const [local, account] = await Promise.all([
    stub.getSubscriberConfig(caller),
    getControlPlaneStub(env).accountWebhook(caller.accountId),
  ]);
  if (local.url !== null) return { ...local, source: "waba" };
  return { ...local, url: account.url, hasSecret: account.hasSecret, source: account.url === null ? null : "account" };
}
