# Production Readiness

> Baseline snapshot: **2026-08-28**, including the post-deploy evidence and remediation follow-up.
> The commercial gate below is a living addendum updated **2026-09-16**.
> Owner: Santi (@santigamo). This file is the single source of truth for Eccos's
> production-readiness posture: profile, per-artifact claims, gate status, waivers,
> evidence, and remaining gaps. Update it whenever a gate's status changes.

## Profile

**Primary classification:** `app/service` (an operational service, not a library).

**Modifiers:** `open-source`, `agent-developed`, `stateful`, `integration-heavy`,
`privacy-sensitive`, `product-ui`, `multi-artifact`.

- `regulated` — **not claimed.** No regulatory regime (HIPAA/PCI/etc.) is in scope for v1;
  Meta Cloud API policy compliance is the operator's responsibility.
- `Packaging Contract` — **N/A for v1** (see Gate 4). The workspace packages are internal,
  not published SDKs.

## Artifacts

| Artifact | What it is | Production claim |
|----------|-----------|------------------|
| `apps/gateway` (`eccos` Worker + `EccosGateway` DO) | The v1 data plane on Cloudflare Workers | **Candidate** — deployed and live-smoke-verified on 2026-08-28; still gated for customer traffic |
| `apps/dashboard` (`@eccos/dashboard`) | Customer console Worker (Better Auth + D1), RPC-only to the gateway | **Candidate — customer auth is Better Auth only** (`eccos-0x0`); canonical-host allowlist enforced in the server entry, `workers.dev` disabled; production secrets (`BETTER_AUTH_SECRET`, `RECCADO_API_KEY`) and remote D1 schema pending deploy (`eccos-0x0.9`) |
| `apps/mcp` (`eccos-mcp` Worker) | MCP server for AI agents: Streamable HTTP at `/mcp`, authorized per request by the console's `ConsoleRPC`, RPC-only to the gateway, stateless | **Not production-verified.** Code, Worker tests and docs landed (add-mcp-server tasks 1.6 to 1.11, 2.1); deploy with `scripts/deploy-mcp.sh` after auth D1 migration `0009`, the gateway and the console (docs/deployment.md). Open: the end-to-end scenario on a test deployment (task 1.10); Claude, ChatGPT and Cursor completing sign-in, consent and a tool call against a deployment, and which declare URL elicitation (task 0.5); an owner or admin seeing and revoking every member's agents (Connected agents lists only the user's own); a follow-up on Better Auth's refresh-token reuse detection (`eccos-e0h.6`) |
| `packages/core` (`@eccos/core`) | Pure shared core (parser/send/signature/templates) | Internal workspace package — not published (Gate 4 N/A) |
| `packages/gateway-contract` (`@eccos/gateway-contract`) | RPC contract (`GatewayApi`) | Internal workspace package — not published (Gate 4 N/A) |
| `src/` (Bun self-host target) | Dockerised Bun/Hono self-host, retaken post-v1 | Secondary target; kept at parity for data lifecycle |

## Gate status

Legend: ✅ PASS · 🟡 PARTIAL (deliverable landed, residual follow-up) · ⛔ BLOCKED · ➖ N/A · 🕓 WAIVED

| # | Gate | Status | Notes |
|---|------|--------|-------|
| 1 | Change control / CI | ✅ | Dashboard covered in CI (`eccos-a5r`), least-privilege `permissions`, **Biome lint blocking and green** (`eccos-bwr`). No automated prod-deploy gate (manual by design). |
| 2 | Setup & auth surfaces | 🟡 | `/connect` is account-bound and fail-closed (`eccos-13d`). Customer auth is **Better Auth + Organizations on a dedicated auth D1** (`eccos-0x0.1–.7`): sessions, verified-email signup, invitations, org→account mapping, RBAC matrix, audit events, distributed rate limiting (docs/auth-tenancy-contract.md). TOTP is **optional** (2026-12-20, `eccos-dhrr`); for a user who set it up, the 15-minute step-up is **enforced** on the sensitive rows of the capability matrix (`eccos-eyel`): making a connection link, conversation retention, resubscribe, invitations and member changes need the second factor proved in the last 15 minutes, and a password alone can neither renew that nor change a factor (docs/auth-hardening.md, "Step-up enforcement"). A user without TOTP is never refused for step-up; the contract records that cost. Connecting a number, saving the forwarding target and issuing or revoking API keys need only the role. Enrollment is self-service in Settings and needs a code mailed to the account's address. The two mail templates it uses (`two-factor-code`, `two-factor-changed`) must be registered with the provider before deploy (docs/auth-email-delivery.md). Residual: production deploy + smoke evidence (`eccos-0x0.9`), email provider DNS (`eccos-0x0.11`). |
| 3 | Operational readiness | 🟡 | `/ready` deep check + structured JSON logging w/ correlation IDs + `docs/operations.md` (`eccos-ggy`). Residual: alerting/monitoring not wired. |
| 4 | Packaging contract | ➖ | **N/A.** `@eccos/core` and `@eccos/gateway-contract` are internal `workspace:*` packages with no publish intent for v1 (`eccos-1js`, decided). Re-open if they become public SDKs. |
| 5 | Data lifecycle | 🟡 | Configurable split content/delivery retention on Workers, `RETENTION_DAYS` on the Bun target, Bun-target pruning parity, `docs/data-lifecycle.md` (`eccos-rv2`). Residual: scripted backup/export + a real restore drill. |
| 6 | Integration resilience | 🟡 | Retry jitter added; DLQ/manual-replay documented (`eccos-8fu`, `docs/operations.md`). Residual: real DLQ (Queues). |
| 7 | Privacy & security | 🟡 | `docs/threat-model.md` + `docs/privacy.md` + `SECURITY.md` data-handling/logging section (`eccos-501`). Logs exclude bodies/tokens by **convention** (typed `LogMeta`), not enforced by a lint. |
| 8 | Product UI | 🟡 | Dashboard data-layer + render smoke tests (55 dashboard tests) + `docs/ui-qa-checklist.md` (`eccos-1nx`). Residual: automated visual regression (Playwright). |
| 9 | Deployment contract | 🟡 | `docs/deployment.md` (secrets matrix, deploy, rollback) + `scripts/smoke.sh <url>`. Gateway deploy and live smoke were recorded on 2026-08-28; dashboard deployment and a restore drill remain. |

## Evidence (this snapshot)

All local gates below were run on the working tree (post-remediation, 2026-08-28):

| Check | Command | Result |
|-------|---------|--------|
| Types | `bun run typecheck` | ✅ exit 0 (worker types regenerated with the account-scoped bindings) |
| Unit (Bun) | `bun run test` | ✅ 54 pass / 5 files (incl. the account-bound `/connect/exchange` case) |
| Workers | `bun run test:workers` | ✅ 127 pass / 16 files, **0 unhandled exceptions**. Provisioning saga proven: `active` is unreachable unless Meta `subscribed_apps` **and** the gateway DO `saveConfig` both succeed (gateway-stage-failure, attempts-exhaustion, lease/re-claim, revision-guard, cron-driven reconciliation, and fail-closed data-plane tests). Direct `registerWabas` no longer silently defaults to `active` — an explicit `provisioningStatus` is required. Dashboard installation bootstrap and account-bound Embedded Signup handoff are covered for idempotency, concurrency, cross-application isolation, and one-time state creation. |
| Dashboard types | `apps/dashboard: bun run typecheck` | ✅ exit 0 |
| Dashboard tests | `apps/dashboard: bun run test` | ✅ 55 pass / 6 files |
| Dashboard build | `apps/dashboard: bun run build` | ✅ built |
| Lint | `bun run lint` (Biome) | ✅ 0 findings — **blocking** in CI (`eccos-bwr`). Re-verified 2026-08-31 after the auth/landing UI work regressed it to 27 errors (`eccos-3qa`). No recommended rule is disabled: `suspicious/noMisleadingCharacterClass` was re-enabled on 2026-09-02 — the Biome 1.9.4 false positive it worked around lived in `slugifyWorkspaceName`, which was deleted with the user-facing workspace slug. |
| Gateway deploy | `bun run deploy` | ✅ `eccos.santi-gamo.workers.dev`, version `75476993-51e1-4009-8e0d-a54454931764` |
| Gateway live smoke | `./scripts/smoke.sh https://eccos.santi-gamo.workers.dev` | ✅ `/health`, `/ready`, webhook challenge/signature/JSON checks |

Environment note (not a product defect): a run of the dashboard suite on 2026-08-27 surfaced
`TypeError: jsxDEV_… is not a function` in the ReUI data-grid. Root cause was a poisoned
local Bun runtime-transpiler cache (oven-sh/bun#32151 — cache key omits the JSX dev/prod
mode). Purging `~/Library/Caches/bun/@t@` restored a full green run; no code change needed.

**Not run:** dashboard production deployment (secrets `BETTER_AUTH_SECRET`/`RECCADO_API_KEY`, the
remote auth-D1 schema application, and the customer-origin smoke — `eccos-0x0.9`) and a restore
drill. The gateway deploy and live post-deploy smoke are recorded above.

## Waivers

- ~~W-1 — Dashboard edge auth~~ **CLOSED by `eccos-0x0.4`** (customer-auth clean cut): the Access
  gate was deleted, replaced by Better Auth sessions + the canonical-host allowlist
  (`app.eccos.chat` only, now read from `BETTER_AUTH_URL`; `workers.dev` disabled). Customer-auth hardening landed with
  `eccos-0x0.7` (rate limiting, audit) and `eccos-eyel` (TOTP enrollment and step-up, enforced on
  sensitive actions; auth D1 migrations `0004_session_step_up.sql` and `0005_two_factor_last_totp_step.sql` must be applied before that
  deploy). Remaining condition: production deploy and smoke
  evidence via `eccos-0x0.9` before customer traffic.

## Remaining gaps (open beads)

| Bead | Gap |
|------|-----|
| `eccos-v80` | Production-shaped two-number acceptance, migration/rollback evidence, and the remaining technical half of the first-paid-customer gate (see [First paid Eccos Cloud customer gate](#first-paid-eccos-cloud-customer-gate)) |
| `eccos-mmq` | End-to-end isolation matrix plus migration/rollback evidence |
| `eccos-49b` | The Meta-facing origins moved to `api.eccos.chat` (OAuth redirect, JS SDK domain, webhook callback, `GATEWAY_PUBLIC_URL`), and the first external number connected and has been receiving webhooks through it since 2026-10-28. Remaining: retire the `workers.dev` origin ([cutover step 8](./docs/deployment.md#cutover--moving-the-meta-facing-origin-to-a-custom-domain)) |
| `eccos-8yy` | DPA and processor onboarding package. On hold; a non-blocking follow-up since the 2026-11-12 owner decision |
| `eccos-9hiq` | Operator path to retire the three orphaned WABA Durable Objects found by the 2026-11-12 audit. Non-blocking follow-up |
| `eccos-jf7` / `eccos-s3i` | Replace temporary subscriber; validate permanent System User token |
| `eccos-u9x` | Resolve the production failed-delivery incident |

## First paid Eccos Cloud customer gate

**Owner decision, 2026-11-12: the gate is cleared and charging starts.** Santi decided to switch
billing on in production and open Eccos Cloud to paying third parties, with the gate adjusted as
follows:

- **Isolation evidence** is the production isolation audit of 2026-11-12 plus the two fixes it
  produced, both landed with PR #78: TOTP and step-up enforcement on sensitive console actions
  (`eccos-eyel`, gate 2 above) and the negative cross-tenant tests for the paths that had none
  (`eccos-tdrm`).
- **`eccos-8yy` (DPA)** stays open and on hold. It no longer blocks charging: an Article 28
  agreement is offered on request, and none is published.
- **`eccos-9hiq` (orphaned WABA Durable Objects)** stays open as a non-blocking follow-up: three
  objects that belong to no account and that no customer can reach.

The rest of this section is the gate as it was written before that decision. It is kept as the
record of the bar; where it says charging is blocked, the decision above supersedes it.

**As written before 2026-11-12.** Eccos may be self-hosted and dogfooded (Physeo) at any time, but
**Eccos Cloud must not charge a third party — or start a paid third-party trial — until multi-tenant
product isolation is complete.** This section is the single source of truth for that
commercial gate. It is distinct from, and narrower than, the technical `PRODUCTION-READY`
claim below and from any later business/billing work.

### Scope

- **Blocked until the gate clears:** charging any third-party Eccos Cloud customer, and
  starting any paid third-party trial. No onboarding of external paying tenants.
- **Not blocked (can proceed now):** self-hosting, the Physeo dogfood, the Eccos Cloud
  *pricing model* (the per-number plan is a business decision, not a gate), and building
  the multi-tenant infrastructure itself.
- The **physical WABA sharding** already in place (one Durable Object per WABA,
  `eccos-6lv` / `eccos-vml`, closed) is **data-plane sharding, not commercial
  multi-tenancy**. It separates state per WABA but is **not sufficient** to take money from
  third parties. The active blocker is **`eccos-v80`** — not the already-closed `eccos-6lv`.

### Technical acceptance criteria (all required, tracked under `eccos-v80`)

- Account-scoped authentication (a tenant identity, not a single global API key).
- A durable **account → WABA → phone** registry mapping each tenant to its numbers.
- Per-tenant credentials — no cross-tenant leakage of Meta/API secrets.
- Account-bound `/connect` (Embedded Signup) — onboarding ties a WABA to its owning account.
- At least **two numbers** configured and exercised in production-shaped isolation.
- **Send / read / retry / export / erasure** all scoped to the owning tenant.
- **Negative isolation tests**: prove tenant A cannot read, send, retry, export, or erase
  tenant B's data (and vice-versa), including concurrent access.

The account registry, hashed/revocable account keys, account-bound `/connect`, scoped HTTP/RPC
surface, two-account Worker isolation tests, provisioning saga/reconciliation, and the gateway
deploy/smoke are implemented and validated locally or in the deployed gateway. They are not yet
complete release evidence: the production-shaped two-number exercise, migration/rollback proof,
adversarial review, and the external/legal/operations criteria below remain open. The
production-shaped two-number exercise is no longer blocked externally: Meta approved the app on
**2026-09-16** (`eccos-n0o`, closed), so Embedded Signup completes for accounts with no role on
our Meta app and a second real number can be onboarded the way a customer would.

### External / legal / ops criteria (required where applicable)

- Meta **Tech Provider** enablement, **App Review**, and **Access** approval as applicable
  (`eccos-n0o`) — **done (2026-09-16)**. Business Verification 2026-08-24, Tech Provider Access
  Verification, app published 2026-09-01, and App Review approved 2026-09-16 with
  `whatsapp_business_messaging`, `whatsapp_business_management` and `public_profile` at advanced
  access. Not permanent: Meta re-reviews periodically against the reviewer instructions declared
  on the app, so those instructions must track the console's connect path.
- GDPR **DPA**/processing agreement covering the cloud operator role (`eccos-8yy`).
- **Better Auth production cutover** for the customer dashboard — deploy + fresh auth D1 + smoke
  (`eccos-0x0.9`).
- A recorded **deployment + smoke**. The gateway is recorded in Gate 9. The dashboard's
  post-Better-Auth verification is **done (2026-09-01)** and was run against production, not a
  local stand-in: sign-up on `app.eccos.chat` → verification mail delivered through the
  application-owned adapter → link opened → sign-in → organization created, evidenced by the
  rows in the remote `eccos-auth` D1 (a verified user with a real session owning an
  organization). Transactional delivery was verified separately from the delivered MIME rather
  than from a status code (`eccos-szz`). **Not covered by this evidence:** the `/connect`
  handoff to Meta, which cannot be exercised until the Meta app is published — an unpublished
  app receives no production webhooks.
- A validated **permanent System User token** (see `eccos-jf7` / `eccos-s3i`).
- A healthy production gateway and real subscriber, with the current incident resolved
  (`eccos-u9x` / `eccos-jf7`).

The complete release gate is tracked in `eccos-dci`; it remains blocked until every required
dependency above is closed.

### Necessary ≠ sufficient

Closing this gate is the **necessary** prerequisite to charging, but it is **not sufficient**
by itself: billing, invoicing/payment collection, support load, and the commercial decision
to actually open the product to third parties are separate work that lives outside this
gate and may be done after it. Nothing in this section authorises charging; it only defines
the technical/legal/ops bar that must be met first.

## `PRODUCTION-READY` claim

**Not yet.** The service is a strong **candidate**: all local gates pass and every finding
from the readiness review has been addressed in code or documentation. Before claiming
`PRODUCTION-READY`, close at minimum: the dashboard production deploy (`eccos-0x0.9`, Better Auth
cutover with auth D1 + smoke) and the remaining data-lifecycle verification (restore drill). The
gateway deploy + smoke is already recorded in Gate 9; W-1 (dashboard auth) is closed by `eccos-0x0.4`.
it does **not** by itself permit charging third parties — the first paid customer gate above
(or a superseding decision) does.
