import { getControlPlaneStub } from "./control-plane-stub";
import { MetaGraphError, readWaba } from "./meta/connect-api";
import { getAppConfig } from "./tenant-config";
import type { MetaCheckVerdict } from "./waba-disconnect";

/** Only a Graph 4xx naming one of these codes is definitive; 5xx, timeouts and rate limits are not. */
export function metaCheckVerdict(error: unknown): MetaCheckVerdict {
  if (!(error instanceof MetaGraphError) || error.status < 400 || error.status >= 500) return "transient";
  if (error.code === 100) return "not_found";
  if (error.code === 190) return "token_invalid";
  if (error.code === 10 || (error.code !== null && error.code >= 200 && error.code < 300)) return "no_permission";
  return "transient";
}

/** The cron's daily read of each active WABA against Graph, a batch per run. */
export async function checkActiveWabas(env: Env, limit = 20): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  const cfg = getAppConfig(env);
  for (const { accountId, wabaId } of await controlPlane.claimWabaMetaChecks(limit)) {
    let verdict: MetaCheckVerdict;
    try {
      const waba = await controlPlane.getWabaRecord(accountId, wabaId);
      if (!waba) continue;
      await readWaba(cfg, wabaId, waba.metaAccessToken);
      verdict = "ok";
    } catch (error) {
      verdict = metaCheckVerdict(error);
    }
    const outcome = await controlPlane.recordWabaMetaCheck(accountId, wabaId, verdict).catch(() => null);
    if (verdict === "ok") continue;
    console.log(JSON.stringify({ event: "waba_meta_check", accountId, wabaId, verdict, failures: outcome }));
    if (outcome === "disconnected") {
      console.log(JSON.stringify({ event: "waba_disconnected", accountId, wabaId, reason: verdict, source: "meta_check" }));
    }
  }
}
