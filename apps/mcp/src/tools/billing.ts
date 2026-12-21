import type { BillingRefusalCode } from "@eccos/console-contract";
import { BILLING_STATUSES, blocksSends } from "@eccos/gateway-contract/billing-status";
import { z } from "zod";
import { type Guidance, type Step, callable, offer } from "./next";
import { GRANT_REFUSED, type McpActor, ToolError, type ToolDeps, actorRef, defineTool } from "./registry";

const FORBIDDEN =
  "Billing is visible only to owners and admins of this workspace, and the person this agent acts for is no longer one. Ask an owner or admin to check billing in the Eccos console.";

/** Where a person subscribes: the console's Billing page, never a payment link in the conversation. */
export const subscribeInConsole = (deps: ToolDeps) =>
  `A workspace owner or admin subscribes on the console's Billing page (${deps.consoleOrigin}/billing), in a browser; you cannot do it for them.`;

export const AFTER_SUBSCRIBING: Step = { tool: "billing_get", call: "Once they have, call billing_get to confirm." };

/**
 * `fact` needs a subscription. Names billing_get only when this connection may call it, and never
 * asks for eccos:administer: subscribing happens in the browser, not through the agent.
 */
export function subscriptionNeeded(deps: ToolDeps, actor: McpActor, fact: string): Guidance {
  const said = `${fact} ${subscribeInConsole(deps)}`;
  return callable(deps, AFTER_SUBSCRIBING.tool) ? offer(deps, actor, said, AFTER_SUBSCRIBING) : { detail: said, nextTool: null };
}

const refusal = (code: Exclude<BillingRefusalCode, "billing_disabled">) => (code === "forbidden" ? FORBIDDEN : GRANT_REFUSED[code]);

export const billingGet = defineTool({
  name: "billing_get",
  action: "administer",
  reads: [],
  stepUp: false,
  title: "Get the workspace's billing",
  description: [
    "Says whether this workspace can add a WhatsApp number now (connectPolicy open) or needs a subscription first, its billing status, the",
    "numbers billed and the monthly price in euros. The first number needs no subscription. Call it before connect_link_create, and after",
    "the person pays.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({
    enabled: z.boolean(),
    connectPolicy: z.enum(["open", "closed"]).nullable(),
    status: z.enum(BILLING_STATUSES).nullable().describe("Sending stops only while it is paused or closed."),
    numbers: z.number().int().nullable(),
    monthlyEuros: z.number().nullable(),
    hasBillingAccount: z.boolean().nullable(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (_input, actor, deps) => {
    const { console } = deps.for("administer");
    const result = await console.getBilling(actorRef(actor));
    if (!result.ok) {
      if (result.code !== "billing_disabled") throw new ToolError(refusal(result.code), result.code);
      return {
        enabled: false,
        connectPolicy: null,
        status: null,
        numbers: null,
        monthlyEuros: null,
        hasBillingAccount: null,
        detail: "This deployment runs without billing, so no subscription is needed.",
        nextTool: null,
      };
    }
    const { billing } = result;
    const priced = `${billing.numbers} ${billing.numbers === 1 ? "number is" : "numbers are"} billed, ${billing.monthlyEuros} euros a month.`;
    const sending = blocksSends(billing.billingStatus)
      ? "numbers already connected cannot send until it is active"
      : "numbers already connected keep sending";
    return {
      enabled: true,
      connectPolicy: billing.canAddNumber ? ("open" as const) : ("closed" as const),
      status: billing.billingStatus,
      numbers: billing.numbers,
      monthlyEuros: billing.monthlyEuros,
      hasBillingAccount: billing.hasCustomer,
      ...(billing.canAddNumber
        ? offer(deps, actor, `Numbers can be added. ${priced}`)
        : subscriptionNeeded(deps, actor, `A subscription is required before a number can be added; ${sending}. ${priced}`)),
    };
  },
});
