import { playbookSchema } from "@eccos/copilot-playbooks";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { z } from "zod";
import { type CopilotCall, CopilotError, defineCopilotTool } from "./tool";
import { accountWabas, chooseWaba } from "./waba";

type Verdict = { ok: true } | { ok: false; code: string };

const OK: Verdict = { ok: true };
const no = (code: string): Verdict => ({ ok: false, code });

/** The checks a playbook entry names in `verify`, each answered from Eccos's own state. */
const CHECKS: Record<z.infer<typeof playbookSchema.shape.verify>, (waba: AccountWabaResource, call: CopilotCall) => Promise<Verdict>> = {
  "waba-connected": async (waba) => (waba.status !== "active" ? no(waba.status) : waba.phones.length === 0 ? no("no_phone") : OK),
  "send-ok": async (waba) => {
    if (waba.status !== "active") return no(waba.status);
    const { send } = waba.capabilities;
    if (send.status === "blocked") return no(send.blockCode ?? "send_blocked");
    return send.status === "verified" ? OK : no("send_unverified");
  },
  // Meta lists Eccos among the WABA's subscribed apps, and Eccos has received from the number.
  "webhook-ok": async (waba, { actor, clients }) => {
    if (waba.status !== "active") return no(waba.status);
    const { subscribedApps } = await clients.gateway.getCopilotDiagnosis(waba.wabaId, actor.accountId);
    if (!("value" in subscribedApps)) throw new CopilotError("upstream_error");
    if (!subscribedApps.value.eccosSubscribed) return no("not_subscribed");
    return waba.capabilities.receive.status === "verified" ? OK : no("receive_unverified");
  },
};

export const copilotVerify = defineCopilotTool({
  name: "copilot_verify",
  title: "Copilot check",
  description: "Runs one playbook check against Eccos's state. For the host, not the model.",
  inputSchema: z.object({
    check: playbookSchema.shape.verify,
    target: z.string().trim().min(1).max(64).optional().describe("The wabaId, when the account has several."),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async ({ check, target }, call) => {
    const wabas = await accountWabas(call);
    if (wabas.length === 0) return no("no_waba");
    return CHECKS[check](chooseWaba(wabas, target), call);
  },
});
