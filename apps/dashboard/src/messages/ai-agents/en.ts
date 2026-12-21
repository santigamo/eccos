/** /ai-agents: using Eccos from an AI assistant over MCP. */
export const en = {
  page: {
    title: "AI agents",
    kicker: "Integration",
    intro:
      "Your AI assistant (Claude, ChatGPT, Muse, Claude Code, Codex…) can set up and check your WhatsApp in this workspace: connect a number, write templates and get them approved, send a test, check your webhook. It signs in as you and can never do more than your role allows.",
  },

  server: {
    title: "1. Add the server",
    description: "Add this URL to your assistant as an MCP server or custom connector. The first time, it opens Eccos so you can sign in.",
    label: "MCP server",
    copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
    missing: "This console has no MCP server address. A self-hosted Eccos runs its own:",
    selfHost: "set up the MCP server",
    guides: "Guides",
    overview: "All guides",
  },

  prompt: {
    title: "2. Paste this prompt",
    description: "Start a new chat with your assistant and paste it. Change it as you like.",
    text: "Use the Eccos MCP server to set up our WhatsApp. First call workspace_get and tell me in plain words what is left to do. Then guide me one step at a time: connect our number, create a first message template and get it approved, and send a test to my phone. Ask me before anything that sends a message or changes the setup.",
    copy: { copy: "Copy prompt", copied: "Copied", failed: "Copy failed" },
  },

  connected: {
    title: "Connected agents",
    description: "See the agents you connected to this workspace, and revoke one, in Settings.",
    open: "Open connected agents",
  },
};

export type AiAgentsCopy = typeof en;
