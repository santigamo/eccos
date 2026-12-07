# Eccos in Claude Code

Source: [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp).

## Add the server

```bash
claude mcp add --transport http eccos https://mcp.eccos.chat/mcp
```

Add `--scope user` to use it in every project, or `--scope project` to share it with your team
through `.mcp.json` (Claude Code asks each person to approve a project server). The default,
`local`, is this project only.

## Sign in

Run `/mcp` inside Claude Code, pick `eccos` and follow the browser steps: sign in to Eccos, pick
the workspace and the scopes ([what each allows](./README.md#what-happens-when-you-connect)).
From a shell, `claude mcp login eccos` does the same; add `--no-browser` over SSH.

`claude -p` cannot run the browser sign-in, so sign in interactively first.

To end access, revoke the agent in the console under **Settings > Connected agents**, then
`claude mcp remove eccos`: removing the server deletes the local tokens but does not revoke them.

API keys and webhook secrets come back as a one-time claim with a command that writes them to
`.env`, so the secret never enters the conversation. Let Claude run the command as is.

## Use it

Tools are named `mcp__eccos__<tool>`, so permission rules can allow the read-only ones and keep
sends behind a prompt, for example `"allow": ["mcp__eccos__workspace_get", "mcp__eccos__templates_list"]`
in `.claude/settings.json`.

Example prompts:

- "Check the Eccos setup and tell me what's missing." (`workspace_get`)
- "List our WhatsApp numbers and anything that needs attention." (`numbers_list`)
- "Create a UTILITY template `order_shipped` in en_US: Hi {{1}}, order {{2}} has shipped. Then
  poll until Meta approves it." (`template_create`, `templates_list`)
- "Send `order_shipped` to +34 600 000 000 with test values." (`template_send_test`)

Tool results carry `detail` and `nextTool`, which say what to do next.
