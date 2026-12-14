import { playbookSchema } from "@eccos/copilot-playbooks";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { z } from "zod";
import { DAY_MS, liveSendErrors } from "./context";
import { type CopilotCall, CopilotError, defineCopilotTool } from "./tool";
import { accountWabas, chooseWaba } from "./waba";

type Verdict = { ok: true } | { ok: false; code: string };
type Check = z.infer<typeof playbookSchema.shape.verify>;

const OK: Verdict = { ok: true };
const no = (code: string): Verdict => ({ ok: false, code });

/** When its last successful connection finished, a reconnect of an active WABA included (provisionedAt from an older gateway). */
const connectedAt = (waba: AccountWabaResource) => waba.lastConnectedAt ?? waba.provisionedAt ?? 0;

/** Meta's code for a restriction that never blocks the send state, so a verified number can still be under it. */
const ACCESS_DENIED = 131005;

/** Each playbook `verify` check for one WABA, answered from Eccos's own state. */
const CHECKS: Record<Check, (waba: AccountWabaResource, call: CopilotCall) => Promise<Verdict>> = {
  "waba-connected": async (waba) => (waba.status !== "active" ? no(waba.status) : waba.phones.length === 0 ? no("no_phone") : OK),
  "send-ok": async (waba, { actor, clients }) => {
    if (waba.status !== "active") return no(waba.status);
    const { send } = waba.capabilities;
    if (send.status === "blocked") return no(send.blockCode ?? "send_blocked");
    if (send.status !== "verified") return no("send_unverified");
    const diagnosis = await clients.gateway.getCopilotDiagnosis(waba.wabaId, actor.accountId);
    return liveSendErrors(waba, diagnosis, Date.now()).some((error) => error.code === ACCESS_DENIED) ? no(String(ACCESS_DENIED)) : OK;
  },
  // Eccos stays subscribed and an event came in since the last connection, within a day: receive is
  // proven once per connection, so only fresh traffic says webhooks still arrive.
  "webhook-ok": async (waba, { actor, clients }) => {
    if (waba.status !== "active") return no(waba.status);
    const [{ subscribedApps }, [latest]] = await Promise.all([
      clients.gateway.getCopilotDiagnosis(waba.wabaId, actor.accountId),
      clients.gateway.listInbound({ wabaId: waba.wabaId, limit: 1 }, actor.accountId),
    ]);
    if (!("value" in subscribedApps)) throw new CopilotError("upstream_error");
    if (!subscribedApps.value.eccosSubscribed) return no("not_subscribed");
    const since = Math.max(Date.now() - DAY_MS, connectedAt(waba));
    return latest && latest.received_at > since ? OK : no("no_recent_event");
  },
};

/**
 * Without a target, the whole account: for `waba-connected` none still pending or failed, then
 * every active WABA passes the check, in wabaId order; the first failure is the answer. A quiet
 * number says nothing about webhooks, so `webhook-ok` checks only the newest connection.
 */
async function wholeAccount(check: Check, wabas: AccountWabaResource[], call: CopilotCall): Promise<Verdict> {
  const sorted = [...wabas].sort((a, b) => a.wabaId.localeCompare(b.wabaId));
  const unsettled = check === "waba-connected" ? sorted.find((waba) => waba.status === "pending" || waba.status === "failed") : undefined;
  if (unsettled) return no(unsettled.status);
  const active = sorted.filter((waba) => waba.status === "active");
  if (active.length === 0) return no(sorted[0]?.status ?? "no_waba");
  for (const waba of check === "webhook-ok" ? [newestConnection(active)] : active) {
    const verdict = await CHECKS[check](waba, call);
    if (!verdict.ok) return verdict;
  }
  return OK;
}

const newestConnection = (wabas: AccountWabaResource[]) =>
  wabas.reduce((newest, waba) => (connectedAt(waba) > connectedAt(newest) ? waba : newest));

export const copilotVerify = defineCopilotTool({
  name: "copilot_verify",
  title: "Copilot check",
  description: "Runs one playbook check against Eccos's state, for one WABA or the whole account. For the host, not the model.",
  inputSchema: z.object({
    check: playbookSchema.shape.verify,
    target: z.string().trim().min(1).max(64).optional().describe("One wabaId; omitted, every WABA of the account."),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async ({ check, target }, call) => {
    const wabas = await accountWabas(call);
    if (wabas.length === 0) return no("no_waba");
    return target === undefined ? wholeAccount(check, wabas, call) : CHECKS[check](chooseWaba(wabas, target), call);
  },
});
