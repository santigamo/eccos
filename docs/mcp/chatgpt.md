# Eccos in ChatGPT

Add Eccos as a custom MCP server on ChatGPT on the web. It does not work in the mobile app.

Source: [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)
(OpenAI Help Center).

## Which plan you need

| Plan | What works |
| --- | --- |
| Business, Enterprise, Edu | Everything, including creating templates and sending |
| Pro | Reading only: checking setup, numbers and templates. No changes, no sends |

OpenAI's article does not list the Free and Plus plans.

On Business, only workspace admins and owners can add Eccos. On Enterprise and Edu, admins can
also let chosen members add it; only admins and owners can publish it to the workspace.

## Add Eccos

1. Go to **Plugins**.
2. Select the plus button, then **Add custom MCP server**.
3. Name it Eccos.
4. Under **Connection**, enter `https://mcp.eccos.chat/mcp`.
5. Choose **OAuth** as the authentication.
6. Tick **I understand and want to continue**.
7. Select **Create as a plugin** and review the Eccos tools it found.

You do not need to turn on Developer Mode first.

## Sign in

ChatGPT opens an Eccos page. Sign in, pick your workspace and choose what ChatGPT may do
(see [what happens when you connect](./README.md#what-happens-when-you-connect)).

## Use it

Type **@** in the message box and pick Eccos. The choice applies to that message only, so
mention Eccos again in follow-ups. For example:

- "@Eccos what's left to set up?"
- "@Eccos is our WhatsApp number connected and working?"
- "@Eccos create a template that confirms a salon booking: Hi {{1}}, see you on {{2}}."
- "@Eccos send the booking confirmation to my phone, +34 600 000 000, as a test."

ChatGPT asks you to confirm anything that changes or sends. Read what it is about to send before
you approve it.

More prompts: [What to ask](./README.md#what-to-ask).
