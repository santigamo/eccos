import type { BillingResult } from "@eccos/console-contract";
import type { AccountWabaResource, TemplatesResult } from "@eccos/gateway-contract";
import { selectWaba } from "@eccos/gateway-contract/select-waba";
import { z } from "zod";
import { forbiddenMessage } from "../permissions";
import { AFTER_SUBSCRIBING, subscribeInConsole } from "./billing";
import { AFTER_CONNECTING, connectInConsole } from "./connect";
import { type NextTool, type Step, callable, offer } from "./next";
import { type McpActor, type ToolDeps, actorRef, defineTool, isElevated } from "./registry";
import { RELAY_ONLY_NOTE, storageMode, withNote } from "./storage";
import { isoAt } from "./time";

const STEP_IDS = ["subscription", "number", "webhook", "api_key", "template"] as const;
const step = z.object({
  id: z.enum(STEP_IDS),
  state: z.enum(["done", "in_progress", "todo", "not_applicable", "unknown"]),
  count: z.number().int().nullable(),
  detail: z.string(),
  /** The tool that makes progress on this step, when this connection may call it; else null. */
  nextTool: z.string().nullable(),
  /** A step that must be done first. */
  blockedBy: z.enum(STEP_IDS).nullable(),
});

type SetupStep = z.infer<typeof step>;

/** A step before it is told who may act on it: `fact` says where it stands, each of `next` how its tool moves it. */
type Draft = Omit<SetupStep, "detail" | "nextTool"> & { fact: string; next?: Step[] };

/** Each followed WABA costs a gateway read and a live Meta template list, so only this many are probed. */
const MAX_PROBED_WABAS = 10;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A blocked step names no tool: what moves it is the step it waits on. */
const toStep = ({ fact, next, ...rest }: Draft, actor: McpActor, deps: ToolDeps): SetupStep =>
  rest.blockedBy
    ? { ...rest, detail: `${fact} It waits on the ${rest.blockedBy} step.`, nextTool: null }
    : { ...rest, ...offer(deps, actor, fact, ...(next ?? [])) };

const ids = (wabas: { wabaId: string }[]) => wabas.map((waba) => waba.wabaId).join(", ");

/** `null` when this connection may not see billing (contract § 4: billing state is administer). */
function subscriptionStep(result: BillingResult | null, actor: McpActor, deps: ToolDeps): Draft {
  const base = { id: "subscription", count: null, blockedBy: null } as const;
  if (result === null) {
    return {
      ...base,
      state: "unknown",
      fact: `Billing is not shown to this connection. ${forbiddenMessage("administer", actor)}`,
    };
  }
  if (!result.ok) {
    switch (result.code) {
      case "billing_disabled":
        return { ...base, state: "not_applicable", fact: "This deployment runs without billing, so no subscription is needed." };
      case "forbidden":
        return {
          ...base,
          state: "unknown",
          fact: "Billing is visible only to owners and admins of this workspace. Ask one of them whether a subscription is active.",
        };
      default:
        return {
          ...base,
          state: "unknown",
          fact: "Billing could not be read because this connection no longer stands. Ask the person to connect the agent again.",
        };
    }
  }
  if (result.billing.canAddNumber) return { ...base, state: "done", fact: "A number can be added." };
  return {
    ...base,
    state: "todo",
    fact: `A subscription is required before a number can be connected. ${subscribeInConsole(deps)}`,
    next: [AFTER_SUBSCRIBING],
  };
}

/** The console's rule (lib/setup-checklist.ts): done with an active WABA, in progress with any WABA. */
function numberStep(wabas: AccountWabaResource[], subscription: Draft, actor: McpActor, deps: ToolDeps): Draft {
  const active = wabas.filter((waba) => waba.status === "active");
  const count = active.reduce((sum, waba) => sum + waba.phones.length, 0);
  if (active.length > 0) {
    return { id: "number", count, state: "done", fact: `${plural(count, "number is", "numbers are")} connected and active.`, blockedBy: null };
  }
  if (wabas.length > 0) {
    return {
      id: "number",
      count,
      state: "in_progress",
      fact: "A WhatsApp Business account is connected but no number is active yet.",
      next: [{ tool: "numbers_list", call: "Call numbers_list to see its provisioning status." }],
      blockedBy: null,
    };
  }
  const none = { id: "number", count, state: "todo" } as const;
  const fact = "No WhatsApp number is connected.";
  if (subscription.state === "todo") return { ...none, fact, blockedBy: "subscription" };
  return { ...none, fact: `${fact} ${connectInConsole(deps, actor)}`, next: AFTER_CONNECTING, blockedBy: null };
}

/**
 * Every WABA the checklist follows has a forwarding target, or the step names the ones without.
 * Before any WABA, the account's webhook (which owners and admins may set first) decides it.
 * `rest` checks the WABAs past the cap; a todo step leaves it out, as only the console sets a webhook.
 */
function webhookStep(wabas: { wabaId: string; hasTarget: boolean }[], accountWebhook: boolean, note: string, rest: Step[]): Draft {
  const base = { id: "webhook", count: null, blockedBy: null } as const;
  if (wabas.length === 0) {
    return accountWebhook
      ? { ...base, state: "done", fact: "The account's webhook is set, so every number connected later forwards its events there." }
      : {
          ...base,
          state: "todo",
          fact: "No webhook is set. A workspace owner or admin can set the account's webhook on the console's Webhooks screen now, before any number is connected.",
        };
  }
  const missing = wabas.filter((waba) => !waba.hasTarget);
  if (missing.length === 0) {
    const its = wabas.length === 1 ? "its" : "their";
    return { ...base, state: "done", fact: `Events from WABA ${ids(wabas)} are forwarded to ${its} subscriber URL.${note}`, next: rest };
  }
  return {
    ...base,
    state: "todo",
    fact: `No subscriber URL is set for WABA ${ids(missing)}, so inbound events are held. A workspace owner or admin sets the URL that should receive them on the console's Webhooks screen.${note}`,
  };
}

/**
 * A count only. Which keys exist is administer, as on the console's API keys page, so `null`
 * (the connection may not see them) says who can.
 */
function apiKeyStep(active: number | null, actor: McpActor): Draft {
  if (active === null) {
    return {
      id: "api_key",
      count: null,
      blockedBy: null,
      state: "unknown",
      fact: `API keys are not shown to this connection. ${forbiddenMessage("administer", actor)}`,
    };
  }
  const base = { id: "api_key", count: active, blockedBy: null } as const;
  if (active > 0) return { ...base, state: "done", fact: `${plural(active, "active API key", "active API keys")}.` };
  return {
    ...base,
    state: "todo",
    fact: "No active API key.",
    next: [{ tool: "api_key_create", call: "Call api_key_create to issue one for the /v1 API." }],
  };
}

/** Meta's template list (`data.data`), counted the way the console decides a template can be sent. */
function approvedTemplates(result: TemplatesResult): number | null {
  if (!result.ok) return null;
  const rows = (result.data as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return 0;
  return rows.filter((row) => String((row as { status?: unknown })?.status ?? "").toUpperCase() === "APPROVED").length;
}

/**
 * Every WABA the checklist follows has an approved template; `approved` is null where Meta's list
 * could not be read. `rest` checks the WABAs past the cap; a todo step offers only template_create, so a
 * connection that cannot create one is told why.
 */
function templateStep(wabas: { wabaId: string; approved: number | null }[], note: string, rest: Step[]): Draft {
  const base = { id: "template" } as const;
  if (wabas.length === 0) {
    return {
      ...base,
      state: "todo",
      count: 0,
      fact: "No message template can be created until a WhatsApp Business account is connected.",
      blockedBy: "number",
    };
  }
  const read = wabas.filter((waba) => waba.approved !== null);
  const failed = wabas.filter((waba) => waba.approved === null);
  const count = read.length > 0 ? read.reduce((sum, waba) => sum + (waba.approved ?? 0), 0) : null;
  const approved = count === null ? "" : `${plural(count, "approved template", "approved templates")} on WABA ${ids(read)}.`;
  const unread = failed.length > 0 ? ` Templates of WABA ${ids(failed)} could not be read from Meta just now; call workspace_get again later.` : "";
  const missing = read.filter((waba) => waba.approved === 0);
  if (missing.length > 0) {
    return {
      ...base,
      state: "todo",
      count,
      fact: `No approved message template on WABA ${ids(missing)}.${unread}${note}`,
      next: [{ tool: "template_create", call: "Call template_create; Meta reviews a template before it can be sent." }],
      blockedBy: null,
    };
  }
  return { ...base, state: failed.length > 0 ? "unknown" : "done", count, fact: `${approved}${unread}${note}`.trim(), next: rest, blockedBy: null };
}

export const workspaceGet = defineTool({
  name: "workspace_get",
  action: "view",
  stepUp: false,
  title: "Get the workspace and its setup checklist",
  description: [
    "Returns the workspace's state: its name, who this connection acts as (user, role, time zone), storageMode, the actions it allows,",
    "whether sensitive actions are approved (elevatedUntil) and the setup checklist, with its next step: subscription, number, webhook, API",
    "key, approved template. The starting point for any question about the workspace.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({
    actingAs: z.object({ userId: z.string(), role: z.enum(["owner", "admin", "operator", "viewer"]) }),
    workspace: z.object({ organizationId: z.string(), name: z.string().nullable().describe("What people call it; say this, not the id.") }),
    scopes: z.array(z.string()),
    actions: z.array(z.enum(["view", "operate", "send", "configure", "administer"])),
    elevatedUntil: z.string().nullable(),
    timeZone: z.string().nullable().describe("The person's IANA time zone; every time in a result is in it, offset included. Null when unknown: times are UTC."),
    storageMode: z.enum(["full", "relay"]).nullable().describe("relay (relay-only): events are forwarded and sends go out, but no conversation is kept. null: it could not be read now."),
    setup: z.object({ complete: z.boolean(), steps: z.array(step) }),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  // The template step reads Meta's template list.
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async (_input, actor, deps) => {
    const { gateway } = deps.for("view");
    const administer = deps.can("administer") ? deps.for("administer") : null;
    const [billing, resources, keys, mode] = await Promise.all([
      administer ? administer.console.getBilling(actorRef(actor)) : null,
      gateway.listAccountResources(actor.accountId),
      administer ? administer.gateway.listApiKeys(actor.accountId) : null,
      storageMode(deps, actor),
    ]);
    // Every active WABA, or the one the console would pick while none is active yet. Whether a
    // forwarding target exists is a view fact, as in the console's checklist (server/gateway.ts
    // hasForwardingTarget); the config and its URL are operate.
    const active = resources.wabas.filter((waba) => waba.status === "active");
    const followed =
      active.length > 0 ? active : resources.wabas.length > 0 ? [selectWaba(actor.accountId, resources.wabas, undefined, false, "any")] : [];
    const probed = followed.slice(0, MAX_PROBED_WABAS);
    const unchecked = followed.length - probed.length;
    const note = unchecked > 0 ? ` Only the first ${probed.length} of ${followed.length} active WABAs were checked.` : "";
    // numbers_list only lists the ids, so it comes along only with a tool this connection may call.
    const rest = (tool: NextTool, what: string): Step[] =>
      unchecked > 0 && callable(deps, tool)
        ? [
            { tool, call: `Call ${tool} with wabaId set to each WABA not checked to ${what}.` },
            { tool: "numbers_list", call: "Call numbers_list for every WABA id." },
          ]
        : [];
    // webhook_get is operate; a view-only connection reads whose webhook receives a WABA's events from number_health_get.
    const webhookRest = callable(deps, "webhook_get")
      ? rest("webhook_get", "see its target")
      : rest("number_health_get", "see whose webhook receives its events (target)");
    // Before any WABA the account's webhook is the only target; once one exists, hasSubscriber reads it as the fallback.
    const accountWebhook = followed.length === 0 && (await gateway.hasAccountWebhook(actor.accountId));
    const checked = await Promise.all(
      probed.map(async ({ wabaId }) => {
        const [hasTarget, templates] = await Promise.all([
          gateway.hasSubscriber(wabaId, actor.accountId),
          gateway.listTemplates(wabaId, 100, actor.accountId),
        ]);
        return { wabaId, hasTarget: hasTarget === true, approved: approvedTemplates(templates) };
      }),
    );

    const subscription = subscriptionStep(billing, actor, deps);
    const steps = [
      subscription,
      numberStep(resources.wabas, subscription, actor, deps),
      webhookStep(checked, accountWebhook, note, webhookRest),
      apiKeyStep(keys ? keys.filter((key) => key.revokedAt === null).length : null, actor),
      templateStep(checked, note, rest("templates_list", "see its approved templates")),
    ].map((draft) => toStep(draft, actor, deps));
    const complete = steps.every((s) => s.state === "done" || s.state === "not_applicable");
    const pending = steps.filter((s) => s.state !== "done" && s.state !== "not_applicable");
    // A capped checklist can be complete for what was checked; its webhook and template steps then say how to check the rest.
    const pendingNext = pending.find((s) => s.nextTool !== null);
    const next = pendingNext ?? (unchecked > 0 ? steps.find((s) => s.nextTool !== null) : undefined);
    const uncheckedNote = unchecked > 0 ? ` ${plural(unchecked, "active WABA was", "active WABAs were")} not checked: see the webhook and template steps.` : "";
    return {
      actingAs: { userId: actor.userId, role: actor.role },
      workspace: { organizationId: actor.organizationId, name: actor.workspaceName ?? null },
      scopes: actor.scope,
      actions: actor.actions,
      elevatedUntil: actor.elevatedUntil !== null && isElevated(actor) ? isoAt(actor.elevatedUntil, actor.timeZone) : null,
      timeZone: actor.timeZone ?? null,
      storageMode: mode,
      setup: { complete, steps },
      detail: withNote(
        complete
          ? `Setup is complete${unchecked > 0 ? ` for the ${probed.length} active WABAs checked` : ""}.${uncheckedNote}`
          : `Setup steps left: ${pending.map((s) => s.id).join(", ")}.${pendingNext ? ` Next, the ${pendingNext.id} step: ${pendingNext.detail}` : " See each step's detail for who can do it."}${uncheckedNote}`,
        mode === "relay" ? RELAY_ONLY_NOTE : "",
      ),
      nextTool: next?.nextTool ?? null,
    };
  },
});
