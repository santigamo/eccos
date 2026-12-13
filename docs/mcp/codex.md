# Eccos in the Codex CLI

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
([what each allows](./README.md#what-happens-when-you-connect)). On a machine without a browser,
add `--no-browser`, open the printed URL yourself and paste the full redirect URL back into the
terminal. Codex registers itself with Eccos automatically.

Check the connection with `codex mcp list`, or `/mcp` in the TUI. To end access, revoke Codex in
the console under **Settings > Connected agents**.

## Ask before changes

To approve every tool that is not read-only (template changes, sends), set:

```toml
[mcp_servers.eccos]
url = "https://mcp.eccos.chat/mcp"
default_tools_approval_mode = "writes"
```

## Use it

- "Check the Eccos setup and tell me what's missing." (`workspace_get`)
- "Is our number healthy? Any failed forwards?" (`number_health_get`)
- "Create a UTILITY template `order_shipped` in en_US: Hi {{1}}, order {{2}} has shipped. Then
  poll until Meta approves it." (`template_create`, `templates_list`)
- "Send `order_shipped` to +34 600 000 000 with test values." (`template_send_test`)

Tool results carry `detail` and `nextTool`, which say what to do next.
