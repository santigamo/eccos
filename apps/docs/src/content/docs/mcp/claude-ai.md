---
title: WhatsApp in Claude with Eccos
description: "Add Eccos to Claude from the connectors directory, sign in to your workspace, and ask Claude to set up and check your WhatsApp on the web, desktop or phone."
---

Eccos is in [Claude's connectors directory](https://claude.ai/directory/connectors/eccos). Add it once and it works in Claude on the web, in
Claude Desktop and in the mobile app.

Source: [Get started with connectors](https://claude.com/docs/connectors/getting-started) (Claude
docs). Eccos carries the **Community** label:
[what the labels mean](https://claude.com/docs/connectors/verification).

## Add Eccos

**Your own account**

1. Open [Eccos in the directory](https://claude.ai/directory/connectors/eccos), or search for Eccos in
   [Claude's connectors](https://claude.ai/customize/connectors).
2. Press **Connect to Claude** or **Add**, whichever the page shows.

**Team or Enterprise**

An Owner presses **Connect for your team** on the same page, which adds Eccos for the organization.
Until then, members may see **Request** instead. Each person, the Owner included, then presses
**Connect to Claude** and signs in to Eccos with their own account.

**If you self-host Eccos,** the directory entry is not yours: it connects to Eccos Cloud. Add your own
MCP server's URL as a [custom connector](https://claude.com/docs/connectors/custom/add-unlisted).

## Sign in

When you connect, an Eccos page opens. Sign in, pick your workspace and choose what Claude may do
(see [what happens when you connect](/mcp#what-happens-when-you-connect)). Claude stays connected
until you revoke it.

## Use it

In a chat, press **+** in the message box, find Eccos under **Connectors** or **Plugins** and check it
is on. Then ask in your own words, for example:

- "What's my next step in Eccos?"
- "Give me the link to connect our WhatsApp number."
- "Create a template to remind patients of their appointment, in Spanish, and tell me when Meta
  approves it."
- "Send that reminder to my phone, +34 600 000 000, as a test."

Claude can ask before it uses a tool; you can choose **Always allow** for the read-only ones. Keep
approving each send yourself: it reaches a real phone and Meta charges for it.

When Claude asks for a sensitive action, such as making the connection link, it shows you an
approval link. Open it, approve it (with your authenticator app if you set up two-factor), then ask Claude to try again
([approving sensitive actions](/mcp#approving-sensitive-actions)). For a new API key, Claude gives
you a one-time link to reveal it ([claiming an API key](/mcp#claiming-an-api-key)).

To disconnect, revoke Claude in the Eccos console under **Settings > Connected agents**.

More prompts: [What to ask](/mcp#what-to-ask).
