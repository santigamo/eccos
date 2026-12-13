#!/usr/bin/env bash
set -euo pipefail

# MCP server deploy helper (docs/deployment.md#the-mcp-server-appsmcp).
#
# Deploy order: auth D1 migrations (0009) -> gateway -> console -> this. apps/mcp calls
# ConsoleRPC and GatewayRPC methods that older Workers do not have.
#
# One Worker secret, set once with `wrangler secret put REQUEST_STATE_KEY` from apps/mcp:
#   REQUEST_STATE_KEY: at least 32 bytes (`openssl rand -base64 48`). Seals the approval prompt
#                       of clients that support URL elicitation. Unset or shorter, those clients
#                       get the approval link in the tool result instead; nothing else changes.
#
# Routes, the bindings and the vars come from the gitignored apps/mcp/wrangler.production.jsonc.
# The preflight checks it against the gateway's and the console's production files.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

bun "$ROOT/scripts/check-production-config.ts" --mcp

cd "$ROOT/apps/mcp"
wrangler deploy -c wrangler.production.jsonc "$@"
