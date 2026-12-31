# Eccos — Agent Guide

Eccos is a self-hostable, open-source WhatsApp gateway on the official Meta Cloud API.
Stack: **Bun + Hono + SQLite (`bun:sqlite`)**, TypeScript, Zod — plus a Cloudflare Workers
target (`apps/gateway/`: account-scoped Durable Object storage + Alarms forwarding, `/connect`).
The repo is a **Bun workspace**: shared `@eccos/core` package + per-target apps.

## Build & Test

```bash
bun install            # install dependencies
bun run dev            # Bun target, watch mode (http://localhost:3000)
bun run check          # every step of CI's parallel jobs; run it before every push
./scripts/check-pr-title.sh "<title>"   # CI's separate PR title job: type(scope): subject
bun run lint           # Biome lint (first step of check)
bun run typecheck      # regenerates the gateway's Workers types, then tsc --noEmit (the dashboard's: typecheck:dashboard)
bun run test           # Bun unit tests (parser, signature, connect, config)
bun run test:workers   # vitest-pool-workers tests for the Cloudflare Workers target
bun run deploy         # preflight, then deploy the gateway with apps/gateway/wrangler.production.jsonc
```

> Use `bun run test` + `bun run test:workers`, **not** a bare `bun test` — the latter globs the
> Workers `apps/gateway/tests/worker/*.spec.ts` files and errors on the `cloudflare:test` virtual module.

## Layout

Bun workspace (`packages/*` + `apps/*`); the Bun self-host target lives at `src/` (kept aside).

- `packages/core/` (`@eccos/core`) — shared pure core (parser, types, send, templates, WebCrypto
  signature, config-schema). Runtime-agnostic; imported by every target via bare specifier
  (`@eccos/core/parser`, …). Keep it free of HTTP/DB concerns.
- `apps/gateway/` — the **Cloudflare Workers** target: Hono app (`src/worker.ts`) + the
  `EccosGateway` Durable Object (`src/gateway.ts`, SQLite storage + Alarms forwarding), plus
  `/connect` (Embedded Signup). Owns `wrangler.jsonc` (a self-host template; production values live
  in the gitignored `wrangler.production.jsonc`, see `docs/deployment.md`) + `vitest.config.ts`. New v1 features live
  here. Tests in `apps/gateway/tests/` (`*.test.ts` Bun + `tests/worker/*.spec.ts` vitest-pool-workers).
- `apps/dashboard/` (`@eccos/dashboard`) — the **operator console**: a TanStack Start (React) app
  on Cloudflare Workers that reads the gateway over an **RPC service binding** (`env.GATEWAY`,
  entrypoint `GatewayRPC`) — the operator API is never exposed as public HTTP. A custom server
  entry (`src/server.ts`) answers only the `BETTER_AUTH_URL` host (localhost in dev) and gates
  every request behind a Better Auth session; the account comes from the user's organization
  (`docs/auth-tenancy-contract.md`). Deploy with `scripts/deploy-dashboard.sh`.
  Owns its own `wrangler.jsonc`. See `apps/dashboard/README.md`;
  any UI/styling change must follow `docs/DASHBOARD-DESIGN.md`.
- `packages/gateway-contract/` — the `GatewayRPC` types shared by the gateway and the dashboard.
- `packages/auth-baseline/` — reusable Better Auth organization conventions extracted from the
  dashboard's customer auth.
- `packages/copilot-playbooks/` — the Meta blockers playbook the support copilot follows, as Zod-validated
  data (paths in en/es/it/pt, what not to touch, how Eccos verifies the fix).
- `packages/chat-adapter/` (`@eccos/chat-adapter`) — the Chat SDK adapter that puts a bot or an eve
  agent on an Eccos number. Published to npm: it extends `@chat-adapter/whatsapp` and swaps Meta for
  Eccos's webhook and `/v1` API, so an API change it relies on needs a release of it too.
- `apps/site/` — the public site at eccos.chat (Astro on Workers): landing and the legal pages.
- `src/` — the **Bun** self-host target (kept aside, retaken post-v1): Hono app, `bun:sqlite`
  storage, in-process delivery loop, `loadConfig(process.env)` adding `PORT` / `DATABASE_PATH`.
  Dockerised (`Dockerfile` runs `bun run src/index.ts`).

## Rules

- Code, identifiers, comments and logs are in **English**. The operator console speaks English,
  Spanish (Spain), Italian and Portuguese (Brazil): its user-facing strings live in typed message
  files, one area per folder, `apps/dashboard/src/messages/<area>/{en,es,it,pt}.ts`, with English
  the source; a component reads them with `useMessages(<area>)` (`apps/dashboard/src/i18n/`), and
  dates, numbers and plurals go through `Intl` in the active locale. The locale is the user's choice
  (the `eccos-locale` cookie, set from the user menu or the connect flow's switcher), else the
  browser's languages, else English. The server sends codes, never sentences; the console words
  them (`messages/errors`). The public connection-link page (`/connect`) speaks the same four, from
  the same cookie or `Accept-Language`, with the connect flow's switcher. A path inside Meta or the WhatsApp Business app uses the label the
  user sees in that language. Every screen is migrated; a new one follows `apps/dashboard/README.md`
  ("Languages"). Outgoing emails speak the recipient's language (`apps/dashboard/src/messages/mail/`:
  the request's, else the user's stored `locale`, else English; the connect-link mails use the
  link creator's stored `locale`); the operator-only founder context stays English.
- **Workers account scope in v1.** `apps/gateway` always uses the account → WABA → phone
  control-plane registry; do not add global tenant credentials or compatibility modes. The Bun
  target in `src/` remains single-tenant until an explicit roadmap decision. The Workers'
  per-WABA data-plane sharding does not clear the paid-customer isolation gate; see
  `PRODUCTION-READINESS.md`.
- Keep `packages/core/` free of HTTP/DB concerns — pure Cloud API + parsing. Routes own I/O.
- The `WhatsAppCallbackEvent` shape is the public forwarding contract; changing it is a
  breaking change for any downstream subscriber. Add tests in `packages/core/tests/parser.test.ts`
  for any parser change.
- Webhook handler must return 200 quickly so Meta does not disable the subscription — except when
  storing the events fails (sync capture or ingest): then it answers 5xx so Meta retries.
- This repo is **public/OSS** — never commit real tokens, secrets, or `.env`.

## Rules and what enforces them

A rule that nothing checks gets broken again. Each row pairs a rule with the check that fails when
it is broken. When someone corrects you, fix the mistake and add its row; when the rule was already
here with only prose behind it, give it a check in the same change. Drop a row once the mistake
cannot happen.

| Rule | Enforced by |
| --- | --- |
| Run CI's steps before you push | `bun run check` runs exactly the steps of `.github/workflows/ci.yml`'s jobs: `apps/gateway/tests/ci-check.test.ts` |
| CI's gateway Workers shards together run every spec file once | `apps/gateway/tests/shards.test.ts` |
| Lint is clean on every commit | `bun run lint`, first step of `bun run check` |
| A new test file runs without registering it | `bun run test` globs `packages/*/tests/*.test.ts` and `apps/gateway/tests/*.test.ts` |
| PR titles read `type(scope): subject` | `scripts/check-pr-title.sh`, run by `.github/workflows/pr-title.yml` |
| README's event shape matches `WhatsAppCallbackEvent` | `apps/gateway/tests/docs-readme-events.test.ts` |
| The docs' eve page and the adapter's README show the same channel file | `packages/chat-adapter/tests/docs.test.ts` |
| The public docs' event examples and tables match the parser | `apps/gateway/tests/docs-events.test.ts`, `apps/gateway/tests/worker/docs-contract.spec.ts` |
| The docs' Supabase guide verifies signatures with the webhooks page's code and stores every message and status event | `apps/gateway/tests/docs-supabase.test.ts` |
| The public docs' route table lists every public /v1 route the gateway registers | `apps/gateway/tests/docs-routes.test.ts` |
| The gateway enforces the core template rules for every GatewayRPC caller, with the console's messages | `apps/dashboard/tests/template-rules-agreement.test.ts`, `apps/gateway/tests/worker/create-template.spec.ts`, `apps/gateway/tests/worker/send-test.spec.ts` |
| A field outside the narrow shape of a template create, edit or test send never reaches Meta, since a field added to core's types reaches the RPC contract by itself | `apps/gateway/tests/worker/create-template.spec.ts`, `apps/gateway/tests/worker/send-test.spec.ts` |
| A hung gateway Workers test fails within a minute, naming its file | `apps/gateway/tests/stall-watchdog.ts`, a reporter in `apps/gateway/vitest.config.ts` |
| A gateway Workers test leaves no data to the next one, even when one of its objects stopped | `apps/gateway/tests/worker/reset.spec.ts`, over `apps/gateway/tests/worker-setup.ts` |
| Gateway Workers tests never reach the network | `outboundService` in `apps/gateway/vitest.config.ts` answers 503 |
| Every field Meta documents on a subscribed webhook field reaches what Eccos parses from it, or is ignored on purpose with a reason and severity | `packages/core/tests/meta-coverage.test.ts` over `packages/core/tests/fixtures/meta/` (one fixture per Meta reference page) |
| Every message catalog carries English's keys in every locale, every string filled in | `apps/dashboard/tests/i18n-catalogs.test.ts` |
| The console has no hard-coded user-facing text (JSX text, `title`/`placeholder`/`aria-label`…) in the console's components, routes and `ui.tsx` | `apps/dashboard/tests/i18n-hardcoded-text.test.ts` over the paths in `apps/dashboard/tests/i18n-allowlist.ts` |
| The connect flow's copy stays within its word budget (headline ≤7 words, one line ≤12, labels ≤5, buttons ≤4, ≤4 path chips, detail ≤40) | `apps/dashboard/tests/connect-copy-locales.test.ts` |
| The console's Spanish and the site name Meta's business portfolio as Meta does: «portfolio comercial», never «porfolio» | `apps/dashboard/tests/i18n-meta-labels.test.ts` |
| Every email exists in every language with the same variables and links, and the funnel notes keep Santi's voice (no em dashes, no angle quotes) | `apps/dashboard/tests/mail-locale.test.ts` |
| An email is written in the request's language, else the user's stored one, else English | `apps/dashboard/tests/mail-locale.test.ts` |
| The link duration the screens and the emails quote is one table | `apps/dashboard/tests/mail-locale.test.ts` |
| The copilot's playbook keeps the console's fix card ids and Meta codes | `apps/dashboard/tests/copilot-playbook-ids.test.ts` |
| The site's four languages keep the same sections, prices, links and hreflang set | `apps/gateway/tests/site-i18n.test.ts`, `scripts/check-site-links.sh` |
| Every page of the site has a sharing image and a description of 50 to 160 characters | `scripts/check-site-links.sh` |
| The site's FAQ, in every language, never again says storage cannot be turned off or that the data processing agreement is on request | `apps/gateway/tests/site-i18n.test.ts` |
| The Cloud to self-host guide says when Cloud stops forwarding, with coexistence and without, sets the Workers forwarding target, says Bun ignores `Idempotency-Key` and downloads new media before removing numbers | `apps/gateway/tests/site-i18n.test.ts` |
| A connect session's link opens the console's SDK page, the only path that can connect a WhatsApp Business app number | `apps/gateway/tests/worker/connect-sessions.spec.ts`; `scripts/check-production-config.ts` checks `CONSOLE_PUBLIC_URL` |
| A new number is registered with the Cloud API when it connects, and one on the WhatsApp Business app or already working never is | `apps/gateway/tests/worker/phone-registration.spec.ts` |
| An API key edits or deletes only a template its own WABA lists, and no template write logs its text, id or handles | `apps/gateway/tests/worker/templates-api.spec.ts` |
| What a removed WABA stored never reaches another account, with or without a record of its owner, and goes 30 days after the removal | `apps/gateway/tests/worker/waba-removal-data.spec.ts` |
| Restoring a WABA's data brings back nobody erased since, repeats no send, lets nobody in until it is settled, and undoes itself when the data may not come back | `apps/gateway/tests/worker/waba-restore.spec.ts` |
| No timer pauses an account sooner than 24 h after its warning | `apps/gateway/tests/worker/funnel.spec.ts` |
| A var deleted from `wrangler.production.jsonc` stays live (`keep_vars`), so billing states `FUNNEL_PAUSES` | `scripts/check-production-config.ts`, run by `bun run deploy` |
| The production console keeps every compatibility flag its template sets (`global_fetch_strictly_public` bounds the CIMD fetch) | `scripts/check-production-config.ts`, run by `bun run deploy` and the deploy scripts |
| No MCP tool returns a checkout or billing portal link or an API key: subscribing and keys are the console's (a key reaches an agent only by one-time claim) | `apps/mcp/tests/worker/billing.spec.ts`, `apps/mcp/tests/worker/api-keys.spec.ts`, `apps/mcp/tests/worker/permissions.spec.ts` |
| The copilot route serves exactly its allowlist (`COPILOT_TOOLS`), each action with its host confirmation | `apps/mcp/tests/worker/copilot-route.spec.ts` |
| The production console states `COPILOT_ENABLED`, since `keep_vars` would keep a deleted `"true"` live | `scripts/check-production-config.ts`, run by `bun run deploy` and the deploy scripts |
| The public MCP tool catalog lists every tool `apps/mcp` ships, with its scopes, approval and kind (Read, Write, Sensitive write) | `apps/mcp/tests/worker/docs-catalog.spec.ts` over `apps/docs/src/content/docs/mcp.md` |
| An MCP tool's description says what the tool does: it names no other tool and gives the model no orders, as Claude's directory requires; the next step goes in the result's `nextTool` | `apps/mcp/tests/worker/inventory.spec.ts` |
| The MCP server introduces itself (title, version, icon, website) as its registry listing, `apps/mcp/server.json`, does | `apps/mcp/tests/worker/inventory.spec.ts` |
| An `apps/mcp` deploy matches the console's `MCP_RESOURCE` and origin, binds both Workers and serves its own host | `scripts/check-production-config.ts --mcp`, run by `scripts/deploy-mcp.sh` |
| The production console states `CONTRACT_VERSION` (`""` is off), and a version comes with its URLs and date, since `keep_vars` would keep a deleted version live | `scripts/check-production-config.ts`, run by `bun run deploy` and the deploy scripts |
| Only an owner accepts the contract, for the version, user and workspace the server resolves; the first acceptance stays, and a failed read never blocks the console | `apps/dashboard/tests/contract-acceptance.test.ts`, `apps/dashboard/tests/contract-dialog.test.tsx` |
| Proactive alerts stay off without `PROACTIVE_ALERTS_ENABLED`, at most one per WABA and category every 7 days, cleared when the blocker is | `apps/gateway/tests/worker/proactive-alerts.spec.ts` |
| The production gateway states `PROACTIVE_ALERTS_ENABLED`, since `keep_vars` would keep a deleted `"true"` live | `scripts/check-production-config.ts`, run by `bun run deploy` |
| A full load after sign-out, a workspace switch or creation, or an accepted invitation goes through `leaveScope`, which resets client state and the support widget's contact; the router's own `reloadDocument` loads to a public auth page, or after another tab's switch, reset first | `apps/dashboard/tests/leave-scope.test.ts`, `apps/dashboard/tests/copilot-widget.test.tsx` |
| A workspace that handles health data never keeps history over 90 days: a yes and its window are stored together, every longer window is refused, and the window goes on in a removed WABA | `apps/gateway/tests/worker/health-data.spec.ts` |
| A console write to the whole workspace compares the one on screen with the session's, or says in the test why it need not | `apps/dashboard/tests/shown-workspace.test.ts`; what is refused, in `apps/dashboard/tests/gateway.test.ts` |
| The root never changes workspace under a page: when another tab moved the session, the tab loads again | `apps/dashboard/tests/root-workspace.test.ts`, `apps/dashboard/tests/root-refresh.test.ts` |
| A new table of a WABA's object is one the erasure by phone was checked against | `apps/gateway/tests/worker/storage-mode.spec.ts` ("an erasure by phone") |
| No other site can frame the console: every response of its Worker carries the security headers | `apps/dashboard/tests/security-headers.test.ts` |
| Every secret the console displays carries `data-avisso-mask`, so the support widget's screenshot covers it | `apps/dashboard/tests/avisso-mask.test.tsx` |
| No ops alert on Telegram carries a customer's id, name or number: `sendOpsAlert` takes the ids apart from the text and logs them under the alert's reference | `apps/gateway/tests/worker/ops-alert.spec.ts` fires every caller that has ids |
| No phone number, query string, clicked element or console line reaches Sentry | `packages/core/tests/scrub.test.ts`, `apps/gateway/tests/sentry.test.ts`, `apps/dashboard/tests/sentry.test.ts`, `apps/dashboard/tests/sentry-worker.test.ts` |
| The contract's four closed lists keep their members and order | `packages/gateway-contract/tests/closed-lists.test.ts` |
| The console enforces the auth baseline's role matrix, not a copy of it | `apps/dashboard/tests/role-matrix.test.ts` |
| `bun run typecheck` covers every TypeScript script in `scripts/` | `apps/gateway/tests/scripts-typecheck.test.ts` |
| `packages/core` stays free of HTTP and DB code | Prose only (see Rules) |
| No secrets in the repository | Prose only (see Rules) |

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:6cd5cc61 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/SYNC_CONCEPTS.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->
