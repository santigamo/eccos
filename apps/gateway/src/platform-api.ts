import type { ConnectSessionResult, PlatformWaba, SetWabaReferenceResult } from "@eccos/gateway-contract";
import { ACCOUNT_SUSPENDED, isAccountSuspended } from "./account-suspension";
import { PLATFORM_NOT_ENABLED, RETURN_ORIGIN_NOT_SET, RETURN_URL_NOT_ALLOWED, type WabaAccess } from "./control-plane";
import { getControlPlaneStub } from "./control-plane-stub";
import { isConnectConfigurationError, startConnectSession } from "./routes/connect";
import { wabaReason } from "./waba-reason";
import { parseWabaReference } from "./waba-reference";

// The platform API's rules, shared by its HTTP routes and GatewayRPC.

export function platformWaba(waba: WabaAccess): PlatformWaba {
  const reason = wabaReason(waba);
  return {
    wabaId: waba.wabaId,
    reference: waba.reference,
    status: waba.status,
    ...(waba.suspended ? { suspended: true as const } : {}),
    ...(reason ? { reason } : {}),
    ...(waba.sessionId ? { sessionId: waba.sessionId } : {}),
    phones: waba.phones,
  };
}

export async function setReference(env: Env, accountId: string, wabaId: string, value: unknown): Promise<SetWabaReferenceResult> {
  const reference = parseWabaReference(value);
  if (reference === null) return { ok: false, code: "invalid_reference" };
  const result = await getControlPlaneStub(env).setWabaReference(accountId, wabaId, reference);
  if (result === null) return { ok: false, code: "not_found" };
  if (result === "conflict") return { ok: false, code: "reference_conflict" };
  return { ok: true, waba: platformWaba(result) };
}

/** Throws what is neither a refusal nor missing connect configuration. */
export async function openConnectSession(
  env: Env,
  accountId: string,
  publicOrigin: string,
  input: { reference?: unknown; returnUrl?: unknown },
): Promise<ConnectSessionResult> {
  const reference = parseWabaReference(input.reference);
  if (reference === null) return { ok: false, code: "invalid_reference" };
  if (typeof input.returnUrl !== "string") return { ok: false, code: RETURN_URL_NOT_ALLOWED };
  try {
    return { ok: true, ...(await startConnectSession(env, accountId, publicOrigin, { reference, returnUrl: input.returnUrl })) };
  } catch (error) {
    if (isAccountSuspended(error)) return { ok: false, code: ACCOUNT_SUSPENDED };
    const message = error instanceof Error ? error.message : String(error);
    if (message === PLATFORM_NOT_ENABLED || message === RETURN_ORIGIN_NOT_SET || message === RETURN_URL_NOT_ALLOWED) {
      return { ok: false, code: message };
    }
    if (isConnectConfigurationError(message)) return { ok: false, code: "connect_unconfigured", detail: message };
    throw error;
  }
}
