import { canSendTemplate, templateRowsOf } from "@eccos/core/template-rules";
import type { AccountWabaResource, CopilotDiagnosis, CopilotErrorCode as MetaCode, CopilotRead, CopilotSendError } from "@eccos/gateway-contract";
import { z } from "zod";
import { logFailure } from "../tools/registry";
import { accountWabas } from "./waba";
import { type CopilotCall, defineCopilotTool } from "./tool";

const TEMPLATE_PAGE = 100;
export const DAY_MS = 86_400_000;

const readValue = <T>(read: CopilotRead<T> | undefined): T | null => (read && "value" in read ? read.value : null);

/**
 * Meta's send errors that still stand: on an active WABA, from the last 24 hours, and with no send
 * since that Meta reported delivered. Older ones stay in the context with their time.
 */
export function liveSendErrors(waba: AccountWabaResource, diagnosis: CopilotDiagnosis | null, now: number): CopilotSendError[] {
  if (waba.status !== "active" || !diagnosis) return [];
  const since = Math.max(now - DAY_MS, diagnosis.send.lastDeliveredAt ?? 0);
  return diagnosis.send.recentErrors.filter((error) => error.createdAt > since);
}

/**
 * Codes present now, for the host to match against the playbook's `triggers.codes` without
 * understanding them: Meta's send block, its live send errors and its health errors (codes and
 * subcodes).
 */
export function signalsOf(rows: { waba: AccountWabaResource; diagnosis: CopilotDiagnosis | null }[], now: number): string[] {
  const codes = new Set<string>();
  const add = ({ code, subcode }: MetaCode) => {
    if (code !== null) codes.add(String(code));
    if (subcode !== null) codes.add(String(subcode));
  };
  for (const { waba, diagnosis } of rows) {
    if (waba.capabilities.send.blockCode) codes.add(waba.capabilities.send.blockCode);
    if (!diagnosis) continue;
    if (diagnosis.send.blockCode) codes.add(diagnosis.send.blockCode);
    liveSendErrors(waba, diagnosis, now).forEach(add);
    for (const entity of [...(readValue(diagnosis.waba.health) ?? []), ...(readValue(diagnosis.phone?.health) ?? [])]) entity.errors.forEach(add);
  }
  return [...codes].sort();
}

/** The WABA's sendable templates as name, language and category: never their bodies. Null when Meta did not answer. */
async function approvedTemplates({ actor, clients }: CopilotCall, wabaId: string) {
  const listed = await clients.gateway.listTemplates(wabaId, TEMPLATE_PAGE, actor.accountId).catch((error: unknown) => {
    logFailure("copilot_templates_failure", "copilot_context_get", error);
    return null;
  });
  if (!listed?.ok) return null;
  return templateRowsOf(listed.data)
    .filter((row) => canSendTemplate(row.status))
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
  description:
    "The account's WABAs, numbers, sanitized diagnosis and approved templates, the codes present now, and the person's time zone (diagnosis times are epoch ms). For the host, not the model.",
  inputSchema: z.object({}),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async (_input, call) => {
    const wabas = await accountWabas(call);
    const read = await Promise.all(
      wabas.map(async (waba) => {
        const [diagnosis, templates] = await Promise.all([
          diagnosisOf(call, waba.wabaId),
          waba.status === "active" ? approvedTemplates(call, waba.wabaId) : [],
        ]);
        return { waba, diagnosis, templates };
      }),
    );
    return {
      signals: signalsOf(read, Date.now()),
      context: {
        timeZone: call.actor.timeZone ?? null,
        wabas: read.map(({ waba, diagnosis, templates }) => ({
          wabaId: waba.wabaId,
          status: waba.status,
          readiness: waba.readiness,
          phones: waba.phones.map(({ phoneNumberId }) => ({ phoneNumberId })),
          diagnosis,
          templates,
        })),
      },
    };
  },
});
