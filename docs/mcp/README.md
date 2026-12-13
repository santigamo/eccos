# Use Eccos from an AI assistant

Eccos runs an MCP server, so an AI assistant can set up and check your WhatsApp for you: connect a
number, write message templates and get them approved, send a test, and tell you whether
everything works.

Server URL: `https://mcp.eccos.chat/mcp`

## Guides

| Assistant | For | Guide |
| --- | --- | --- |
| Claude (claude.ai and Claude Desktop) | Business owners and teams | [claude-ai.md](./claude-ai.md) |
| ChatGPT | Business owners and teams | [chatgpt.md](./chatgpt.md) |
| Claude Code | Developers | [claude-code.md](./claude-code.md) |
| Codex CLI | Developers | [codex.md](./codex.md) |

**Meta Muse: no guide yet.** Meta documents no way to add your own remote MCP server to Muse.
Its help article lets you ask Muse in chat to build a "Custom Connector" from a service's API,
which Meta does not review ([How Muse works with Connectors](https://www.meta.com/help/superintelligence/1687253048996149/)),
but it says nothing of MCP servers or of an OAuth sign-in like Eccos's, and we have not seen it
work. The documented route for an MCP server is Meta's connector submission: business
verification, a test account and a three-stage review, after which the connector appears in
Muse under **Settings > Connectors** ([Connector Guidelines](https://platform.muse.ai/docs)).
Eccos has not been submitted.

## What happens when you connect

1. Your assistant opens an Eccos page. Sign in with your Eccos account.
2. Choose the workspace the assistant works in. It sees only that workspace.
3. Review what it may do and untick anything you do not want:

   | Permission | Lets the assistant |
   | --- | --- |
   | `eccos:view` | See your numbers, their health, your templates, and what happened to your messages and webhook forwards |
   | `eccos:operate` | See where your events go and retry webhook forwards that failed (cancelling broadcasts and scheduled sends comes later) |
   | `eccos:send` | Send WhatsApp messages (they reach real people and Meta charges for them) |
   | `eccos:configure` | Create, edit and delete templates, re-check a number, redo its Meta webhook subscription, tag it with your own reference |
   | `eccos:administer` | Make the link that connects a number, start a connect session for a platform's customer, create and revoke API keys, see billing and get the payment link, forward the events held while the workspace was paused |

The assistant acts as you. It can never do more than your role in the workspace allows: a viewer's
assistant can only look, even if every box is ticked.

## Sensitive actions need your approval

Making the link that connects a WhatsApp number, starting a connect session, creating or revoking
an API key and redoing the Meta webhook subscription are sensitive actions. The first time the assistant tries one, it gives you an
approval link instead. Open it, confirm with your authenticator app, then ask the assistant to
try again. The approval lasts 24 hours and covers every sensitive action of that assistant. Only
owners and admins can approve. To end it sooner, use **Settings > Connected agents**.

## Secrets never pass through the assistant

When the assistant creates an API key, it does not see it. It gets a
one-time link instead (and, if it has a terminal, a command that writes the secret to `.env`).
Open the link and press **Reveal**: the secret shows once, then the link stops working. If the
link says it was already claimed and you did not claim it, revoke the key in the console.

## What to ask

| You say | The assistant uses |
| --- | --- |
| "What's left to set up in Eccos?" | `workspace_get` |
| "Give me the link to connect our WhatsApp number." | `connect_link_create`, then `connect_link_get` |
| "Is our number connected yet?" | `numbers_list` |
| "Is WhatsApp working? Are messages arriving?" | `number_health_get` |
| "Create a Spanish appointment reminder: Hola {{1}}, te recordamos tu cita el {{2}}." | `template_create` |
| "Was the reminder approved by Meta?" | `templates_list` |
| "Fix the rejected template and resubmit it." | `template_edit` |
| "Send the reminder to my phone, +34 600 000 000, as a test." | `template_send_test` |
| "Did the test message arrive?" | `messages_list` |
| "Why aren't events reaching our webhook?" | `number_health_get`, `deliveries_list`, `delivery_get` |
| "Our server is back up. Resend the events that failed this morning." | `deliveries_retry_failed` (or `delivery_retry` for one) |
| "We paid. Send the events that waited while we were paused." | `held_events_replay` |
| "Can we add a second number? Send me the payment link." | `billing_get`, `billing_link_create` |
| "Where do our events go?" | `webhook_get` |
| "Create an API key for our backend." | `api_key_create` |
| "Revoke the API key we made for staging." | `api_keys_list`, `api_key_revoke` |
| "Tag this WhatsApp account with our customer id cus_123." | `number_reference_set` |
| "Start a connect session for our customer cus_123." (platforms) | `connect_session_create` |

The assistant cannot change where your events go or remove a number: a workspace owner or admin
does that in the console, on the **Webhooks** and **Numbers** screens.

The message and forwarding tools show what happened, never what was said: who, when, which
template, the status Meta reported and its error, but no message text, media or event payloads.

Not yet available from an assistant: reading conversations and replying to customers,
broadcasts and scheduled sends, and team members. Use the console at [app.eccos.chat](https://app.eccos.chat) for those.

## Good to know

- Everything the assistant reads from Eccos goes to the assistant's provider (Anthropic,
  OpenAI...), under your agreement with them.
- To disconnect, revoke the assistant in **Settings > Connected agents** in the console: its next
  request is refused. Removing Eccos from the assistant's settings alone does not revoke it.
