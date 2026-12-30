---
title: WhatsApp in the Codex CLI with Eccos
description: "Add the Eccos MCP server to the Codex CLI, sign in, approve every write, and let Codex write a new API key to .env without seeing it."
---

Source: [MCP in Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) (formerly
developers.openai.com/codex/mcp).

## Add the server

Add it to `~/.codex/config.toml`:

```toml
[mcp_servers.eccos]
url = "https://mcp.eccos.chat/mcp"
```

## Sign in

```bash
codex mcp login eccos
```

Codex opens the browser: sign in to Eccos, pick the workspace and the scopes
([what each allows](/mcp#what-each-scope-covers-today)). On a machine without a browser,
add `--no-browser`, open the printed URL yourself and paste the full redirect URL back into the
terminal. Codex registers itself with Eccos automatically and renews its access until you revoke it.

Check the connection with `codex mcp list`, or `/mcp` in the TUI. To end access, revoke Codex in
the console under **Settings > Connected agents**.

## Ask before changes

To approve every tool that is not read-only (template changes, sends), set:

```toml
[mcp_servers.eccos]
url = "https://mcp.eccos.chat/mcp"
default_tools_approval_mode = "writes"
```

`codex exec` has nobody to ask, so a tool that needs approval fails there.

## Sensitive actions and API keys

A sensitive action (the connection link, a connect session, creating or revoking an API key,
`webhook_resubscribe`) first returns an approval link. Open it, approve it (with your authenticator app if you set up two-factor),
then ask Codex to run the same call again
([approving sensitive actions](/mcp#approving-sensitive-actions)).

A new API key comes back as a one-time claim with a command that writes `ECCOS_API_KEY` to `.env`,
so the key never enters the conversation. Let Codex run the command as is, within 10 minutes
([claiming an API key](/mcp#claiming-an-api-key)).

## Use it

- "Check the Eccos setup and tell me what's missing." (`workspace_get`)
- "Is our number healthy? Any failed forwards?" (`number_health_get`, `deliveries_list`)
- "Create a UTILITY template `order_shipped` in en_US: Hi {{1}}, order {{2}} has shipped. Then
  poll until Meta approves it." (`template_create`, `templates_list`)
- "Send `order_shipped` to +34 600 000 000 with test values, then check it was delivered."
  (`template_send_test`, `messages_list`)

Tool results carry `detail` and `nextTool`, which say what to do next. The full list is in the
[tool catalog](/mcp#tool-catalog).
