# Eccos in Claude (claude.ai and Claude Desktop)

Add Eccos once as a custom connector. It then works in Claude on the web and in Claude Desktop.

Source: [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)
(Claude Help Center). Custom connectors work on every Claude plan; the Free plan allows one.

## Add Eccos

**Pro or Max (your own account)**

1. Open **Customize > Connectors**.
2. Choose **+ Add**, then **Add custom connector**.
3. Paste `https://mcp.eccos.chat/mcp` and press **Continue**.
4. Keep the suggested name or call it Eccos.
5. Under **Sign-in method**, choose **OAuth**, then **Automatic registration (DCR)**.
6. Press **Add**.

**Team or Enterprise**

Only an Owner or Primary Owner can add a connector for the organization:

1. Open **Organization settings > Connectors** and press **Add**.
2. Hover over **Custom**, choose **Web**, then follow steps 3 to 6 above.

Everyone else then opens **Customize > Connectors**, finds Eccos (it usually has a **Custom**
label) and presses **Connect**. Each person signs in to Eccos with their own account.

## Sign in

When you connect, an Eccos page opens. Sign in, pick your workspace and choose what Claude may do
(see [what happens when you connect](./README.md#what-happens-when-you-connect)).

## Use it

In a chat, press **+** at the lower left, choose **Connectors** and switch Eccos on. Then ask in
your own words, for example:

- "What's left to set up in Eccos?"
- "Give me the link to connect our WhatsApp number."
- "Create a template to remind patients of their appointment, in Spanish, and tell me when Meta
  approves it."
- "Send that reminder to my phone, +34 600 000 000, as a test."

Claude asks before it uses a tool; you can choose **Allow always** for the read-only ones. Keep
approving each send yourself: it reaches a real phone and Meta charges for it.

More prompts: [What to ask](./README.md#what-to-ask).
