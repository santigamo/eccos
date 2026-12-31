---
title: WhatsApp in Meta Muse with Eccos
description: "Use Eccos from Meta Muse: where the Eccos connector stands in Muse's catalog, how to try it today as a custom connector, how Muse asks before acting, and the API key route for a Muse assistant that sends and receives WhatsApp."
---

Eccos is not in Muse's connector catalog yet. Until it is, you can try adding it yourself as a
custom connector by asking Muse in a chat.

Sources: [How Muse works with Connectors](https://www.meta.com/help/superintelligence/1687253048996149/)
(Meta Help Center) and [Connector Guidelines](https://platform.muse.ai/docs) (Muse Connector
Platform).

We have not yet walked through these steps against `mcp.eccos.chat` ourselves, and Meta does not
say whether a custom connector can open a sign-in page like Eccos's. If Muse shows something
different, trust what Muse shows, and tell us at support@eccos.chat.

## Add Eccos as a custom connector

Custom connectors have no form. Ask Muse in a chat, for example:

> Create a custom connector for Eccos, our WhatsApp provider. Its MCP server is at
> https://mcp.eccos.chat/mcp and it signs in with OAuth.

Meta's help article describes custom connectors built from a service's API; it does not say that
they accept a remote MCP server or an OAuth sign-in. If Muse sets the connector up, it keeps it
for later chats. Meta does not review custom connectors: you are trusting Eccos with what Muse
sends it, and Eccos with what it returns to Muse (see
[what passes through the assistant](/mcp#what-passes-through-the-assistant)).

## Sign in

If the connector can sign in, an Eccos page opens. Sign in, pick your workspace and choose what
Muse may do (see [what happens when you connect](/mcp#what-happens-when-you-connect)). Muse then
stays connected until you revoke it. If Muse asks for a key or token instead of opening that page,
stop: the MCP server takes no API key, so the custom connector cannot use it.

## Use it

Ask in your own words, for example:

- "What's left to set up in Eccos?"
- "Is our WhatsApp number connected and working?"
- "Create a template that confirms a booking: Hi {{1}}, see you on {{2}}. Tell me when Meta
  approves it."
- "Send that confirmation to my phone, +34 600 000 000, as a test."

For connectors in its catalog, Muse asks before it uses a tool: for a **Read** or **Write** tool you
can choose **Allow once**, **Always allow** or **Deny**, and a **Sensitive write**, such as sending
a message, asks every time. Meta does not say whether a custom connector asks the same way. The
[tool catalog](/mcp#tool-catalog) gives each Eccos tool's kind in Muse's terms.

A sensitive action, such as making the connection link, first gives you an approval link. Open it,
approve it (with your authenticator app if you set up two-factor), then ask Muse to try again
([approving sensitive actions](/mcp#approving-sensitive-actions)). For a new API key, Muse gives you
a one-time link to reveal it ([claiming an API key](/mcp#claiming-an-api-key)).

To disconnect, revoke Muse in the Eccos console under **Settings > Connected agents**.

## Building a WhatsApp assistant in Muse

The MCP server sets up and checks your WhatsApp; it does not read conversations or answer your
customers yet. For an assistant that talks to customers, such as a booking assistant, Muse can
build a custom connector from the Eccos API instead. Weigh what that hands over first.

**An API key is full access to the workspace's API.** It has no scopes and no approval step.
Whoever holds it can:

- send messages, broadcasts and scheduled sends from every number in the workspace;
- read the stored events, including the content of every message, download media and export a
  WABA's data;
- erase a customer's data for good.

A custom connector is code Muse writes and Meta does not review, so give it a key only if you
accept that whatever runs it gets all of the above. If you do:

1. In the console, open **API keys** and create a key just for Muse, labelled "Muse", so you can
   revoke it on its own.
2. Ask Muse to create a custom connector from the Eccos API: it sends with
   [sending messages](/sending-messages) and reads what customers wrote from
   [the events endpoint](/data-endpoints#events). Give it the key when it asks for it in its
   secure credentials prompt, never in the chat.

Revoke the key in **API keys** as soon as Muse no longer needs it, or if anything it did surprises
you.

## In Muse's catalog

Once Meta approves Eccos as a connector, it appears under **Settings > Connectors** and you connect
it from there. This page will say so when it happens.

More prompts: [What to ask](/mcp#what-to-ask).
