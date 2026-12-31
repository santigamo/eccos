---
title: WhatsApp MCP server for AI agents
description: "Connect an AI assistant such as Claude, ChatGPT or Codex to Eccos over MCP: what it can and cannot do, the scopes you grant, approving sensitive actions, claiming an API key, what reaches the model provider, revoking, and the tool catalog."
---

Eccos runs an MCP server, so an AI assistant can set up and check your WhatsApp for you: connect a
number, write message templates and get them approved, send a test, and tell you whether events
reach your webhook. The assistant signs in as you, in one workspace, and can never do more than your
role there allows.

- Server URL on Eccos Cloud: `https://mcp.eccos.chat/mcp`
- Self-hosted: your own `apps/mcp` Worker's URL (see
  [the deployment guide](https://github.com/santigamo/eccos/blob/main/docs/deployment.md#the-mcp-server-appsmcp))

## Connect your assistant

| Assistant | For | Guide |
| --- | --- | --- |
| Claude (web, desktop and mobile) | Business owners and teams | [Claude](/mcp/claude-ai) |
| ChatGPT | Business owners and teams | [ChatGPT](/mcp/chatgpt) |
| Meta Muse | Business owners and teams | [Muse](/mcp/muse) |
| Claude Code | Developers | [Claude Code](/mcp/claude-code) |
| Codex CLI | Developers | [Codex](/mcp/codex) |

Any other client that speaks MCP over Streamable HTTP with OAuth works the same way: give it the
server URL and sign in when it asks. Clients register themselves; you need no client id or secret.

**Claude:** Eccos is in [Claude's connectors directory](https://claude.ai/directory/connectors/eccos), so there is no address to paste.

**Meta Muse:** Eccos is not in Muse's connector catalog yet. You can try it today as a custom
connector, which Meta does not review; see [Muse](/mcp/muse).

## What happens when you connect

1. Your assistant opens an Eccos page. Sign in with your Eccos account.
2. Choose the workspace the assistant works in. It sees only that workspace. To use another one,
   connect it again.
3. Review what it may do and untick any scope you do not want, then press **Allow**.

The assistant stays connected until you revoke it: Eccos gives it a refresh token, so it does not
ask you to sign in again every few minutes. There is no checkbox for this.

## What each scope covers today

A scope is what you allow; your role is what you can do. The assistant gets both at once: a viewer's
assistant can only look, even with every box ticked.

| Scope | Least role | What the assistant can do with it today |
| --- | --- | --- |
| `eccos:view` | Viewer | See the setup checklist, your numbers and their health, your templates, the messages you sent and received (metadata only), and the webhook forwarding queue |
| `eccos:operate` | Operator | See where your events go, and retry webhook forwards that failed |
| `eccos:send` | Operator | Send a template to one phone as a test. It reaches a real person and Meta charges for it |
| `eccos:configure` | Admin | Create, edit and delete templates, re-check a number, redo its Meta webhook subscription, tag a WhatsApp account with your own reference |
| `eccos:administer` | Admin | Make and read the link that connects a number, start a connect session for a platform's customer, list, create and revoke API keys, see billing, forward the events held while the workspace was paused |

The consent page describes each scope for what it will cover. Some of that is not built yet:
cancelling broadcasts and scheduled sends (`eccos:operate`), text messages, broadcasts and scheduled
sends (`eccos:send`), phone settings (`eccos:configure`), and reading message content (`eccos:view`).
Changing the webhook URL or its signing secret is not an agent's at all (see below).

Most tools look up your numbers first, so they also need `eccos:view`. The
[tool catalog](#tool-catalog) lists exactly what each tool needs. A tool the assistant may not call
does not appear in its tool list.

## What an assistant cannot do

These stay in the console, for a workspace owner or admin, whatever you grant:

- set or change the webhook URL and its signing secret (**Webhooks**);
- set or change a platform's return origin (**Webhooks**);
- remove a number (**Numbers**);
- erase a contact's data;
- turn [relay-only storage](/relay-only) on or off (**Settings**, owner only);
- say whether the workspace handles health data (**Settings**, owner only), or change how long conversations are kept (**Settings**);
- invite, change or remove team members;
- subscribe, change the card or cancel (**Billing**). When a subscription is needed, the assistant
  tells you so and points you to the Billing page; it never gets a payment link.

Not available from an assistant yet: reading conversations and replying to customers, broadcasts
and scheduled sends, and phone number settings. Use the console at
[app.eccos.chat](https://app.eccos.chat) for those.

## Approving sensitive actions

Five tools need a person's approval in Eccos: `connect_link_create`, `connect_session_create`,
`api_key_create`, `api_key_revoke` and `webhook_resubscribe`. The first time the assistant calls
one, Eccos asks a person to approve instead of running it. This is Eccos's own approval, apart
from the [kind](#tool-catalog) an assistant's host uses to decide when to ask you.

- **Who approves:** the person the assistant acts for, and only if they are an owner or admin of the
  workspace. If they set up two-factor authentication in the console, they confirm with their
  authenticator app. Nobody can approve for another person's assistant.
- **What you approve:** the page shows the tool and the arguments the assistant asked with, and you
  choose:
  - **Approve only this action:** the assistant can run that call once, with exactly those arguments,
    in the next 10 minutes. Trying it uses the approval up, even if the call then fails.
  - **Approve all for 24 hours:** all five of these tools, for that assistant in that workspace. End it
    sooner in **Settings > Connected agents** with **End sensitive actions**.

  Losing the owner or admin role ends either one.
- **How the link reaches you**, depending on the client:
  - A client that supports MCP URL prompts shows the approval link in its own window. Approve, go
    back, and the client carries on.
  - Every other client gets a result that says approval is required, with the link. The assistant
    shows it to you; open it, approve, then ask the assistant to try again with the same request.

Which hosted clients show the prompt in their own window has not been checked yet; the link in the
result works with all of them.

## Claiming an API key

When the assistant creates an API key, it does not see the key. It gets a one-time claim instead:

- a link to the console's claim page. Open it and press **Reveal**: the key shows once, then the
  link stops working;
- for an assistant with a terminal, a command that redeems the claim and appends
  `ECCOS_API_KEY=...` to `.env`, so the key never enters the conversation.

A claim works once and expires after 10 minutes. No key exists until it is claimed. Anyone holding
the link can claim it, so treat it like the key. If the page says it was already claimed and you did
not claim it, revoke the key in the console.

The key never comes back in a tool result, so it never reaches the assistant's model provider. If
your assistant can neither run the command nor give you the link, create the key yourself on the
console's **API keys** page.

## What passes through the assistant

Everything a tool returns goes to the assistant and to its model provider (Anthropic, OpenAI, and so
on), under your agreement with them. Eccos keeps it to what the job needs:

- **Message and forwarding tools return metadata, never content:** ids, direction, type, status and
  Meta's status trail, Meta's error code with a fixed title (never Meta's error text), timestamps, which of your numbers, and the
  customer's phone number or WhatsApp user id. No message text, captions, media, buttons, template
  parameters or webhook payloads.
- **Templates are returned in full:** `templates_list` returns each template's text, header, footer,
  buttons and example values, since the assistant needs them to edit or send one.
- **No secret:** the webhook signing secret is never returned, and an API key only through a claim.
- **Links are for you:** results carry links for a person to open (the connection link, approval and
  claim pages). The assistant is told never to open them itself.
- **Times read on your clock:** every time a tool returns is in the time zone your browser last
  reported in the console, offset included (`2026-12-14T11:42:05.000+01:00`), and `workspace_get`
  names that zone. The assistant is told to show times as you read dates, never as raw ISO or UTC.
  Until you have opened the console once, times are UTC.

### In a relay-only workspace

A [relay-only](/relay-only) workspace keeps no conversations or contacts, and deletes message content once it is
forwarded. The assistant is told so: `workspace_get` returns `storageMode` (`full` or `relay`), and the message and forwarding tools explain what is
missing and that the owner can change it in **Settings**. `messages_list` still returns ids, statuses, times and error
codes, but not the customer; it cannot filter by customer, nor filter sent messages by type. A forward whose events were deleted
shows none and cannot be retried.

## Revoking an assistant

In the console, open **Settings > Connected agents** and press **Revoke** next to the assistant. Its
next request is refused and it can no longer renew its access. To use it again, connect it again.
Removing Eccos from the assistant's own settings deletes its local tokens but does not revoke them.

Connected agents lists the agents you connected yourself. An owner or admin cannot yet see or revoke
the agents other members connected.

## Rate limits

Each assistant may make 120 requests per minute per person. Past that, Eccos answers `429` with
`Retry-After: 60`. Sends also count toward each WhatsApp Business account's send limit, shared with the
console and the HTTP API ([rate limits](/errors-and-rate-limits#rate-limit)).

## Tool catalog

Results always carry `detail` and `nextTool`, which say what to do next. Start with
`workspace_get`. The scopes column lists every scope a tool needs; "Approval" marks the tools
that need a person's [approval](#approving-sensitive-actions) before they run.

"Kind" says what a tool does to your workspace, in Meta Muse's terms. **Read** only looks:
nothing changes. **Write** makes a small change that replaces nothing: a new template, a re-check,
one failed forward sent again to your webhook, a renewed Meta subscription.
A host may let you allow these once for all. **Sensitive write** is consequential or cannot be
undone: it sends a real WhatsApp message (Meta charges for it), deletes something, replaces a
template's content, makes or revokes a credential, makes a link that connects a number, sets a
reference for good, or forwards many stored events at once. A host asks you every time.

### Setup

| Tool | Scopes | Approval | Kind | What it does |
| --- | --- | --- | --- | --- |
| `workspace_get` | view | No | Read | Who the assistant acts as and in which time zone, the workspace's name, what it may do, whether the workspace is [relay-only](/relay-only), and the setup checklist: subscription, number, webhook, API key, approved template |
| `connect_link_create` | administer | Yes | Sensitive write | Makes the single-use link, valid 7 days, that a person opens to connect a WhatsApp number |
| `connect_link_get` | administer | No | Read | Where the connection link stands: pending, opened, connected, unconfirmed or expired |
| `connect_session_create` | administer | Yes | Sensitive write | Starts a connect session for a platform's customer, with your reference |
| `billing_get` | administer | No | Read | Whether the workspace can add a number now or needs a subscription first, and its billing status |

### Numbers

| Tool | Scopes | Approval | Kind | What it does |
| --- | --- | --- | --- | --- |
| `numbers_list` | view | No | Read | Your WhatsApp accounts and numbers, filtered by `reference` or `status`, with what to do about a disconnected one |
| `number_health_get` | view | No | Read | One WhatsApp account's health: whether it can send, whether events reach your webhook, quality |
| `number_recheck` | configure + view | No | Write | Re-runs the setup of one WhatsApp account: its Meta webhook subscription and new numbers |
| `number_reference_set` | configure + view | No | Sensitive write | Tags a WhatsApp account with your own reference, once |

### Templates and test send

| Tool | Scopes | Approval | Kind | What it does |
| --- | --- | --- | --- | --- |
| `templates_list` | view | No | Read | Templates with Meta's status and why one was rejected, paged and filtered by name |
| `template_create` | configure + view | No | Write | Submits a new template to Meta for review; a media header copies the sample of an existing template |
| `template_edit` | configure + view | No | Sensitive write | Replaces the content of one REJECTED or PAUSED translation and sends it back to review; an APPROVED one is edited in the console |
| `template_delete` | configure + view | No | Sensitive write | Deletes one translation of a template at Meta |
| `template_send_test` | send + view | No | Sensitive write | Sends an approved template to one phone |

### Messages and webhook forwarding

| Tool | Scopes | Approval | Kind | What it does |
| --- | --- | --- | --- | --- |
| `messages_list` | view | No | Read | Messages sent or received, metadata only, filtered by status, type, number, customer and time |
| `deliveries_list` | view | No | Read | The webhook forwarding queue: what was forwarded, what failed and why, what is held |
| `delivery_get` | view | No | Read | One forward, with attempts, last HTTP status and error class |
| `delivery_retry` | operate + view | No | Write | Queues one failed forward again; held ones go through `held_events_replay`, and a delivered or pending one is not sent again |
| `deliveries_retry_failed` | operate + view | No | Sensitive write | Queues again every failed forward of one WhatsApp account in a time window |
| `held_events_replay` | administer | No | Sensitive write | Forwards the events held while the workspace was paused |
| `webhook_get` | operate + view | No | Read | Where events go (the number's own webhook or the workspace's), never the secret |
| `webhook_resubscribe` | configure + view | Yes | Write | Asks Meta again to send a WhatsApp account's events to Eccos; does not change where Eccos forwards them |

### API keys

| Tool | Scopes | Approval | Kind | What it does |
| --- | --- | --- | --- | --- |
| `api_keys_list` | administer | No | Read | Your API keys and the claims not yet redeemed |
| `api_key_create` | administer | Yes | Sensitive write | Makes an API key, delivered as a one-time claim |
| `api_key_revoke` | administer | Yes | Sensitive write | Revokes an API key |

## What to ask

| You say | The assistant uses |
| --- | --- |
| "What's left to set up in Eccos?" | `workspace_get` |
| "Connect our WhatsApp number." | `workspace_get`, which gives you the page of Eccos to open; then `numbers_list` |
| "Give me a link so our agency can connect our number." | `connect_link_create`, then `connect_link_get` |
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
| "Can we add a second number?" (if a subscription is needed, it points you to the console's Billing page) | `billing_get` |
| "Where do our events go?" | `webhook_get` |
| "Create an API key for our backend." | `api_key_create` |
| "Revoke the API key we made for staging." | `api_keys_list`, `api_key_revoke` |
| "Tag this WhatsApp account with our customer id cus_123." | `number_reference_set` |
| "Start a connect session for our customer cus_123." (platforms) | `connect_session_create` |
