import type { BillingRefusalCode } from "@eccos/console-contract";
import { BILLING_STATUSES, blocksSends } from "@eccos/gateway-contract/billing-status";
import { z } from "zod";
import { offer } from "./next";
import { GRANT_REFUSED, ToolError, actorRef, defineTool } from "./registry";

const FORBIDDEN =
  "Billing is visible only to owners and admins of this workspace, and the person this agent acts for is no longer one. Ask an owner or admin to check billing in the Eccos console.";

const BILLING_DISABLED = "This Eccos deployment runs without billing, so no subscription is needed and there is no checkout.";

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
        : offer(deps, actor, `A subscription is required before a number can be added; ${sending}. ${priced}`, {
            tool: "billing_link_create",
            call: "Call billing_link_create and give the person the link.",
          })),
    };
  },
});

export const billingLinkCreate = defineTool({
  name: "billing_link_create",
  action: "administer",
  reads: [],
  stepUp: false,
  sensitive: true,
  title: "Create a link to subscribe or manage billing",
  description: [
    "Makes a payment page link for an owner or admin to open in a browser; you cannot pay yourself. subscribe (the default) gives the checkout",
    "for a subscription priced per number, or the billing portal when one is live; manage gives the portal (card, invoices, cancelling).",
  ].join(" "),
  inputSchema: z.object({
    purpose: z.enum(["subscribe", "manage"]).default("subscribe"),
  }),
  outputSchema: z.object({
    kind: z.enum(["checkout", "portal"]),
    url: z.string().describe("For a person to open."),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  audit: (input) => ({ purpose: input.purpose }),
  run: async (input, actor, deps) => {
    const { console } = deps.for("administer");
    const link =
      input.purpose === "manage" ? await console.openBillingPortal(actorRef(actor)) : await console.startCheckout(actorRef(actor));
    if (!link.ok) {
      if (link.code === "billing_disabled") {
        throw new ToolError(
          offer(deps, actor, BILLING_DISABLED, { tool: "connect_link_create", call: "Call connect_link_create to connect a number." }).detail,
          link.code,
        );
      }
      if (link.code === "no_billing_account") {
        throw new ToolError(
          'This workspace has never subscribed, so it has no billing portal yet. Call billing_link_create with purpose: "subscribe" to start a subscription.',
          link.code,
        );
      }
      throw new ToolError(refusal(link.code), link.code);
    }
    return {
      kind: link.kind,
      url: link.url,
      ...(link.kind === "checkout"
        ? offer(deps, actor, "Give this checkout link to the person; they open it in a browser and pay by card.", {
            tool: "billing_get",
            call: "Then call billing_get to confirm numbers can be added.",
          })
        : offer(
            deps,
            actor,
            "The workspace already has a billing account, so this is its billing portal. Give the link to the person; they open it in a browser to manage the subscription, card and invoices.",
          )),
    };
  },
});
