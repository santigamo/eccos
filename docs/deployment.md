# Deployment (Cloudflare Workers target)

Operational runbook for deploying `apps/gateway/` (and, optionally, `apps/dashboard/` and the MCP
server `apps/mcp/`) to Cloudflare Workers. For the Bun self-host target (Docker), see the root [README](../README.md#-quickstart--self-host-docker)
— it doesn't use Wrangler secrets/rollback and isn't covered here.

## Environment matrix

Everything below is set with `wrangler secret put <NAME>` (secrets) or lives in the Worker's
config under `vars` (non-secret config) — never in a committed `.env` file. Secrets
are per-Worker: run `wrangler secret put` from inside the Worker's directory (`apps/gateway` or
`apps/dashboard`).

### Production config

The committed `apps/gateway/wrangler.jsonc` and `apps/dashboard/wrangler.jsonc` are self-host
templates: no custom domains and a placeholder dashboard D1 id. Installation-specific vars
(`GATEWAY_PUBLIC_URL`, dashboard Meta identifiers and analytics) are omitted. Both templates
use `keep_vars: true`: omitted vars retain their deployed values, while explicit vars still
override them. To disable an existing optional setting, explicitly set its var to `""` in your
production config or Cloudflare dashboard; removing it from a file does not clear it. Secrets
are preserved separately by Wrangler. Keep real values out of the public repository.

The root `bun run deploy` and dashboard `bun run deploy` / `scripts/deploy-dashboard.sh` select
a gitignored `wrangler.production.jsonc` and first run `scripts/check-production-config.ts`, which
stops the deploy if either production file is missing, `GATEWAY_PUBLIC_URL` is not an HTTPS
origin, the gateway's `CONSOLE_PUBLIC_URL` is not the dashboard's `BETTER_AUTH_URL`, the
dashboard D1 id is still the placeholder, the gateway and dashboard `META_GRAPH_VERSION` differ, the dashboard lacks the hourly `"0 * * * *"` cron trigger, the dashboard does not state `CONTRACT_VERSION` or states one without its URLs and date ([Contract](#contract)), or the
gateway's Durable Object bindings, migrations or R2 buckets drift from the template. It only reads
local files.

Raw `wrangler deploy` and the gateway package's `bun run deploy` skip that check: they still
deploy the template, for self-hosting and the Deploy to Cloudflare button. The template keeps the
default Worker names, so it is not isolated from an installation that uses them; `keep_vars` only
guarantees it does not clear the omitted installation vars. Raw dashboard deployment uses the last
generated build config; always rebuild with the intended config before deploying the dashboard.

For a **new installation**, copy without overwriting an existing config:

```bash
cp -n apps/gateway/wrangler.jsonc apps/gateway/wrangler.production.jsonc
cp -n apps/dashboard/wrangler.jsonc apps/dashboard/wrangler.production.jsonc
```

**Edit the copies before deploying:** set `routes` (your custom domains), add
`vars.GATEWAY_PUBLIC_URL` (your gateway's public HTTPS origin), replace the dashboard's
`database_id` (from `wrangler d1 create eccos-auth --jurisdiction eu`), and add optional vars
from the tables below as needed. Keep bindings and migrations in step with the template when
they change. Commands targeting production resources should select `-c wrangler.production.jsonc`
(for example `wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc`).

### Upgrade note — existing self-hosters

Worker names remain `eccos` / `eccos-dashboard`, the dashboard service still targets `eccos`,
and Durable Object classes, migration history and jurisdiction are unchanged. **Do not rename
an existing gateway or change its jurisdiction:** that points at new, empty Durable Objects.
No secrets conversion or data migration is needed. Plain template deploys preserve the deployed
public URL, dashboard Meta identifiers and analytics via `keep_vars: true`, including values
previously deployed as vars. Fresh installations must supply those values when needed.

If your templates contain local settings, preserve them when resolving pull conflicts. To use
the root/dashboard deploy helpers, first copy your **existing populated configs** to the sibling
`wrangler.production.jsonc` files (without overwriting populated copies), retaining Worker names,
routes, D1 id, bindings, migrations, jurisdiction and vars, and add `"keep_vars": true`. The helpers
require those files; they never fall back to the template. Existing direct Wrangler workflows
can continue using their populated templates, with `keep_vars: true` added.

The console no longer hard-codes `app.eccos.chat`: it answers only the host in `BETTER_AUTH_URL`.
**Set `BETTER_AUTH_URL` to your console's HTTPS origin before deploying this version**, or every
request gets `403 Forbidden`. If you patched the host allowlist in `src/server.ts` or
`src/auth/config.ts`, drop that patch. The API-key snippet on the API keys page now shows the gateway's own
`GATEWAY_PUBLIC_URL`, so deploy the gateway first. The same order holds for workspace rename: the
console calls the new `GatewayRPC.setAccountName()`, and against an older gateway the rename
succeeds in the console while the gateway's account name keeps its old value, with nothing to
reconcile it later.

The console is also the OAuth authorization server for the MCP resource. **Set `MCP_RESOURCE`
(see the vars below) and apply the auth D1 migrations before deploying this version**: without the
var every request fails closed, and without `0006_oauth_provider.sql` the OAuth endpoints fail.
Add the template's hourly trigger, `"triggers": { "crons": ["0 * * * *"] }`, to your production
config too (keep `"0 4 * * *"` next to it if billing is on): it deletes dynamically registered
OAuth clients that have stayed unused for 24 hours, and the preflight refuses a config without it.

Production files are ignored and local to each checkout. Before retiring a worktree, transfer
its populated files to the checkout used for deployment with `cp -n`, then verify the values
there. Copying blank templates does not recover a production configuration.

The Workers target is **account-scoped by default**: there are no global tenant credentials.
Per-WABA Meta credentials (tokens, phone ids), account API keys, and subscriber settings are
**runtime/control-plane/WABA state** — the operator creates the account and registers WABAs through
the bootstrap API or Embedded Signup (`docs/multi-tenancy.md`), and the dashboard sets the
account's forwarding target, which every WABA without its own uses.

### `apps/gateway` — required app-level secrets

| Secret | Purpose |
|---|---|
| `META_APP_SECRET` | Meta App Secret — verifies inbound `X-Hub-Signature-256` and exchanges OAuth codes server-side |
| `META_WEBHOOK_VERIFY_TOKEN` | Arbitrary string Meta echoes back on the `GET` webhook challenge |
| `ECCOS_ADMIN_API_KEY` | Bootstrap secret for creating accounts, rotating account keys, and registering existing WABAs |
| `ECCOS_TOKEN_ENCRYPTION_KEY` | Key material for the application-layer encryption of the Meta access tokens the control plane stores. At least 32 characters — generate with `openssl rand -base64 32`. See [Meta access token encryption](#meta-access-token-encryption) |

### `apps/gateway` — optional app-level secrets

| Secret | Purpose |
|---|---|
| `META_APP_ID` | Needed only for the Embedded Signup `/connect` flow |
| `META_ES_CONFIG_ID` | Needed only for the Embedded Signup `/connect` flow |

### `apps/gateway` — non-secret vars (`vars` in your production config or Cloudflare dashboard)

| Var | Default | Purpose |
|---|---|---|
| `META_GRAPH_VERSION` | `v25.0` | Meta Graph API version every Graph call and the Embedded Signup dialog are pathed with. Must match the version the app's *subscribed* webhook fields carry in the Meta panel — see [Meta Graph API version](#meta-graph-api-version) |
| `GATEWAY_PUBLIC_URL` | `""` | Public HTTPS origin used by the dashboard's Embedded Signup button. It becomes the OAuth `redirect_uri` as `<origin>/connect`, which Meta matches **exactly** against the app's Valid OAuth Redirect URIs — changing it without registering the new URI first breaks Embedded Signup. Origin only (scheme + host + optional port), HTTPS except on localhost. Direct `POST /connect/start` calls ignore it and derive the origin from the request |
| `CONSOLE_PUBLIC_URL` | unset | The console's origin (`BETTER_AUTH_URL`). A connect session's link (`POST /v1/connect-sessions`) opens the console's `/connect` page, which runs Embedded Signup through the JavaScript SDK, the only path that can connect a number on the WhatsApp Business app. Unset, sessions use the server-side redirect and connect new numbers only |
| `FORWARD_MAX_ATTEMPTS` | `6` | Max delivery attempts before a forwarded event is marked failed |
| `CONTENT_RETENTION_DAYS` | `30` (clamped to 7–90) | Content window: past it, `inbound_events`/`outbound_messages` rows are deleted, terminal `deliveries` rows are redacted to metadata-only, and `pending` `deliveries` rows — including events held for want of a forwarding target — are deleted outright |
| `DELIVERY_RETENTION_DAYS` | `90` | Delivery-audit window: past it, terminal (`delivered`/`failed`) `deliveries` rows are deleted entirely. See [docs/data-lifecycle.md](./data-lifecycle.md#retention-split-content--delivery-windows) |
| `EXPORT_COOLDOWN_SECONDS` | `900` | Fair-use cooldown of `GET /v1/wabas/<WABA_ID>/export`, per WABA: a second export inside the window gets `429` with `Retry-After`. `0` turns it off. The console's export (`GatewayRPC.exportData()`) is exempt |
| `HIGH_THROUGHPUT_ACCOUNTS` | `""` | Comma-separated account ids whose sends (and, counted apart, read receipts and template writes by API) are limited by `SEND_RATE_LIMITER_HIGH` (600/min per WABA) instead of `SEND_RATE_LIMITER` (60/min). Needs the `SEND_RATE_LIMITER_HIGH` binding in your `ratelimits`; without it the account stays on the standard limit |
| `DO_JURISDICTION` | `eu` in the template; unset = no jurisdiction | Optional Durable Object jurisdiction: `eu`, `fedramp`, or `fedramp-high` (Cloudflare has no `us` jurisdiction). Unset/empty = no jurisdiction, i.e. the DO is created wherever the first request lands. An invalid value makes every DO-touching request fail with a clear error instead of being silently ignored |

> **CRITICAL — set `DO_JURISDICTION` before you have production data, and never change it
> afterwards.** A jurisdiction produces a *different* `DurableObjectId` for the same WABA routing
> key, which means a **brand-new, empty Durable Object**. Setting or
> changing the jurisdiction on an existing deployment does **not** migrate anything: all stored
> state (inbound/outbound history, the delivery queue, and the `config` table with the connected
> WABA/phone and subscriber settings) stays behind in the old object, invisible to the running
> gateway, and the number must be re-onboarded. If you need EU data residency, set
> `DO_JURISDICTION = "eu"` in `wrangler.production.jsonc` → `vars` as part of the *first* deploy.

> **WABA routing is mandatory.** The object name is
> `v1:<jurisdiction-or-auto>:waba:<WABA_ID>`. Changing the WABA, jurisdiction, routing version, or
> namespace derives a different Durable Object; Cloudflare does not move SQLite data between
> objects. Export and import existing data before deploying this routing scheme, then verify counts,
> subscriber configuration, and the smoke test.

All stateful HTTP routes are scoped by WABA, and the WABA must belong to the authenticated account
(bearer: a hashed, revocable account API key issued by the control plane):

| Method | Route |
|---|---|
| `POST` | `/v1/wabas/<WABA_ID>/messages` |
| `POST` | `/v1/wabas/<WABA_ID>/phones/<PHONE_NUMBER_ID>/messages` |
| `GET`, `POST` | `/v1/wabas/<WABA_ID>/templates` |
| `POST`, `DELETE` | `/v1/wabas/<WABA_ID>/templates/<TEMPLATE_ID>` |
| `POST` | `/v1/wabas/<WABA_ID>/template-samples` (needs `META_APP_ID`) |
| `POST` | `/v1/wabas/<WABA_ID>/privacy/erasure` |
| `GET` | `/v1/wabas/<WABA_ID>/export` |

Admin bootstrap endpoints (`POST /v1/accounts`, `POST /v1/accounts/<id>/keys`,
`POST /v1/accounts/<id>/keys/<key>/revoke`, `POST /v1/accounts/<id>/wabas`) use the
`ECCOS_ADMIN_API_KEY`. See [`docs/multi-tenancy.md`](./multi-tenancy.md).

### `apps/dashboard` — required app-level secrets

| Secret | Purpose |
|---|---|
| `BETTER_AUTH_SECRET` | Better Auth signing secret (at least 32 characters). A public (https) deployment refuses to boot without it |
| `SIGUE_PROXY_SECRET` | Optional. Shared secret of a failover proxy that forwards the visitor IP (`apps/dashboard/src/server/sigue-proxy.ts`). With `SIGUE_PROXY_IPS` (var, comma-separated proxy egress IPs), requests from those IPs keep their own auth rate-limit buckets. Either one unset = off. |
| `RECCADO_API_KEY` | Transactional email provider key (reccado). Absent = the development console sender, which logs instead of sending — never set that way in production. See [docs/auth-email-delivery.md](./auth-email-delivery.md) |
| `RECCADO_ENDPOINT` | Full transactional message endpoint, `https://<host>/v1/mailboxes/<mailboxId>/transactional/messages`. A secret rather than a var because it carries the provider host and the repo is public — the Cloudflare account subdomain deliberately stays out of it. Required whenever `RECCADO_API_KEY` is set; the adapter validates it and fails closed on boot without it |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. "Continue with Google" on sign-in and sign-up, offered only when both are set; see [Google sign-in](#google-sign-in) |

### `apps/dashboard` — non-secret vars (`apps/dashboard/wrangler.jsonc` → `vars`)

| Var | Default | Purpose |
|---|---|---|
| `BETTER_AUTH_URL` | unset | The console's public HTTPS origin, e.g. `https://console.example.com`. **Required on a public host:** it is the only hostname the console answers (anything else, `workers.dev` included, gets `403`) and the only origin Better Auth trusts. Unset or non-https means development: localhost only |
| `MCP_RESOURCE` | unset | The MCP resource the console issues OAuth access tokens for (the MCP Worker's URL, e.g. `https://mcp.example.com/mcp`): every token's audience. **Required on a public host:** with an https `BETTER_AUTH_URL` and no `MCP_RESOURCE` the console fails closed, as it does without `BETTER_AUTH_SECRET`. Unset in development means `http://localhost:8788/mcp` |
| `META_APP_ID` | `""` | Meta app id, for the Embedded Signup **JavaScript SDK** path. Public by design — Meta's own guide puts it in client-side JS. **Empty disables the SDK path** and the Connect button falls back to the server-side redirect |
| `META_ES_CONFIG_ID` | `""` | Facebook Login for Business configuration id (the v4 one). Same value as the gateway's secret; public by design. **Empty disables the SDK path** |
| `META_GRAPH_VERSION` | `v25.0` | Passed to `FB.init`. Keep equal to the gateway's — see [Meta Graph API version](#meta-graph-api-version) |
| `SUPPORT_EMAIL` | unset | Address the console links wherever it says "contact Eccos support". Unset leaves that sentence as plain text |
| `ANALYTICS_SCRIPT_URL` | `""` | Umami tracker script URL. Either this or `ANALYTICS_WEBSITE_ID` empty renders no tracker at all |
| `ANALYTICS_WEBSITE_ID` | `""` | Umami website id |
| `ANALYTICS_DOMAINS` | `""` | Umami `data-domains`: exact hostnames the tracker counts on (no subdomain wildcard). Empty counts every hostname |

`ANALYTICS_EXCLUDE_USER_IDS` (optional, `wrangler secret put`) is a comma-separated list of Better
Auth user ids whose browsers get no tracker at all — a secret rather than a var so no personal id is
committed to this public repo.

Error reporting is opt-in: the dashboard reads `VITE_SENTRY_DSN` at **build** time (server and
browser share it), so put it in the repo `.env` that `scripts/deploy-dashboard.sh` sources. Unset
builds a dashboard with Sentry disabled.

The dashboard reaches the gateway via the `GATEWAY` service binding declared in
`apps/dashboard/wrangler.jsonc` (RPC only, never public HTTP); its own secrets are the three
above.
Use one dashboard deployment and one Access application per account. The Access application
identity is resolved server-side and mapped by the gateway control plane; it is not a
browser-supplied selector.

> Configure these non-secret Access vars in `apps/dashboard/wrangler.jsonc` or pass them through
> the dashboard deploy helper. Keep actual secrets out of the repository and set gateway secrets
> with `wrangler secret put`.

### Google sign-in

Optional. With both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set, sign-in and sign-up offer
"Continue with Google"; with either unset there is no button and nothing else changes. To create
the client, in the Google Cloud Console:

1. **APIs & Services → OAuth consent screen**: user type *External*, the app name, a support
   email, and the console's domain under *Authorized domains*. The scopes are the defaults
   (`openid`, `email`, `profile`), which need no verification. Publish the app (*In production*):
   while it is *Testing*, only the listed test users can sign in.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**: type *Web
   application*; *Authorized JavaScript origins* `<BETTER_AUTH_URL>`; *Authorized redirect URIs*
   `<BETTER_AUTH_URL>/api/auth/callback/google` (add `http://localhost:3000/api/auth/callback/google`
   to a separate development client if you want it locally).
3. From `apps/dashboard`: `wrangler secret put GOOGLE_CLIENT_ID` and
   `wrangler secret put GOOGLE_CLIENT_SECRET`. For local development, put both in
   `apps/dashboard/.dev.vars`.

A Google sign-in joins the account with the same address only when Google has verified it; an
unverified sign-up is joined, verified, and loses the password it was created with. An account
with two-factor authentication is still asked for its code (`src/auth/social-two-factor.ts`). No
migration is needed: Google's tokens live in the existing `account` columns.

### Support copilot

Off by default (`COPILOT_ENABLED: "false"`), and it stays off on Eccos Cloud until the DPA v1.1
lands. With it off, the console loads nothing from Avisso, `POST /api/copilot/token` does not
exist, and its headers do not change. Before setting `COPILOT_ENABLED` to `"true"`, set:

| Name | Kind | Purpose |
|---|---|---|
| `COPILOT_TOKEN_SECRET` | secret | Signs the copilot's host tokens, at least 32 bytes (`openssl rand -base64 48`). Without it the copilot stays off |
| `COPILOT_QUOTA_SETUP` / `COPILOT_QUOTA_PAID` | var | Optional. Copilot sessions per account per 30 days (default 3 / 10) |
| `AVISSO_ORIGIN` | var | The Avisso API origin that serves `widget.js`, e.g. `https://api.avisso.example`. https only (http on localhost for development) |
| `AVISSO_WEBSITE_TOKEN` | var | The widget's public `website_token` from Avisso's panel |
| `AVISSO_HMAC_SECRET` | secret | The widget's `hmac_token` from Avisso's panel. The console signs `Avisso.identify` with it; it never reaches the browser |

Any Avisso value missing means no widget, even with the flag on. Avisso's deployed loader must
have its copilot readiness API (`onReady`, `open({ copilot: true })`, host token error codes;
Avisso PR #11): an older loader never reports the copilot ready, so the console shows no "Ask the
copilot" entry. In Avisso's panel, the widget's
organization needs the copilot on, `hmac_mandatory` on (the copilot requires it), the console's
host in `allowed_domains`, and `copilot_host_mcp_url` pointing at the MCP Worker's `/copilot-mcp`.
The widget loads for signed-in users inside a workspace, identified by their user id only (no
email or name). With the flag on, `scripts/check-production-config.ts` requires an https
`AVISSO_ORIGIN` and an `AVISSO_WEBSITE_TOKEN` in the production config.

The console's Content-Security-Policy (`apps/dashboard/src/server/security-headers.ts`) stops other
sites from framing it and limits no script, style, connection or frame of its own; there is no
Permissions-Policy. Whoever adds either limit must follow Avisso's integration guide (its CSP section) for the
Avisso origin. In short:

- `script-src` (the loader and its screenshot module), `connect-src` (the loader fetches the
  widget's config from the page) and `frame-src` (the widget's iframe at `<origin>/frame/`). No
  `img-src` host is needed on the console's pages;
- `display-capture` and `microphone` delegated to that iframe (`display-capture=(self "<origin>")`
  and the same for `microphone`), or the copilot cannot share a screen or, later, talk;
- styles: the loader styles its button and iframe through CSSOM, which works under
  `style-src 'self'`; the screenshot library needs `style-src 'unsafe-inline'` (or
  `style-src-elem` and `style-src-attr` with it), so test a capture after any change.

Secrets the console shows (a new API key, on /api-keys or /setup, and the send snippet carrying
it, backup codes, the TOTP QR and secret, a revealed signing secret, a connection link, a claimed
secret) carry `data-avisso-mask`, which the widget's screenshot covers; password inputs are
covered by default.

### Contract

Off by default (`CONTRACT_VERSION: ""`). With a version set, creating a workspace accepts it, and the
owners of the workspaces that have not accepted it are asked in a dialog. These are plain vars of
the dashboard:

| Var | Purpose |
|---|---|
| `CONTRACT_VERSION` | The current version, any text up to 128 characters, e.g. `2027-01`. `""` turns it off. A new value asks every owner again |
| `CONTRACT_URL_EN` / `CONTRACT_URL_ES` | Public https URLs of that version. The console in Italian or Portuguese links to the English one |
| `CONTRACT_APPLIES_FROM` | `YYYY-MM-DD`, from 00:00 UTC. Before it an owner can close the dialog until their next visit; from then on they can only accept it or leave |

All four are needed: with an invalid or missing URL or date the console behaves as if it were off,
so a mistake never blocks anyone, and the preflight refuses that config. The preflight also
refuses a config that does not state `CONTRACT_VERSION`: with `keep_vars`, deleting the line leaves the
last deployed version on. **Turn it off with `""`, never by removing the line.**

To release it, in this order:

1. Add `"CONTRACT_VERSION": ""` to `apps/dashboard/wrangler.production.jsonc`; the preflight of every
   deploy helper, the gateway's too, stops without it.
2. Apply the D1 migrations (`0012_contract_acceptance.sql`) **before deploying the console**:
   `cd apps/dashboard && wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc`.
   Without the table nobody is asked and nothing is recorded; workspaces are still created.
3. Deploy the console. Nothing changes on screen.
4. Once both URLs are public, set the four vars and deploy the console again.

A console from before this feature ignores the vars and the table, so rolling back loses nothing; a tab
left open on a workspace creation form has to be reloaded, since the older console refuses its version field. Keep
the table: it is the record of who accepted. Reading it: [operations.md](./operations.md#contract-acceptance).

### Billing

Off by default, and a self-hosted deployment never needs it. Eccos Cloud charges per connected
number through [Creem](https://creem.io). The gateway stores one billing status per account and
derives two rules from it (`packages/gateway-contract/src/billing-status.ts`):

| Status | Set by | Add a number | Send |
|---|---|---|---|
| `setup` | the default with `CONNECT_POLICY_DEFAULT=closed` | only the first (a disconnected one frees it) | yes |
| `active` | Creem `active` (or a trial started before trials were dropped) | yes | yes |
| `past_due` | Creem `past_due` or `unpaid`, while payments are retried | yes | yes |
| `cancelled` | Creem `scheduled_cancel`, until the period ends | no | yes |
| `paused` | Creem `paused` | no | no (`subscription_required`, HTTP 402) |
| `closed` | Creem `canceled` or `expired` | no | no (`subscription_required`, HTTP 402) |
| `open` | the operator or `RESELLER_USER_IDS`; the default without the var | yes | yes |

Only a stored `paused` or `closed` refuses sends; a default never does. The same two hold
forwarding: inbound events are still received and stored, but not forwarded. Once the account
pays, new events forward right away; the backlog held meanwhile is forwarded only when someone
presses **Replay N stored events** on Numbers (`replayHeldEvents`), so it can land after newer
events. Numbers an account already has can always be reconnected, except a disconnected one in
`setup` once another number holds the free slot: coming back, it counts as a number added (by a
reconnect, a re-check or Meta lifting a ban). The billed quantity still counts disconnected numbers.

| Where | Setting | Purpose |
|---|---|---|
| gateway var | `CONNECT_POLICY_DEFAULT` | `closed`: an account without a stored status is in `setup`, so it connects its first number without paying. Unset means `open` |
| dashboard secret | `CREEM_API_KEY` | Turns billing on. A `creem_test_` key talks to Creem's test API |
| dashboard secret | `CREEM_WEBHOOK_SECRET` | Verifies `creem-signature` on `POST /api/billing/webhook` |
| dashboard var | `CREEM_PRODUCT_ID` | The Creem product, e.g. `prod_XXXXXXXXXXXXXXXXXXXXXX`. Set it in the gitignored `wrangler.production.jsonc`, never in the template |
| dashboard config | `"triggers": { "crons": ["0 * * * *", "0 4 * * *"] }` | The second, daily trigger runs the reconcile: it prices each subscription for the account's connected numbers. The hourly one only deletes unused OAuth clients (see the production config section) |
| dashboard var | `RESELLER_USER_IDS` | Comma-separated user ids whose new workspaces open without a subscription, for a reseller invoiced separately. Their settings read "Billed separately". Existing workspaces are opened by the operator |

The Creem product is a monthly subscription at 1 EUR per unit (a subscription's units are its
monthly price in euros), with no free trial: the checkout charges from the first day. Its default
return URL is `<console origin>/billing` (each checkout also passes its own), and the customer portal cancels at the
end of the period, never immediately. Creem's customer portal takes no return URL.

The preflight refuses a deploy with only one of `CREEM_PRODUCT_ID` and
`CONNECT_POLICY_DEFAULT=closed`, or with billing on and no trigger besides the hourly one. It
warns, without refusing, when billing is on and the gateway has no `FUNNEL_MAIL` binding.

### Funnel release

The release that brings the pay-after-first-success funnel (eccos-dbb3), on an install with
billing on. In this order:

1. **D1 migration**, before any console deploy:
   `cd apps/dashboard && wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc`
   (adds `0007_funnel_mail.sql`, the funnel-email ledger).
2. **Gateway, without the `FUNNEL_MAIL` binding and with `FUNNEL_PAUSES=off`** (a `vars` entry in
   `wrangler.production.jsonc`): `bun run deploy`. The switch keeps the funnel timers from pausing or
   warning anyone while the release settles; activation is still recorded. Remove it, and add the
   binding (step 4), once the release has run cleanly for a day or two. An account whose deadline
   passed meanwhile pauses on the first cron after. The preflight warns that
   the binding is missing; that is expected here. On first start the control plane runs its
   one-time funnel migration: accounts that already have a number get no funnel clock, and every
   `closed` stored before this release becomes NULL (the default, `setup`), because `closed` now
   refuses sends and holds forwarding where it used to only stop new numbers.
3. **Console, right after**: `cd apps/dashboard && bun run deploy`. The old console writes the
   old `connectPolicy` field, which the new gateway refuses, so Creem webhooks fail (and Creem
   retries them) until it is replaced.
4. **Add the `FUNNEL_MAIL` binding** to `apps/gateway/wrangler.production.jsonc` and run
   `bun run deploy` again. It can only come now: it binds to the console's `FunnelMailRPC`
   entrypoint, which the old console did not export. Until then no funnel email is queued, so
   none goes out late.
5. **Run the billing reconcile** right away rather than waiting for 04:00 UTC, so each account
   with a live subscription gets its real status back (`active`, `past_due`, or `closed` for one
   that has ended). Cloudflare has no button that runs a production cron, but every console
   trigger other than the hourly one reconciles: add a one-off cron a few minutes ahead (for
   example `"25 14 * * *"`, in UTC) to `triggers.crons` in `apps/dashboard/wrangler.production.jsonc`,
   deploy the console, watch `wrangler tail` for `billing:` errors once it fires, then remove it
   and deploy again.
6. **Creem, by hand**: on the product, remove the 14-day free trial, and set its default return
   URL to `<console origin>/billing`; set the customer portal to cancel at the end of the period.

## Deploy

```bash
bun install
bun run cf-types   # generate apps/gateway/worker-configuration.d.ts

# one-time / whenever a secret rotates, from apps/gateway:
cd apps/gateway
wrangler secret put META_APP_SECRET
wrangler secret put META_WEBHOOK_VERIFY_TOKEN
wrangler secret put ECCOS_ADMIN_API_KEY
# Meta access token encryption — generate once, then paste the value:
#   openssl rand -base64 32
wrangler secret put ECCOS_TOKEN_ENCRYPTION_KEY
wrangler secret put META_APP_ID     # optional: Embedded Signup /connect
wrangler secret put META_ES_CONFIG_ID # optional: Embedded Signup /connect
wrangler secret put SENTRY_DSN      # optional: error reporting to Sentry; unset disables it
# Set GATEWAY_PUBLIC_URL in wrangler.production.jsonc for dashboard-initiated Embedded Signup.
cd ../..

bun run deploy     # == check-production-config.ts, then cd apps/gateway && wrangler deploy -c wrangler.production.jsonc
```

**Media bucket (once, before the first deploy that carries the `MEDIA` binding).** WhatsApp media
files are stored in an R2 bucket pinned to the EU jurisdiction, the same as the Durable Objects.
Create it before deploying: the binding names the bucket, and a deploy whose bucket does not exist
is refused. Check the output of `wrangler deploy` if it is not:

```bash
cd apps/gateway
wrangler r2 bucket create eccos-media --jurisdiction eu
cd ../..
```

The bucket name and jurisdiction must match the `MEDIA` entry in `apps/gateway/wrangler.jsonc`.
The bucket is private: nothing sets a public access domain or an `r2.dev` URL on it, and the
dashboard serves media through its own authenticated route.

**R2 token permission.** A deploy that runs from CI, or from an API token rather than your own
`wrangler login`, needs the **Workers R2 Storage: Edit** permission on that token, in addition to
the Workers Scripts permission it already has. Without it, the deploy cannot bind the bucket. The
test runner uses a separate bucket (`eccos-media-test`, see `apps/gateway/wrangler.vitest.jsonc`).

If you also run the operator console:

```bash
# one-time / whenever a secret rotates, from apps/dashboard:
cd apps/dashboard
wrangler secret put BETTER_AUTH_SECRET
wrangler secret put RECCADO_API_KEY
# The whole message endpoint, mailbox id and all — one value, because the key
# already binds to exactly one mailbox. The adapter validates it and fails
# closed if the key is set and this is missing or malformed.
wrangler secret put RECCADO_ENDPOINT
wrangler secret put GOOGLE_CLIENT_ID      # optional: "Continue with Google" (both, or neither)
wrangler secret put GOOGLE_CLIENT_SECRET
cd ../..

cd apps/dashboard && wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc
bun run deploy   # == scripts/deploy-dashboard.sh: checks, builds against wrangler.production.jsonc, then deploys
```

Set `BETTER_AUTH_URL` in `apps/dashboard/wrangler.production.jsonc` to the console's HTTPS origin
before the production deploy; the console answers no other host. Then sign up there, verify the
email and create a workspace: that links a new organization to a new control-plane account.
Set `GATEWAY_PUBLIC_URL` in `apps/gateway/wrangler.production.jsonc` to the gateway's public HTTPS origin
before using the dashboard's **Connect WhatsApp** action. The button starts the same account-bound
Embedded Signup flow as `POST /connect/start` without exposing an account API key to the browser.

After a fresh gateway deploy, point Meta's webhook subscription at
`<gateway-origin>/webhooks/meta` (subscribe the `messages` field) and confirm that origin is
reachable, since the Embedded Signup `/connect` flow and the smoke test both assume it is. On a
brand-new deploy the origin is the `workers.dev` URL; for anything a Meta reviewer will look at,
put the gateway on a custom domain under the app's declared application domain first — see
[Cutover](#cutover--moving-the-meta-facing-origin-to-a-custom-domain).

## The MCP server (`apps/mcp`)

Optional. `apps/mcp` lets AI assistants use the console's account through MCP
([customer docs](https://docs.eccos.chat/mcp)). It needs the operator console: the console is the
OAuth authorization server, verifies every access token and holds the approvals. Skip this section
if you do not run the console or do not want agents.

### What it is

One Worker, `eccos-mcp`, serving Streamable HTTP at `/mcp` and the OAuth protected resource
metadata at `/.well-known/oauth-protected-resource/mcp`. It stores nothing and holds no
credential. Its committed `apps/mcp/wrangler.jsonc` is a template with local values; keep the real
ones in the gitignored `apps/mcp/wrangler.production.jsonc`:

```bash
cp -n apps/mcp/wrangler.jsonc apps/mcp/wrangler.production.jsonc
```

| Setting | Value in production |
|---|---|
| `name` | `eccos-mcp` |
| `routes` | One custom domain, the host of `MCP_RESOURCE`, for example `[{ "pattern": "mcp.example.com", "custom_domain": true }]`. Keep `workers_dev: false`: the Worker answers only that host |
| `services` | `CONSOLE` → your console Worker (`eccos-dashboard`), entrypoint `ConsoleRPC`; `GATEWAY` → your gateway Worker (`eccos`), entrypoint `GatewayRPC`. Private bindings: the MCP server never calls either over public HTTP |
| `ratelimits` | `MCP_RATE_LIMITER`, 120 requests per 60 seconds per person and client, checked after the token. Its `namespace_id` (`4001`) is account-wide: keep it distinct from the gateway's (`1001`, `2001`, `3001`) |
| `vars.MCP_RESOURCE` | The exact public URL clients connect to, `https://mcp.example.com/mcp`. It is every access token's audience. **It must equal the console's `MCP_RESOURCE`**, or every token is refused |
| `vars.ISSUER` | The console's bare origin, the same value as the console's `BETTER_AUTH_URL` |
| `vars.CONSOLE_ORIGIN` | The console's origin again. Links the MCP server hands out (`/connect`, `/claim`) point there |
| `vars.MUSE_CHALLENGE` | Optional: the token of Muse's "Verify MCP server" step, served as `muse-challenge=<token>` at `/.well-known/muse-challenge/<token>`. It is public |

**Host and Origin.** A request whose `Host` is not the `MCP_RESOURCE` host is refused. A request
that carries an `Origin` header other than `CONSOLE_ORIGIN` gets `403 Invalid Origin`; MCP clients
send none, so only browsers on other sites are affected. A body over 4 MiB gets `413`.

**`REQUEST_STATE_KEY`** (Worker secret, at least 32 bytes) seals the approval prompt for clients
that support MCP URL elicitation. It grants no access: approval is always re-read from the console.
Without it, or shorter than 32 bytes, URL elicitation is off and every client gets the approval
link in the tool result instead, which works with all of them. A short key logs
`request_state_key_too_short` once per isolate; a client that asks for URL elicitation while it is
off logs `url_elicitation_unavailable`. For `wrangler dev`, copy `apps/mcp/.dev.vars.example` to
`apps/mcp/.dev.vars`.

### Deploy order

The MCP server calls `ConsoleRPC` and recent `GatewayRPC` methods, so deploy it last:

1. Auth D1 migrations, `0013_agent_approve_once.sql` included:
   `cd apps/dashboard && wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc`
2. Gateway: `bun run deploy`
3. Console, with `MCP_RESOURCE` set: `scripts/deploy-dashboard.sh`
4. MCP server:

```bash
# one-time / whenever it rotates, from apps/mcp:
cd apps/mcp
openssl rand -base64 48 | wrangler secret put REQUEST_STATE_KEY -c wrangler.production.jsonc
cd ../..

scripts/deploy-mcp.sh   # == check-production-config.ts --mcp, then wrangler deploy -c wrangler.production.jsonc
```

`scripts/deploy-mcp.sh` (also `bun run deploy` in `apps/mcp`) runs the preflight with `--mcp`. Besides
the gateway and console checks, it refuses an MCP config whose `MCP_RESOURCE` is not https or differs
from the console's, whose `ISSUER` or `CONSOLE_ORIGIN` is not the console's `BETTER_AUTH_URL`, whose
`CONSOLE` or `GATEWAY` binding points elsewhere, with no route on the `MCP_RESOURCE` host, or whose
rate limit shares a namespace with the gateway's. The gateway and console deploys check the MCP file
too when it exists.

**After the deploy**, the metadata names your resource and your console:

```bash
curl -s https://mcp.example.com/.well-known/oauth-protected-resource/mcp
# {"resource":"https://mcp.example.com/mcp","authorization_servers":["https://app.example.com"],...}
```

Then connect a client (`claude mcp add --transport http eccos https://mcp.example.com/mcp`), sign in,
and call `workspace_get`.

**Listing in the MCP Registry.** `apps/mcp/server.json` is the public listing of Eccos Cloud's server, and
the title, version, website and icon the server introduces itself with. The registry accepts a `chat.eccos/*` name
from whoever holds the key behind the `v=MCPv1` TXT record on `eccos.chat`. A published version cannot be
changed: raise `version`, deploy, then from `apps/mcp` run `mcp-publisher login dns --domain eccos.chat`
(the key as hex in `MCP_PRIVATE_KEY`), `mcp-publisher validate` and `mcp-publisher publish`. A self-hosted server is not listed.

**Rollback.** The Worker is stateless: `wrangler rollback -c wrangler.production.jsonc` from `apps/mcp` restores the previous
version. To turn agents off, delete the `eccos-mcp` Worker or its route. Grants stay in the console's
D1 until revoked under **Settings > Connected agents**; nothing can use them while the server is gone.

## Meta Graph API version

**Eccos targets Graph API `v25.0`.** One version, everywhere: the `META_GRAPH_VERSION` var, the
code defaults behind it, and — this is the part that is not in the repository — the API version
each webhook field is subscribed at on the WhatsApp Business Account object in the Meta app panel.

Meta's own webhooks panel warns to **use the same API version for every field subscribed on an
object, or updates may not be delivered on time**. A field subscribed at one version while the
gateway calls another is not a cosmetic mismatch: it is a delivery-timing risk on the ingest path,
and it is invisible from the code, because the subscription version lives only in the panel.

Why `v25.0`: as of 2026-09-01 all twelve fields subscribed on the WABA object (`messages`,
`smb_message_echoes`, `history`, `smb_app_state_sync`, `account_alerts`, `account_review_update`,
`calls`, `security`, `phone_number_name_update`, `phone_number_quality_update`,
`message_template_status_update`, `message_template_quality_update`) are on `v25.0`; `v25.0` is
supported until 2028; and `v26.0`'s changelog carries no WhatsApp Business Platform change, so
there is nothing to gain from moving past it. (Panel fields showing `v26.0` are unsubscribed ones
sitting on the panel default — they carry no traffic.)

### How to bump it

Update these together, in this order, and treat it as one change:

1. `apps/gateway/wrangler.jsonc` **and** `apps/dashboard/wrangler.jsonc` →
   `vars.META_GRAPH_VERSION` (template defaults), plus **both** ignored
   `apps/{gateway,dashboard}/wrangler.production.jsonc` files used for production. The selected
   config's explicit var wins over preserved remote vars; code defaults apply only when absent.
2. `packages/core/src/config-schema.ts` → the `META_GRAPH_VERSION` zod `.default(...)`.
3. `packages/core/src/config-schema.ts` → the `metaGraphVersion()` fallback that feeds
   `graphBaseUrl()`.
4. `apps/gateway/src/tenant-config.ts` → the `getAppConfig()` per-tenant fallback.
5. `apps/gateway/src/routes/connect.ts` → the Embedded Signup OAuth dialog URL fallback.
6. **The Meta app panel** — WhatsApp > Configuration > Webhooks: set the new version on *every*
   subscribed field, not just `messages`. This is the step no test can catch.

Before deploying, verify the effective gateway and dashboard configs select the same new
`META_GRAPH_VERSION`, then deploy both Workers using those configs. Updating templates alone
does not update independent production files.

`.env.example`, `apps/gateway/wrangler.vitest.jsonc` and the version pinned in the unit tests
follow along. Before bumping, read the Graph changelog for breaking changes between the current
version and the target, especially around the Embedded Signup dialog, `subscribed_apps`, and the
version-pathed `POST /<API_VERSION>/<PHONE_NUMBER_ID>/smb_app_data` sync — that sync can only be
performed once per number, so a version mistake there costs an offboard/re-onboard, not a retry.

## Embedded Signup version

**Eccos targets Embedded Signup v4.** Embedded Signup is versioned separately from the Graph API,
and the version is a property of the **Facebook Login for Business configuration** whose id is
`META_ES_CONFIG_ID` — not of anything in this repository. v2 is deprecated on **15 October 2026**
and v3 retires the same month, so v4 is the only surviving version.

There used to be an `extras` object on the OAuth dialog URL carrying
`featureType: "whatsapp_business_app_onboarding"`, `sessionInfoVersion` and an empty `setup`. It is
gone, for two reasons:

- **It never worked.** `extras` is documented only as an `FB.login()` option; it is not a parameter
  of `dialog/oauth`. Verified against production on 2026-09-01 — the flow ran the ordinary Cloud API
  path and the WABA-selection screen was *not* replaced by the "connect your existing WhatsApp
  Business account" screen, which is Meta's own test for the coexistence feature being enabled.
- **v4 does not want it.** Meta's v4 `extras` object is "purposely empty": products and version come
  from the login configuration. `sessionInfoVersion` was a v2-only field; v3 and v4 return session
  info for every flow.

So the dialog URL now carries only what Meta documents for the manual login flow — `client_id`,
`redirect_uri`, `state`, `response_type`, `override_default_response_type` — plus `config_id`.

### Creating the v4 configuration (panel, by hand)

The login **variation cannot be changed after creation**, so a v4 configuration has to be a *new*
one rather than an edit of the existing v2 configuration. In **App Dashboard → Facebook Login for
Business → Configurations**:

1. **Create configuration** (not "Create from template", which yields the v2 template).
2. Login variation: **Embedded Signup**. This is the irreversible choice.
3. Products: select **Cloud API**. Selecting products is what puts the configuration on v4.
   Selecting more than one is optional — do not select Marketing Messages, CTWA, CTM, CTD or
   Conversions API unless they are actually wanted, because every extra product adds assets and
   permissions the customer is asked to grant, and unwanted asset screens are where customers
   abandon the flow.
4. Assets: **WhatsApp Business accounts**. Permissions: `whatsapp_business_management` and
   `whatsapp_business_messaging` — both need **Advanced Access**, which is App Review
   (`whatsapp_business_messaging`, `whatsapp_business_management`). Standard access still works for
   people with a role on the app, which is enough for a pilot on our own numbers.
5. Copy the configuration id and set it as `META_ES_CONFIG_ID` (`wrangler secret put`, gateway).
   Nothing else in the deploy changes.

Keep the old configuration until the new one is proven: rolling back is `wrangler secret put
META_ES_CONFIG_ID` with the previous id.

### What a wrong or missing configuration id does

| Situation | How it surfaces |
|---|---|
| `META_ES_CONFIG_ID` unset or empty | **Loud.** `/connect` and `POST /connect/start` answer `503` with `META_ES_CONFIG_ID is required for /connect`; the console shows the connect failure |
| Id is not a real configuration | **Loud.** Meta's dialog refuses and redirects back with `error=…`; the callback maps it to `connectError=denied` |
| Id is a *valid but wrong* configuration — a stale v2 one, or a v4 one without the products we need | **Silent, by construction.** The dialog opens and the customer completes a flow. Nothing in the URL or the callback says which version ran |

That last row is the failure that cost a day on 2026-09-01, and no code here can close it: Meta
exposes no way to read a login configuration's version or products back. What *does* close it is
downstream — the coexistence verification reads
`GET /<PHONE_NUMBER_ID>?fields=is_on_biz_app,platform_type` per number before spending anything
irreversible, and a number that came out of the wrong flow is recorded `not_coexistence` and shown
in the console. **After changing `META_ES_CONFIG_ID`, connect one number and check that**, rather
than trusting that the dialog opened.

### The two Embedded Signup paths

The **Connect WhatsApp** button takes one of two paths, and both must keep working:

| Path | When | What it needs |
|---|---|---|
| **JavaScript SDK** (preferred) | `META_APP_ID` *and* `META_ES_CONFIG_ID` are set on the **dashboard** and `connect.facebook.net` loads | the console's origin (`BETTER_AUTH_URL`; `app.eccos.chat` on Eccos Cloud) registered in the panel's *Allowed domains for the JavaScript SDK* **and** *Valid OAuth Redirect URIs* |
| **Server-side redirect** (fallback, and the only path without the console) | the SDK is unconfigured or fails to load | `GATEWAY_PUBLIC_URL` and its `/connect` registered as a Valid OAuth Redirect URI |

A connect session's link takes the SDK path too, on the console's public `/connect` page, as long
as the gateway has `CONSOLE_PUBLIC_URL`. The redirect cannot ask Meta for the WhatsApp Business app
flow, so without it Meta refuses every number on the app (error `#3441072`).

The SDK path exists because Meta's coexistence requirements end with *"You must use Embedded Signup
with session logging"* — a `message` listener on the page that spawned the flow, which a server-side
redirect has no way to provide. It captures the screen a customer abandoned on and the error code
and session id they report, which nothing else does; those land in the dashboard audit log as
`connect_session_event`. A window that closes with no code adds a `POPUP_CLOSED` line: how soon it
closed, whether the page had focus, the SDK's status, whether the page could watch the window and how
many Meta messages arrived. These lines and `connect_start` also carry the browser, system and form factor, derived from
the request's headers; the raw User-Agent is never kept. The authorization code from `FB.login()` lives **30 seconds** and is posted
straight to a session-authenticated server function, which forwards it over the private `GATEWAY`
binding — no account API key ever exists in the browser.

`POST /connect/start` and `GET /connect` on the gateway are untouched by any of this. A self-hoster
with no console still connects a number with an API key and a browser, exactly as before.

> **Panel, for the SDK path.** Add the console's origin (`app.eccos.chat` on Eccos Cloud) to **Facebook Login for Business → Settings →
> Allowed domains for the JavaScript SDK** *and* to **Valid OAuth Redirect URIs** — Meta returns the
> asset ids to the spawning window only when the spawning page's domain is in both. Confirm the
> Client OAuth toggles are all **Yes**, including **Login with the JavaScript SDK**.

> **Third-party script.** `https://connect.facebook.net/en_US/sdk.js` is the first and only
> third-party script in the console. It is loaded when the connect screen mounts (so the click can open Meta's window at once), on the Numbers page alone — but
> the console's Content-Security-Policy has no `script-src` to constrain it. See
> [docs/threat-model.md](./threat-model.md).

### Completion states v4 allows that v2 did not

v2 always handed back a **verified** phone number. v4 lets a customer finish with a verified number,
an **unverified** number, or **no number at all**, so the gateway no longer assumes one:

| Completion | What Eccos does |
|---|---|
| Verified number | Unchanged: subscribe, configure the data plane, verify coexistence, go `active` |
| **No number** | The WABA is registered and `subscribed_apps` still runs (it needs no number), the data plane is left unconfigured, and the WABA stays `pending` with `connected, but this WhatsApp Business account has no business phone number yet…`. Every retry re-reads `GET /<WABA_ID>/phone_numbers` and adopts a number as soon as one appears — no reconnect needed. **Exempt from the six-attempt cap**: it keeps polling hourly while `pending`, because the customer may add the number the next day and a zero-phone WABA has no row and so no Re-check button. The console shows "Waiting on a phone number" |
| **Unverified number** | It registers and provisions like any other number, because Meta returns it on the WABA. Sends will fail at Meta until the number is registered with the Cloud API — Eccos does not yet call `POST /<PHONE_NUMBER_ID>/register` (tracked separately), so the failure surfaces as an error on the outbound message rather than at connect time |

## Meta access token encryption

Meta business access tokens are the highest-value secret the platform holds: they can send
messages and read templates as a customer's WABA. Cloudflare encrypts Durable Object storage at
rest, but the key belongs to the storage system — so the control plane adds an **application
layer** on top, keyed by a Worker secret the storage system never sees.

- `wabas.meta_access_token` only ever holds an envelope: `ecs1.<base64url iv>.<base64url
  ciphertext>` — AES-256-GCM with a fresh random 96-bit IV per record.
- The AES key is derived with HKDF-SHA-256 from `ECCOS_TOKEN_ENCRYPTION_KEY`; the secret itself is
  never used as a key directly, so any high-entropy value of 32+ characters works.
- The GCM additional data binds each envelope to `<accountId>:<wabaId>`. Moving one account's
  sealed token onto another account's WABA row makes it undecryptable — the account-scoping
  invariant is enforced by the crypto, not only by the queries.
- Sealing happens in exactly one place (`prepareWabas`) and opening in exactly one place
  (`decryptStoredToken`) in `apps/gateway/src/control-plane.ts`; the crypto itself lives in
  `apps/gateway/src/token-crypto.ts`. Tokens are never logged (`LogMeta` allows only ids, counts,
  booleans, and enum-like strings) and never returned to an API caller.

**Fail closed.** A missing, blank, or too-short `ECCOS_TOKEN_ENCRYPTION_KEY` makes every token
read and write throw `Invalid Eccos configuration: ECCOS_TOKEN_ENCRYPTION_KEY is required`. A
record that cannot be opened — wrong key, tampered bytes, or a mismatched account/WABA binding —
throws too. There is no plaintext fallback and no "try plaintext" read path.

**Rotation.** The secret is *not* rotatable in place: re-keying would require re-sealing every
row. Rotating `ECCOS_TOKEN_ENCRYPTION_KEY` today means every registered number must be reconnected
through Embedded Signup, and the PINs of the numbers Eccos registered (`phone_pins`) are lost. Treat the value as long-lived and back it up wherever your other Worker
secrets are kept — losing it is equivalent to losing every stored token.

### Rows written before token encryption (one-time cut-over)

Rows written by an earlier deploy hold a plaintext token, which by design cannot be read back.
Eccos Cloud is multi-tenant by default and legacy/shadow/dual-path compatibility is forbidden, so
those rows are **not** migrated in place. Instead, every control-plane Durable Object init
quarantines them (idempotently): the WABA is set to `status = 'failed'` with
`provisioning_error = "meta access token is not encrypted; reconnect the number"`, and:

- the dashboard shows the WABA as failed with that message;
- sends, templates, exports and erasures for it return "WABA is not configured" (404);
- the cron reconciler never picks it up, and **Retry** cannot re-queue it.

**Operator action:** reconnect the number through Embedded Signup (dashboard → *Connect
WhatsApp*, or `POST /connect/start`). That upserts the row with a sealed envelope and clears the
quarantine. There is exactly one such number in the current production deployment.

## Post-deploy smoke test

`scripts/smoke.sh` exercises the deployed Worker end-to-end: `/health`, `/ready`, the webhook
`GET` challenge (valid + invalid token), a signed `POST /webhooks/meta` (valid signature, invalid
signature, invalid JSON), and — if `ECCOS_ACCOUNT_API_KEY` is set — an unauthorized
`/v1/wabas/<SMOKE_WABA_ID>/messages` call (the account key is not sent, so the request must be
`401`). The smoke WABA id defaults to a non-sensitive placeholder and does not need to be
registered. It uses `set -euo pipefail` and `curl -f`, so it exits non-zero on the first failed
check — safe to gate a deploy pipeline on its exit code.

```bash
# needs META_APP_SECRET + META_WEBHOOK_VERIFY_TOKEN (from .env, or exported)
# SMOKE_WABA_ID is optional and only labels the signed test webhook; it is ignored unless
# that WABA is registered in the account control plane.
./scripts/smoke.sh https://api.eccos.chat

# equivalently
BASE_URL=https://api.eccos.chat ./scripts/smoke.sh

# the workers.dev origin, while it is still enabled
./scripts/smoke.sh https://eccos.<sub>.workers.dev
```

`BASE_URL` is the only thing that binds the script to a host, so the same script proves any
origin. Run it locally against `wrangler dev` (default `http://localhost:8787`, no arg needed)
before deploying, and again against the real public origin right after `bun run deploy`. While
both origins are live, run it against **each** — that is what proves the custom domain reaches the
same Worker before Meta is pointed at it.

## Cutover — moving the Meta-facing origin to a custom domain

The gateway Worker is the only Eccos surface Meta talks to, and it talks to it three ways: the
webhook callback (`POST/GET /webhooks/meta`), the Embedded Signup OAuth callback (`GET /connect`,
a top-level browser navigation), and the account-scoped `/v1` API customers integrate against. A
deploy that has never had a custom domain serves all three on `workers.dev`, which contradicts the
`eccos.chat` application domain the Meta app declares — an App Review reviewer sees a declared
domain and a set of working endpoints that disagree. This runbook moves them to
**`api.eccos.chat`** without an outage.

The order below is the point of the runbook: **the new origin is proven before Meta is pointed at
it, and `GATEWAY_PUBLIC_URL` moves only after the matching redirect URI is registered.** Every
step is additive — the `workers.dev` origin keeps working until the very last one — so any step
can be abandoned without breaking a live webhook.

### What is pinned to the origin

| Surface | Where it is configured | Breaks if the origin changes under it |
|---|---|---|
| Webhook callback | Meta panel → WhatsApp → Configuration → Callback URL | Yes — Meta stops delivering, and repeated failures can disable the subscription |
| Embedded Signup callback (browser) | Meta panel → Valid OAuth Redirect URIs | Yes — Meta rejects the `redirect_uri` and the OAuth dialog errors out |
| Embedded Signup from the dashboard button | `GATEWAY_PUBLIC_URL` (gateway `vars`) | Yes — it sends `<origin>/connect` as `redirect_uri`; it must already be registered |
| Embedded Signup from `POST /connect/start` | Nothing — derived from the request origin | No — it follows whichever host the browser used, so both origins work while both are live |
| Per-WABA webhook override | `callback_url` stored per WABA in the control plane, sent as `override_callback_uri` on `subscribed_apps` | **Yes, and silently.** Meta's per-WABA override wins over the app-level Callback URL, so switching the panel setting does not move delivery for a WABA registered under the old origin |
| `/v1` API | The customer's own integration | Yes, eventually — hence the overlap window before `workers.dev` is disabled |

> The `/connect` flow is a **server-side OAuth dialog redirect** to
> `https://www.facebook.com/<version>/dialog/oauth`; nothing in the repo loads the Facebook
> JavaScript SDK. The panel's *JavaScript SDK allowed domains* list is therefore not exercised by
> the code today — but leave it consistent with the other origins, because a reviewer reads it as
> part of the same declaration.

### Steps

**1 — Confirm the hostname is free (Cloudflare, by hand).** In the `eccos.chat` zone, check that
no DNS record already exists for `api`. A pre-existing record makes the custom-domain attach fail;
Cloudflare creates and manages the record itself for a `custom_domain` route.

**2 — Deploy the custom domain (additive).** Declare the route in
`apps/gateway/wrangler.production.jsonc` alongside `"workers_dev": true`, so one deploy adds the new origin
and changes nothing about the old one:

```bash
bun run deploy     # == check-production-config.ts, then cd apps/gateway && wrangler deploy -c wrangler.production.jsonc
```

Wait for the certificate to be issued (usually a minute or two; the Workers dashboard shows the
custom domain as *Active*). Nothing is pointed at the new host yet.

**3 — Prove the new origin, before Meta hears about it.** The gateway must answer on
`api.eccos.chat` exactly as it does on `workers.dev` — same Worker, same secrets, same Durable
Object routing — *and in particular the webhook challenge and the signature check must pass*,
because those are the two things Meta itself will exercise:

```bash
# needs META_APP_SECRET + META_WEBHOOK_VERIFY_TOKEN in .env or exported
./scripts/smoke.sh https://api.eccos.chat
```

That run covers `/health`, `/ready`, the `GET` challenge with a valid **and** an invalid verify
token (`403`), and a signed `POST /webhooks/meta` with a valid signature (`200`), an invalid
signature (`401`) and invalid JSON (`400`). Re-run it against the `workers.dev` origin too and
confirm both pass. **Do not continue until this is green** — every later step assumes the new host
is a working webhook receiver.

**4 — Register the new origin in the Meta panel, without removing the old one (by hand).** App
`1424473183036863`, all additive:

| Panel location | Add | Keep for now |
|---|---|---|
| App settings → Basic → App domains | `api.eccos.chat`, if the panel does not already accept it under the declared `eccos.chat` | `eccos.chat`, `www.eccos.chat` |
| Facebook Login → Settings → Valid OAuth Redirect URIs | `https://api.eccos.chat/connect` | `https://eccos.santi-gamo.workers.dev/` and `https://eccos.santi-gamo.workers.dev/connect` |
| Facebook Login → Settings → Allowed domains for the JavaScript SDK | `api.eccos.chat` | the existing `workers.dev` entry |

Meta matches `redirect_uri` exactly, so `https://api.eccos.chat/connect` must be present verbatim —
no trailing slash, no path variations. With both sets registered, Embedded Signup works from
either origin, which is what makes the next two steps reversible.

**5 — Flip `GATEWAY_PUBLIC_URL` (one line, one deploy).** Only now, with
`https://api.eccos.chat/connect` a registered redirect URI:

```jsonc
// apps/gateway/wrangler.production.jsonc → vars
"GATEWAY_PUBLIC_URL": "https://api.eccos.chat",
```

```bash
bun run deploy
```

Then click **Connect WhatsApp** in the dashboard once and confirm the OAuth dialog opens against
`api.eccos.chat` and returns to `/connect` without a `redirect_uri` error. The dashboard needs no
change of its own — it never hardcodes a gateway origin; it receives the full URL over the
`GatewayRPC` service binding.

**5b — Re-register every existing WABA under the new origin.** `subscribeApp` sends the control
plane's stored per-WABA `callback_url` as `override_callback_uri`, and that override takes
precedence over the app-level Callback URL. Nothing rewrites that column except registration
through `/connect` — `resubscribeWaba` re-asserts whatever is already stored. A WABA registered
while the origin was `workers.dev` therefore keeps receiving its webhooks there no matter what the
panel says, and step 6 alone will not move it.

Reconnect every registered number through Embedded Signup (dashboard → **Connect WhatsApp**), and
do it **after** step 5, never before: the reconnect writes `https://api.eccos.chat/webhooks/meta`
as the stored `callback_url` and re-subscribes Meta with the new override. Reconnecting before the
flip would just re-write the old origin and need a second pass.

> If this deploy also introduced token encryption, the pre-encryption rows are quarantined as
> `failed` with *"meta access token is not encrypted; reconnect the number"*. The same reconnect
> clears both — the quarantine and the stale override — in one action.

**6 — Switch the WABA webhook callback URL (by hand).** Meta panel → WhatsApp → Configuration →
Callback URL:

- from `https://eccos.santi-gamo.workers.dev/webhooks/meta`
- to `https://api.eccos.chat/webhooks/meta`

Keep the same verify token, click **Verify and save** (Meta re-runs the `GET` challenge against the
new host — step 3 already proved it answers), and confirm the `messages` field is still subscribed.

**7 — Verify a real inbound message.** Send a WhatsApp message to a connected number and confirm it
lands: the delivery shows up in the operator console and, if a subscriber is configured, at the
subscriber endpoint. This is the only check that proves Meta's own delivery path — not just a
locally signed request — reaches a live origin.

> **It only proves the *new* origin if step 5b was done.** A WABA still carrying a `workers.dev`
> override delivers to the old host, which is the same Worker, so the message lands in the console
> exactly as it would have — the check passes while proving nothing. Confirm first that no
> registered WABA still stores a `workers.dev` callback (`callbackUrl` on the account's WABA
> records).

**8 — Overlap, then retire `workers.dev` (separate change, later).** Leave both origins live long
enough for any customer integration still calling the `workers.dev` `/v1` host to move.

> **Hard gate before this step: no registered WABA may still store a `workers.dev` callback.**
> Disabling the old origin while an override still points at it stops webhook delivery for that
> WABA, and Meta retries a dead endpoint until it disables the subscription — the exact failure the
> "always answer 200 quickly" rule exists to prevent. Check every account's WABA records, not just
> the one you reconnected. When it is
confirmed unused, drop `"workers_dev": true` from `apps/gateway/wrangler.production.jsonc`, deploy, and remove
the `workers.dev` entries from the Valid OAuth Redirect URIs and the JavaScript SDK domains.
Retiring the old origin is never part of the same deploy that adds the new one.

### Rollback

Each step above is undone by reversing only itself; none of them touches Durable Object state, so
no message history, delivery queue or WABA config is at risk.

| Symptom | Undo |
|---|---|
| New origin fails the smoke test (step 3) | Nothing to undo — Meta is still on `workers.dev`. Fix the domain and re-run |
| Embedded Signup errors after step 5 | Set `GATEWAY_PUBLIC_URL` back to the `workers.dev` origin and `bun run deploy`. The `workers.dev` redirect URI is still registered, so it works immediately |
| Webhooks stop arriving after step 6 | In the Meta panel, set the Callback URL back to `https://eccos.santi-gamo.workers.dev/webhooks/meta` and **Verify and save**. The old origin is still live because step 8 has not run |
| Bad Worker code, unrelated to the domain | `wrangler rollback` (below) — the custom domain and the Meta panel entries are unaffected |

If the whole cutover is abandoned, remove the `routes` entry from `apps/gateway/wrangler.production.jsonc`,
deploy, and delete the `api.eccos.chat` entries from the Meta panel. Leaving the custom domain
attached while Meta points elsewhere is harmless.

## Rollback

Cloudflare Workers keeps prior deployments; rolling back doesn't touch the Durable Object's
stored state (SQLite storage + config), only which Worker code is live.

```bash
cd apps/gateway   # or apps/dashboard, for the console

wrangler deployments list        # find the last-known-good deployment id
wrangler rollback [deployment-id]  # omit the id to roll back to the previous deployment
```

After rolling back, re-run `./scripts/smoke.sh <url>` against the Worker to confirm it's
healthy again. Rollback only affects code — if the incident was caused by a bad secret (e.g. a
rotated `META_APP_SECRET`), fix the secret with `wrangler secret put` instead/in addition.
