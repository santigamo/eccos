import type { WabaDisconnectReason } from "@eccos/gateway-contract";
import { HISTORY_SYNC_EXPIRED_ERROR, SYNC_UNCONFIRMED_ERROR } from "./coexistence";
import { UNSEALED_TOKEN_ERROR, type WabaAccess } from "./control-plane";
import { AWAITING_PHONE_NUMBER_ERROR } from "./provisioning-messages";

/** Why a WABA is not set up, as `GET /v1/wabas` states it. `setup_failed` covers every other cause. */
export type ProvisioningReason =
  | "awaiting_phone_number"
  | "meta_subscription_failed"
  | "coexistence_failed"
  | "coexistence_expired"
  | "coexistence_unconfirmed"
  | "reconnect_required"
  | "setup_failed";

const EXACT: Record<string, ProvisioningReason> = {
  [AWAITING_PHONE_NUMBER_ERROR]: "awaiting_phone_number",
  [HISTORY_SYNC_EXPIRED_ERROR]: "coexistence_expired",
  [SYNC_UNCONFIRMED_ERROR]: "coexistence_unconfirmed",
  [UNSEALED_TOKEN_ERROR]: "reconnect_required",
};

/** The stored `provisioning_error` is a sentence for operators; a platform reads a stable code. */
export function wabaReason(
  waba: Pick<WabaAccess, "disconnection" | "provisioningError">,
): WabaDisconnectReason | ProvisioningReason | null {
  if (waba.disconnection) return waba.disconnection.reason;
  const error = waba.provisioningError;
  if (error === null) return null;
  if (Object.hasOwn(EXACT, error)) return EXACT[error] as ProvisioningReason;
  if (error.startsWith("subscribed_apps")) return "meta_subscription_failed";
  if (error.startsWith("coexistence sync could not")) return "coexistence_failed";
  return "setup_failed";
}
