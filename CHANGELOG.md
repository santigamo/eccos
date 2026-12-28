# Changelog

## Unreleased

### Changes stay in the workspace on screen

- With another workspace opened in a second tab, saving the workspace's webhook, creating an API key, connecting a
  number, the notices and history switches, replaying held events, the platform's return address and paying acted on
  that other workspace. The console now changes nothing and asks to reload the page, as the history window, relay-only
  and health data already did.
- A tab left on the first workspace loads again when you come back to it, in the workspace you moved to. With an unsaved
  template or broadcast, the browser asks first. Before, half of the page changed and the rest did not, so an action
  could reach a number of the other workspace.
- The support copilot no longer opens on the other tab's workspace.
- A tab open since before this release is asked to reload once on those actions, and its copilot does not open.

### A forwarding URL needs a full domain

- An address pasted in part, such as `https://my-assistant`, is refused when you save it. It used to be saved, and every
  event sent to it failed. One already saved keeps failing until you change it.
- The console checks the address before saving and says what is wrong in the user's language.

### An erasure covers both forms of a number

- When Meta answers a send with another form of the number than the one typed (Brazil's ninth digit), erasing either
  form now erases both. Before, the incoming events under Meta's form stayed until their window passed, and so did the
  sends when the number was given as Meta writes it.

### Imported chat history goes to the webhook

- When a WhatsApp Business app number is connected with coexistence, the past chats Meta sends (up to 180 days, subject
  to what the business shares and to the workspace's conversation window) go to the forwarding target as signed
  `history_message` events, with no API call to make. New messages go first.
- Reply to none of them, and upsert by `(wabaId, messageId)`: a message can come twice, for example when its file's
  details arrive later. They are not in `GET /v1/wabas/{wabaId}/events` and never start the billing clock.
- A server that refuses them never holds up new messages. After three batches refused in a row, or 72 hours with no
  server, the history stops; the console's Webhooks page says how many messages did not arrive and sends them again.
- On for new workspaces, off for existing ones, with a switch in the console, under Webhooks. Turning it on sends what is
  already stored too. A number connected to Make, n8n or Zapier in the setup wizard gets none, and a relay-only
  workspace stores none.
- An erasure by phone number now also takes out of the queue the events under the wa_id Meta answered a send to that
  number with, when it differs from the number typed, and notes that wa_id as erased.
- On an existing install, deploy the gateway before the console: it adds one column to `accounts` and one to `messages`,
  with two indexes over the imported messages not sent. No stored row is rewritten.

### A WABA removed long ago leaves nothing to the next account

- A WABA removed before removals were recorded kept its data, and its forwarding URL, with nobody on record as its
  owner, and another account that connected it got them. That data is now deleted when an account connects the WABA for
  the first time. An account that reconnects its own WABA, or comes back within 30 days of removing it, keeps
  everything, as before.
- New operator call `recordWabaRemoval`: it records such a removal, so its data is deleted 30 days after it, or at
  once for a relay-only account, like any other (`docs/operations.md`, "Removing a WABA").
- **Upgrading an install from before accounts existed (August 2026):** connect each WABA to its account on an earlier
  release first. Connecting it on this one deletes the history it had, as nobody is on record as its owner.
- Registering a WABA with `POST /v1/accounts/{accountId}/wabas` keeps the forwarding URL sent with it, also when the
  WABA had an earlier owner. It used to be deleted with that owner's data.
- The `owner-mismatch` log line no longer appears for a removed WABA waiting for its 30 days.

### Broadcasts are kept for the whole content window after they finish

- A broadcast and its recipients are deleted when the content window (30 days by default) has passed since the broadcast
  finished, was cancelled or was halted. It used to count from its creation.
- A broadcast still running 97 days after it was created stops as `halted`, and the recipients not yet sent are
  `cancelled`. One waiting for a paused workspace used to wait, and be kept, with no limit.
- Its delivered, read and failed figures no longer drop when the events behind them pass the content window: they are
  recorded on the recipients first. The events are deleted when they were.

### Conversation history for 2, 5 or 10 years

- Settings offers three more windows for conversation history: 2, 5 and 10 years. The gateway already accepted them. A
  workspace that handles health data still keeps 90 days at most.

### The chat adapter downloads files on relay-only accounts with several numbers

- `@eccos/chat-adapter` sends its `phone_number_id` when it downloads a file. A relay-only workspace requires it when the
  WhatsApp account has several numbers, so those downloads failed. It needs a release of the adapter to reach npm.

### Template and number notices for every workspace

- The notices that a template was rejected, or that a number connected, disconnected or was suspended
  (`template_status`, `waba_connected`, `waba_disconnected`, `waba_suspended`, `waba_unsuspended`), are no
  longer only for platforms. New workspaces get them; existing ones turn them on in the console, under Webhooks.
  Platforms keep getting them always.
- A webhook in a new workspace must filter by `type`, since a batch can hold a notice instead of an event.
- A number connected to Make, n8n or Zapier in the setup wizard gets messages only, and saving that address discards
  the notices it had queued, held or failed. Addresses saved before this release are not marked: save them again in
  the wizard before the workspace turns the notices on.
- Connect sessions and the return origin still need the platform permission.
- On an existing install: deploy the gateway before the console. A console ahead of its gateway hides the switch,
  and an address it saves for Make, n8n or Zapier is not marked. Roll back in the reverse order.
- Deploy the console right after the gateway. While the gateway is ahead, also during a rollback, a new workspace has
  the notices on, but the older console shows no switch and does not mark the address it saves for Make, n8n or Zapier,
  so that flow gets notices. Once the new console is up, those addresses must be saved again in the wizard, or, while
  `/setup` shows the subscription screen instead, the notices turned off under Webhooks.

### Templates by API

- An account API key can create, edit and delete a WABA's templates (`POST /v1/wabas/{wabaId}/templates`,
  `POST` and `DELETE /v1/wabas/{wabaId}/templates/{templateId}`) and upload a header sample
  (`POST /v1/wabas/{wabaId}/template-samples`). The body is Meta's own template object, so quick replies, Flow
  buttons and carousels work. A delete removes one translation, never every language of the name.
- An edit or delete of a template that is not in the WABA is a `404` and changes nothing. These calls are refused
  when a send would be (`402`, `403`), and have a rate limit of their own, apart from messages.
- On an existing install, samples need `META_APP_ID` on the gateway; without it they answer `503`.

### An API read no longer hangs on a lost call

- A call inside the gateway sometimes got no answer for about 12 s, and an API read then ended in a `500`. A read with
  no answer in 3 s is now tried once more, and the first answer wins. Sends and other writes are never repeated.
- New log line `object_read_repeated`; `unhandled_error` also says whether Cloudflare calls the error retryable.

### A stopped broadcast leaves no recipient sending

- A recipient whose send was cut by a restart (a deploy does that) stayed `sending` forever, with its template values
  kept, when its broadcast was then cancelled or halted, or its WhatsApp account removed. It now ends as `unknown`,
  without the values, about a minute after the send started. A send still in flight settles as before, and nothing is
  sent twice.

### Template buttons take `https://` links only

- A template's URL button, and its example URL, must start with `https://` when the template is created, edited or
  duplicated, in the console, the MCP server and the gateway. Editing a template that already has an `http://` button
  asks for `https://` first. Listing and sending existing templates does not change.

### Templates with an image, a video or a document

- The console creates and edits templates with a media header: JPG or PNG up to 5 MB, MP4 up to 16 MB, PDF up to 16 MB.
  The file is a sample for Meta's reviewers. Editing or duplicating a template keeps the sample Meta already has.
- Sending such a template from the console (a test, a conversation, a scheduled send or a broadcast) takes a file as well
  as a public link. The file goes to Meta, which keeps it 30 days for that number; Eccos does not store it. The API
  still takes a link.
- A photo over 5 MB is made smaller in the browser instead of refused.
- The MCP server's `template_create` and `template_edit` take a `header` that copies the sample of an existing template.
- On an existing install: deploy the gateway, with `META_APP_ID` set, before the console and the MCP server, and roll
  back in the reverse order: an older gateway ignores the header, so an edit from the new console would remove it.

### Terms, privacy and analytics

- The site publishes the Eccos Cloud terms 1.1, with the data processing terms as their annex, and the privacy policy,
  in Spanish and English. Each version of the terms keeps a fixed address (`/terms/1.0`, `/terms/1.1`) and a PDF.
- The console no longer links the anonymous visit that led to a sign-up or sign-in to the user.

### Workspaces that handle health data

- When a connected number is in WhatsApp's health category, an owner is asked whether the workspace handles
  health data regularly, in a notice they can dismiss. Any owner can answer or change it in Settings, with or
  without such a number; the other roles see the answer.
- While the answer is yes, conversations are kept for 90 days at most: answering yes with a longer window asks
  for 30, 60 or 90 days, and the gateway refuses a longer one, or leaving relay-only with one
  (`health_data_retention_limit`). Settings lists for owners and admins which members have no two-factor.
  Messages, the API and forwarding are not affected.
- Conversation history can also be kept for 60 days, in any workspace.
- In every workspace with a conversation window, a removed WhatsApp account's conversations keep following it during
  the 30 days they are kept. This applies to accounts already removed when the gateway is deployed.
- Changing the conversation window is refused when the session has moved to another workspace in another tab.
- On an existing install: deploy the gateway before the console.

### Workspaces accept the contract

- With `CONTRACT_VERSION`, its URLs and its date set on the console, creating a workspace accepts that
  version (a line beside the button says so), and an owner of a workspace that has not accepted it is
  asked in a dialog: it can be closed until the date, and from then on it leaves only the ways to
  export data, open billing, switch workspace and sign out. One row per workspace and version in the auth
  D1. Off by default. On an existing install: state `"CONTRACT_VERSION": ""` in the console's
  production config, which the preflight now requires, and apply `0012_contract_acceptance.sql` before
  deploying the console (docs/deployment.md#contract).

### A note that asks why a customer cancelled

- Two hours after a customer cancels their subscription, and only if it is still cancelled, the
  workspace's owners and admins get a short personal note from Santi, in their language, asking what
  was missing. Once per subscription. On an existing install: sync the four `funnel-cancelled`
  templates, put them on the funnel key's allowlist, then deploy the console before the gateway
  (docs/auth-email-delivery.md).

### The MCP, promoted

- The console's sidebar carries a card, "Use Eccos from your AI", that opens a new `/ai-agents` page:
  this deployment's MCP server URL, the guides per assistant and a starter prompt to copy, in the
  four languages. Hidden per viewer.
- The landing has an "AI agents · MCP" section in the four languages (server URL and the same
  prompt, each with a copy button), and `llms.txt` and the JSON-LD name the MCP server.
- The sidebar's "In Meta" links show only once the workspace has a WhatsApp account; before that
  the connect flow links to the exact Meta screen each check needs.

### MCP: payments and API keys stay in the console

- `billing_link_create` is gone: no tool returns a checkout or billing portal link. When a
  subscription is needed, `billing_get`, `workspace_get`, `template_send_test`, `number_recheck`
  and `held_events_replay` name the console's Billing page (`<console origin>/billing`) for an
  owner or admin to open, and `billing_get` confirms once they have.
- `api_key_create` drops `delivery: "inline"`: it only makes a one-time claim, so no result ever
  carries the key. An agent that can neither run the claim's command nor hand over its link sends
  the person to the console's API keys page. The consent page's `eccos:administer` copy says so in
  the four languages. Both changes follow ChatGPT's directory rules (no checkout links, no secrets
  in tool results) and the MCP no longer reaches `issueApiKey`, `startCheckout` or
  `openBillingPortal`.

### Support copilot in the console

- Behind `COPILOT_ENABLED`, the console loads the Avisso widget for signed-in users in a workspace,
  identifies them by user id with a server-side HMAC, hands the copilot host tokens from
  `POST /api/copilot/token`, and resets it on sign-out and workspace switch. "Ask the copilot" opens
  it from the connect wizard's stuck step, its fix cards and Meta's unknown codes, and from the
  blocked number notice. Every secret the console shows carries `data-avisso-mask`, which the
  widget's screenshot covers. Set `AVISSO_ORIGIN`, `AVISSO_WEBSITE_TOKEN` and the `AVISSO_HMAC_SECRET`
  secret before turning it on (docs/deployment.md, "Support copilot"). With the flag off nothing
  changes.

### Proactive alerts

- The gateway's cron raises an alert when Meta blocks a number's sends (`SEND_BLOCK_CODE_LIST`),
  when `#131005` outlives WhatsApp's 24 h restriction or comes without the echo burst behind one,
  when the forwarding target keeps refusing, when a WABA is disconnected or failed, and after two
  failed connect attempts. Each is a banner above every console page (linking to the fix,
  dismissible by members who may operate) and one `funnel-alert` email, at most once per WABA and
  category every 7 days. Off until the gateway's `PROACTIVE_ALERTS_ENABLED` is `"true"`; see
  docs/operations.md, "Proactive alerts".
- Deploy in this order: the gateway with `"PROACTIVE_ALERTS_ENABLED": "false"` stated in
  `apps/gateway/wrangler.production.jsonc` (the preflight refuses a billing config without it), then
  the console, then the four `funnel-alert` templates and the funnel key's allowlist in Reccado, then
  flip the flag to `"true"`.

### Support copilot route

- `apps/mcp` serves `/copilot-mcp` for the support copilot's host: a closed tool list
  (`copilot_context_get`, `copilot_playbook_get`, `copilot_verify`, `number_recheck`,
  `webhook_resubscribe`, `deliveries_retry_failed`, `held_events_replay`, `template_send_test`),
  results as codes only, no CORS. The console mints its `copilot+jwt` host token at
  `POST /api/copilot/token` behind `COPILOT_ENABLED` and a per-account quota, and verifies it in
  `ConsoleRPC.authorizeCopilot` (docs/auth-tenancy-contract.md, "Support copilot"). Apply
  `0010_copilot_session.sql` before deploying the console.

### MCP documentation and deploy

- docs.eccos.chat has an **AI agents (MCP)** section: what an agent can and cannot do, the scopes
  and what each covers today, approving sensitive actions, claiming an API key, what reaches the
  model provider, revoking, rate limits, and the tool catalog. `apps/mcp/tests/worker/docs-catalog.spec.ts`
  fails when the catalog and the shipped tools differ.
- The client guides (Claude, ChatGPT, Claude Code, Codex) moved from `docs/mcp/` into that section.
- `scripts/deploy-mcp.sh` (`bun run deploy` in `apps/mcp`) deploys the MCP server from a gitignored
  `apps/mcp/wrangler.production.jsonc`. `scripts/check-production-config.ts --mcp` checks it against
  the console's `MCP_RESOURCE` and origin, the service bindings, its route and its rate limit
  namespace. `docs/deployment.md` has its section and the deploy order.

### MCP message and delivery tools

- New `messages_list` (view): one WABA's inbound events or outbound sends, newest first, filtered
  by direction, wamid, status, type, phone, customer and time, with a cursor. Outbound rows carry
  Meta's status trail and error code with a static title, never Meta's free text; inbound rows the
  forward that carried them.
- New `deliveries_list` and `delivery_get` (view): the webhook forwarding queue, with attempts, the
  last HTTP status, an error class (`http_error`, `timeout`, `unreachable`) and the event types per
  batch. New `delivery_retry` and `deliveries_retry_failed` (operate) and `held_events_replay`
  (administer), each audited. The gateway's `retryDelivery` refuses a held delivery (`code: "held"`),
  so only `held_events_replay` releases what a paused workspace held; `deliveries_retry_failed`
  takes at most 30 days.
- Metadata only: no message text, captions, media links, template parameters or payloads reach the
  agent.
- `template_send_test` points to `messages_list`; `number_health_get` points a failed batch to
  `deliveries_list` with `status: failed`, forwards waiting on retries to `deliveries_list`, and
  failing sends to `messages_list`.
- `forwardFailure` moved to `@eccos/gateway-contract/forward-failure`, shared by the health report
  and the delivery tools.

### MCP tool surface, before any client integrates

- Renamed, noun first: `billing_link_create`, `connect_link_get`, `number_health_get`,
  `number_reference_set`. `template_send_test` takes `name` and `language`, like every other
  template tool.
- Every success result carries `detail` and `nextTool`, and names only tools the connection may
  call, every action they need included. `template_create` and `template_edit` say it in `detail`
  (was `next`); `webhook_resubscribe`, `api_key_create` and `api_key_revoke` too (was `message`).
- `numbers_list` advises by disconnection reason: an `account_disabled` WABA comes back on its own
  when Meta lifts the ban, an `account_deleted` one cannot be reconnected. It filters by
  `reference` and `status`.
- `templates_list` pages through Meta's list (`after`, `nextCursor`; `truncated` is gone) and
  filters by name at Meta; `template_send_test` finds its template by name past the first 100.
  `GatewayRPC.listTemplates` takes an optional `{ after, name }`.
- A tool beyond the person's role is refused as an audited tool error before any scope challenge,
  so a viewer is no longer sent to consent again. Audit lines carry the WABA a call resolved and
  the template id `template_create` made; `connect_session_create` is audited.
- The server sends `instructions`; annotations match what each tool does (`workspace_get` reads
  Meta); descriptions are shorter, and a test caps `tools/list` (49,534 to 41,669 characters).
- `MCP_SCOPES` in `packages/console-contract` is the one list of grantable scopes.

### MCP webhook and API key tools

- New `webhook_get` (operate): the webhook URL in force for a WABA and whether it is the WABA's own
  or the account's (`source`), whether a signing secret is set, and the last forward; never the
  secret. New `webhook_resubscribe` (configure, behind approval): redoes the Meta subscription.
- New `api_keys_list`, `api_key_create` and `api_key_revoke` (administer; create and revoke behind
  approval). A new key comes back as a one-time claim (`claimUrl`, and a command that writes
  `ECCOS_API_KEY` to `.env`); `delivery: "inline"` returns it in the result instead.
- No tool sets the webhook or its signing secret (decision eccos-sqtv.3): agents are pointed to the
  console's Webhooks screen. No agent action may create a signing-secret claim.
- `workspace_get` checks the webhook and template steps on every active WABA and names the ones
  missing; a blocked step names no tool. `number_health_get` serves a disconnected WABA and says it can no
  longer send. A rate-limited `/mcp` request gets a JSON-RPC error.
- Client guides (now at docs.eccos.chat/mcp).

### The platform sets its own return origin

- The operator now only decides which accounts are platforms: `GatewayRPC.setPlatformEnabled(accountId,
  enabled)` (operator-only) replaces `setPlatformReturnOrigin` on the operator surface. An account
  that already had a return origin stays a platform.
- The platform sets its connect sessions' return origin itself, in the console's Webhooks screen
  (owners and admins; changing or removing one takes a fresh two-factor code; audit line
  `platform_return_origin_write`, without the origin). Never on `/v1` nor an MCP tool. The rules are
  unchanged: exactly `https://host[:port]`, checked at creation and again on return.
- A platform with no return origin: `POST /v1/connect-sessions` and `connect_session_create` answer
  `400 return_origin_not_set`. Notices need only the permission, so they flow either way.

### MCP platform tools

- `numbers_list` gives each WABA its `reference`, `reason` code and `sessionId`, as `GET /v1/wabas`
  does. `number_health_get` reports health as `GET /v1/wabas/{wabaId}/health` does: `reason`, `target`
  (`waba`, `account` or null), `lastForward`, `held`, `sendState`, `blockCode`, `bulkPause` and
  `quality`, next to its counters; never a URL or a secret. A WABA with no webhook is now
  `degraded` (`no_target`).
- New `number_reference_set` (configure): fills an empty reference; another one is refused, as `PATCH
  /v1/wabas/{wabaId}` answers `409`.
- New `connect_session_create` (administer, behind approval like `connect_link_create`): `POST
  /v1/connect-sessions` for a workspace with the platform permission, with the same `returnUrl` and
  suspension rules.
- `workspace_get` and `template_send_test` no longer name a `webhook_set` tool, which never
  shipped: they point to the console's Webhooks screen. There is no webhook or number removal tool.
- `GatewayRPC` gains `listWabas`, `setWabaReference`, `getWabaHealth` and `startConnectSession`,
  sharing the platform API's code.

### Numbers added to a connected WABA are adopted

- A number added to an active WABA after onboarding no longer loses its messages: the webhook holds
  them, reads the WABA's numbers from Meta (at most once per 15 minutes per WABA), adopts the new
  ones the plan allows, and delivers what it held. The platform gets `waba_connected` with the new
  `phones` (no `sessionId`). A number Meta does not list, or past the plan, is still ignored as
  `phone_not_registered`, and alerts ops once a day.

### Held webhooks and provisioning races

- A batch held for a WABA that is not active is held once when Meta resends the webhook after a
  5xx, so the retry no longer counts toward the 5000-event cap. Held rows gain `batch_hash`, added
  on each Durable Object's next start.
- A reconnect that finishes after a number added in WhatsApp Manager was adopted keeps that number
  instead of dropping it.
- A new Embedded Signup of a WABA still provisioning keeps the lease of the attempt in flight and
  starts after it, as a reconnect of an active WABA already did, so two attempts never overlap.

### Template status notices, bulk pause for reputation, account suspension

- The forwarded body can now hold a `template_status` notice (`{ at, templateId, name, language,
  status, reason? }`) when Meta approves, rejects, pauses, disables or flags a template, from Meta's
  `message_template_status_update` field. It never pauses anything and never activates the account.
- The daily Meta check also reads each WABA's numbers' quality rating and messaging limit tier.
  `GET /v1/wabas/{wabaId}/health` fills `quality` (per number `{ phoneNumberId, rating, limit,
  updatedAt }`, null before the first read) and adds `bulkPause`, and the reasons
  `account_suspended` and `bulk_paused`.
- A WABA's broadcasts and scheduled sends pause on a number rated `RED` (`quality_red`, lifted by
  the next read with none `RED`) or on Meta's error `368` (`meta_368`, lifted by the operator). New
  ones answer `409 bulk_paused`; running ones wait instead of ending. Error `368` no longer halts a
  broadcast nor fails a scheduled send. A delivered status never lifts a pause.
- An operator can suspend an account (`GatewayRPC.setAccountSuspension`), independently of billing:
  sends answer `403 account_suspended`, forwarding is held, and no number can be connected: every
  connect path refuses before exchanging Meta's code.
- Meta's `account_alerts` are logged with ids and enums only; `CRITICAL` and `WARNING` ones alert
  the operator.

### Connect sessions, platform notices, and reconnects that keep a number live

- `POST /v1/connect-sessions { reference, returnUrl }` answers `{ url, sessionId, expiresAt }`: a
  one-time Embedded Signup link (2 hours) for a platform's customer. The customer comes back to
  `returnUrl?session=<sessionId>[&connectError=<code>]`. It needs the operator's platform permission
  (`GatewayRPC.setPlatformReturnOrigin`, operator-only), and `returnUrl` must be https on exactly
  that origin, checked again when the browser comes back. Every WABA the session connects gets its
  `reference` unless it has one; `GET /v1/wabas` gains `sessionId`.
- On an account with the platform permission, the forwarded body can now hold an Eccos notice, in
  a batch of its own: `waba_connected` (`{ at, reference, sessionId?, referenceConflict?, phones }`,
  when a WABA becomes ready) and `waba_disconnected` (`{ at, reason }`, when Meta removes access).
  Other accounts never get them. They never count as the account's activation and are not stored
  as events; one WABA's arrive in order.
- Reconnecting an active WABA keeps it `active`: it keeps sending, receiving and its capabilities on
  what it had while the new connection is provisioned, and switches once that succeeds; its session
  and `CONNECTED_AT` change only then. A reconnect with what the WABA already has provisions nothing
  again, and a disconnection meanwhile drops the reconnect.
- The console's return URL no longer travels in an `eccos_connect_return` cookie: a used connect
  state keeps it until the state expires.

### WABA health by API; listing reasons are codes

- `GET /v1/wabas/{wabaId}/health` answers one owned WABA's health from Eccos's own state, with no
  call to Meta: connection `status`, forwarding `target` (`waba`, `account` or null), the newest
  forward, `held` events, `sendState` and `blockCode`; `quality` stays null for now. It is never
  `healthy` without a target.
- `GET /v1/wabas` and `PATCH /v1/wabas/{wabaId}` now give `reason` as a stable code
  (`awaiting_phone_number`, `meta_subscription_failed`, `setup_failed`...) instead of the operator
  sentence stored for a failed setup. Meta's disconnect causes are unchanged.
- The console's Numbers table shows each WABA's platform reference, read-only.

### Forwarded webhooks carry `wabaId`; WABAs listed by API

- The forwarded body is now `{ "wabaId": "...", "events": [...] }`. A receiver that rejects unknown
  top-level keys must accept `wabaId`. `x-idempotency-key` is an opaque per-batch key (it stays the
  hash of the stored `{ events }` batch, so it no longer equals a hash of the raw body); the
  signature still covers the raw body.
- `GET /v1/wabas?reference=&phoneNumberId=` lists the account's WABAs in every status, and
  `PATCH /v1/wabas/{wabaId}` fills an empty platform `reference` (`409 reference_conflict` once set).

### Test sending reads its reply by message id (deploy the gateway first)

- `GatewayRPC` gains `readOutboundMessage(org, { messageId })`: one outbound row and its trail by
  the id Meta returned for it, or null. It refuses a WABA the account does not own.
- Test sending and the setup wizard's inbox test wait on that row instead of the WABA's newest
  50 sends, so a sibling phone's broadcast no longer ends the wait with "Meta hasn't confirmed
  delivery yet."

### Operator lists past 100 rows

- `listOutbound` and `listInbound` no longer fail with `too many SQL variables` when a page holds
  more than 100 rows (the operator maximum is 200). Every statement that took one variable per id
  now binds the ids as a single JSON array, so the Durable Object limit of 100 variables no longer
  applies.

### Status health from live signals (deploy the gateway first)

- `health` no longer reads lifetime totals: one failed send, one old dead letter or held events
  with no forwarding target no longer leave Status `Degraded` or `Unhealthy` for weeks. It is
  `unhealthy` while the forwarding circuit is open or the latest finished delivery (within 24 h)
  failed, and `degraded` after 3 forwarding failures in a row, a pending delivery still failing
  after 5 minutes, or at least 3 transient send failures making up 25% of the last hour's sends.
  Recipient, window and template errors never count. See `docs/operations.md`, "Status health".
- `GatewayStatus` gains optional `signals` (`reason`, `failedBatchAt`, `transientFailedLastHour`,
  `retryableFailed`); existing fields are unchanged.
- The Status page shows one banner per reason, a neutral line for dead letters that can still be
  retried, failed counts in muted ink while healthy, and a link to `/numbers` when the number is
  `send_blocked` or `disconnected`.
- Durable Object migration: three partial indexes (`idx_deliveries_finished`,
  `idx_deliveries_retryable`, `idx_outbound_failed`), created on each object's next start.

### The console shows what each number can do

- Numbers tags each number by readiness: `Active` only once Meta has delivered one of its sends,
  `Sending not verified` (amber with the `#10` hint when Meta refused its history import), or
  `Send blocked` with Meta's reason. Each row reads Receive · Send · History and offers its next
  step.
- **Test sending** (`/numbers?test=<phoneNumberId>`): message the number from another phone with a
  code from a QR, send one reply, and the number is verified when Meta reports it delivered. A
  blocked number opens on the fix in Meta. A new number whose history import Meta refused with
  `#10` goes there straight from the connect flow.
- Broadcasts and Scheduled say when the number cannot send in bulk yet, with the way to fix it, and
  disable New broadcast and Schedule a send. Held scheduled sends read `Held` and why.
- Test sending stops waiting after 10 minutes without the coded message, or 2 minutes without
  Meta's receipt, and offers Try again; neither marks the number. It only answers a message
  written to the phone under test, so on a WABA with several phones the reply goes out from the
  right one. A broadcast or scheduled send refused for the number links straight to its sheet.
- Test sending leads with text: send the shown code to the number from another phone, with Copy
  buttons; the QR is an optional shortcut. A number that already has customers writing is pointed
  at Conversations, where one delivered reply verifies it.

### What a number has proven it can do (deploy the gateway first)

- Every WABA now carries `capabilities` (receive, send, import) and one `readiness` word
  (`pending`, `failed`, `disconnected`, `send_blocked`, `send_unverified`, `ready`) on
  `listAccountResources` and the MCP `numbers_list`. Receiving is verified by the first inbound
  message or echo; sending only when Meta delivers or reads one of Eccos's own sends, and it is
  blocked by a refusal with `10`, `2593184`, `131042`, `131031` or `368`, at once or on a `failed`
  status. A reconnect starts over.
- Single sends are never refused for it: `POST /messages` answers `X-Eccos-Send-State` and
  `sendState` in its 200 body, and the console's send results carry `sendState`.
- Broadcasts and scheduled sends need a verified number: creating one answers `409`
  `send_not_verified` or `send_blocked` (the console gets the same codes). A pending scheduled send
  that falls due meanwhile is held with `heldReason` and goes out once the number is verified, or
  expires; a running broadcast halts when the number is blocked.
- Control-plane migration: five `wabas` columns (`receive_verified_at`, `send_state`,
  `send_changed_at`, `send_block_code`, `send_suspect`) and one `scheduled_sends` column
  (`held_reason`), added on each Durable Object's next start. Existing WABAs start `unverified`:
  run `bun run ops:capabilities` after the deploy and `--apply` the evidence-backed values (see
  `docs/operations.md`, "Number capabilities").

### Numbers Meta took away (deploy the gateway first)

- A WABA can now be **`disconnected`**: Meta's `account_update` webhook (`ACCOUNT_DELETED`, a
  `DISABLED_UPDATE` ban, and partner events that name this app) marks it at once, and the cron reads
  each active WABA from Graph about once a day and marks it after two definitive refusals in a row.
  Several refusals in one run count for nothing and alert the operator once. A disconnected WABA
  still receives and forwards; only its sends stop. It stays billed until removed. Every
  `account_update` is now logged (`webhook_account_update`) instead of `webhook_ignored`. The
  console shows the reason with Re-check, Reconnect and Remove; the MCP `numbers_list` reports it.
- Owners and admins **remove a number** themselves on Numbers (with step-up). Removing (console or
  operator) now also drops the app's Meta webhook subscription, best effort, and cancels the WABA's
  pending scheduled sends and running broadcasts. Its data is kept for 30 days, then purged; another
  account provisioning the same WABA deletes it at once, forwarding config included. See
  `docs/operations.md`.
- Control-plane migration: five `wabas` columns (`disconnected_at`, `disconnect_reason`,
  `meta_check_next_at`, `meta_check_failures`, `reinstated_at`) and two tables (`waba_removals`,
  `meta_check_state`), added on the Durable Object's next start. The console calls the new
  `GatewayRPC.removeAccountWaba`, so deploy the gateway before the console.

### Coexistence onboarding

- A permission refusal from Meta on a coexistence sync (`#10`, `#200`-`#299`), like `2593107` and
  `2593109`, now settles that sync instead of failing the number: it is recorded as
  `unavailable:not_permitted` with Meta's code and message, and the number goes `active` with its
  held webhooks released. Throttling, token errors, Meta's own errors and `2593108` still leave the
  sync unconfirmed (`apps/gateway/src/meta/graph-error.ts`).
- The contacts and history syncs are now independent: history, the one with Meta's 24-hour
  window, is issued even when contacts was refused or left in doubt, including on a re-check of a
  WABA that failed before this change.
- The console says what happened to each import and what the customer keeps, and an Embedded
  Signup refused as `owned` names the user's own workspace that holds the number, with a button to
  open it. **Deploy the gateway first**; an older gateway only gives the generic `owned` text. No
  migration.

### Operator alerts

- The daily Telegram census is gone, and with it the daily token check and expiry warnings.
  Telegram now gets only the dropped-inbound and Graph 190 alerts; one customer's delivery
  problems are in the logs (`docs/observability.md`, Queries).

### Console auth dependency

- `better-auth` 1.7.14 → 1.7.27 (exact pin, `apps/dashboard` and `packages/auth-baseline`). Clears the
  advisory batch fixed in 1.7.16. Two touch features the console uses: organization invitations with
  a padded role name (GHSA-c85h-5mrr-mgx4) and invitations accepted by an unverified account
  (GHSA-fmh4-wcc4-5jm3). **No auth D1 migration is needed**: the shipped
  `apps/dashboard/migrations` already match the 1.7.27 schema.

### Self-hosting the console (action required)

- **`BETTER_AUTH_URL` is now required on a public host.** The console no longer hard-codes
  `app.eccos.chat`: it answers only the host in `BETTER_AUTH_URL` and trusts only that origin.
  Unset, every public request gets `403`. Set it to your console's HTTPS origin **before** deploying
  this version, and drop any local patch to the host allowlist.
- **Deploy the gateway first.** The API-key snippet on the API keys page now shows the gateway's own
  `GATEWAY_PUBLIC_URL` (new `GatewayRPC.getPublicOrigin()`); against an older gateway it shows a
  `<GATEWAY_URL>` placeholder.
- **Deploy the gateway first** for workspace rename too: the console calls the new
  `GatewayRPC.setAccountName()` after renaming a workspace. Against an older gateway the rename
  still succeeds in the console, but the gateway's account name keeps the old value (reported to
  Sentry, not retried), so the Overview's account name drifts.
- **Link previews** (`og:url`, `og:image`) use the host that served the page.

### Production config out of the public templates

- `apps/{gateway,dashboard}/wrangler.jsonc` are now neutral templates with `keep_vars: true`:
  no routes, a placeholder D1 id, and no `GATEWAY_PUBLIC_URL`, Meta identifiers or analytics vars.
  Plain deploys keep the values already set on your Workers.
- `bun run deploy` (root) and `scripts/deploy-dashboard.sh` now read a gitignored
  `wrangler.production.jsonc` in each app and refuse to deploy if it is missing or inconsistent
  (`scripts/check-production-config.ts`). Copy your populated configs there before using them.
- Worker names, Durable Object migrations and jurisdiction are unchanged. See the
  [upgrade note](./docs/deployment.md#upgrade-note--existing-self-hosters).

### Forwarded events

- `reply` and inbound `message` now carry `referral` when the customer wrote from a
  click-to-WhatsApp ad: Meta's `referral` camel-cased, including `ctwaClid` (absent for WhatsApp
  Status ads) and `welcomeMessage`. Additive: events without one are unchanged. Thanks to
  @ericviniciusrota-ui (#97, #108).
- `message_echo` now carries `payload` when a quick-reply or interactive button is tapped in the
  WhatsApp Business app (coexistence). Additive: the field was dropped before.
- `GET /v1/wabas/{wabaId}/templates` now asks Meta for `id`, `name`, `language`, `status`,
  `category` and `components` explicitly, instead of relying on Meta's default fields.

### Business-scoped user IDs (BSUIDs)

Meta now names some WhatsApp users by a business-scoped user id (BSUID, e.g.
`US.13491208655302741918`, or `US.ENT.…` for a parent BSUID) and withholds their phone number.

- **Forwarded events (additive, check your validation):** `reply` / `message` carry `fromUserId`
  and `echo` / `message_echo` carry `toUserId` whenever Meta sends a BSUID. When Meta withholds the
  number, `from` / `to` is the BSUID instead of a phone number. A subscriber that validates
  `from` / `to` as E.164 must accept a BSUID too.
- **Send (Workers):** `POST /v1/wabas/<id>/messages` and the console sends accept `to` as a phone
  number or a BSUID; a BSUID is sent to Meta as `recipient`. The public route also takes Meta's own
  `recipient` (a BSUID) when `to` is absent; if both are sent, `to` wins. Any other recipient is now
  a `400` (previously anything of 5+ characters was passed to Meta). Meta refuses one-tap, zero-tap and
  copy-code authentication templates to a BSUID (error `131062`).
- **Erasure (Workers):** `POST /v1/wabas/<id>/privacy/erasure` accepts a BSUID in `phone`.
- **History sync:** app-state contacts that Meta sends with only a BSUID are now stored.
