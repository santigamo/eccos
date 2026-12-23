import type { AccountWaba } from "./control-plane";
import { getControlPlaneStub } from "./control-plane-stub";
import { MetaGraphError, readPhoneQuality, readWaba } from "./meta/connect-api";
import { classifyGraphError } from "./meta/graph-error";
import { readHealthCategory } from "./meta/business-profile";
import { readWabaOwner } from "./meta/waba-owner";
import { sendOpsAlert } from "./ops-alert";
import { getAppConfig } from "./tenant-config";
import type { MetaCheckVerdict } from "./waba-disconnect";

/** This many definitive refusals in one run is a platform problem, not customers leaving. */
const MASS_FAILURES = 2;

/**
 * The shared Graph classifier decides definitive from in-doubt. On a WABA read, `#100` counts
 * only with subcode 33 ("does not exist or missing permissions"); any other request error is ours.
 */
export function metaCheckVerdict(error: unknown): MetaCheckVerdict {
  const kind = classifyGraphError(error);
  if (kind === "token") return "token_invalid";
  if (kind === "permission") return "no_permission";
  if (kind === "request" && error instanceof MetaGraphError && error.code === 100 && error.subcode === 33) return "not_found";
  return "transient";
}

const definitive = (verdict: MetaCheckVerdict) => verdict !== "ok" && verdict !== "transient";

async function readVerdict(env: Env, accountId: string, wabaId: string): Promise<MetaCheckVerdict | null> {
  try {
    const waba = await getControlPlaneStub(env).getWabaRecord(accountId, wabaId);
    if (!waba) return null;
    await readWaba(getAppConfig(env), wabaId, waba.metaAccessToken);
    await readQuality(env, accountId, wabaId, waba.metaAccessToken);
    if (waba.status === "active") await readHealthCategories(env, waba);
    await readOwner(env, accountId, wabaId, waba.metaAccessToken);
    return "ok";
  } catch (error) {
    return metaCheckVerdict(error);
  }
}

/**
 * Once the WABA read succeeded, one best-effort read of its numbers' quality (`phone-quality.ts`)
 * and Cloud API status (`phone-status.ts`), which may pause or lift bulk sends (`bulk-pause.ts`),
 * disconnect the WABA when every number dropped twice in a row (`coexistence_lapsed`), or
 * reactivate a lapsed WABA once a number reports CONNECTED/CLOUD_API again. A failure is logged
 * and never changes the verdict: it cannot count toward a Graph-refusal disconnect.
 */
async function readQuality(env: Env, accountId: string, wabaId: string, token: string): Promise<void> {
  try {
    const phones = await readPhoneQuality(getAppConfig(env), wabaId, token);
    const outcome = await getControlPlaneStub(env).recordWabaQuality(accountId, wabaId, phones);
    if (outcome === "disconnected") {
      console.log(JSON.stringify({ event: "waba_disconnected", accountId, wabaId, reason: "coexistence_lapsed", source: "meta_check" }));
    } else if (outcome === "reinstated") {
      console.log(JSON.stringify({ event: "waba_reinstated", accountId, wabaId, reason: "coexistence_lapsed", source: "meta_check" }));
    } else if (outcome === "held") {
      console.warn(JSON.stringify({ level: "warn", event: "waba_phone_drop_held", accountId, wabaId }));
      if (await getControlPlaneStub(env).claimMetaCheckAlert()) {
        await sendOpsAlert(
          env,
          "Eccos: Meta reports numbers of several WABAs as dropped off the Cloud API within a few hours. None is stopped until it has lasted 6 hours. Check Meta's status. Logs: waba_phone_drop_held.",
          null,
        );
      }
    }
  } catch (error) {
    const code = error instanceof MetaGraphError ? error.code : null;
    console.warn(JSON.stringify({ level: "warn", event: "waba_quality_read_failed", accountId, wabaId, code, errorType: error instanceof Error ? error.name : "unknown" }));
  }
}

/**
 * Best effort and apart from the quality read: whether each number's business category is health
 * (`health-data.ts`). A number Meta does not answer for keeps what was known.
 */
async function readHealthCategories(env: Env, { accountId, wabaId, metaAccessToken, phones }: AccountWaba): Promise<void> {
  const cfg = getAppConfig(env);
  const answers = await Promise.allSettled(
    phones.map(async ({ phoneNumberId }) => ({ phoneNumberId, health: await readHealthCategory(cfg, phoneNumberId, metaAccessToken) })),
  );
  const failed = answers.filter(({ status }) => status === "rejected").length;
  if (failed > 0) console.warn(JSON.stringify({ level: "warn", event: "waba_profile_read_failed", accountId, wabaId, failed }));
  const read = answers.flatMap((answer) =>
    answer.status === "fulfilled" && answer.value.health !== null ? [{ phoneNumberId: answer.value.phoneNumberId, health: answer.value.health }] : [],
  );
  if (read.length > 0) await getControlPlaneStub(env).recordHealthCategories(accountId, wabaId, read).catch(() => undefined);
}

/** Best effort, like the quality read: keeps the WABA's owner portfolio current, and fills it for one connected before it was read. */
async function readOwner(env: Env, accountId: string, wabaId: string, token: string): Promise<void> {
  const owner = await readWabaOwner(getAppConfig(env), wabaId, token);
  if (owner) await getControlPlaneStub(env).recordWabaOwner(accountId, wabaId, owner).catch(() => undefined);
}

async function record(env: Env, accountId: string, wabaId: string, verdict: MetaCheckVerdict): Promise<void> {
  const outcome = await getControlPlaneStub(env)
    .recordWabaMetaCheck(accountId, wabaId, verdict)
    .catch(() => null);
  if (verdict === "ok") return;
  console.log(JSON.stringify({ event: "waba_meta_check", accountId, wabaId, verdict, failures: outcome }));
  if (outcome === "disconnected") {
    console.log(JSON.stringify({ event: "waba_disconnected", accountId, wabaId, reason: verdict, source: "meta_check" }));
  }
}

/** One WABA now, outside the batch: a partner event that did not name this app. */
export async function checkWaba(env: Env, accountId: string, wabaId: string): Promise<void> {
  const verdict = await readVerdict(env, accountId, wabaId);
  if (verdict) await record(env, accountId, wabaId, verdict);
}

/**
 * The cron's daily read of each active WABA against Graph, a batch per run. When several
 * refuse definitively in one run, none is counted: one alert to the operator instead.
 */
export async function checkActiveWabas(env: Env, limit = 20): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  const checked: { accountId: string; wabaId: string; active: boolean; verdict: MetaCheckVerdict }[] = [];
  for (const { accountId, wabaId, active } of await controlPlane.claimWabaMetaChecks(limit)) {
    const verdict = await readVerdict(env, accountId, wabaId);
    if (verdict) checked.push({ accountId, wabaId, active, verdict });
  }
  // A lapsed WABA is already stopped: its refusal says nothing about the platform, but a platform failure is not its own.
  const refused = checked.filter(({ active, verdict }) => active && definitive(verdict));
  const mass = refused.length >= MASS_FAILURES;
  for (const { accountId, wabaId, verdict } of checked) {
    await record(env, accountId, wabaId, mass && definitive(verdict) ? "transient" : verdict);
  }
  if (!mass) return;
  const verdicts = [...new Set(refused.map(({ verdict }) => verdict))].sort().join(",");
  console.warn(JSON.stringify({ level: "warn", event: "waba_meta_check_suspended", refused: refused.length, checked: checked.length, verdicts }));
  if (await controlPlane.claimMetaCheckAlert()) {
    await sendOpsAlert(
      env,
      `Eccos: the daily Meta check got ${refused.length} definitive refusals out of ${checked.length} WABAs in one run (${verdicts}). Nothing was marked disconnected. Check the Meta app and its tokens. Logs: waba_meta_check_suspended.`,
      null,
    );
  }
}
