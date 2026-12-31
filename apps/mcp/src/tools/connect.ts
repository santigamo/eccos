import type { ConnectLinkSummary } from "@eccos/gateway-contract";
import { z } from "zod";
import { type Guidance, type Step, offer } from "./next";
import { roleHolds } from "../permissions";
import { type McpActor, ToolError, type ToolDeps, defineTool } from "./registry";
import { isoAt, isoTime } from "./time";

/** The console's public connection page (apps/dashboard lib/connect-link/api.ts). */
const CONNECT_LINK_PATH = "/connect";

/**
 * Where a person connects a number themselves: the console's Numbers page, which asks for their own
 * sign-in, so no approval comes first. It opens the browser's active workspace, so the text names
 * this connection's.
 */
export const connectInConsole = (deps: ToolDeps, actor: McpActor) => {
  const who = roleHolds(actor.role, "administer") ? "The person you act for connects the number themselves" : "A workspace owner or admin connects the number";
  const check = actor.workspaceName ? ` The workspace shown there must be "${actor.workspaceName}".` : "";
  return `${who} at ${deps.consoleOrigin}/numbers: give them that address to open in a browser, best on a computer, where they sign in to Eccos and follow the steps on the page. Tell them it takes about five minutes, with their Facebook login and the phone that has the number at hand.${check} You cannot do it for them.`;
};

export const AFTER_CONNECTING: Step[] = [
  { tool: "numbers_list", call: "Once they have, call numbers_list to see the number." },
  { tool: "connect_link_create", call: "Only if someone without access to this workspace has to connect it, call connect_link_create for a link to send them." },
];

/** `fact`, then how a person connects a number. No `nextTool`: the next move is theirs, in the browser. */
export const connectNumber = (deps: ToolDeps, actor: McpActor, fact: string): Guidance => ({
  detail: offer(deps, actor, `${fact} ${connectInConsole(deps, actor)}`, ...AFTER_CONNECTING).detail,
  nextTool: null,
});

const linkState = z.enum(["pending", "opened", "connected", "unconfirmed", "expired"]);

/** Where a link stands and the steps that move it on; the console's `linkStatusLine`, for an agent. */
function linkPlan(link: ConnectLinkSummary, zone: string | null): { fact: string; steps: Step[] } {
  switch (link.state) {
    case "pending":
      return {
        fact: `The link has not been opened yet. It works until ${isoTime(link.expiresAt, zone)}.`,
        steps: [{ tool: "connect_link_get", call: "Make sure the person has it, then call connect_link_get again later." }],
      };
    case "opened":
      return {
        fact: "The person opened the link and has not finished connecting a number.",
        steps: [{ tool: "connect_link_get", call: "Call connect_link_get again in a minute or two." }],
      };
    case "connected":
      return {
        fact: link.connectedPhone ? `The link connected ${link.connectedPhone}.` : "The link connected a WhatsApp Business account.",
        steps: [{ tool: "numbers_list", call: "Call numbers_list to follow its setup." }],
      };
    case "unconfirmed":
      return {
        fact: "The link was used, but the result was not confirmed: something may already be connected.",
        steps: [{ tool: "numbers_list", call: "Call numbers_list before making a new link." }],
      };
    case "expired":
      return { fact: "The link expired unused.", steps: [{ tool: "connect_link_create", call: "Call connect_link_create to make a new one." }] };
  }
}

/** What an existing link the agent cannot see means for making another: lost, in use or spent. */
const ANOTHER_LINK: Record<ConnectLinkSummary["state"], string> = {
  pending: "Its URL was shown only to whoever made it. If the person does not have it, call connect_link_create with replace: true.",
  opened: "Its URL was shown only to whoever made it. If the person lost it, call connect_link_create with replace: true; that stops the one they opened.",
  connected: "That link is spent. To connect another number, call connect_link_create with replace: true.",
  unconfirmed: "Make a new one (connect_link_create with replace: true) only once nothing was connected.",
  expired: "Call connect_link_create with replace: true to make a new one.",
};

/** `replacing` adds the step that makes another link in place of the plan's own connect_link_create. */
const linkView = (link: ConnectLinkSummary, actor: McpActor, deps: ToolDeps, replacing = false) => {
  const { fact, steps } = linkPlan(link, actor.timeZone);
  const offered = replacing
    ? [...steps.filter((step) => step.tool !== "connect_link_create"), { tool: "connect_link_create" as const, call: ANOTHER_LINK[link.state] }]
    : steps;
  return {
    state: link.state,
    expiresAt: isoTime(link.expiresAt, actor.timeZone),
    connectedPhone: link.connectedPhone,
    createdByYou: link.creatorUserId === actor.userId,
    ...offer(deps, actor, fact, ...offered),
  };
};

export const connectLinkGet = defineTool({
  name: "connect_link_get",
  action: "administer",
  reads: [],
  stepUp: false,
  title: "Get the connection link's status",
  description: [
    "Says where this workspace's connection link stands (none, pending, opened, connected with its number, unconfirmed or expired) and who",
    "made it, to follow the person's progress. It never returns the link itself.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({
    state: z.enum(["none", ...linkState.options]),
    expiresAt: z.string().nullable(),
    connectedPhone: z.string().nullable(),
    createdByYou: z.boolean().nullable().describe("Whether the person this agent acts for made it."),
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
        ...connectNumber(deps, actor, "No connection link was ever made for this workspace."),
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
  sensitive: true,
  title: "Create the link to connect a WhatsApp number",
  description: [
    "Makes this workspace's single-use connection link, valid 7 days. A person opens it in a browser to connect a WhatsApp number through",
    "Meta's Embedded Signup. It works for whoever holds it, so it is as sensitive as a password. The url is returned only when the link is",
    "made: when one exists, nothing is made (status exists) unless replace is true.",
  ].join(" "),
  inputSchema: z.object({
    replace: z.boolean().default(false).describe("Make a new link even if one exists, and stop the old one."),
  }),
  outputSchema: z.object({
    status: z.enum(["created", "exists"]),
    url: z.string().nullable().describe("For a person to open; set only when status is created."),
    state: linkState,
    expiresAt: z.string().nullable(),
    connectedPhone: z.string().nullable(),
    createdByYou: z.boolean(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  // replace: true stops the link that exists.
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  audit: (input) => ({ replace: String(input.replace) }),
  // The console's openConnectLink (apps/dashboard src/server/gateway.ts): keep a link that has
  // not expired unless asked to replace it, and let the gateway keep a live one on a race.
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("administer");
    const exists = (link: ConnectLinkSummary) => {
      trail.detail("exists");
      return { status: "exists" as const, url: null, ...linkView(link, actor, deps, true) };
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
      expiresAt: isoTime(issued.expiresAt, actor.timeZone),
      connectedPhone: null,
      createdByYou: true,
      ...offer(
        deps,
        actor,
        `Give this link to the person who manages the business's WhatsApp; they open it in a browser and follow Meta's steps. It works once, until ${isoTime(issued.expiresAt, actor.timeZone)}.`,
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
    "This workspace is not enabled as a platform, so it cannot create connect sessions; the person asks Eccos to enable platform access.",
  account_suspended: "Eccos suspended this workspace, so no number can be connected. The person should contact Eccos support.",
  connect_unconfigured: "This Eccos deployment cannot start Meta's Embedded Signup right now. Tell the person; the Eccos operator has to fix its configuration.",
} as const;

export const connectSessionCreate = defineTool({
  name: "connect_session_create",
  action: "administer",
  reads: [],
  stepUp: true,
  sensitive: true,
  title: "Create a connect session for a platform's customer",
  description: [
    "For a workspace Eccos enabled as a platform: makes a one-time, short-lived link the platform's customer opens to connect their",
    "WhatsApp number. Every WABA it connects gets reference unless it has one, and the customer comes back to",
    "returnUrl?session=<sessionId>, with &connectError=<code> on failure. The url is for that customer only and as sensitive as a password.",
  ].join(" "),
  inputSchema: z.object({
    reference: z.string().max(128).describe("The platform's id for the customer: 1 to 128 printable ASCII characters."),
    returnUrl: z.string().max(1024).describe("Where the customer lands afterwards: https, on the return origin set in the console's Webhooks screen."),
  }),
  outputSchema: z.object({
    sessionId: z.string(),
    url: z.string().describe("For the customer to open."),
    expiresAt: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  audit: (_input, output) => ({ sessionId: output?.sessionId ?? null }),
  run: async (input, actor, deps) => {
    const result = await deps.for("administer").gateway.startConnectSession(actor.accountId, input);
    if (!result.ok) {
      const refused = SESSION_REFUSED[result.code];
      throw new ToolError(
        result.code === "platform_not_enabled"
          ? connectNumber(deps, actor, `${refused} It can still connect its own number.`).detail
          : refused,
        result.code,
      );
    }
    return {
      sessionId: result.sessionId,
      url: result.url,
      expiresAt: isoAt(result.expiresAt, actor.timeZone),
      ...offer(deps, actor, `Give this link to the customer; it works once, until ${isoAt(result.expiresAt, actor.timeZone)}.`, {
        tool: "numbers_list",
        call: `Once they are back, call numbers_list and look for sessionId ${result.sessionId}.`,
      }),
    };
  },
});
