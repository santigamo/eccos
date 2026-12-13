import { templateRowsOf } from "@eccos/core/template-rules";
import type { AccountWabaResource, CopilotDiagnosis, CopilotErrorCode as MetaCode, CopilotRead } from "@eccos/gateway-contract";
import { z } from "zod";
import { logFailure } from "../tools/registry";
import { accountWabas } from "./waba";
import { type CopilotCall, defineCopilotTool } from "./tool";

const TEMPLATE_PAGE = 100;
/** The coexistence sync codes that say Meta refused the import. */
const SYNC_REFUSALS = new Set(["already_synced", "history_sharing_off", "not_permitted"]);

const readValue = <T>(read: CopilotRead<T> | undefined): T | null => (read && "value" in read ? read.value : null);

/**
 * Codes present now, for the host to match against the playbook's `triggers.codes` without
 * understanding them: Meta's send block, its recent send errors and health errors (codes and
 * subcodes), and the coexistence syncs Meta refused.
 */
export function signalsOf(wabas: AccountWabaResource[], diagnoses: (CopilotDiagnosis | null)[]): string[] {
  const codes = new Set<string>();
  const add = ({ code, subcode }: MetaCode) => {
    if (code !== null) codes.add(String(code));
    if (subcode !== null) codes.add(String(subcode));
  };
  for (const waba of wabas) if (waba.capabilities.send.blockCode) codes.add(waba.capabilities.send.blockCode);
  for (const diagnosis of diagnoses) {
    if (!diagnosis) continue;
    if (diagnosis.send.blockCode) codes.add(diagnosis.send.blockCode);
    diagnosis.send.recentErrors.forEach(add);
    for (const entity of [...(readValue(diagnosis.waba.health) ?? []), ...(readValue(diagnosis.phone?.health) ?? [])]) entity.errors.forEach(add);
    for (const sync of [diagnosis.coexistence.contacts, diagnosis.coexistence.history]) if (SYNC_REFUSALS.has(sync)) codes.add(sync);
  }
  return [...codes].sort();
}

/** The WABA's approved templates as name, language and category: never their bodies. Null when Meta did not answer. */
async function approvedTemplates({ actor, clients }: CopilotCall, wabaId: string) {
  const listed = await clients.gateway.listTemplates(wabaId, TEMPLATE_PAGE, actor.accountId);
  if (!listed.ok) return null;
  return templateRowsOf(listed.data)
    .filter((row) => row.status === "APPROVED")
    .map((row) => ({ name: String(row.name ?? ""), language: String(row.language ?? ""), category: String(row.category ?? "") }));
}

async function diagnosisOf({ actor, clients }: CopilotCall, wabaId: string): Promise<CopilotDiagnosis | null> {
  return clients.gateway.getCopilotDiagnosis(wabaId, actor.accountId).catch((error: unknown) => {
    logFailure("copilot_diagnosis_failure", "copilot_context_get", error);
    return null;
  });
}

export const copilotContextGet = defineCopilotTool({
  name: "copilot_context_get",
  title: "Copilot context",
  description: "The account's WABAs, numbers, sanitized diagnosis and approved templates, and the codes present now. For the host, not the model.",
  inputSchema: z.object({}),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async (_input, call) => {
    const wabas = await accountWabas(call);
    const rows = await Promise.all(
      wabas.map(async (waba) => {
        const [diagnosis, templates] = await Promise.all([
          diagnosisOf(call, waba.wabaId),
          waba.status === "active" ? approvedTemplates(call, waba.wabaId) : [],
        ]);
        return {
          wabaId: waba.wabaId,
          status: waba.status,
          readiness: waba.readiness,
          phones: waba.phones.map(({ phoneNumberId }) => ({ phoneNumberId })),
          diagnosis,
          templates,
        };
      }),
    );
    return { signals: signalsOf(wabas, rows.map((row) => row.diagnosis)), context: { wabas: rows } };
  },
});
