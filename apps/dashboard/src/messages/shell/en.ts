import type { SetupStepId, SetupStepState } from "../../lib/setup-checklist";
import { countdown } from "../../lib/setup-window";

const units = { day: "d", hour: "h", minute: "min" };

/** The console's chrome: masthead, sidebar, user menu. */
export const en = {
  skipToContent: "Skip to main content",
  console: "Operator Console",

  nav: {
    groups: { setup: "Setup", inbox: "Inbox", sending: "Sending", logs: "Logs", workspace: "Workspace" },
    items: {
      status: "Status",
      numbers: "Numbers",
      webhooks: "Webhooks",
      "api-keys": "API keys",
      conversations: "Conversations",
      templates: "Templates",
      broadcasts: "Broadcasts",
      scheduled: "Scheduled",
      messages: "Messages",
      events: "Events",
      members: "Members",
      billing: "Billing",
      settings: "Settings",
    },
    /** The sidebar's doors into Meta, named as Meta names them in this language. */
    meta: { group: "In Meta", manager: "WhatsApp Manager", businessSettings: "Business Settings" },
    /** A locked item's tooltip: what it waits for. */
    locked: {
      waba: (item: string) => `${item} (connect a WhatsApp account first)`,
      number: (item: string) => `${item} (connect a number first)`,
    },
  },

  mcp: {
    label: "AI assistants",
    title: "Use Eccos from your AI",
    body: "Claude, ChatGPT, Muse and more",
    open: "Connect your AI",
  },

  rail: { collapse: "Collapse", expand: "Expand", collapseSidebar: "Collapse sidebar", expandSidebar: "Expand sidebar" },

  user: {
    signOut: "Sign out",
    signingOut: "Signing out…",
    theme: "Theme",
    themes: { auto: "System", light: "Light", dark: "Dark" },
    language: "Language",
  },

  breadcrumb: {
    label: "Breadcrumb",
    workspace: (name: string) => `Workspace: ${name}`,
    chooseWorkspace: "Choose a workspace",
    notSelected: "Not selected",
    workspaces: "Workspaces",
    newWorkspace: "New workspace",
    currentWorkspace: "Current workspace",
    waba: (name: string) => `WhatsApp Business account: ${name}`,
    wabas: "WhatsApp Business accounts",
    currentWaba: "Current WhatsApp Business account",
  },

  setup: {
    label: "Setup",
    progress: (done: number, total: number) => `${done} of ${total}`,
    hide: "Hide",
    steps: { workspace: "Workspace", number: "Number", setup: "Webhook or API key", message: "First message" } satisfies Record<
      SetupStepId,
      string
    >,
    states: { done: "(done)", "in-progress": "(in progress)", todo: "(not done yet)" } satisfies Record<SetupStepState, string>,
    activated: (left: number) => `Activated · ${countdown(left, units)} left to subscribe`,
    paused: "Paused · subscribe to send again",
  },
};

export type ShellCopy = typeof en;
