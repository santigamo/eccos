# Auth email delivery — operational runbook (eccos-3ne)

How the customer dashboard delivers Better Auth emails (verification, password
reset, invitations), and what operating it requires.

The interface is `MailSender` (`apps/dashboard/src/auth/mail.ts`); the provider
adapter is `ReccadoMailSender` (`apps/dashboard/src/auth/mail-reccado.ts`),
selected automatically in `src/auth/config.ts` when `RECCADO_API_KEY` is
configured. Without the key, development uses `ConsoleMailSender` (logs the
recipient domain, the template, and the hashed idempotency key only — never
message URLs, which carry action-capable tokens).

This replaced Resend outright in eccos-3ne. There is no dual-provider or
fallback path: while there are no customers, a second live send path is only a
second thing to be wrong.

## Provider: reccado

A template-based transactional API over plain `fetch`, so the send path has no
Node-only dependencies in the Worker.

### The frozen contract

```
POST <base>/v1/mailboxes/{mailboxId}/transactional/messages
Authorization: Bearer <key>
Idempotency-Key: <caller-chosen, MANDATORY — 400 without it>
Content-Type: application/json        # 415 otherwise; 100 KB body cap
{"template":"verify-email","to":"user@example.com","variables":{"name":"…","url":"…"}}
```

| Status | Body | Meaning | What the adapter does |
|---|---|---|---|
| `200` | `{"status":"sent"}` | Delivered to the provider | `{status:"sent"}` |
| `200` | `{"status":"duplicate"}` | Replay of a stored key; not re-sent | `{status:"sent", deduplicated:true}` |
| `202` | `{"status":"accepted"}` | Queued | `{status:"sent"}` |
| `502` | `{"status":"permanent_failure"}` | Definitively did not arrive | `{status:"undeliverable", reason:"permanent_failure"}` |
| `504` | `{"status":"unknown"}` | **Terminal**, see below | `{status:"unresolved"}` |
| `403` | `{"status":"rejected","error":"recipient_suppressed"}` | Address blocked at the provider | `{status:"undeliverable", reason:"recipient_suppressed"}` |
| `403` | `{"status":"rejected","error":"not_allowed_by_policy"\|"denied_by_policy"}` | The key's recipient policy refuses this address | `{status:"undeliverable", reason:"recipient_rejected_by_policy"}` |
| `400` | `error: idempotency_key_required` | We omitted the header | **throws** |
| `401` | `error: missing_authorization` | No bearer token reached the provider | **throws** |
| `403` | any other `error` | `invalid_api_key`, `insufficient_scope`, `key_expired`, `key_revoked`, `template_not_allowed`, `template_not_found`, `test_key_not_allowed_in_production_send`, or an unknown reason | **throws** (misconfiguration) |
| `409` | `{"status":"idempotency_conflict"}` | Same key, different payload | **throws** (the key derivation is broken) |
| `415` | — | Body was not `application/json` | **throws** |
| `429` | `error: quota_exceeded` | Sending budget exhausted | **throws** — should alarm |

**Every refusal is `{"status":"rejected","requestId":"","keyId":"…","error":"<reason>"}`,
so the adapter branches on `error`, never on `status` alone.** An earlier version
matched `status === "recipient_suppressed"`, which never fires, and reported every
suppressed recipient as a misconfiguration. The thrown error's `providerStatus`
carries the `error` reason for the same reason.

The three outcomes (`sent`, `unresolved`, `undeliverable`) are delivery facts
and never throw. Everything that throws indicates a bug in this code or an
operational emergency.

### `unknown` (504) is TERMINAL — do not build a retry loop

Re-confirmed with the provider: a replay under the same key returns the
**stored** status without re-asking the provider, and delivery events cannot
resolve it either, because they correlate by a provider message id that is
`null` precisely when the outcome is unknown. There is nothing to retry and
nothing to poll.

The structured `warn` event emitted at send time is therefore the **entire**
record that a message was ever in doubt:

```json
{"level":"warn","area":"auth-mail","event":"send-unresolved",
 "template":"verify-email","toDomain":"example.com","idempotencyKey":"<sha256 hex>"}
```

It carries the recipient's **domain**, the template, and the **hashed** key —
never the URL, which carries an action-capable token. No call site throws on
`unresolved`: the check-your-inbox screen already offers a resend, and failing a
user's flow over a message that probably arrived is worse than the doubt.

### Idempotency keys

The `Idempotency-Key` header is **mandatory** and is always a SHA-256 hex digest
(`deriveIdempotencyKey` in `src/auth/mail.ts`):

| Template | Key |
|---|---|
| `verify-email` | `sha256("verify-email:" + to + ":" + <verification token>)` |
| `reset-password` | `sha256("reset-password:" + to + ":" + <reset token>)` |
| `invite-member` | `sha256("invite-member:" + to + ":" + invitation.id)` |
| `two-factor-code` | `sha256("two-factor-code:" + to + ":" + <hash of the code>)` |
| `two-factor-changed` | `sha256("two-factor-changed:" + to + ":" + <change> + ":" + <random id>)` |

The property that makes this correct: **the key derives from the unique element
of the payload, so key and payload move together.** A framework retry replays
the same token and dedupes into `duplicate` (no second mail); a user-initiated
resend mints a fresh token and therefore genuinely sends; and `409
idempotency_conflict` — same key, different payload — becomes impossible by
construction.

**Never put a raw token in the header.** The provider stores
`client_idempotency_key` deliberately and never purges it, so a raw verification
or reset token there would leave a live, action-capable credential in a third
party's storage permanently. The token is read out of the URL Better Auth hands
the callback (`extractTokenFromUrl`); the URL itself is never hashed.

> **"Resend invitation" MUST be cancel-plus-recreate.** Better
> Auth's reuse-the-same-invitation resend keeps the same invitation id and only
> extends `expiresAt`, so the payload is identical under an identical key and
> the provider dedupes it into `duplicate`: **the mail silently never sends**
> while the console reports success. Cancelling and creating a new invitation
> mints a new id, hence a new key, hence a real send. The console's Resend on
> /members does exactly that (`resendInvitation` in `src/members.ts`); the note
> is in `src/auth/auth.ts` at `sendInvitationEmail`.

### Templates

Seven templates: `verify-email`, `reset-password`, `invite-member`, the two for
two-factor authentication (`two-factor-code`, `two-factor-changed`), and the two
that tell an admin how their connection link went, `connect-link-connected`
(`workspace`, `note`, `url`) and `connect-link-failed` (`workspace`, `reason`, `url`).
`note` and `reason` are fixed sentences chosen by the console, never free text.
Each one's declared variable set is **one explicit constant** in
`src/auth/mail.ts`, so a provider-side rename is a one-line change. The
connection-link mails are best effort: a send that fails is logged and never
fails the connection, and they carry the workspace name and the console URL
only, never a phone number or message content.

| Template | Variables | Sent when |
|---|---|---|
| `two-factor-code` | `code`, `name` | Someone signed in asks to set up two-factor authentication. `code` is 8 characters, valid 10 minutes, single use |
| `two-factor-changed` | `change`, `name` | Two-factor authentication was turned on or off, or backup codes were regenerated. `change` is one sentence saying which |

> **Register `two-factor-code` and `two-factor-changed` with the provider
> before deploying the code that sends them.** Until `two-factor-code` exists
> there, the send is refused (`template_not_found`) and nobody can enroll in
> two-factor authentication.

**Variable validation is exact in both directions**: a missing declared
placeholder *or* an extra undeclared variable is a hard reject. The adapter
checks the set locally before sending, so a mismatch surfaces as the local bug
it is instead of an opaque 403. Escaping is the provider's: a variable declared
`html` is HTML-escaped on interpolation and a `text` one is not, so we always
send plain strings and never pre-escape.

> The declared sets are being registered provider-side and are **not yet
> final**. When they settle, update the constants — and only the constants.

### Per-flow policy

The same status means different things to different flows, so the policy lives
at the call sites (`applyVerificationSendPolicy`, `applyResetSendPolicy`,
`applyInvitationSendPolicy` in `src/auth/auth.ts`):

| Flow | `unresolved` | `undeliverable` |
|---|---|---|
| Sign-up / verification | log, continue | **surface** — bounded, membership-neutral message |
| Password reset | log, continue | **swallow**, log, keep the generic response |
| Verification resend | log, continue | **swallow**, log, keep the generic response |
| Invitation | log, continue | **surface** to the inviter |
| Two-factor setup code | log, continue | **surface**: the setup cannot go on without it |
| Two-factor change notice | log, continue | log; the change already happened |

- **Sign-up may surface it** (today better-auth logs the throw instead, see the
  gap below) because an existing account short-circuits *before*
  any send happens, so it discloses the deliverability of a freshly typed
  address, not membership — and the dominant cause is the user's own typo, which
  only they can fix.
- **Password reset must not**, ever. `sendResetPassword` only runs for accounts
  that exist, so any observable difference there is a membership oracle.
- **Verification resend must not** either. `POST /send-verification-email` takes any
  address and only sends for an existing unverified account, so a thrown error
  there answered 500 for real accounts only, and the console read that 500 as
  "sent again" anyway (eccos-57r8). Undeliverable outcomes and provider failures
  (`MailProviderError`, logged as `send-failed`) are both swallowed, so the status
  code is the same for every address. Response time is not: better-auth's 500 ms
  floor only pads fast calls. The check-your-inbox screen shows the address and
  tells the user to check it for a typo.
- **Invitation may**, because the inviter is authenticated and typed the address.
- **`recipient_suppressed` gets its own message** ("email to this address is
  currently blocked"), never the typo message: retyping cannot fix a suppression.
  A recipient-policy refusal (`recipient_rejected_by_policy`) shows the same
  "blocked" message for the same reason; the log keeps the distinct reason.

> **Known gap — better-auth (re-read at 1.7.27) swallows these throws at two of the
> three call sites.** Sign-up (`dist/api/routes/sign-up.mjs`), forgot-password
> (`dist/api/routes/password.mjs`) and create-invitation
> (`dist/plugins/organization/routes/crud-invites.mjs`) all wrap the send in
> `ctx.context.runInBackgroundOrAwait` (`dist/context/create-context.mjs:215`),
> which awaits the promise inside a `try/catch` and merely **logs** a rejection.
> So the sign-up and invitation `undeliverable` messages do not reach the
> response today. `POST /send-verification-email` would re-throw
> (`dist/api/routes/email-verification.mjs:117`), which is why its own policy
> swallows. Since 1.7.21 better-auth states the sign-up half outright: a thrown
> `sendVerificationEmail` is logged and the sign-up succeeds. So today no
> verification `undeliverable` reaches a response at all; the policy is written to
> the contract regardless, and the structured log is the durable record. The
> behaviour is pinned by a test in `tests/mail-policy.test.ts` so it fails loudly
> when it changes. (Incidentally this is *why* the reset flow's "swallow" is
> belt-and-braces rather than the only thing standing between us and an oracle.)

### Configuration

```bash
cd apps/dashboard
wrangler secret put RECCADO_API_KEY     # provider API key
wrangler secret put RECCADO_ENDPOINT    # full message endpoint (see below)
wrangler secret put BETTER_AUTH_SECRET
```

`RECCADO_ENDPOINT` is the whole message endpoint, mailbox id included:

```
https://<host>/v1/mailboxes/<mailboxId>/transactional/messages
```

**One setting, not a host plus a mailbox id.** An API key addresses exactly one
mailbox — the binding is fixed when the key is minted, from the owning Durable
Object's name, and there is no way to mint a multi-mailbox key. A separate
mailbox id could therefore only ever agree with the key or contradict it: it
adds no information, only a way to be wrong. And it is wrong *misleadingly*,
because keys live inside the owning mailbox's own Durable Object: a key minted
for mailbox A, presented against mailbox B's path, is looked up in B's storage,
is simply absent, and comes back **`403 invalid_api_key`** — so the operator is
told their key is bad when what is actually bad is their pairing. Carrying one
value makes that failure unreachable. Do not split it back apart.

The host stays configuration rather than a constant, and it must be the
provider's **custom domain** (`inbox.imsanti.dev` today). It once pointed at the
provider's `workers.dev` host, back when the custom domain sat behind Cloudflare
Access. On 2026-09-11 the provider closed `workers.dev`, and from then on every
send got Cloudflare's `error code: 1042` as a 404. Sign-up still answered 200
(better-auth only logs a failed send), so every verification mail was silently
dropped until 2026-10-23 (eccos-3db). If the adapter logs `reccado answered an
undefined status 404`, check this host first.

It is a **secret, not a var**: it carries the provider host, and
`apps/dashboard/wrangler.jsonc` is in a public repo — the Cloudflare account
subdomain deliberately stays out of it.

The adapter validates the value at construction and fails closed: it must be an
absolute URL, `https` (`http` only on `localhost`/`127.0.0.1`/`[::1]`, the same
carve-out `validatePublicOrigin` makes in `apps/gateway`), and it must carry no
credentials, query string, or fragment. A malformed endpoint refuses to boot
rather than failing at the first send. A key without an endpoint is likewise a
half-configured deployment, not a degraded one.

There is no separate status-lookup setting, and there must never be one: the
provider's status endpoint is this same string plus `/<requestId>`. The adapter
has no status lookup today (a `504 unknown` is terminal by design), so if one is
ever added it derives its URL that way.

### Inbound events (bounces / complaints)

**Not applicable — reccado has no outbound webhook.** This section is not
deleted silently because the previous provider had one and its absence is a
design property, not an omission: the synchronous status codes are what make
the send path self-reporting. `502` already says a message definitively did not
arrive and `403 recipient_suppressed` already says the address is blocked, both
*at send time*, so there is no asynchronous channel to verify, no signing secret
to hold, and no bounce endpoint to expose. Suppression is maintained
provider-side and surfaces on the next send.

The corollary is the one in the `unknown` section: a `504` is never resolved
later, because there is no later.

### Rate limits and anti-abuse

- Better Auth's own rate limiting throttles the verification / resend /
  invitation endpoints (`rateLimit.customRules` in `src/auth/auth.ts`); the
  provider's quota is a second, separate ceiling. A `429` (or `403
  quota_exceeded`) throws and should alarm.
- Verification resend is user-triggered and rate-limited (5 per 300 s,
  eccos-hk5); invitation emails only go to verified addresses (contract §7).
- Anti-enumeration: sign-up and password-reset responses are generic.

### Failure behavior (contract §10)

- The three delivery outcomes never throw; per-flow policy decides what the user
  sees (table above).
- Misconfiguration, contract violations and quota exhaustion **throw**, so a
  broken deployment fails loudly instead of silently dropping mail.
- Provider outage: verification/reset/invitation degrade to an explicit error
  state; sign-in of already-verified users is unaffected; gateway webhook
  ingestion (`/webhooks/meta`) is fully independent of the identity plane.

### Privacy / DPA

- Identity-plane data (emails, tokens) lives in the auth D1 and the mail
  provider only — never in gateway DOs, payloads, or logs (contract §3).
- Record reccado as a subprocessor in the Eccos DPA package (eccos-8yy): data
  processed = recipient email address + template variables; note that the
  provider **retains `client_idempotency_key` indefinitely**, which is why that
  value is a SHA-256 digest and never a raw token.
- Raw invitation/reset tokens and URLs are never logged anywhere in the
  dashboard. Logs carry the recipient domain, the template, and the hashed key.

### Reply-To

When the deployment sets `SUPPORT_EMAIL`, auth mail carries it as reccado's `replyTo`, so a reply to the no-reply sender reaches support. Unset, the field is omitted. Funnel emails don't send it: their key's sender is already Santi's mailbox.

## Languages

Every email is written in the recipient's language (en, es, it, pt). The words live in
`apps/dashboard/src/messages/mail/`, the layout in `src/auth/mail-layout.ts`, and the rendered
provider templates in `src/auth/auth-templates.ts` (`AUTH_TEMPLATES`) and
`src/server/funnel-templates.ts` (`FUNNEL_TEMPLATES`): `{ id, subject, body_text, body_html }`
each, ready for `PUT …/transactional/templates`.

**One provider template per language.** English keeps the bare name (`verify-email`); the others
carry the language (`verify-email-es`, `funnel-paused-pt`). Every language has the same
variable set as its English one, so `TEMPLATE_VARIABLES` stays one table. Sixteen emails, four
languages: 64 templates. The funnel's 36 go on the funnel key's allowlist, the other 28 on the auth key's.

**A language not registered yet does not cost the message.** If the provider answers
`template_not_found` or `template_not_allowed` for a non-English template, the adapter logs
`template-language-missing` and sends the same message with the English template. English
missing is still a broken deployment. So a code deploy that lands before the templates do
degrades to English instead of failing sign-ups.

> The English templates in the repo are byte-for-byte the live ones (subject, text and
> HTML): `tests/mail-locale.test.ts` pins their SHA-256, so a sync reports the bare ids as
> unchanged. Changing English copy means updating those hashes with the provider's.
>
> `bun run mail:templates` (in `apps/dashboard`) prints `{"templates":[{id, subject, body_text,
> body_html}, ...]}` for every id, the connection-link mails included
> (`src/server/connect-link-templates.ts`, `CONNECT_LINK_TEMPLATES`).
>
> **One mailbox, two keys.** Every template lives in the one mailbox, but two API keys send
> them: the auth key (sender `hello@notify.eccos.chat`) and the funnel key (sender
> `santi@eccos.chat`). After syncing the one document, update each key's allowlist:
> `bun run mail:templates -- --allowlist auth` (28 ids: the account mails and the two
> connection-link mails, in four languages) and
> `bun run mail:templates -- --allowlist funnel` (the 36 funnel ids).

**Which language.** The request's (its `eccos-locale` cookie, else a supported language in
`Accept-Language`), else `user.locale`, else English (`mailLocale` in `src/auth/mail.ts`).
`user.locale` is nullable; it is set at sign-up from the request, at sign-in when empty, and
whenever the user changes language in the user menu or the connect flow (`rememberUserLocale`).
The funnel emails run from the gateway's alarms and the console's cron, with no request, so each
recipient gets their `user.locale`, else English. An invitation is written in the inviter's
request language. The connection-link outcome mails go to the link's creator but are triggered
by the link holder's request, so they use the creator's `user.locale` (else English), never the
holder's. Migration `0008_user_locale.sql` adds the column.

**The link duration** the verification and reset mails quote is `AUTH_LINK_EXPIRY[locale]` in
`src/lib/auth-link-expiry.ts`, the same table the check-your-inbox and expired-link screens read.

## Funnel emails (eccos-dbb3.4)

Nine emails from Santi to a workspace's **owners and admins with a verified
address**: `funnel-recovery`, `funnel-not-connected`, `funnel-activated`, `funnel-window-ending`,
`funnel-paused`, `funnel-activation-nudge`, `funnel-never-activated`, `funnel-alert`,
`funnel-cancelled`. Copy is from Paper "4 · Emails"
(the day-2 nudge from eccos-vocc.16, the cancellation note from eccos-lvqk); the
provider templates (subject, text and HTML) live in
`apps/dashboard/src/server/funnel-templates.ts` and their variable sets in
`src/auth/mail.ts`, like the others.

**Sender.** They go through their own reccado key, whose sending identity is
`Santi from Eccos` and whose mailbox is Santi's, so a reply reaches him:

```bash
wrangler secret put FUNNEL_RECCADO_API_KEY
wrangler secret put FUNNEL_RECCADO_ENDPOINT   # same shape as RECCADO_ENDPOINT
```

Real mail goes out only when `BETTER_AUTH_URL` is https **and** the key is set.
Anywhere else (local, tests, a preview without the key) the console sender only
logs. Before enabling: sync the funnel templates to the mailbox (operator session,
`PUT …/transactional/templates`), put them on the key's allowlist, and apply
`migrations/0007_funnel_mail.sql`.

**Dedupe.** Two layers. The `funnelMail` D1 table holds one row per
`(accountId, kind)`; a settled row answers `duplicate` and sends nothing. The row
settles only after every recipient's send returned, so a throw leaves it open for
the next call, and the provider's Idempotency-Key,
`sha256("<template>:<to>:<accountId>")` (`<accountId>:<kind>` for a proactive alert, whose
ledger kind is `alert:<category>:<waba or account>:<raisedAt>`, one row per raise, and for a
cancellation, `cancelled:<subscriptionId>`), keeps recipients already mailed from a
second copy. A `409 idempotency_conflict` (the payload moved, e.g. a renamed user)
counts as already sent.

**Triggers.**

| Email | Who triggers it | When |
|---|---|---|
| `funnel-recovery` | the console cron | `startConnect` writes a row due 2 h after the **first** try; Embedded Signup session events with an error code store it as the cause (3441067, 3441069, 3441075, 1690114 get a cause sentence). Every cron run sends due rows, or settles them unsent if the account has a number by then. The cron is hourly, so it lands 2 to 3 h after the try. |
| `funnel-not-connected` | the console cron | 24 h after a workspace is created, and never once it is a week old, if nobody tried to connect a number: no WhatsApp account, no connection link but an expired one, and no other funnel email in any workspace of its owner. Starts on 4 January 2027 (`NOT_CONNECTED_FROM`) |
| `funnel-activated` | gateway (dbb3.2) | at activation: first 2xx webhook delivery or first outbound delivered |
| `funnel-window-ending` | gateway (dbb3.2) | 48 h after activation (24 h left). Skipped unless the account is still `setup` |
| `funnel-paused` | gateway (dbb3.2) | when it pauses the account: window ended, or day 14 never activated, and never sooner than 24 h after the warning (an account whose deadline passed unwarned gets the warning first, with a date a day out). Skipped unless the account is still `paused` |
| `funnel-activation-nudge` | gateway (vocc.16) | day 2 after the first number connected, never activated; queued only within the day after, so an older account never gets it late. Links to `/setup`. Skipped unless `setup` |
| `funnel-alert` | gateway (vocc.14) | a proactive alert is raised: at most once per WABA and category every 7 days, only while `PROACTIVE_ALERTS_ENABLED=true` (docs/operations.md, "Proactive alerts"). One sentence on what Eccos saw (`situation`) and one on where the fix is (`action`), linking to the banner's fix. Signed by Santi, so a reply reaches him |
| `funnel-never-activated` | gateway (dbb3.2) | day 12 after the first number connected, never activated. Skipped unless `setup` |
| `funnel-cancelled` | gateway (lvqk) | 2 h after the account's status turns `cancelled` (Creem's `scheduled_cancel`: the customer cancelled and the period runs on), and only if Creem still has that subscription cancelled when it is sent. Once per subscription, legacy accounts included. Asks what was missing; no link. A subscription that ends over failed payments goes `past_due` then `closed` and gets none |

**What dbb3.2 calls.** A service binding from the gateway to the dashboard's
`FunnelMailRPC` entrypoint (`apps/dashboard/src/server/funnel-rpc.ts`), typed by
`@eccos/gateway-contract/funnel-mail`:

```jsonc
// apps/gateway/wrangler.production.jsonc
"services": [{ "binding": "FUNNEL_MAIL", "service": "eccos-dashboard", "entrypoint": "FunnelMailRPC" }]
```

The template `wrangler.jsonc` carries it commented out: the console binds to the
gateway (`GATEWAY`), and Cloudflare refuses a deploy whose bound Worker does not
exist, so a fresh install deploys the gateway, then the console, then adds the
binding and redeploys the gateway. On an existing install, deploy the console
(which exports `FunnelMailRPC`) **before** the gateway that carries the binding
(docs/deployment.md, "Funnel release"). With billing on, the preflight warns
about a production config without it. Without the binding (self-host, tests)
the gateway queues and sends no funnel email and logs nothing, so a binding
added later sends no backlog.

**Retry.** The control plane queues each email in its `funnel_mail` table, one
row per `(accountId, kind)`, in the same step as the state change it announces;
the input is frozen at that moment. `activated` is tried right away from the
activation report; every cron tick (5 min) tries every unsent row, each call
bounded to 5 s, after the timers have run. A row is marked `sent_at` once the
RPC returns (any result) and is never tried again, except a skipped cancellation, whose row is
deleted so a later one may ask; a throw or a timeout leaves
it for the next tick, until it is too old to be true (`FUNNEL_MAIL_MAX_AGE_MS`:
a day for `activated`, `activation_nudge`, `window_ending` and `proactive_alert`, two for the
warning, three for `paused` and `cancelled`) and is dropped with `sent_at = 0`. Billing off, nothing is queued or sent. Legacy accounts
(`connected_at` 0 or null) never get a clock, so the only row they get is a cancellation's.

```ts
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "activated", organizationId, accountId, activatedAt, via: "webhook", windowEndsAt });
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "window_ending", organizationId, accountId, windowEndsAt });
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "paused", organizationId, accountId, pausedAt, reason: "window_ended" | "never_activated" });
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "activation_nudge", organizationId, accountId, connectedAt });
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "never_activated_warning", organizationId, accountId, connectedAt, pausesAt });
await env.FUNNEL_MAIL.sendFunnelEmail({ kind: "cancelled", organizationId, accountId, subscriptionId });
```

Times are Unix ms; the copy prints them in Europe/Madrid. `organizationId` is
the account's active organization (the control plane's `organizationOf`); a
pair that does not match the link is skipped (`not_linked`). Each call is
idempotent per account and kind, so an alarm may retry it freely, and a throw
means "retry later". Calling it from an alarm, after the state change it
announces, is the whole contract.

**Links.** Recovery and the day-12 warning go to `/numbers`; the cancellation note has none; the others to
`/billing` (eccos-dbb3.7), where the subscription starts.

## Local testing

No provider is needed locally: without `RECCADO_API_KEY` the dev sender logs
instead of sending. Tests use `CaptureMailSender` (`tests/auth.test.ts`,
`tests/mail-policy.test.ts`) to assert on the produced messages, and
`tests/mail-reccado.test.ts` drives the adapter against a mocked `fetch` to pin
every documented status.
