import { z } from "zod";
import { offer } from "./next";
import { RECONNECT, whyDisconnected } from "./numbers";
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
    "Returns where Eccos forwards a WhatsApp Business account's (WABA) incoming events: the URL in force, whether it is the WABA's own",
    "or the account's webhook (source), whether a signing secret is set, and the last forward (its status, attempts, times and last error).",
    "The signing secret itself is never returned, to anyone. Use it to see why events are not arriving. It changes nothing;",
    "a workspace owner or admin changes the webhook on the console's Webhooks screen.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    wabaId: z.string(),
    url: z.string().nullable().describe("Where events are forwarded; null when no target is set and events wait in the queue."),
    source: z
      .enum(["waba", "account"])
      .nullable()
      .describe("waba: this WABA's own webhook; account: the account's, which every WABA without its own uses; null: none."),
    hasSecret: z.boolean().describe("Whether forwards carry an x-eccos-signature header."),
    lastForward: z
      .object({
        status: z.string(),
        attempts: z.number(),
        createdAt: z.string().describe("When the event arrived."),
        finishedAt: z.string().nullable().describe("When the forward finished; null while it is queued or retrying."),
        lastError: z.string().nullable(),
      })
      .nullable(),
    detail: z.string(),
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
    };
  },
});

export const webhookResubscribe = defineTool({
  name: "webhook_resubscribe",
  action: "configure",
  stepUp: true,
  title: "Redo the Meta webhook subscription",
  description: [
    "Asks Meta again to send this WhatsApp Business account's (WABA) events to Eccos. Use it when status_get or the person reports that",
    "messages stopped arriving at Eccos itself; it does not change where Eccos forwards them (webhook_get shows that). Works on an active WABA;",
    "for one still being set up, call number_recheck instead. Safe to repeat.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    status: z.literal("resubscribed"),
    wabaId: z.string(),
    message: z.string(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  audit: (input) => ({ wabaId: input.wabaId ?? null }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("configure");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    // The console resubscribes only an active WABA (withScopedGateway's default scope).
    if (waba.status === "disconnected") {
      throw new ToolError(
        offer(deps, actor, `WABA ${waba.wabaId} is disconnected: ${whyDisconnected(waba)} Resubscribing cannot fix that.`, RECONNECT).detail,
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
      message: `Meta confirmed that WABA ${waba.wabaId} sends its events to Eccos.`,
    };
  },
});
