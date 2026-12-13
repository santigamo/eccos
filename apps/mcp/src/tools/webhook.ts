import { z } from "zod";
import { offer } from "./next";
import { reconnectAdvice, whyDisconnected } from "./numbers";
import { ToolError, defineTool } from "./registry";
import { isoTime, ownedWaba, wabaIdInput } from "./scope";

/** Where events go stays console-only (eccos-sqtv.3), so every missing target points there. */
const SET_IN_CONSOLE = "A workspace owner or admin sets it on the console's Webhooks screen.";

export const webhookGet = defineTool({
  name: "webhook_get",
  action: "operate",
  stepUp: false,
  title: "Get the webhook target",
  description: [
    "Returns where Eccos forwards a WABA's incoming events (the URL in force and whose it is), whether forwards are signed, and the last",
    "forward. Use it to see why events are not arriving. Only an owner or admin changes the webhook, on the console's Webhooks screen.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    wabaId: z.string(),
    url: z.string().nullable(),
    source: z.enum(["waba", "account"]).nullable().describe("account: the account's webhook, used by every WABA without its own."),
    hasSecret: z.boolean().describe("Whether forwards carry an x-eccos-signature header."),
    lastForward: z
      .object({
        status: z.string(),
        attempts: z.number(),
        createdAt: z.string(),
        finishedAt: z.string().nullable(),
        lastError: z.string().nullable(),
      })
      .nullable(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("operate");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    // The effective target: the WABA's own, else the account's (the console's Webhooks read).
    const config = await gateway.getSubscriberConfig(waba.wabaId, actor.accountId);
    const source = config.url === null ? null : (config.source ?? null);
    const where = source === "account" ? "the account's webhook URL (this WABA has none of its own)" : "this URL";
    const detail =
      config.url === null
        ? `No webhook target is set, so incoming events wait in the queue. ${SET_IN_CONSOLE}`
        : config.hasSecret
          ? `Events are forwarded to ${where}, signed in the x-eccos-signature header.`
          : `Events are forwarded to ${where} unsigned: no signing secret is set. ${SET_IN_CONSOLE}`;
    const last = config.lastForward;
    return {
      wabaId: waba.wabaId,
      url: config.url,
      source,
      hasSecret: config.hasSecret,
      lastForward: last && {
        status: last.status,
        attempts: last.attempts,
        createdAt: isoTime(last.createdAt) as string,
        finishedAt: isoTime(last.finishedAt),
        lastError: last.lastError,
      },
      detail,
      nextTool: null,
    };
  },
});

export const webhookResubscribe = defineTool({
  name: "webhook_resubscribe",
  action: "configure",
  stepUp: true,
  title: "Redo the Meta webhook subscription",
  description: [
    "Asks Meta again to send an active WABA's events to Eccos, when messages stopped reaching Eccos itself; it does not change where Eccos",
    "forwards them. Safe to repeat.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    status: z.literal("resubscribed"),
    wabaId: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  audit: (input, output) => ({ wabaId: output?.wabaId ?? input.wabaId ?? null }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("configure");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    // The console resubscribes only an active WABA (withScopedGateway's default scope).
    if (waba.status === "disconnected") {
      throw new ToolError(
        reconnectAdvice(waba, actor, deps, `WABA ${waba.wabaId} is disconnected: ${whyDisconnected(waba)} Resubscribing cannot fix that.`).detail,
      );
    }
    if (waba.status !== "active") {
      throw new ToolError(
        offer(deps, actor, `WABA ${waba.wabaId} is ${waba.status}, not active, so there is no subscription to redo.`, {
          tool: "number_recheck",
          call: "Call number_recheck to finish its setup, which subscribes it.",
        }).detail,
      );
    }
    // The gateway refuses to subscribe a WABA without a number, before it calls Meta (provisioning.ts resubscribeWaba).
    if (waba.phones.length === 0) {
      throw new ToolError(
        offer(
          deps,
          actor,
          `WABA ${waba.wabaId} has no business phone number yet, so there is no subscription to redo. The person adds one in WhatsApp Manager and Eccos picks it up on its own within minutes.`,
          { tool: "number_recheck", call: "Call number_recheck once they have added it to check now." },
        ).detail,
      );
    }
    const result = await gateway.resubscribe(waba.wabaId, actor.accountId);
    if (!result.ok) {
      throw new ToolError(
        `Meta did not accept the subscription for WABA ${waba.wabaId} just now. Call webhook_resubscribe again in a few minutes; if it keeps failing, the person should contact Eccos support.`,
        "resubscribe_failed",
      );
    }
    return {
      status: "resubscribed" as const,
      wabaId: waba.wabaId,
      detail: `Meta confirmed that WABA ${waba.wabaId} sends its events to Eccos.`,
      nextTool: null,
    };
  },
});
