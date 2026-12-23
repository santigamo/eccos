# @eccos/dashboard — operator console

A small **operator console** for an Eccos gateway: a [TanStack Start](https://tanstack.com/start)
(React) app that runs as its own Cloudflare Worker. It renders gateway status, two logs —
**Messages** (what Eccos sent, with everything Meta reported back about it) and **Events**
(every normalised callback, with what Eccos did with each) — plus the unlisted forwarding
queue and templates, and exposes a few operator actions (retry a forwarding batch, rotate the
subscriber-forwarding target, re-run the Meta webhook subscription).

The console's visual language — what it inherits from the eccos.chat landing, the
interaction-contrast rules, and the data rules (evidence links, facts strip, empty
states) — is documented in [docs/DASHBOARD-DESIGN.md](../../docs/DASHBOARD-DESIGN.md).
Read it before styling anything here.

## How it reaches the gateway (RPC-only)

The console has **no public HTTP surface into the gateway**. It talks to the gateway Worker
(wrangler name `eccos`) over a **service binding** to its RPC entrypoint `GatewayRPC`:

```
 browser ──▶ dashboard Worker ──(RPC service binding: env.GATEWAY.getStatus(wabaId, accountId))──▶ gateway Worker
```

Server functions in `src/server/gateway.ts` resolve the tenant server-side (Better Auth session →
organization membership → organization→account link → owned WABA) and pass that account context on
every call. The masthead breadcrumb's WABA crumb keeps its selection in the `wabaId` query parameter,
and it is checked against the account registry on every server function. The gateway's operator API is never exposed over the
network; the binding is declared in [`wrangler.jsonc`](./wrangler.jsonc)
(`services[].entrypoint = "GatewayRPC"`) and its type is tightened in [`src/env.d.ts`](./src/env.d.ts).
If the gateway isn't reachable, each page renders a graceful "unreachable" state instead of crashing.

## Local development

The console and the gateway are two separate Workers, so run **both** locally — the console's
`GATEWAY` service binding resolves to the gateway `wrangler dev` instance:

```bash
# terminal 1 — the gateway Worker (provides the GATEWAY binding target)
cd apps/gateway && bunx wrangler dev --var DO_JURISDICTION: --var GATEWAY_PUBLIC_URL:http://localhost:8787

# terminal 2 — the dashboard (TanStack Start via Vite, in workerd)
cd apps/dashboard && bunx vite dev
```

### Customer auth (Better Auth + D1)

The identity plane (sign-up/sign-in, sessions, organizations) is [Better Auth](https://better-auth.com)
on a dedicated auth D1 database (binding `DB`) — see
[`docs/auth-tenancy-contract.md`](../../docs/auth-tenancy-contract.md) for the tenancy contract.
Local setup:

```bash
cd apps/dashboard
bun run db:migrate:local          # apply auth schema to the local D1
cp .dev.vars.example .dev.vars    # dev-only BETTER_AUTH_SECRET / BETTER_AUTH_URL
```

The auth handler is mounted at `/api/auth/*` in `src/server.ts`; the auth instance is built
per request in `src/auth/` (no module-global state). The schema lives in
`migrations/0001_better_auth_schema.sql`, generated with `bun run db:generate`
(Better Auth CLI, config in `scripts/auth-schema.config.ts`) and applied explicitly by deploy —
never at Worker startup.

`0012_contract_acceptance.sql` is the console's own: which contract version each workspace accepted. It
stays empty while `CONTRACT_VERSION` is `""`, the default. To see the line on workspace creation and the dialog
locally, set `CONTRACT_VERSION`, `CONTRACT_URL_EN`, `CONTRACT_URL_ES` and `CONTRACT_APPLIES_FROM` in
`.dev.vars` ([`docs/deployment.md`](../../docs/deployment.md#contract)).

The empty `DO_JURISDICTION` override is needed because local workerd does not implement
Cloudflare Durable Object jurisdiction restrictions. `.dev.vars` is local-only and ignored by Git.

The dashboard is **account-scoped**: the account comes from the signed-in user's organization
(organization → account link in the control plane). **Connect WhatsApp** starts Embedded Signup
through the gateway (admin permission required), and the console shows data once a WABA is
registered (see `docs/multi-tenancy.md`).

Then open the URL Vite prints. Without the gateway running, the pages still load and show the
"unreachable" state. Other scripts: `bunx vite build` (production build), `bun run typecheck`
(`tsc --noEmit`), `bun run test` (auth, host-allowlist, and data-layer tests in `tests/`).

Set `GATEWAY_PUBLIC_URL` in the gateway Worker to its public HTTPS origin before using the
dashboard's **Connect WhatsApp** action. The rest of the console uses only the private RPC binding;
the URL is needed so Meta can return the browser to the gateway's OAuth callback, which then hands
the operator back to `/numbers` in the console. The callback also finishes provisioning (Meta
`subscribed_apps` + the data-plane config) before it redirects, so the number is normally `active`
by the time the page loads; one that Meta has not confirmed yet stays `pending`, says so on
`/numbers`, and can be re-checked from its row while the gateway's cron keeps retrying.

## Languages

The console speaks English, Spanish, Italian and Portuguese, with English the source. There is no
i18n library: messages are typed TypeScript modules, so a missing key or a wrong argument is a type
error, and a language switch re-renders in place (the connect wizard keeps its state, Meta's window
included).

- `src/i18n/locales.ts` — the locales, the `eccos-locale` cookie, and `resolveLocale` (cookie, then
  `Accept-Language`, then English). The root loader resolves it on the server so the first paint is
  already in the right language; `src/i18n/context.tsx` holds it (`LocaleProvider`, `useLocale`,
  `useMessages`). The user menu's Language row and the connect flow's switcher both call `setLocale`.
- `src/i18n/format.ts` — `plural`, `formatNumber`, `formatRelative` and the date helpers, all `Intl`
  in a given locale and time zone. A screen shows an instant with `<Time>` (`src/ui.tsx`) or
  `useTimes()`, in the viewer's zone (`TimeZoneProvider`, the `eccos-tz` cookie), the exact UTC
  instant on hover (docs/DASHBOARD-DESIGN.md, data rule 11).
- `src/messages/<area>/` — one folder per area: `en.ts` (exports `en` and its type), `es.ts`,
  `it.ts`, `pt.ts` typed as English's, and `index.ts` exporting the `Catalog`.
- `src/messages/errors/` — the words for codes the gateway and server functions return. A server
  function returns a code (`ConnectReadinessCode`, a `Failure` reason, a `*FailureCode`), never a
  sentence. State that holds something to say holds a `Said` (`(m) => m.connect.notPrepared`), so a
  language switch rewords it too.

**Adding a string.** Add the key to the area's `en.ts`, then to `es.ts`, `it.ts` and `pt.ts` (the
types refuse a missing one), and read it with `const m = useMessages(area)`. A value with a number in
it is a function that picks its form with `plural(locale, n, { one, other })`. Write product copy in
each language, not a literal translation; a label inside Meta or the WhatsApp Business app is the
one Meta shows in that language. Spanish is Spain's with tú, Italian uses tu, Portuguese is Brazil's.

**Translating a new screen.** Create `src/messages/<area>/`, put the screen's literals there (English
unchanged), and give lib functions that build copy the area's messages as their last parameter,
English by default. The whole of `src/components`, `src/routes` and `src/ui.tsx` is in `MIGRATED`
(`tests/i18n-allowlist.ts`): `tests/i18n-hardcoded-text.test.ts` fails on any JSX text or
`title`/`placeholder`/`aria-label`/`label` literal in a new component, and `tests/i18n-catalogs.test.ts`
checks every catalog for the same keys in all four locales. A literal that is the same in every
language (a brand, a sample code) goes in `ALLOWED` with its reason. Dates go through
`src/i18n/format.ts` (`longDate`, `weekdayTime`, `formatDate`), never a bare `toLocaleString`.

**Terms.** One word per concept per language, across every catalog (the glossary is in PR #164):
Spanish "espacio de trabajo", "difusión", "plantilla", "reenvío", "verificación en dos pasos";
Italian "spazio di lavoro", "broadcast", "modello", "inoltro", "verifica in due passaggi"; Portuguese
"espaço de trabalho", "transmissão", "modelo", "reenvio", "verificação em duas etapas". Grep the
other catalogs before coining a second term.

**Emails.** The console's emails (verification, password reset, invitation, the two for
two-factor authentication, and Santi's funnel notes) are written in the recipient's language, from
`src/messages/mail/` (the same four-file catalog as every area, so the parity test covers it; the
hard-coded-text test scans JSX only, so it cannot see these files). Which language: the request's
(cookie, else `Accept-Language`), else the one stored on the user (`user.locale`, set at sign-up,
at sign-in when empty, and by the user menu's and the connect flow's switchers through
`rememberUserLocale`), else English. The funnel emails have no request, so they read `user.locale`.
An invitation is written in the inviter's language, since the invitee is not a user yet. The
verification and reset mails quote the same link duration the screens do, from
`src/lib/auth-link-expiry.ts`. Each language of each email is its own provider template
(`verify-email`, `verify-email-es`, ...): see `docs/auth-email-delivery.md`, "Languages".

## Deploying

Deploy one customer dashboard Worker. The WABA each RPC call targets is resolved from the
organization's account registry — operators can switch between the account's owned WABAs with the
header picker (or a `?wabaId=<owned-WABA>` URL).

Set the production secrets (`BETTER_AUTH_SECRET`, `RECCADO_API_KEY`, `RECCADO_ENDPOINT` — see
[docs/auth-email-delivery.md](../../docs/auth-email-delivery.md)), apply the remote D1 schema,
then deploy:

```bash
# from the repo root
./scripts/deploy-dashboard.sh
```

`bun run deploy` from `apps/dashboard` invokes the same validated helper.

## Customer auth & host policy (Better Auth)

Customer authentication is **Better Auth only** on the dedicated auth D1
(`DB` binding) — Cloudflare Access is not part of the customer surface. The
contract lives in [`docs/auth-tenancy-contract.md`](../../docs/auth-tenancy-contract.md).

- **Canonical host:** only the `BETTER_AUTH_URL` origin is the customer origin
  (`https://app.eccos.chat` on Eccos Cloud; unset means localhost only). The
  server entry (`src/server.ts`) enforces this allowlist **before routing**, so
  raw `*.workers.dev` and preview origins fail closed with `403` and are not
  alternate customer paths. `workers_dev` is disabled in `wrangler.jsonc`.
- **Session enforcement:** every page load, loader, and server function resolves
  the Better Auth session server-side; data operations additionally require an
  organization permission (`view`/`operate`/`configure`/`administer`/`erase`).
- **Account resolution:** the organization→account link lives in the gateway
  control plane (`organization_accounts`); the browser-supplied ids are never
  authorization evidence.

Production secrets (Worker secrets, set with `wrangler secret put`):

- `BETTER_AUTH_SECRET` — auth secret (>= 32 chars)
- `RECCADO_API_KEY` — transactional email (see `docs/auth-email-delivery.md`)
- `RECCADO_ENDPOINT` — the full message endpoint,
  `https://<host>/v1/mailboxes/<mailboxId>/transactional/messages`. One value rather than a
  host plus a mailbox id, because the key already binds to exactly one mailbox and a second,
  disagreeing id surfaces as `403 invalid_api_key` — blaming the key rather than the pairing.
  A secret rather than a var because it carries the provider host and the repo is
  public. The adapter validates it and fails closed on boot once the key is set
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — optional "Continue with Google"; both or no
  button. Setup in `docs/deployment.md` ("Google sign-in")

Apply the auth schema before serving traffic: `bun run db:migrate:local` for
local development; `wrangler d1 migrations apply eccos-auth --remote -c wrangler.production.jsonc`
for production. `wrangler.jsonc` is a self-host template; deploys build against the gitignored
`wrangler.production.jsonc` ([docs/deployment.md](../../docs/deployment.md#production-config)).
Existing installations keep their Worker names, D1 id and gateway binding. Preserve your
populated config when adopting the helper; `keep_vars: true` preserves omitted Meta/analytics
vars on direct template deploys. See the [upgrade note](../../docs/deployment.md#upgrade-note--existing-self-hosters).
