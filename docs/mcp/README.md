# Use Eccos from an AI assistant

Eccos runs an MCP server, so an AI assistant can set up and check your WhatsApp for you: connect a
number, write message templates and get them approved, send a test, and tell you whether
everything works.

Server URL: `https://mcp.eccos.chat/mcp`

> Status: not open to customers yet. Sign-in and approvals are still being finished; these guides
> describe the flow once they ship.

## Guides

| Assistant | For | Guide |
| --- | --- | --- |
| Claude (claude.ai and Claude Desktop) | Business owners and teams | [claude-ai.md](./claude-ai.md) |
| ChatGPT | Business owners and teams | [chatgpt.md](./chatgpt.md) |
| Claude Code | Developers | [claude-code.md](./claude-code.md) |
| Codex CLI | Developers | [codex.md](./codex.md) |

Muse: we have found no official documentation for adding your own MCP server to an app called
Muse, so there is no guide for it yet.

## What happens when you connect

1. Your assistant opens an Eccos page. Sign in with your Eccos account.
2. Choose the workspace the assistant works in. It sees only that workspace.
3. Review what it may do and untick anything you do not want:

   | Permission | Lets the assistant |
   | --- | --- |
   | `eccos:view` | See your numbers, their health and your templates |
   | `eccos:operate` | Retry and cancel work in progress |
   | `eccos:send` | Send WhatsApp messages (they reach real people and Meta charges for them) |
   | `eccos:configure` | Create, edit and delete templates, re-check a number |
   | `eccos:administer` | Make the link that connects a number, see billing and get the payment link |

The assistant acts as you. It can never do more than your role in the workspace allows: a viewer's
assistant can only look, even if every box is ticked.

## Sensitive actions need your approval

Making the link that connects a WhatsApp number is a sensitive action. The first time the
assistant tries it, it gives you an approval link instead. Open it, confirm with your
authenticator app, then ask the assistant to try again. The approval lasts 24 hours. Only owners
and admins can approve.

## What to ask

| You say | The assistant uses |
| --- | --- |
| "What's left to set up in Eccos?" | `workspace_get` |
| "Give me the link to connect our WhatsApp number." | `connect_link_create`, then `connect_status` |
| "Is our number connected yet?" | `numbers_list` |
| "Is WhatsApp working? Are messages arriving?" | `status_get` |
| "Create a Spanish appointment reminder: Hola {{1}}, te recordamos tu cita el {{2}}." | `template_create` |
| "Was the reminder approved by Meta?" | `templates_list` |
| "Fix the rejected template and resubmit it." | `template_edit` |
| "Send the reminder to my phone, +34 600 000 000, as a test." | `template_send_test` |
| "Can we add a second number? Send me the payment link." | `billing_get`, `billing_checkout_link` |

Not yet available from an assistant: reading conversations and replying to customers,
broadcasts and scheduled sends, the forwarding queue, webhook and API key setup, and team
members. Use the console at [app.eccos.chat](https://app.eccos.chat) for those.

## Good to know

- Everything the assistant reads from Eccos goes to the assistant's provider (Anthropic,
  OpenAI...), under your agreement with them.
- To disconnect, remove Eccos from the assistant's connector or MCP settings.
