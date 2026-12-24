# Auth hardening — operations runbook (eccos-0x0.7)

Operational security for the identity plane now that Eccos owns the auth stack.
The tenancy contract (docs/auth-tenancy-contract.md §8) fixes the policy; this
doc records the concrete implementation and the operator responsibilities.

## Implemented controls

### Distributed rate limiting

Better Auth rate limiting stores counters in the **auth D1 database**
(`rateLimit.storage: "database"`) — shared across all Worker isolates, never
per-isolate memory. Configured windows (`packages/auth-baseline/src/rate-limit.ts`,
shared by the dashboard and the baseline; a test asserts every path is a real
endpoint, since Better Auth silently ignores a misspelled rule):

| Path | Window | Max |
|---|---|---|
| default (any auth endpoint) | 60 s | 100 |
| `/sign-in/email` | 300 s | 10 |
| `/sign-up/email` | 3600 s | 20 |
| `/request-password-reset` | 3600 s | 10 |
| `/send-verification-email` | 300 s | 5 |
| `/organization/invite-member` | 3600 s | 50 (inactive in the dashboard: the route is not served, see below) |

**Invitations are capped per inviter, not per IP.** The dashboard does not
serve `/organization/invite-member` over HTTP (`src/auth/blocked-endpoints.ts`),
so the 50/hour rule above never fires there. The active control is 20
invitations per inviter per hour, counted by `attemptLimiter` in the
organization plugin's `beforeCreateInvitation` hook (`src/auth/auth.ts`), which
every invitation and every resend passes through.

**What a bucket keys on.** Better Auth builds the key as `${callerIP}|${path}`
(`createRateLimitKey`, `@better-auth/core/utils/ip`) — the caller's address and
the route, never the request body. No rule above is a per-recipient guarantee:
they bound one caller. `/send-verification-email` matters most here because it
is unauthenticated and takes an arbitrary caller-supplied address, so every
call puts real mail in a third party's inbox off our sending domain; 5 per
300 s caps one caller at 60 mails/hour against a chosen address (`eccos-hk5`).
An attacker with many source addresses is still only bounded per address —
per-recipient send budgets, if we ever need them, belong to the mail layer.
The IP comes from `cf-connecting-ip` only (`advanced.ipAddress`, eccos-g5h),
which Cloudflare's edge sets on every request and overwrites if a client sends
it. `x-forwarded-for` is never read: Cloudflare appends to a caller-supplied
XFF, the resulting chain resolves to no IP, and every such caller would share
one bucket per path, so one spoofer could lock everyone out. Requests without
the header (local dev, tests) fall back to one `127.0.0.1` bucket under
`NODE_ENV=test|development`, else one `no-trusted-ip` bucket per path; that
fallback is never keyed on a caller-chosen value and is unreachable from the
internet behind Cloudflare.

Auth server-side calls made inside dashboard server functions do NOT pass
through the HTTP middleware — mutation rate limiting for those lives in the
gateway layer and the D1-level `429` behavior tested in
`tests/hardening.test.ts`.

### Two-factor authentication (TOTP)

- `twoFactor()` plugin enabled. Enrollment is the Two-factor authentication
  panel on `/settings` (`src/components/dashboard/two-factor.tsx`): password,
  then a code mailed to the account's address, then a QR code and key for an
  authenticator app, then the first code. Backup codes are shown once after
  that code verifies; they are stored encrypted.
- **Enrollment needs proof of inbox control** (`src/auth/enrollment-proof.ts`).
  `two-factor/enable` is refused (`EMAIL_CODE_REQUIRED`) without the code that
  `two-factor/send-enable-code` mailed to the account's verified address, over
  HTTP and server-side alike. A stolen cookie plus the password therefore
  cannot enroll the thief's authenticator on an account that has none. The
  code is 8 characters, lives 10 minutes, is stored hashed, and is consumed
  atomically before it is compared: one guess per code. A right code is put
  back if Better Auth then refuses the request for a reason of its own (a
  wrong password, say), so only a setup that started spends it.
  A send needs the password, is refused within a minute of the last one for
  that user, and is capped at 10 per hour per caller. The minute is one
  insert of a marker keyed on the account, so sends arriving together leave
  one mail and one code; a send that fails removes its marker and starts no
  wait. A pending enrollment's
  secret (`two-factor/get-totp-uri`) is never returned for the password alone.
- **A mail goes out whenever the second factor changes**: turned on, turned
  off, backup codes regenerated (`two-factor-changed`). It follows a change
  that already happened, so a send that fails is logged and never fails it.
- Sign-in for an enrolled account stops after the password and asks for the
  code (or a backup code) before any session exists
  (`src/components/auth/two-factor-code-form.tsx`).
- There is no console control to turn TOTP off or regenerate backup codes yet;
  a user who loses both the authenticator and the codes needs an operator.

### Step-up enforcement (contract §4/§8)

`stepUpRefusal` in `src/auth/step-up.ts` is the one rule: a user without TOTP
passes (two-factor is optional, contract §8); a user with it needs
`session.stepUpAt` within `STEP_UP_WINDOW_SECONDS` (15 minutes). The copilot
reads the same rule: without TOTP its step-up always stands.

**What counts as fresh.** `stepUpAt` is stamped in exactly two ways, and never
from the session's age:

- by `stepUpGuard` (`src/auth/step-up-guard.ts`) when a second-factor
  verification MINTS the session: the code step of a sign-in, or the first code
  of an enrollment. An enrollment only exists after the mailed code, so that
  stamp stands for the inbox plus the new authenticator, never the password
  alone;
- by the step-up challenge (`confirmStepUp`, `src/auth/step-up-confirm.ts`),
  which checks an authenticator or backup code against the CURRENT session and
  stamps that same row. It mints nothing: the cookie, the active organization
  and the user's other sessions are untouched, and a trusted-device cookie is
  never consulted.

Better Auth mints sessions on endpoints that ask for the password alone
(`change-password` with `revokeOtherSessions`, `two-factor/disable`) and on the
email-verification link, so a stolen cookie plus the password could otherwise
renew itself; those sessions carry no stamp of their own and never pass.

**Used codes.** Better Auth accepts a TOTP code for three time-steps and keeps
no record of the one it accepted. `claimTotpStep` (`src/auth/totp-step.ts`)
records the newest accepted step on the `twoFactor` row (`lastTotpStep`), with
one conditional write, at sign-in, at enrollment and at step-up. The challenge
refuses a code for that step or an older one (`used`), so a code seen being
typed, at sign-in or anywhere else, cannot step a session up; the replay
counts as a failed attempt.

**Wrong codes.** The challenge spends Better Auth's own account lockout on the
`twoFactor` row (`failedVerificationCount` / `lockedUntil`; limits read from
the two-factor plugin's `accountLockout` options, 10 attempts then 15 minutes
by default), so sign-in and step-up share one budget. The plugin's `enabled`
switch is deliberately NOT honoured for step-up: with the lockout off an
existing session would have no limit at all. The wait the console shows after
a lock is the server's own remaining time. Each attempt is RESERVED before its code is checked,
by one conditional atomic increment that only lands while budget is left: a
parallel burst cannot verify more codes than remain. A right code clears the
count. Only a genuine wrong-code answer keeps its reservation: any other
failure hands it back (never below zero, so a refund cannot buy attempts), is
reported to Sentry and shown as "try again". Better
Auth applies that lockout only to a sign-in's challenge, so its
`two-factor/verify-totp` and `verify-backup-code` are refused over HTTP
(`USE_STEP_UP`) for an enrolled, signed-in caller; they stay open to a
sign-in's challenge and to a first enrollment. The challenge refuses an
account that is not fully enrolled before checking any code: verifying against
a pending enrollment would run Better Auth's enrollment branch, which replaces
the session.

**Where it is enforced.**

| Matrix row | Where |
|---|---|
| Making a connection link | `STEP_UP_ROWS["connect-link"]`: `openConnectLink` when it makes or replaces a link (reading its status needs none) |
| Conversation retention write (it purges history) | `STEP_UP_ROWS["conversation-retention"]`: `setConversationRetention` |
| Relay-only storage on or off (turning it on deletes the history) | `STEP_UP_ROWS["storage-mode"]`, owner only: `setStorageMode` |
| Whether the workspace handles health data (a yes can delete history, a no lifts its limit) | `STEP_UP_ROWS["health-data"]`, owner only: `setHealthData` |
| Resubscribe (the Meta webhook handshake) | `STEP_UP_ROWS.resubscribe`: `resubscribe` |
| Changing or removing a forwarding target | `STEP_UP_ROWS["forwarding-target"]`: `setAccountWebhook` when the workspace has a target, `setSubscriberConfig` when the number already forwards somewhere (its own target or the workspace's); the first one needs only `configure` |
| Changing or removing a platform's return origin | `STEP_UP_ROWS["return-origin"]`: `setPlatformReturnOrigin` when the account has an origin; the first one needs only `configure` |
| Invitations and member changes | Every write in `src/members.ts` (invite, resend, cancel, change role, remove) calls `requireStepUp` after its role check and returns the refusal's reason; resend and cancel write the invitation row through the adapter, which no hook sees. Better Auth's `organizationHooks` gate the plugin's own calls again (`stepUpOrganizationHooks`: `beforeCreateInvitation`, before the invitation rate limit spends a strike, `beforeCancelInvitation`, `beforeUpdateMemberRole`, `beforeRemoveMember`) |
| Changing or revealing a factor | `STEP_UP_ACCOUNT_PATHS`, once the account has a second factor: `change-password`, `change-email`, `two-factor/enable`, `two-factor/disable`, `two-factor/generate-backup-codes`, `two-factor/get-totp-uri`. An account with no TOTP can still change its password, and enroll with the mailed code; `get-totp-uri` is refused for it |

`STEP_UP_ROWS` is the single table for the Eccos server functions: a function
names its row, and `requireGatewayPermission` checks the row's role and then
the step-up. The role always comes first, in Better Auth's endpoints too, so a
role that lacks the action gets a permission error rather than a prompt for
a code.

Connecting a number has no step-up, only the admin role: Embedded Signup
start (`startConnect`), its code exchange (`exchangeConnectCode`) and token
attach (`connectWithToken`). Meta's window opens on the click, before the start
answers, so a step-up refusal there was found only after the customer had
already gone through Meta, and most admins never enrolled a second factor.

Setting the workspace's first forwarding target (`setAccountWebhook`) and
issuing or revoking an API key (`issueApiKey`, `revokeApiKey`) have no step-up
either, only the role: `configure` for the target, `administer` for keys. Both
are the first step of the post-connect setup, where a step-up stopped most new
customers before their first message. Changing or removing an existing target
redirects events, so it takes the `forwarding-target` row, whichever level it is set at.

Export and erasure have no console path: they are reachable only with an
account API key, so there is nothing for a session step-up to gate. A console
action for either must add its row to `STEP_UP_ROWS`.

The organization hooks run after Better Auth has resolved the target
organization and checked the caller's role there, so nothing in Eccos
re-derives either, and a role that lacks the action gets Better Auth's own
permission error. The hooks are handed no session; it is read from the
request's context (`getCurrentAuthEndpointContext` in `@better-auth/core/context`, pinned to the same exact
version as `better-auth`, and bumped with it).

One branch never reaches a hook: `invite-member` with `resend: true` returns
before `beforeCreateInvitation`. A `before` hook gates it instead, resolving
the organization as Better Auth does and skipping step-up only for a member
whose every role is known and none grants invitations. An unknown, padded or
empty role string does not skip it.

**What the operator sees.** A refusal is a typed `forbidden` failure with
reason `reauth-required` (`StepUpReason`, defined once in
`@eccos/auth-baseline/step-up`). `withStepUp` (`src/lib/step-up.ts`) opens the
step-up sheet (`src/components/dashboard/step-up-sheet.tsx`) beside the page,
which asks for the code. On success the action runs
again. Nothing navigates and no session changes, so the form the operator was
filling in is untouched, and closing the sheet only declines. A dialog that
hosts a sensitive action (make a connection link, change a role) mounts its own sheet
inside itself, so there the prompt opens as that dialog's nested surface
rather than as a second modal beside it.

Connecting a number settles the role ahead of the click: the Numbers route's
loader (`src/server/connect-block.ts`) says whether the signed-in user may
connect at all, judged as `startConnect` judges it. A role that may not connect
sees that before any card can be pressed.

One-time backup codes are not shown by the surface that enrolled (Settings). They are
held at the app's root (`src/lib/backup-codes.ts`) and shown by one sheet
mounted in the shell (`backup-codes-sheet.tsx`), which only Done closes: a
dialog that unmounts mid-enrollment cannot take them with it.

### Session freshness

- Session expiry: 7 days; session refresh (`updateAge`): daily.
- `freshAge: 900` (15 minutes) governs Better Auth's own fresh-session checks.
  Eccos step-up does not use it; see "What counts as fresh" above.
- `session.stepUpAt` is migration `0004_session_step_up.sql` and
  `twoFactor.lastTotpStep` is `0005_two_factor_last_totp_step.sql`. Apply both
  before deploying the code that reads and writes them.
- Revocation is immediate: sessions are looked up in the auth D1 on every
  request; a revoked/deleted session fails closed on the next protected
  request (no cached claims).

### Email verification

- `requireEmailVerification: true` — no session can be created for an
  unverified address. A Google sign-in is held to the same rule on the stored
  user (`refuseUnverified` in `src/auth/auth.ts`).

### Google sign-in

- Optional (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`). Account linking joins
  a Google sign-in to the account with the same address only when Google says it
  verified it: Google is not a trusted provider, so an unverified Google address
  never lands on someone else's account. An unverified local account is joined
  and verified, and its password is deleted: whoever chose it never proved the
  address.
- Two-factor is not skipped: Better Auth challenges only password sign-ins, so
  `src/auth/social-two-factor.ts` turns the Google callback's session for an
  enrolled account into the plugin's own code challenge on `/signin`. Sign-in
  with a bare Google ID token is refused.
- A Google-only account has no password. It enrolls in TOTP with the mailed
  code alone (`allowPasswordless`; an account with a password is still asked
  for it), then steps up like anyone else. The console's client sends that
  bodiless request as a POST (`pathMethods` in `src/auth/auth-client.ts`):
  Better Auth's client would make it a GET, which the endpoint refuses. It can set a password through
  "Forgot password?".
- `requireEmailVerificationOnInvitation: true` — invitations only go to
  verified identities.

### Direct Organization endpoint governance

- `disableOrganizationDeletion: true` — `POST /organization/delete` is rejected
  in v1 (no offboarding saga yet).
- `organization/create`, `check-slug` and `update`, and the membership writes
  `invite-member`, `cancel-invitation`, `remove-member` and
  `update-member-role`, answer 404 before dispatch
  (`src/auth/blocked-endpoints.ts`). Creation and every membership change go
  through the dashboard server functions (`src/organizations.ts`,
  `src/members.ts`), which hold the permission checks, the grantable roles, the
  owner rules and the audit line; unverified emails are rejected.

### CSRF / cookies / origins

- Cookies: HttpOnly, SameSite=Lax, Secure (https origins).
- Origin validation explicitly ON (`disableOriginCheck: false`) so it cannot be
  silently skipped in any environment.
- `trustedOrigins` is the canonical origin allowlist (§6); unexpected hosts are
  rejected by both the host gate and the auth layer.

### Dependency hygiene

- `better-auth` pinned to an exact version in `apps/dashboard/package.json`
  (no ranges). Upgrade = explicit change + full test suite + advisory review.
- Check advisories before each release: `bun pm ls | grep better-auth` and
  review the better-auth security advisories page. The June 2026 organization
  invitation ownership advisory is the standing reminder to keep this pin
  current.

## Operator responsibilities

- **Secret rotation** (`wrangler secret put BETTER_AUTH_SECRET`): Better Auth
  supports `BETTER_AUTH_SECRETS` (plural) for rolling to a new secret without
  invalidating existing sessions — add the new secret, deploy, remove the old.
- **Auth D1 backups**: point-in-time restore is available on paid D1 plans;
  schedule a weekly `wrangler d1 export` of `eccos-auth` into private storage
  for the free tier. Backups contain identity PII — store encrypted, restrict
  access, and delete with the same care as the live database.
- **D1 deletion/GDPR**: erasure of identity data = delete user rows (cascades
  sessions/accounts/members/twoFactor) via an operator script; WhatsApp
  message erasure stays a data-plane operation (`eraseByPhone`) and is
  unaffected.
- **Incident response**: on credential/token compromise rotate
  `BETTER_AUTH_SECRET` (invalidates all sessions), force password reset via the
  admin flow, and revoke active sessions (`revokeSessions`). Auth D1 and email
  provider outages degrade signup/recovery only — gateway webhook ingestion
  (`/webhooks/meta`) is independent of the identity plane.
