/** Agents: connecting one (workspace step, consent), approving its sensitive actions, claiming a secret it made, and the agents connected to a workspace. */
export const en = {
  consent: {
    tab: "Connect an agent · Eccos",
    title: "Connect an agent",
    intro: "An agent is asking to act as you in one workspace. It can never do more than your role there allows.",
    agent: "Agent",
    returnsTo: "Returns to",
    workspace: "Workspace",
    nameNote: "Whoever set up the agent chose its name. Allow it only if you recognise the address it returns to.",
    mayLabel: "It may",
    offline: "It stays connected until you revoke it in Settings → Connected agents.",
    allow: "Allow",
    deny: "Deny",
    expired: "This request has expired or was already answered. Go back to your agent and connect again.",
    nothing: "Nothing to approve",
    chooseFirst: {
      title: "Choose a workspace first",
      body: "The agent works in one workspace. Choose it, then come back to this step.",
      action: "Choose a workspace",
    },
    scopes: {
      "eccos:view": {
        title: "View the workspace",
        detail: "Status, numbers, templates and logs. Message content and phone numbers it reads may reach the agent's model provider.",
      },
      "eccos:operate": {
        title: "Operate deliveries",
        detail: "Retry deliveries, cancel broadcasts and scheduled sends, and read the webhook configuration.",
      },
      "eccos:send": {
        title: "Send messages",
        detail: "Test templates, text, broadcasts and scheduled sends. These are real messages to real people, and Meta bills them.",
      },
      "eccos:configure": {
        title: "Configure the workspace",
        detail: "Templates, resubscribing a number to Meta's webhooks, re-checking a number and phone settings.",
      },
      "eccos:administer": {
        title: "Administer the workspace",
        detail: "The connection link, API keys (handed over through a one-time claim, never shown to the agent), the billing state, and releasing events held while forwarding was paused. Subscribing and paying stay in the console.",
      },
    } as Record<string, { title: string; detail: string }>,
  },

  workspace: {
    tab: "Choose a workspace · Eccos",
    title: "Choose a workspace",
    intro: "The agent will work only in the workspace you choose. To use another one, connect it again.",
    yours: "Your workspaces",
    retry: "Could not choose that workspace right now. Please try again.",
  },

  approve: {
    tab: "Approve sensitive actions · Eccos",
    title: "Approve sensitive actions",
    asked: (agent: string, tool: string, workspace: string) => `${agent} asked to run ${tool} in ${workspace}.`,
    once: "Only this action: the agent can run it once, exactly as shown here, in the next 10 minutes.",
    scope:
      "All for 24 hours: the agent can create and revoke API keys, make the connection link and start a connect session, and resubscribe webhooks without asking again. You can end it sooner in Settings.",
    stepUp: "You will confirm with your authenticator code.",
    submitOnce: "Approve only this action",
    submit: "Approve all for 24 hours",
    pending: "Approving…",
    done: {
      title: "Approved",
      once: (until: string) => `The agent may run this action once, until ${until}. Go back to it and ask it to try again.`,
      body: (until: string) => `The agent may use sensitive actions until ${until}. Go back to it and ask it to try again.`,
    },
    gone: { title: "Nothing to approve", body: "This request has expired, was already answered, or was made for another account. Ask the agent to try again." },
    forbidden: "Only an owner or admin of the workspace can approve this.",
    failed: "Could not approve right now. Please try again.",
  },

  claim: {
    tab: "Claim a secret · Eccos",
    title: "Claim a secret",
    intro: "An agent created this for you. It can be revealed once, here, and then never again.",
    reveal: "Reveal",
    pending: "Revealing…",
    value: "Your secret",
    storeNow: "Store it now. It will not be shown again.",
    copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
    noToken: "This link is incomplete. Open the full link the agent gave you.",
    gone: "This secret was already claimed or has expired. If you did not claim it, revoke it in the console and ask the agent for a new one.",
    cancelled: "A newer secret replaced this one. Ask the agent for the latest link.",
    writeFailed: "Nothing changed: the previous secret is still in force. Ask the agent for a new link.",
    tooMany: "Too many attempts. Wait a few minutes, then try again.",
    failed: "Could not reveal the secret right now. Please try again.",
  },

  connected: {
    title: "Connected agents",
    description: "Agents you connected to this workspace. Each acts as you, within the scopes you granted.",
    howTo: "To connect one, such as Claude or ChatGPT, add the MCP server URL to it.",
    guide: "How to connect an agent",
    server: "MCP server",
    copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
    empty: "You have not connected an agent to this workspace.",
    connectedOn: (date: string) => `Connected ${date}`,
    elevatedUntil: (until: string) => `Sensitive actions allowed until ${until}`,
    end: "End sensitive actions",
    revoke: "Revoke",
    revokeDialog: {
      title: "Revoke this agent?",
      body: "Its next request is refused, and it can no longer renew its access. To use it again, connect it again.",
      cancel: "Cancel",
      confirm: "Revoke",
      revoking: "Revoking…",
    },
    failed: "Could not change this agent right now. Please try again.",
  },
};

export type AgentsCopy = typeof en;
