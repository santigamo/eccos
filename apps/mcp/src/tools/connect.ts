import type { ConnectLinkSummary } from "@eccos/gateway-contract";
import { z } from "zod";
import { offer } from "./next";
import { type McpActor, ToolError, type ToolDeps, defineTool } from "./registry";
import { isoTime } from "./scope";

/** The console's public connection page (apps/dashboard lib/connect-link/api.ts). */
const CONNECT_LINK_PATH = "/connect";

const linkState = z.enum(["pending", "opened", "connected", "unconfirmed", "expired"]);

/** Where a link stands and what the agent does next; the console's `linkStatusLine`, for an agent. */
function linkGuidance(link: ConnectLinkSummary, actor: McpActor, deps: ToolDeps): { detail: string; nextTool: string | null } {
  switch (link.state) {
    case "pending":
      return offer(deps, actor, `The link has not been opened yet. It works until ${isoTime(link.expiresAt)}.`, {
        tool: "connect_link_get",
        call: "Make sure the person has it, then call connect_link_get again later.",
      });
    case "opened":
      return offer(deps, actor, "The person opened the link and has not finished connecting a number.", {
        tool: "connect_link_get",
        call: "Call connect_link_get again in a minute or two.",
      });
    case "connected":
      return offer(deps, actor, link.connectedPhone ? `The link connected ${link.connectedPhone}.` : "The link connected a WhatsApp Business account.", {
        tool: "numbers_list",
        call: "Call numbers_list to follow its setup.",
      });
    case "unconfirmed":
      return offer(deps, actor, "The link was used, but the result was not confirmed: something may already be connected.", {
        tool: "numbers_list",
        call: "Call numbers_list before making a new link.",
      });
    case "expired":
      return offer(deps, actor, "The link expired unused.", { tool: "connect_link_create", call: "Call connect_link_create to make a new one." });
  }
}

const linkView = (link: ConnectLinkSummary, actor: McpActor, deps: ToolDeps) => ({
  state: link.state,
  expiresAt: isoTime(link.expiresAt),
  connectedPhone: link.connectedPhone,
  createdByYou: link.creatorUserId === actor.userId,
  ...linkGuidance(link, actor, deps),
});

export const connectLinkGet = defineTool({
  name: "connect_link_get",
  action: "administer",
  reads: [],
  stepUp: false,
  title: "Get the connection link's status",
  description: [
    "Reports where this workspace's connection link stands: none (never made), pending (not opened yet), opened (a person is connecting a number),",
    "connected (with the number it connected), unconfirmed (used, result not confirmed) or expired. createdByYou says whether the person this agent acts for made it.",
    "Use it after connect_link_create to follow the person's progress; nextTool names what to call next. It changes nothing and never returns the link itself.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({
    state: z.enum(["none", ...linkState.options]),
    expiresAt: z.string().nullable(),
    connectedPhone: z.string().nullable(),
    createdByYou: z.boolean().nullable(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (_input, actor, deps) => {
    const { gateway } = deps.for("administer");
    const link = await gateway.getConnectLink(actor.accountId);
    if (!link) {
      return {
        state: "none" as const,
        expiresAt: null,
        connectedPhone: null,
        createdByYou: null,
        ...offer(deps, actor, "No connection link was ever made for this workspace.", {
          tool: "connect_link_create",
          call: "Call connect_link_create to make one.",
        }),
      };
    }
    return linkView(link, actor, deps);
  },
});

export const connectLinkCreate = defineTool({
  name: "connect_link_create",
  action: "administer",
  reads: [],
  stepUp: true,
  title: "Create the link to connect a WhatsApp number",
  description: [
    "Makes this workspace's connection link: a single-use URL, valid for 7 days, that a person opens in a browser to connect a WhatsApp number",
    "through Meta's Embedded Signup. You cannot complete it yourself: give the url to the person who manages the business's WhatsApp, and treat it",
    "like a password, since whoever opens it can add a number to this workspace. The url is returned only by the call that makes it.",
    "When a link already exists and replace is false, nothing new is made and status is exists, with no url. Pass replace: true to make a new link",
    "and stop the old one, for example when the person lost it or it was already used. Then follow progress with connect_link_get.",
  ].join(" "),
  inputSchema: z.object({
    replace: z
      .boolean()
      .default(false)
      .describe("Make a new link even if one exists, and stop the old one. Default false: keep a link that exists."),
  }),
  outputSchema: z.object({
    status: z.enum(["created", "exists"]),
    url: z.string().nullable().describe("The link for a person to open. Only set when status is created."),
    state: linkState,
    expiresAt: z.string().nullable(),
    connectedPhone: z.string().nullable(),
    createdByYou: z.boolean(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  audit: (input) => ({ replace: String(input.replace) }),
  // The console's openConnectLink (apps/dashboard src/server/gateway.ts): keep a link that has
  // not expired unless asked to replace it, and let the gateway keep a live one on a race.
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("administer");
    const exists = (link: ConnectLinkSummary) => {
      trail.detail("exists");
      return {
        status: "exists" as const,
        url: null,
        ...linkView(link, actor, deps),
        detail: `A connection link already exists (${link.state}); its URL was shown only to whoever made it. ${linkGuidance(link, actor, deps).detail} If the person does not have the link, call connect_link_create with replace: true.`,
      };
    };
    const current = input.replace ? null : await gateway.getConnectLink(actor.accountId);
    if (current && current.state !== "expired") return exists(current);
    const issued = await gateway.issueConnectLink(actor.accountId, actor.userId, input.replace);
    if (issued === "exists") {
      const link = await gateway.getConnectLink(actor.accountId);
      if (!link) throw new Error("the connection link could not be read");
      return exists(link);
    }
    trail.detail(input.replace ? "replaced" : "created");
    return {
      status: "created" as const,
      // In the fragment, so the token reaches no server log and no Referer.
      url: `${deps.consoleOrigin}${CONNECT_LINK_PATH}#${issued.token}`,
      state: "pending" as const,
      expiresAt: isoTime(issued.expiresAt),
      connectedPhone: null,
      createdByYou: true,
      ...offer(
        deps,
        actor,
        `Give this link to the person who manages the business's WhatsApp; they open it in a browser and follow Meta's steps. It works once, until ${isoTime(issued.expiresAt)}.`,
        { tool: "connect_link_get", call: "Then call connect_link_get to follow their progress." },
      ),
    };
  },
});

/** Why the gateway refused a connect session, for an agent (`POST /v1/connect-sessions`'s codes). */
const SESSION_REFUSED = {
  invalid_reference: "The reference must be 1 to 128 printable ASCII characters. Call connect_session_create again with a valid one.",
  return_url_not_allowed:
    "returnUrl must be an https URL on the workspace's return origin, as set in the console's Webhooks screen. Ask the person which origin that is.",
  return_origin_not_set:
    "This workspace has no return origin yet, so connect sessions have nowhere to send customers back. The person sets it in the console's Webhooks screen (Return origin), then call connect_session_create again.",
  platform_not_enabled:
    "This workspace is not enabled as a platform, so it cannot create connect sessions; the person asks Eccos to enable platform access. To connect a number to this workspace itself, use connect_link_create.",
  account_suspended: "Eccos suspended this workspace, so no number can be connected. The person should contact Eccos support.",
  connect_unconfigured: "This Eccos deployment cannot start Meta's Embedded Signup right now. Tell the person; the Eccos operator has to fix its configuration.",
} as const;

export const connectSessionCreate = defineTool({
  name: "connect_session_create",
  action: "administer",
  reads: [],
  stepUp: true,
  title: "Create a connect session for a platform's customer",
  description: [
    "For a workspace Eccos enabled as a platform: makes a one-time, short-lived link (see expiresAt) that the platform's customer opens to connect their WhatsApp number",
    "through Meta's Embedded Signup, as POST /v1/connect-sessions does. Every WABA it connects gets reference unless it already has one, and the customer",
    "comes back to returnUrl?session=<sessionId>, with &connectError=<code> on failure. returnUrl must be https on the workspace's return origin, set in the console's Webhooks screen.",
    "Give the url to that customer only and treat it like a password. Then find what it connected with numbers_list (its sessionId and reference).",
  ].join(" "),
  inputSchema: z.object({
    reference: z.string().describe("The platform's id for the customer: 1 to 128 printable ASCII characters."),
    returnUrl: z.string().describe("Where the customer lands afterwards: https, on the workspace's return origin (the console's Webhooks screen)."),
  }),
  outputSchema: z.object({
    sessionId: z.string(),
    url: z.string().describe("The link for the customer to open."),
    expiresAt: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  run: async (input, actor, deps) => {
    const result = await deps.for("administer").gateway.startConnectSession(actor.accountId, input);
    if (!result.ok) throw new ToolError(SESSION_REFUSED[result.code], result.code);
    return {
      sessionId: result.sessionId,
      url: result.url,
      expiresAt: new Date(result.expiresAt).toISOString(),
      ...offer(deps, actor, `Give this link to the customer; it works once, until ${isoTime(result.expiresAt)}.`, {
        tool: "numbers_list",
        call: `Once they are back, call numbers_list and look for sessionId ${result.sessionId}.`,
      }),
    };
  },
});
