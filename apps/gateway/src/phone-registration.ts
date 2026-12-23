import type { AccountWaba } from "./control-plane";
import { getControlPlaneStub } from "./control-plane-stub";
import { MetaGraphError, readPhoneQuality, registerPhone } from "./meta/connect-api";
import { sendOpsAlert } from "./ops-alert";
import { getAppConfig } from "./tenant-config";

/**
 * Embedded Signup verifies a new number but leaves it `PENDING` on no platform: it neither sends
 * nor receives until it is registered with the Cloud API. A number on the WhatsApp Business app,
 * or already on a platform, is never touched: registering it would take it from where it works.
 */
async function registerPending(env: Env, { accountId, wabaId, metaAccessToken }: AccountWaba): Promise<void> {
  const cfg = getAppConfig(env);
  const listed = await readPhoneQuality(cfg, wabaId, metaAccessToken);
  let failure: unknown = null;
  for (const { phoneNumberId, status, platformType, isOnBizApp } of listed) {
    if (status !== "PENDING" || platformType !== "NOT_APPLICABLE" || isOnBizApp !== false) continue;
    try {
      const claim = await getControlPlaneStub(env).claimPhoneRegistration(accountId, wabaId, phoneNumberId);
      if (claim === "not_registered_here") continue;
      if (claim === "limit_reached") throw new Error("registration limit reached");
      await registerPhone(cfg, phoneNumberId, metaAccessToken, claim.pin);
      console.log(JSON.stringify({ event: "phone_registered", accountId, wabaId, phoneNumberId }));
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure !== null) throw failure;
}

/** Never throws: the WABA is connected either way. A failure alerts, and `reconcileWaba` retries it. */
export async function registerNewNumbers(env: Env, waba: AccountWaba): Promise<void> {
  if (waba.coexistence.verifiedOnboardingType === "coexistence") return;
  let failure: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await registerPending(env, waba);
    } catch (error) {
      failure = error;
      // Meta refused: the same PIN again would only spend another of the number's registrations.
      if (error instanceof MetaGraphError && error.status < 500) break;
    }
  }
  const { accountId, wabaId } = waba;
  const meta = failure instanceof MetaGraphError ? failure : null;
  console.error(
    JSON.stringify({
      level: "error",
      event: "phone_registration_failed",
      accountId,
      wabaId,
      status: meta?.status ?? null,
      code: meta?.code ?? null,
      subcode: meta?.subcode ?? null,
      errorType: failure instanceof Error ? failure.name : "unknown",
      ...(meta?.fbtraceId ? { fbtraceId: meta.fbtraceId } : {}),
    }),
  );
  await sendOpsAlert(
    env,
    `Eccos: a WABA connected, but registering its new number with the Cloud API failed (${meta?.code ? `Meta #${meta.code}` : "no Meta code"}). It may not send or receive. Logs: phone_registration_failed.`,
    { accountId, wabaId },
  );
}
