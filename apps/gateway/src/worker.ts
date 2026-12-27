import { Hono, type Context } from "hono";
import * as Sentry from "@sentry/cloudflare";
import { getGatewayStubForWaba } from "./gateway-stub";
import { FILE_HEADERS, getMedia } from "./media-store";
import { releaseHeldBatches } from "./held-webhooks";
import { connectRoutes } from "./routes/connect";
import { constantTimeEqual, verifyMetaSignature } from "@eccos/core/signature";
import { scrubReport } from "@eccos/core/scrub";
import {
  parseMetaEchoesBatches,
  parseMetaWebhookBatches,
  type MetaWebhookBatch,
} from "@eccos/core/parser";
import { isBsuid } from "@eccos/core/bsuid";
import { markRead, metaErrorCodes, sendMessage, sendOutcomeUnknown } from "@eccos/core/send";
import { findTemplate, listTemplates, TEMPLATE_FIELDS } from "@eccos/core/templates";
import { authenticateRequest, extractApiKey, type RequestAccount } from "./tenant-auth";
import { getAppConfig, tenantConfig } from "./tenant-config";
import { watchGraph } from "./token-health";
import { objectErrorFlags, repeatRead } from "./repeat-read";
import { withTimeout } from "./with-timeout";
import { getControlPlaneStub as getControlPlane } from "./control-plane-stub";
import {
  PHONE_NUMBER_ID_PATTERN,
  WABA_ID_PATTERN,
  type AccountWaba,
  type WabaAccess,
} from "./control-plane";
import { parseWabaReference } from "./waba-reference";
import { openConnectSession, platformWaba, setReference } from "./platform-api";
import { scanProactiveAlerts } from "./proactive-alert-scan";
import { readWabaHealth } from "./waba-health";
import { bulkRefusal, sendBlockCode } from "./capabilities";
import { eventCounts, messageDrops, webhookShape, webhookWabaIds, type MessageDrops } from "./webhook-diagnostics";
import { isIdempotencyKey, sendBodyHash, validateSubscriberUrl } from "./gateway";
import type { EraseByPhoneResult } from "@eccos/gateway-contract";
import { parseEventsQuery } from "./events-query";
import { exportStream } from "./export-stream";
import { exportCooldownMs } from "./export-usage";
import { isSubscriptionRequired, SEND_REFUSED_ERROR, SUBSCRIPTION_REQUIRED } from "./connect-policy";
import { reconcileWabaPhones } from "./phone-reconcile";
import { reconcilePendingWabas, reconcileWaba } from "./provisioning";
import { openLiveMedia } from "./relay-media";
import { RELAY_ONLY, isRelayOnly, refusesHistorySharing, type StorageStamp } from "./relay-storage";
import { sha256Hex } from "./encoding";
import { syncCapturesByWaba } from "./sync-capture";
import { parseAccountUpdates } from "@eccos/core/account-update";
import { parseAccountAlerts } from "@eccos/core/account-alerts";
import { parseTemplateStatusUpdates } from "@eccos/core/template-status";
import { ACCOUNT_SUSPENDED, SUSPENDED_SEND_ERROR, isAccountSuspended } from "./account-suspension";
import { WABA_SUSPENDED, WABA_SUSPENDED_SEND_ERROR } from "./waba-suspension";
import { sendOpsAlert } from "./ops-alert";
import { checkActiveWabas, checkWaba } from "./meta-check";
import { runRetentionPasses } from "./retention-pass";
import { runStoragePurges } from "./storage-mode";
import { purgeRemovedWabas } from "./waba-purge";
import { isWabaPurging } from "./waba-removals";
import { EccosGateway as Gateway } from "./gateway";
import { EccosControlPlane as ControlPlane } from "./control-plane";
import { sentryOptions } from "./sentry";
import { checkReadRate, checkSendRate, sendRatePerMinute } from "./send-rate-limit";
import {
  MAX_BROADCAST_BODY_BYTES,
  parseBroadcastRequest,
  parseStoredError,
  RECIPIENT_STATUSES,
  type RecipientStatus,
} from "./broadcasts";
import { startBroadcast, type BroadcastStart } from "./broadcast-start";
import {
  MAX_SCHEDULED_BODY_BYTES,
  parseScheduledRequest,
  SCHEDULE_KEY,
  SCHEDULED_STATUSES,
  type ScheduledSend,
  type ScheduledStatus,
} from "./scheduled";

export const EccosGateway = Sentry.instrumentDurableObjectWithSentry(sentryOptions, Gateway);
export type EccosGateway = Gateway;
export const EccosControlPlane = Sentry.instrumentDurableObjectWithSentry(sentryOptions, ControlPlane);
export type EccosControlPlane = ControlPlane;
export { GatewayRPC } from "./rpc";

type Bindings = Env;
type AppContext = Context<{ Bindings: Bindings; Variables: { account: RequestAccount } }>;

const app = new Hono<{ Bindings: Bindings; Variables: { account: RequestAccount } }>();

app.route("/", connectRoutes());

function requestedWabaId(c: { req: { param(name: string): string } }): string {
  const wabaId = c.req.param("wabaId");
  if (!wabaId) throw new Error("WABA route is required");
  return wabaId;
}

function accountIdParam(c: { req: { param(name: string): string } }): string {
  const accountId = c.req.param("accountId") ?? "";
  if (!accountId) throw new Error("account route is required");
  return accountId;
}

/** Ownership only, whatever the WABA's status: erasure and export must reach the content
 * held while it is not active. */
async function ownsWaba(env: Bindings, account: RequestAccount, wabaId: string): Promise<boolean> {
  return repeatRead("ownsWaba", () => getControlPlane(env).ownsWaba(account.accountId, wabaId));
}

/** As {@link ownsWaba}, for what depends on the storage mode; null when the WABA is not the account's. */
async function ownedAccess(env: Bindings, account: RequestAccount, wabaId: string): Promise<WabaAccess | null> {
  const waba = await repeatRead("getWabaById", () => getControlPlane(env).getWabaById(wabaId));
  return waba?.accountId === account.accountId ? waba : null;
}

async function ownedWaba(
  env: Bindings,
  account: RequestAccount,
  wabaId: string,
): Promise<AccountWaba | null> {
  return repeatRead("getWaba", () => getControlPlane(env).getWaba(account.accountId, wabaId));
}

/** What a send gets, with HTTP 402, while the account's billing status blocks sends. */
const SEND_REFUSED = { ok: false, error: SEND_REFUSED_ERROR, code: SUBSCRIPTION_REQUIRED } as const;

/** What a send gets, with HTTP 403, while the operator suspends the account. */
const SEND_SUSPENDED = { ok: false, error: SUSPENDED_SEND_ERROR, code: ACCOUNT_SUSPENDED } as const;

/** As above, while the operator suspends this WABA alone. */
const SEND_WABA_SUSPENDED = { ok: false, error: WABA_SUSPENDED_SEND_ERROR, code: WABA_SUSPENDED } as const;

/** New broadcasts and scheduled sends while the WABA's bulk sends are paused (`bulk-pause.ts`). */
function bulkPaused(c: AppContext, waba: AccountWaba): Response | null {
  return waba.bulkPause ? c.json({ ok: false, error: "bulk_paused", reason: waba.bulkPause }, 409) : null;
}

/** What needs stored content, in an account that keeps none (`relay-storage.ts`). */
function relayOnly(c: AppContext, cid: string, event: string, wabaId: string, storage: StorageStamp): Response | null {
  if (!isRelayOnly(storage)) return null;
  logEvent(event, cid, 409, { wabaId, reason: RELAY_ONLY });
  return c.json({ ok: false, error: RELAY_ONLY }, 409);
}

const SEND_STATE_HEADER = "X-Eccos-Send-State";

/** Broadcasts and scheduled sends need a number Meta has delivered for: 409 otherwise. */
function bulkRefused(c: AppContext, waba: AccountWaba): Response | null {
  const refusal = bulkRefusal(waba.sendState);
  if (!refusal) return null;
  c.header(SEND_STATE_HEADER, waba.sendState);
  return c.json({ ok: false, error: refusal, sendState: waba.sendState }, 409);
}

function mergeBatches(batches: MetaWebhookBatch[]): MetaWebhookBatch[] {
  const merged = new Map<string, MetaWebhookBatch>();
  for (const batch of batches) {
    const key = `${batch.wabaId}\u0000${batch.phoneNumberId ?? ""}`;
    const existing = merged.get(key);
    if (existing) existing.events.push(...batch.events);
    else merged.set(key, { ...batch, events: [...batch.events] });
  }
  return [...merged.values()];
}

function isAdminRequest(path: string): boolean {
  return (
    path === "/v1/accounts" ||
    /^\/v1\/accounts\/[^/]+\/keys$/.test(path) ||
    /^\/v1\/accounts\/[^/]+\/keys\/[^/]+\/revoke$/.test(path) ||
    /^\/v1\/accounts\/[^/]+\/wabas$/.test(path) ||
    /^\/v1\/accounts\/[^/]+\/wabas\/[^/]+\/reconcile$/.test(path)
  );
}

/** Resolves the target phone for a send: the URL selector wins, falling back to
 * the body `phone_number_id`. Returns null when no selector is present (only
 * legal for single-phone WABAs — enforced by the caller). */
function phoneSelector(
  c: { req: { param(name: string): string } },
  body: Record<string, unknown>,
): { phoneNumberId: string | null } {
  const phonePath = c.req.param("phoneNumberId")?.trim() || null;
  const phoneBody = typeof body.phone_number_id === "string" ? body.phone_number_id.trim() || null : null;
  if (phonePath && phoneBody && phonePath !== phoneBody) throw new Error("phone selector mismatch");
  return { phoneNumberId: phonePath ?? phoneBody };
}

// --- Structured logging ------------------------------------------------------
//
// Minimal single-line JSON logs, one per notable route outcome, viewable via
// `wrangler tail` or the Cloudflare dashboard (Workers Logs / observability is
// already enabled in wrangler.jsonc). Every line carries a correlation id so a
// single request can be traced across log lines even without a log pipeline.
//
// SAFETY: `meta` may only carry ids, counts, booleans, and enum-like strings
// (event types, HTTP methods, key names). Never pass message bodies, full
// phone numbers, tokens, API keys, or signatures — see CLAUDE.md ("never log
// or write secrets").
type LogMeta = Record<string, string | number | boolean | null | undefined>;

/** `cf-ray` ties a log line back to the edge request Cloudflare already tracks;
 * falls back to a random id for local/dev requests where the header is absent. */
function correlationId(c: { req: { header(name: string): string | undefined } }): string {
  return c.req.header("cf-ray") ?? crypto.randomUUID();
}

function logEvent(event: string, cid: string, status: number, meta: LogMeta = {}): void {
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
  console.log(
    JSON.stringify({ time: new Date().toISOString(), level, event, correlationId: cid, status, ...meta }),
  );
}

function noStore(c: { header(name: string, value: string): void }): void {
  c.header("Cache-Control", "no-store");
}

app.onError((error, c) => {
  Sentry.captureException(error);
  const path = new URL(c.req.url).pathname;
  const webhook = path === "/webhooks/meta";
  logEvent("unhandled_error", correlationId(c), webhook ? 200 : 500, {
    path,
    errorType: error instanceof Error ? error.name : "unknown",
    ...objectErrorFlags(error),
  });
  if (webhook) return c.json({ ok: true, received: 0 }, 200);
  return c.json({ ok: false, error: "internal error" }, 500);
});

app.get("/health", (c) => c.json({ ok: true, name: "eccos", version: "0.1.0" }));

// --- Readiness ----------------------------------------------------------------
//
// `/health` above is a pure liveness check: no I/O, always 200 while the
// Worker process is alive, safe for tight LB/uptime polling. `/ready`
// additionally confirms the gateway can actually serve traffic:
//   - the control plane (Durable Object) responds to a cheap RPC call, and
//   - the app-level Meta signature/verify secrets are present (booleans + key
//     names only — never values).
// The deployment is account-scoped by default, so per-WABA credentials are
// optional runtime state: a gateway with an empty registry is still healthy,
// and a missing app-level Meta secret is reported without breaking the deploy.
// Returns 200 when both checks pass, 503 otherwise.

/** App-level prerequisites — the only required (non-optional, no-default)
 * secrets of the account-scoped Workers target. */
const REQUIRED_CONFIG_KEYS = ["META_APP_SECRET", "META_WEBHOOK_VERIFY_TOKEN"] as const;

function configPresence(env: Bindings): Record<string, boolean> {
  const rec = env as unknown as Record<string, string | undefined>;
  const out: Record<string, boolean> = {};
  for (const key of REQUIRED_CONFIG_KEYS) out[key] = Boolean(rec[key]?.trim());
  return out;
}

app.get("/ready", async (c) => {
  const cid = correlationId(c);
  const config = configPresence(c.env);
  const configOk = Object.values(config).every(Boolean);

  let doOk = false;
  let doError: string | null = null;
  try {
    await withTimeout(Promise.resolve(getControlPlane(c.env).getHealth()), 2000, "durable object probe timed out");
    doOk = true;
  } catch (err) {
    doError = err instanceof Error ? err.message : "unknown error";
  }

  const ready = configOk && doOk;
  const status = ready ? 200 : 503;
  logEvent("readiness_check", cid, status, {
    configOk,
    doOk,
    missingConfig: Object.entries(config).filter(([, present]) => !present).map(([k]) => k).join(",") || null,
  });
  return c.json({ ok: ready, config, durableObject: { ok: doOk, error: doError } }, status);
});

app.get("/webhooks/meta", (c) => {
  const cid = correlationId(c);
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge");
  const expectedToken = getAppConfig(c.env).META_WEBHOOK_VERIFY_TOKEN;
  if (mode === "subscribe" && token && constantTimeEqual(token, expectedToken) && challenge) {
    logEvent("webhook_verify", cid, 200, { mode });
    return c.text(challenge, 200);
  }
  logEvent("webhook_verify", cid, 403, { mode: mode ?? null });
  return c.text("Forbidden", 403);
});

type BatchRoute =
  | { action: "ingest"; phoneNumberIds: string[]; storage: StorageStamp }
  | { action: "hold"; storage: StorageStamp }
  | { action: "reconcile"; accountId: string; phoneNumberId: string; storage: StorageStamp }
  | { action: "ignore"; reason: string };

/** Ingest when the WABA and phone are registered and active or disconnected (Meta may still
 * deliver: only sends stop); hold while the WABA is pending (provisioning or re-provisioning)
 * or failed (an operator can still recover it), so its messages are not lost; reconcile a
 * number an active WABA gained after onboarding (`phone-reconcile.ts`); else ignore.
 * Throws when the control plane cannot be read. */
async function routeBatch(cp: ReturnType<typeof getControlPlane>, batch: MetaWebhookBatch): Promise<BatchRoute> {
  if (!WABA_ID_PATTERN.test(batch.wabaId)) return { action: "ignore", reason: "invalid_waba_id" };
  const waba = await cp.getWabaById(batch.wabaId);
  if (!waba) return { action: "ignore", reason: "unknown_waba" };
  const { storage } = waba;
  if (waba.status !== "active" && waba.status !== "disconnected") return { action: "hold", storage };
  const phoneNumberIds = waba.phones.map((p) => p.phoneNumberId);
  if (batch.phoneNumberId !== null && !phoneNumberIds.includes(batch.phoneNumberId)) {
    return waba.status === "active"
      ? { action: "reconcile", accountId: waba.accountId, phoneNumberId: batch.phoneNumberId, storage }
      : { action: "ignore", reason: "phone_not_registered" };
  }
  return { action: "ingest", phoneNumberIds, storage };
}

/** Alerts the operator, off the response path, when an active WABA's messages lack a
 * field the parser needs: Meta changed a shape and that customer's messages are lost. */
function alertDrops(c: AppContext, drops: MessageDrops[]): void {
  for (const drop of drops.filter((d) => d.missing !== "")) {
    c.executionCtx.waitUntil(
      (async () => {
        const waba = await getControlPlane(c.env).getWabaById(drop.wabaId);
        if (waba?.status !== "active") return;
        await getGatewayStubForWaba(c.env, drop.wabaId).alertDroppedMessages(drop.dropped, drop.missing, drop.types);
      })().catch(() => undefined),
    );
  }
}

function ignoreBatch(cid: string, batch: MetaWebhookBatch, reason: string): void {
  logEvent("webhook_ignored", cid, 200, {
    reason,
    wabaId: WABA_ID_PATTERN.test(batch.wabaId) ? batch.wabaId : null,
    phoneNumberId: batch.phoneNumberId,
    eventCount: batch.events.length,
  });
}

const PARTNER_REASONS: ReadonlySet<string> = new Set(["partner_removed", "app_uninstalled"]);

/**
 * Logs every `account_update` change, acted on or not, and marks the WABA when Meta says it is
 * gone or Eccos lost access (`waba-disconnect.ts`). Throws when the mark could not be stored.
 */
async function applyAccountUpdates(c: AppContext, cid: string, payload: unknown): Promise<number> {
  const cp = getControlPlane(c.env);
  const updates = parseAccountUpdates(payload);
  for (const update of updates) {
    const wabaId = update.wabaId !== null && WABA_ID_PATTERN.test(update.wabaId) ? update.wabaId : null;
    // A partner event that does not name this app may be about another partner: Graph decides.
    const partnerEvent = update.action?.kind === "disconnect" && PARTNER_REASONS.has(update.action.reason);
    const ours = !partnerEvent || update.partnerAppId === getAppConfig(c.env).META_APP_ID;
    const action = update.action === null ? null : ours ? update.action.kind : "check";
    const meta = { wabaId, metaEvent: update.event, details: update.details, at: update.at, action };
    let accountId: string | null = null;
    try {
      if (wabaId && update.action?.kind === "disconnect" && ours) {
        accountId = await cp.markWabaDisconnected(wabaId, update.action.reason, update.at);
        if (accountId) console.log(JSON.stringify({ event: "waba_disconnected", accountId, wabaId, reason: update.action.reason, source: "webhook" }));
      } else if (wabaId && action === "check") {
        const waba = await cp.getWabaById(wabaId);
        if (waba?.status === "active" || waba?.disconnection?.reason === "coexistence_lapsed") c.executionCtx.waitUntil(checkWaba(c.env, waba.accountId, wabaId).catch(() => undefined));
      } else if (wabaId && update.action?.kind === "reinstate") {
        accountId = await cp.reinstateDisabledWaba(wabaId, update.at);
      }
    } catch (error) {
      logEvent("webhook_account_update", cid, 503, { ...meta, changed: false, errorType: error instanceof Error ? error.name : "unknown" });
      throw error;
    }
    logEvent("webhook_account_update", cid, 200, { ...meta, changed: accountId !== null });
  }
  return updates.length;
}

/**
 * Queues each `message_template_status_update` as a `template_status` notice to the WABA's
 * owner (`platform-notices.ts`): never an event, never what activates the account. Throws when
 * one could not be stored, so Meta retries.
 */
async function applyTemplateStatus(c: AppContext, cid: string, payload: unknown): Promise<number> {
  const updates = parseTemplateStatusUpdates(payload);
  for (const { wabaId, at, ...template } of updates) {
    const meta = { wabaId, templateId: template.templateId, templateStatus: template.status, reason: template.reason ?? null };
    let queued: boolean;
    try {
      queued = await getControlPlane(c.env).queueTemplateStatus(wabaId, { type: "template_status", at: at ?? Date.now(), ...template });
    } catch (error) {
      logEvent("webhook_template_status", cid, 503, { ...meta, errorType: error instanceof Error ? error.name : "unknown" });
      throw error;
    }
    logEvent("webhook_template_status", cid, 200, { ...meta, queued });
  }
  return updates.length;
}

const ALERTED_SEVERITIES: ReadonlySet<string> = new Set(["CRITICAL", "WARNING"]);

/** Logs every `account_alerts` change with ids and enums only, and alerts the operator on the ones that may need action. */
function logAccountAlerts(c: AppContext, cid: string, payload: unknown): number {
  const alerts = parseAccountAlerts(payload);
  for (const alert of alerts) {
    const { wabaId, entityType, entityId, severity, status, type } = alert;
    logEvent("webhook_account_alert", cid, 200, { wabaId, entityType, entityId, severity, alertStatus: status, alertType: type });
    if (!ALERTED_SEVERITIES.has(severity)) continue;
    c.executionCtx.waitUntil(
      sendOpsAlert(c.env, `Eccos: Meta account alert ${severity} ${type} (${status}) on ${entityType}`, { wabaId, entityId }),
    );
  }
  return alerts.length;
}

app.post("/webhooks/meta", async (c) => {
  // Note: logging happens right before each early return so the handler keeps
  // returning quickly — no extra I/O or awaits are added on this path.
  const cid = correlationId(c);
  const rawBody = await c.req.text();
  let appSecret: string;
  try {
    appSecret = getAppConfig(c.env).META_APP_SECRET;
  } catch (error) {
    logEvent("webhook_misconfigured", cid, 200, {
      bodyBytes: rawBody.length,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return c.json({ ok: true, received: 0 }, 200);
  }
  const signature = c.req.header("x-hub-signature-256") ?? null;
  if (!(await verifyMetaSignature(rawBody, signature, appSecret))) {
    logEvent("webhook_signature_invalid", cid, 401, { bodyBytes: rawBody.length });
    return c.json({ ok: false, error: "invalid signature" }, 401);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    logEvent("webhook_invalid_json", cid, 400, { bodyBytes: rawBody.length });
    return c.json({ ok: false, error: "invalid json" }, 400);
  }
  const cp = getControlPlane(c.env);
  // Sync webhooks are stored for any registered WABA whatever its status (the
  // sync lands before the WABA turns active). A failed capture answers 5xx so
  // Meta retries: these payloads are never sent again.
  let syncCaptured = false;
  try {
    const captures = [...syncCapturesByWaba(payload, rawBody)].filter(([wabaId]) => WABA_ID_PATTERN.test(wabaId));
    const webhookSha256 = captures.some(([, { body }]) => body !== rawBody) ? await sha256Hex(rawBody) : undefined;
    await Promise.all(
      captures.map(async ([wabaId, { fields, body }]) => {
        const waba = await cp.getWabaById(wabaId);
        if (!waba) return;
        if (isRelayOnly(waba.storage)) {
          // Dropped before it reaches the WABA's object, but for the one answer its status needs.
          if (refusesHistorySharing(payload, wabaId)) await cp.markHistorySharingOff(wabaId, waba.accountId);
          syncCaptured = true;
          logEvent("webhook_sync_dropped", cid, 200, { wabaId, fields: fields.join(","), reason: RELAY_ONLY });
          return;
        }
        const stored = await getGatewayStubForWaba(c.env, wabaId).captureSyncPayload(fields, body, webhookSha256, waba.storage);
        syncCaptured = true;
        logEvent("webhook_sync_captured", cid, 200, { wabaId, fields: fields.join(","), ...stored });
      }),
    );
  } catch (error) {
    logEvent("webhook_sync_capture_failed", cid, 503, {
      bodyBytes: rawBody.length,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return c.json({ ok: false, error: "sync capture failed" }, 503);
  }
  let wabaChanges = 0;
  try {
    wabaChanges = await applyAccountUpdates(c, cid, payload);
  } catch {
    return c.json({ ok: false, error: "account update failed" }, 503);
  }
  try {
    wabaChanges += await applyTemplateStatus(c, cid, payload);
  } catch {
    return c.json({ ok: false, error: "template status failed" }, 503);
  }
  wabaChanges += logAccountAlerts(c, cid, payload);
  const batches = mergeBatches([...parseMetaWebhookBatches(payload), ...parseMetaEchoesBatches(payload)]);
  const drops = messageDrops(payload);
  for (const drop of drops) logEvent("webhook_dropped", cid, 200, { ...drop });
  alertDrops(c, drops);
  if (batches.length === 0) {
    if (wabaChanges > 0 && !syncCaptured) return c.json({ ok: true, received: 0 });
    logEvent("webhook_ignored", cid, 200, {
      reason: syncCaptured ? "sync_only" : "no_events",
      wabaIds: webhookWabaIds(payload),
      bodyBytes: rawBody.length,
      shape: webhookShape(payload),
    });
    return c.json({ ok: true, received: 0 });
  }
  // Only ingest WABAs AND phone numbers registered in the control plane;
  // unregistered batches are ignored while the webhook still answers 200. Every batch is
  // routed first, so a failed lookup answers 5xx before any batch is held or ingested.
  const routed: Array<{ batch: MetaWebhookBatch; route: BatchRoute }> = [];
  const routedAt = Date.now();
  for (const batch of batches) {
    try {
      routed.push({ batch, route: await routeBatch(cp, batch) });
    } catch (error) {
      Sentry.captureException(error);
      logEvent("webhook_lookup_failed", cid, 503, {
        bodyBytes: rawBody.length,
        wabaId: batch.wabaId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return c.json({ ok: false, error: "lookup failed" }, 503);
    }
  }
  const known: Array<{ batch: MetaWebhookBatch; phoneNumberIds: string[]; storage: StorageStamp }> = [];
  const pending: Array<{ batch: MetaWebhookBatch; storage: StorageStamp }> = [];
  const unknownPhones: Array<{ batch: MetaWebhookBatch; accountId: string; phoneNumberId: string; storage: StorageStamp }> = [];
  for (const { batch, route } of routed) {
    if (route.action === "ingest") known.push({ batch, phoneNumberIds: route.phoneNumberIds, storage: route.storage });
    else if (route.action === "hold") pending.push({ batch, storage: route.storage });
    else if (route.action === "reconcile") unknownPhones.push({ batch, ...route });
    else ignoreBatch(cid, batch, route.reason);
  }
  // Holding is storing: a failed hold answers 5xx so Meta retries, like a failed ingest.
  try {
    for (const { batch, accountId, phoneNumberId, storage } of unknownPhones) {
      const hold = await getGatewayStubForWaba(c.env, batch.wabaId).holdUnknownPhone(phoneNumberId, batch.events, storage);
      if ("endedAt" in hold) {
        // A reconcile that ended since this batch was routed may have adopted the number.
        const waba = hold.endedAt >= routedAt ? await cp.getWabaById(batch.wabaId) : null;
        const operational = waba?.status === "active" || waba?.status === "disconnected";
        const phoneNumberIds = operational ? waba.phones.map((p) => p.phoneNumberId) : [];
        if (waba && phoneNumberIds.includes(phoneNumberId)) known.push({ batch, phoneNumberIds, storage: waba.storage });
        else ignoreBatch(cid, batch, "phone_not_registered");
        continue;
      }
      if (hold.startedAt !== null) {
        c.executionCtx.waitUntil(reconcileWabaPhones(c.env, accountId, batch.wabaId, phoneNumberId, hold.startedAt));
      }
      if (!hold.held) {
        ignoreBatch(cid, batch, "hold_full");
      } else {
        logEvent("webhook_held", cid, 200, { wabaId: batch.wabaId, phoneNumberId, eventCount: batch.events.length, heldEvents: hold.heldEvents, reason: "phone_reconcile" });
      }
    }
    for (const { batch, storage } of pending) {
      const { held, heldEvents } = await getGatewayStubForWaba(c.env, batch.wabaId).hold(batch.phoneNumberId, batch.events, storage);
      if (!held) {
        ignoreBatch(cid, batch, "hold_full");
        continue;
      }
      logEvent("webhook_held", cid, 200, { wabaId: batch.wabaId, phoneNumberId: batch.phoneNumberId, eventCount: batch.events.length, heldEvents });
      // Activation may have run its release before this hold landed: nothing else would release it.
      const waba = await cp.getWabaById(batch.wabaId).catch(() => null);
      if (waba?.status === "active") {
        c.executionCtx.waitUntil(releaseHeldBatches(c.env, batch.wabaId, waba.phones.map((p) => p.phoneNumberId), waba.storage));
      }
    }
  } catch (error) {
    Sentry.captureException(error);
    logEvent("webhook_hold_failed", cid, 503, {
      bodyBytes: rawBody.length,
      wabaIds: [...pending, ...unknownPhones].map(({ batch }) => batch.wabaId).join(","),
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return c.json({ ok: false, error: "hold failed" }, 503);
  }
  if (known.length === 0) return c.json({ ok: true, received: 0 });
  // A failed ingest answers 5xx so Meta retries; ingest dedups, so a batch that
  // did land is not stored twice.
  const results = await Promise.all(
    known.map(async ({ batch, storage }) => {
      const started = Date.now();
      const result = await getGatewayStubForWaba(c.env, batch.wabaId).ingest(batch.events, storage);
      return { ...result, ingestMs: Date.now() - started };
    }),
  ).catch((error: unknown) => {
    Sentry.captureException(error);
    logEvent("webhook_ingest_failed", cid, 503, {
      bodyBytes: rawBody.length,
      wabaIds: known.map(({ batch }) => batch.wabaId).join(","),
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return null;
  });
  if (!results) return c.json({ ok: false, error: "ingest failed" }, 503);
  results.forEach(({ received, heldPending, ingestMs }, i) => {
    const entry = known[i];
    if (!entry) return;
    const { batch } = entry;
    // Activation raced a hold: release what provisioning's own release missed.
    if (heldPending) c.executionCtx.waitUntil(releaseHeldBatches(c.env, batch.wabaId, entry.phoneNumberIds, entry.storage));
    logEvent("webhook_ingested", cid, 200, {
      wabaId: batch.wabaId,
      phoneNumberId: batch.phoneNumberId,
      eventCount: batch.events.length,
      received,
      ingestMs,
      ...eventCounts(batch.events),
    });
  });
  const received = results.reduce((sum, result) => sum + result.received, 0);
  return c.json({ ok: true, received });
});

// --- /v1 auth ----------------------------------------------------------------

app.use("/v1/*", async (c, next) => {
  const cid = correlationId(c);
  const path = new URL(c.req.url).pathname;
  const auth = c.req.header("authorization") ?? undefined;
  const apiKeyHeader = c.req.header("x-api-key") ?? undefined;
  const rawKey = extractApiKey(auth, apiKeyHeader);

  if (isAdminRequest(path)) {
    // `ECCOS_ADMIN_API_KEY` is a SELF-HOST BOOTSTRAP secret, and normal
    // operation never needs it — including attaching a WhatsApp number, which
    // the console now does end to end (Embedded Signup, or the pasted-token
    // panel on Settings, eccos-up9). Setting it on a managed deployment to run
    // a one-off `POST /v1/accounts/:accountId/wabas` by curl would be turning a
    // missing feature into a standing credential; the feature is not missing.
    //
    // Unset is the safe default and needs no other guard: `constantTimeEqual`
    // against "" can never pass, so an unset secret is a disabled route rather
    // than an open one.
    const adminKey = (c.env as { ECCOS_ADMIN_API_KEY?: string }).ECCOS_ADMIN_API_KEY ?? "";
    if (!rawKey || !constantTimeEqual(adminKey, rawKey)) {
      logEvent("v1_unauthorized", cid, 401, { path, scope: "admin" });
      return c.json({ ok: false, error: "unauthorized" }, 401);
    }
    await next();
    return;
  }

  const account = await authenticateRequest(c.env, auth, apiKeyHeader);
  if (!account) {
    logEvent("v1_unauthorized", cid, 401, { path, scope: "account" });
    return c.json({ ok: false, error: "unauthorized" }, 401);
  }
  c.set("account", account);

  await next();
});

// A malformed id can never be a configured WABA: answer like an unknown one before any DO call.
app.use("/v1/wabas/:wabaId/*", async (c, next) => {
  if (!WABA_ID_PATTERN.test(c.req.param("wabaId").trim())) {
    return c.json({ ok: false, error: "WABA is not configured" }, 404);
  }
  await next();
});

// --- Admin bootstrap endpoints ------------------------------------------------

async function createAccountRoute(c: AppContext) {
  const cid = correlationId(c);
  let body: { accountId?: string; name?: string };
  try {
    const value = await c.req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return c.json({ ok: false, error: "invalid JSON body" }, 400);
    }
    body = value as { accountId?: string; name?: string };
  } catch {
    return c.json({ ok: false, error: "invalid JSON body" }, 400);
  }
  try {
    const result = await getControlPlane(c.env).createAccount(body);
    logEvent("account_created", cid, 201, { accountId: result.account.accountId });
    // The raw API key is returned exactly once — it is never stored.
    noStore(c);
    return c.json(result, 201);
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : "internal error" }, 400);
  }
}

async function issueKeyRoute(c: AppContext) {
  const cid = correlationId(c);
  const accountId = accountIdParam(c);
  let body: { label?: string };
  try {
    const value = await c.req.json().catch(() => ({}));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return c.json({ ok: false, error: "invalid JSON body" }, 400);
    }
    body = value as { label?: string };
  } catch {
    return c.json({ ok: false, error: "invalid JSON body" }, 400);
  }
  try {
    const result = await getControlPlane(c.env).issueApiKey(accountId, body.label);
    logEvent("key_issued", cid, 201, { accountId });
    noStore(c);
    return c.json(result, 201);
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : "internal error" }, 400);
  }
}

async function revokeKeyRoute(c: AppContext) {
  const cid = correlationId(c);
  const accountId = accountIdParam(c);
  const keyId = c.req.param("keyId") ?? "";
  if (!keyId) return c.json({ ok: false, error: "keyId is required" }, 400);
  try {
    const revoked = await getControlPlane(c.env).revokeApiKey(accountId, keyId);
    if (!revoked) {
      logEvent("key_revoke", cid, 404, { accountId });
      return c.json({ ok: false, error: "key not found or already revoked" }, 404);
    }
    logEvent("key_revoke", cid, 200, { accountId });
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : "internal error" }, 400);
  }
}

/** Registers an existing WABA + phones with the account's Meta credentials.
 * Admin-only; the token is stored in the control plane and never echoed. */
async function registerWabaRoute(c: AppContext) {
  const cid = correlationId(c);
  const accountId = accountIdParam(c);
  let body: Record<string, unknown>;
  try {
    const value = await c.req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return c.json({ ok: false, error: "invalid JSON body" }, 400);
    }
    body = value as Record<string, unknown>;
  } catch {
    return c.json({ ok: false, error: "invalid JSON body" }, 400);
  }
  const wabaIdValue = body.wabaId ?? body.waba_id;
  const tokenValue = body.meta_access_token ?? body.metaAccessToken;
  const wabaId = typeof wabaIdValue === "string" ? wabaIdValue.trim() : "";
  const metaAccessToken = typeof tokenValue === "string" ? tokenValue.trim() : "";
  if (!wabaId || !metaAccessToken || !Array.isArray(body.phones) || body.phones.length === 0) {
    return c.json({ ok: false, error: "wabaId and meta_access_token are required" }, 400);
  }
  const phones: Array<{ phoneNumberId: string; displayPhoneNumber?: string }> = [];
  for (const value of body.phones) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return c.json({ ok: false, error: "invalid phone" }, 400);
    }
    const phone = value as Record<string, unknown>;
    if (typeof phone.phoneNumberId !== "string" || phone.phoneNumberId.trim() === "") {
      return c.json({ ok: false, error: "phoneNumberId is required" }, 400);
    }
    if (phone.displayPhoneNumber !== undefined && typeof phone.displayPhoneNumber !== "string") {
      return c.json({ ok: false, error: "displayPhoneNumber must be a string" }, 400);
    }
    phones.push({
      phoneNumberId: phone.phoneNumberId,
      ...(typeof phone.displayPhoneNumber === "string" ? { displayPhoneNumber: phone.displayPhoneNumber } : {}),
    });
  }
  const callbackUrlValue = body.callback_url ?? body.callbackUrl;
  if (callbackUrlValue !== undefined && typeof callbackUrlValue !== "string") {
    return c.json({ ok: false, error: "callbackUrl must be a string" }, 400);
  }
  const callbackUrl =
    typeof callbackUrlValue === "string" && callbackUrlValue.trim() !== ""
      ? callbackUrlValue
      : new URL("/webhooks/meta", c.req.url).href;
  const subscriberUrlValue = body.subscriber_webhook_url ?? body.subscriberUrl;
  if (subscriberUrlValue !== undefined && typeof subscriberUrlValue !== "string") {
    return c.json({ ok: false, error: "subscriber_webhook_url must be a string" }, 400);
  }
  const subscriberSecretValue = body.subscriber_secret ?? body.subscriberSecret;
  if (subscriberSecretValue !== undefined && typeof subscriberSecretValue !== "string") {
    return c.json({ ok: false, error: "subscriber_secret must be a string" }, 400);
  }
  let subscriberUrl: string | undefined;
  try {
    if (typeof subscriberUrlValue === "string" && subscriberUrlValue.trim() !== "") {
      subscriberUrl = validateSubscriberUrl(subscriberUrlValue);
    }
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : "invalid subscriber URL" }, 400);
  }
  const subscriberSecret =
    typeof subscriberSecretValue === "string" && subscriberSecretValue.trim() !== ""
      ? subscriberSecretValue.trim()
      : undefined;
  try {
    const result = await getControlPlane(c.env).beginWabaProvisioning({
      accountId,
      wabaId,
      metaAccessToken,
      callbackUrl,
      phones,
    });
    logEvent("waba_provisioning_started", cid, 202, {
      accountId,
      phoneCount: result.phones.length,
    });
    const warnings: string[] = [];
    if (subscriberUrl || subscriberSecret) {
      const gateway = getGatewayStubForWaba(c.env, result.waba.wabaId);
      try {
        const accountUrl = subscriberUrl ? (await getControlPlane(c.env).accountWebhook(accountId)).url : null;
        await gateway.saveConfig(
          {
            ...(subscriberUrl ? { SUBSCRIBER_WEBHOOK_URL: subscriberUrl } : {}),
            ...(subscriberSecret ? { SUBSCRIBER_SECRET: subscriberSecret } : {}),
          },
          accountUrl,
        );
        if (subscriberSecret) await getControlPlane(c.env).cancelSubscriberSecretClaims(accountId, result.waba.wabaId);
      } catch (error) {
        warnings.push(`subscriber configuration sync failed (${errorMessage(error)})`);
      }
    }
    // Never echo the token (or any credential) back to the caller.
    noStore(c);
    const responseStatus = result.waba.status === "active" ? 200 : 202;
    return c.json({
      waba: {
        accountId: result.waba.accountId,
        wabaId: result.waba.wabaId,
        callbackUrl: result.waba.callbackUrl,
        createdAt: result.waba.createdAt,
        status: result.waba.status,
        provisioningError: result.waba.provisioningError,
        phones: result.phones,
      },
      ...(result.refusedPhones ? { refusedPhones: result.refusedPhones, code: "subscription_required" } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    }, responseStatus);
  } catch (err) {
    const error = errorMessage(err);
    if (isSubscriptionRequired(err)) return c.json({ ok: false, error, code: "subscription_required" }, 402);
    if (isAccountSuspended(err)) return c.json({ ok: false, error, code: ACCOUNT_SUSPENDED }, 403);
    return c.json({ ok: false, error }, isWabaPurging(err) || /already registered to another account/.test(error) ? 409 : 400);
  }
}

async function reconcileWabaRoute(c: AppContext) {
  const cid = correlationId(c);
  const accountId = accountIdParam(c);
  const wabaId = requestedWabaId(c);
  try {
    const result = await reconcileWaba(c.env, accountId, wabaId);
    if (!result.waba) {
      logEvent("waba_reconcile", cid, 404, { accountId });
      return c.json({ ok: false, error: "WABA is not configured" }, 404);
    }
    const responseStatus = result.waba.status === "active" && !result.error ? 200 : 202;
    logEvent("waba_reconcile", cid, responseStatus, {
      accountId,
      status: result.waba.status,
    });
    noStore(c);
    return c.json({
      waba: {
        accountId: result.waba.accountId,
        wabaId: result.waba.wabaId,
        callbackUrl: result.waba.callbackUrl,
        createdAt: result.waba.createdAt,
        status: result.waba.status,
        provisioningError: result.waba.provisioningError ?? result.error,
        phones: result.waba.phones,
      },
    }, responseStatus);
  } catch (err) {
    const error = errorMessage(err);
    if (isSubscriptionRequired(err)) return c.json({ ok: false, error, code: "subscription_required" }, 402);
    return c.json({ ok: false, error }, 400);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

app.post("/v1/accounts", createAccountRoute);
app.post("/v1/accounts/:accountId/keys", issueKeyRoute);
app.post("/v1/accounts/:accountId/keys/:keyId/revoke", revokeKeyRoute);
app.post("/v1/accounts/:accountId/wabas", registerWabaRoute);
app.post("/v1/accounts/:accountId/wabas/:wabaId/reconcile", reconcileWabaRoute);

// --- WABA registry -------------------------------------------------------------

const INVALID_REFERENCE = "invalid reference: expected 1-128 printable ASCII characters";

app.get("/v1/wabas", async (c) => {
  const referenceQuery = c.req.query("reference");
  const reference = referenceQuery === undefined ? undefined : parseWabaReference(referenceQuery);
  if (reference === null) return c.json({ ok: false, error: INVALID_REFERENCE }, 400);
  const phoneNumberId = c.req.query("phoneNumberId")?.trim();
  if (phoneNumberId !== undefined && !PHONE_NUMBER_ID_PATTERN.test(phoneNumberId)) {
    return c.json({ ok: false, error: "invalid phoneNumberId" }, 400);
  }
  const wabas = await repeatRead("listWabas", () => getControlPlane(c.env).listWabas(c.get("account").accountId, { reference, phoneNumberId }));
  noStore(c);
  return c.json({ ok: true, wabas: wabas.map(platformWaba) });
});

app.patch("/v1/wabas/:wabaId", async (c) => {
  const cid = correlationId(c);
  const wabaId = requestedWabaId(c).trim();
  const body = (await c.req.json().catch(() => null)) as { reference?: unknown } | null;
  const result = await setReference(c.env, c.get("account").accountId, wabaId, body?.reference);
  if (result.ok) {
    logEvent("waba_reference", cid, 200, { wabaId });
    return c.json(result);
  }
  if (result.code === "invalid_reference") return c.json({ ok: false, error: INVALID_REFERENCE }, 400);
  if (result.code === "not_found") {
    logEvent("waba_reference", cid, 404, { wabaId });
    return c.json({ ok: false, error: "WABA is not configured" }, 404);
  }
  logEvent("waba_reference", cid, 409, { wabaId });
  return c.json({ ok: false, error: result.code }, 409);
});

// A platform's customer connects through a one-time link that lands back on the platform.
app.post("/v1/connect-sessions", async (c) => {
  const cid = correlationId(c);
  const body = (await c.req.json().catch(() => null)) as { reference?: unknown; returnUrl?: unknown } | null;
  const session = await openConnectSession(c.env, c.get("account").accountId, new URL(c.req.url).origin, body ?? {});
  if (session.ok) {
    logEvent("connect_session", cid, 201, { sessionId: session.sessionId });
    noStore(c);
    return c.json(session, 201);
  }
  if (session.code === "invalid_reference") return c.json({ ok: false, error: INVALID_REFERENCE }, 400);
  if (session.code === "connect_unconfigured") {
    logEvent("connect_session", cid, 503, {});
    return c.json({ ok: false, error: session.detail }, 503);
  }
  const status = session.code === "return_url_not_allowed" || session.code === "return_origin_not_set" ? 400 : 403;
  logEvent("connect_session", cid, status, session.code === ACCOUNT_SUSPENDED ? { reason: ACCOUNT_SUSPENDED } : {});
  return c.json({ ok: false, error: session.code }, status);
});

app.get("/v1/wabas/:wabaId/health", async (c) => {
  const cid = correlationId(c);
  const { accountId } = c.get("account");
  const wabaId = requestedWabaId(c).trim();
  const waba = await ownedAccess(c.env, c.get("account"), wabaId);
  if (!waba) {
    logEvent("waba_health", cid, 404, { wabaId });
    return c.json({ ok: false, error: "WABA is not configured" }, 404);
  }
  const limiter = c.env.READ_RATE_LIMITER;
  if (limiter && !(await limiter.limit({ key: `${accountId}:${waba.wabaId}` })).success) {
    logEvent("waba_health", cid, 429, { wabaId });
    return c.json({ ok: false, error: "rate limited" }, 429);
  }
  const health = await readWabaHealth(c.env, waba);
  logEvent("waba_health", cid, 200, { wabaId, health: health.health });
  noStore(c);
  return c.json({ ok: true, ...health });
});

// --- Stateful per-account routes ----------------------------------------------

/** Resolves the WABA + phone for a send, enforcing account ownership,
 * registered-phone membership, and the single-phone compatibility rule.
 * Returns the Meta-bound body (selector stripped). */
async function tenantSendTarget(
  c: AppContext,
): Promise<
  | {
      ok: true;
      waba: AccountWaba;
      phoneNumberId: string;
      metaAccessToken: string;
      /** Null for a read receipt, which names a message instead of a person. */
      recipient: string | null;
      metaBody: Record<string, unknown>;
    }
  | { ok: false; status: 400 | 402 | 403 | 404; error: string; code?: typeof SUBSCRIPTION_REQUIRED | typeof ACCOUNT_SUSPENDED | typeof WABA_SUSPENDED }
> {
  const waba = await repeatRead("getWabaForSend", async () => getControlPlane(c.env).getWabaForSend(c.get("account").accountId, requestedWabaId(c)));
  if (waba === ACCOUNT_SUSPENDED) return { ...SEND_SUSPENDED, status: 403 };
  if (waba === WABA_SUSPENDED) return { ...SEND_WABA_SUSPENDED, status: 403 };
  if (waba === SUBSCRIPTION_REQUIRED) return { ...SEND_REFUSED, status: 402 };
  if (!waba) return { ok: false, status: 404, error: "WABA is not configured" };
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return { ok: false, status: 400, error: "invalid body" };
  let recipient: string | null = null;
  if (body.status === "read") {
    if (typeof body.message_id !== "string" || !body.message_id) {
      return { ok: false, status: 400, error: "invalid message_id: expected the id of an incoming message" };
    }
  } else {
    // Meta's rule: `to` wins over `recipient`, which only addresses a BSUID.
    const to = body.to === undefined && typeof body.recipient === "string" && isBsuid(body.recipient)
      ? body.recipient
      : body.to;
    if (typeof to !== "string" || !isSendRecipient(to)) {
      return { ok: false, status: 400, error: "invalid to: expected a phone number (5-15 digits) or a BSUID" };
    }
    recipient = to;
  }
  const phone = resolvePhone(c, waba, body);
  if (!phone.ok) return phone;
  const { phoneNumberId } = phone;
  const metaBody = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "phone_number_id"));
  return { ok: true, waba, phoneNumberId, metaAccessToken: waba.metaAccessToken, recipient, metaBody };
}

/** The sending phone: the URL or body selector, or the WABA's only number. */
function resolvePhone(
  c: AppContext,
  waba: AccountWaba,
  body: Record<string, unknown>,
): { ok: true; phoneNumberId: string } | { ok: false; status: 400 | 404; error: string } {
  let selector: { phoneNumberId: string | null };
  try {
    selector = phoneSelector(c, body);
  } catch {
    return { ok: false, status: 400, error: "phone selector mismatch" };
  }
  let phoneNumberId: string;
  if (selector.phoneNumberId) {
    phoneNumberId = selector.phoneNumberId;
  } else {
    // Single-phone WABA compatibility: no selector required only when there
    // is exactly one registered number; otherwise the send is ambiguous.
    if (waba.phones.length !== 1) {
      return {
        ok: false,
        status: 400,
        error: "phoneNumberId is required when a WABA has more than one phone",
      };
    }
    phoneNumberId = waba.phones[0]?.phoneNumberId ?? "";
  }
  if (!waba.phones.some((p) => p.phoneNumberId === phoneNumberId)) {
    return { ok: false, status: 404, error: "phone number is not registered to this WABA" };
  }
  return { ok: true, phoneNumberId };
}

/** A phone number as Meta accepts it (digits, optionally `+` and separators) or a BSUID. */
function isSendRecipient(to: string): boolean {
  if (isBsuid(to)) return true;
  const digits = to.replace(/\D/g, "").length;
  return /^\+?[0-9][0-9 ().-]*$/.test(to) && digits >= 5 && digits <= 15;
}

const watched = (c: AppContext, wabaId: string) =>
  watchGraph(c.env, (work) => c.executionCtx.waitUntil(work), wabaId);

async function sendMessageRoute(c: AppContext) {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const key = c.req.header("idempotency-key");
  if (key !== undefined && !isIdempotencyKey(key)) {
    logEvent("outbound_send", cid, 400, { reason: "invalid_idempotency_key" });
    return c.json({ ok: false, error: "Idempotency-Key must be 1-255 printable ASCII characters" }, 400);
  }
  const target = await tenantSendTarget(c);
  if (!target.ok) {
    logEvent("outbound_send", cid, target.status, {
      reason: target.code ?? "invalid_target",
      wabaId: requestedWabaId(c),
    });
    return c.json({ ok: false, error: target.error, ...(target.code ? { code: target.code } : {}) }, target.status);
  }
  const { recipient } = target;
  // Per-location and eventually consistent: spike protection, not an exact quota.
  const checkRate = recipient === null ? checkReadRate : checkSendRate;
  if (!(await checkRate(c.env, account.accountId, target.waba.wabaId))) {
    logEvent("v1_rate_limited", cid, 429, { path: c.req.path });
    return c.json({ ok: false, error: "rate limited" }, 429);
  }
  const cfg = tenantConfig(getAppConfig(c.env), {
    wabaId: target.waba.wabaId,
    phoneNumberId: target.phoneNumberId,
    metaAccessToken: target.metaAccessToken,
    fetch: watched(c, target.waba.wabaId),
  });
  const ids = { wabaId: target.waba.wabaId, phoneNumberId: target.phoneNumberId };
  // Not a message: nothing to store, and repeating it does no harm, so it takes no idempotency key.
  if (recipient === null) {
    const read = await markRead(cfg, target.metaBody);
    if (read.ok) {
      logEvent("read_receipt", cid, 200, { ...ids, ok: true });
      return c.json({ ok: true, success: true });
    }
    logEvent("read_receipt", cid, 502, { ...ids, ok: false, httpStatus: read.status, ...metaErrorCodes(read.error) });
    return c.json({ ok: false, error: read.error }, 502);
  }
  const messageType = typeof target.metaBody.type === "string" ? target.metaBody.type : "unknown";
  const stub = getGatewayStubForWaba(c.env, target.waba.wabaId);
  const claim =
    key === undefined
      ? null
      : await stub.claimSendKey(account.accountId, key, await sendBodyHash(target.phoneNumberId, target.metaBody), undefined, target.waba.storage);
  if (claim?.state === "reused") {
    logEvent("outbound_send", cid, 422, { reason: "idempotency_key_reused" });
    return c.json({ ok: false, error: "idempotency_key_reused" }, 422);
  }
  if (claim?.state === "pending") {
    logEvent("outbound_send", cid, 409, { reason: "idempotency_key_in_progress" });
    return c.json(
      {
        ok: false,
        error: "a request with this Idempotency-Key is in progress or its outcome is unknown; check the conversation before sending again",
      },
      409,
    );
  }
  c.header(SEND_STATE_HEADER, target.waba.sendState);
  if (claim?.state === "done") {
    const stored = JSON.parse(claim.result) as { status: 200 | 502; body: Record<string, unknown> };
    logEvent("outbound_send", cid, stored.status, { messageType, deduped: true });
    return c.json(stored.body, stored.status);
  }
  // Stored before it is returned, so a retry with the same key gets this answer back.
  const respond = async (status: 200 | 502, body: Record<string, unknown>) => {
    if (key !== undefined) await stub.settleSendKey(account.accountId, key, JSON.stringify({ status, body }), target.waba.storage);
    return c.json(body, status);
  };
  const result = await sendMessage(cfg, target.metaBody);
  if (!result.ok) {
    logEvent("outbound_send", cid, 502, {
      ...ids,
      messageType,
      ok: false,
      httpStatus: result.status,
      ...metaErrorCodes(result.error),
    });
    await stub.logOutbound(
      null,
      recipient,
      JSON.stringify(target.metaBody),
      "failed",
      JSON.stringify(result.error),
      "api",
      target.phoneNumberId,
      null,
      undefined,
      target.waba.storage,
    );
    // This refusal is already the evidence; the control plane learns it on the next alarm.
    const { errorCode, errorSubcode } = metaErrorCodes(result.error);
    if (sendBlockCode(errorCode, errorSubcode)) c.header(SEND_STATE_HEADER, "blocked");
    // Meta may have accepted it: the key stays pending so a retry cannot send it twice.
    if (sendOutcomeUnknown(result)) return c.json({ ok: false, outcome: "unknown", error: result.error }, 502);
    return respond(502, { ok: false, error: result.error });
  }
  logEvent("outbound_send", cid, 200, { ...ids, messageType, messageId: result.id, ok: true });
  await stub.logOutbound(
    result.id,
    recipient,
    JSON.stringify(target.metaBody),
    "sent",
    null,
    "api",
    target.phoneNumberId,
    result.waId,
    undefined,
    target.waba.storage,
  );
  return respond(200, { ok: true, messages: [{ id: result.id }], sendState: target.waba.sendState });
}

app.post("/v1/wabas/:wabaId/messages", sendMessageRoute);
app.post("/v1/wabas/:wabaId/phones/:phoneNumberId/messages", sendMessageRoute);

const ERASURE_RETRY_MESSAGE = "erasure did not finish; retry the same request, it is safe to repeat";

// Right-to-erasure (GDPR Art. 17). `phone` (a phone number or a BSUID) travels in the
// JSON body — never in the URL — so it cannot leak into request logs. Gated by the /v1/* auth above.
async function erasureRoute(c: AppContext) {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  const wabaId = requestedWabaId(c);
  const json = await c.req.json().catch(() => null);
  const phone = json && typeof json === "object" ? (json as Record<string, unknown>).phone : undefined;
  if (typeof phone !== "string" || phone.trim().length === 0) {
    logEvent("privacy_erasure", cid, 400, { reason: "invalid_body" });
    return c.json({ ok: false, error: "invalid body: expected { phone: string } (a phone number or a BSUID)" }, 400);
  }
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const waba = await ownedAccess(c.env, account, wabaId);
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  let result: EraseByPhoneResult;
  try {
    result = await getGatewayStubForWaba(c.env, wabaId).eraseByPhone(phone, waba.storage);
  } catch {
    // Safe to repeat: the erasure is idempotent, and the work it left is queued.
    logEvent("privacy_erasure", cid, 503, { reason: "unavailable" });
    return c.json({ ok: false, error: ERASURE_RETRY_MESSAGE }, 503);
  }
  if (!result.ok && result.retryable) {
    logEvent("privacy_erasure", cid, 503, { reason: "media_pending" });
    return c.json({ ok: false, error: ERASURE_RETRY_MESSAGE }, 503);
  }
  if (!result.ok) {
    logEvent("privacy_erasure", cid, 400, { reason: "invalid_phone" });
    return c.json(result, 400);
  }
  // SAFETY: log the per-table counts only — never the phone number itself.
  logEvent("privacy_erasure", cid, 200, { ...result.counts });
  return c.json(result);
}

app.post("/v1/wabas/:wabaId/privacy/erasure", erasureRoute);

async function templatesRoute(c: AppContext) {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  const wabaId = requestedWabaId(c);
  const n = Number(c.req.query("limit") ?? 100);
  const limit = Number.isFinite(n) ? Math.min(Math.max(n, 1), 1000) : 100;
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const waba = await ownedWaba(c.env, account, wabaId);
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  const cfg = tenantConfig(getAppConfig(c.env), {
    wabaId: waba.wabaId,
    phoneNumberId: waba.phones[0]?.phoneNumberId ?? "",
    metaAccessToken: waba.metaAccessToken,
    fetch: watched(c, waba.wabaId),
  });
  const result = await listTemplates(cfg, limit, { fields: TEMPLATE_FIELDS });
  if (!result.ok) {
    logEvent("templates_list", cid, 502, { limit });
    return c.json({ ok: false, error: result.error }, 502);
  }
  const count =
    result.data && typeof result.data === "object" && Array.isArray((result.data as { data?: unknown }).data)
      ? (result.data as { data: unknown[] }).data.length
      : null;
  logEvent("templates_list", cid, 200, { limit, count });
  return c.json(result.data);
}

app.get("/v1/wabas/:wabaId/templates", templatesRoute);

// --- Broadcasts (src/broadcasts.ts) -----------------------------------------

/** Null when the template is APPROVED in exactly that language (no en vs en_US fallback); otherwise the response that ends the request. */
async function templateRefusal(
  c: AppContext,
  cid: string,
  event: string,
  waba: AccountWaba,
  phoneNumberId: string,
  name: string,
  language: string,
): Promise<Response | null> {
  const cfg = tenantConfig(getAppConfig(c.env), {
    wabaId: waba.wabaId,
    phoneNumberId,
    metaAccessToken: waba.metaAccessToken,
    fetch: watched(c, waba.wabaId),
  });
  const found = await findTemplate(cfg, name, language, ["name", "language", "status"]);
  if (!found.ok) {
    logEvent(event, cid, 502, { wabaId: waba.wabaId, reason: "template_lookup_failed" });
    return c.json({ ok: false, error: found.error }, 502);
  }
  const translation = found.template;
  if (!translation) return c.json({ ok: false, error: "template_not_found" }, 422);
  if (translation.status !== "APPROVED") {
    return c.json({ ok: false, error: "template_not_approved", templateStatus: translation.status }, 422);
  }
  return null;
}

async function createBroadcastRoute(c: AppContext) {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const key = c.req.header("idempotency-key");
  if (key !== undefined && !isIdempotencyKey(key)) {
    return c.json({ ok: false, error: "Idempotency-Key must be 1-255 printable ASCII characters" }, 400);
  }
  const waba = await getControlPlane(c.env).getWabaForSend(account.accountId, requestedWabaId(c));
  if (waba === ACCOUNT_SUSPENDED) return c.json(SEND_SUSPENDED, 403);
  if (waba === WABA_SUSPENDED) return c.json(SEND_WABA_SUSPENDED, 403);
  if (waba === SUBSCRIPTION_REQUIRED) return c.json(SEND_REFUSED, 402);
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  const relay = relayOnly(c, cid, "broadcast_create", waba.wabaId, waba.storage);
  if (relay) return relay;
  const paused = bulkPaused(c, waba);
  if (paused) {
    logEvent("broadcast_create", cid, 409, { wabaId: waba.wabaId, reason: "bulk_paused" });
    return paused;
  }
  if (Number(c.req.header("content-length") ?? 0) > MAX_BROADCAST_BODY_BYTES) {
    return c.json({ ok: false, error: "request body is too large" }, 413);
  }
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseBroadcastRequest(body);
  if (!parsed.ok) {
    logEvent("broadcast_create", cid, 400, { wabaId: waba.wabaId, reason: "invalid_request" });
    return c.json({ ok: false, error: parsed.error, ...(parsed.invalid ? { invalid: parsed.invalid } : {}) }, 400);
  }
  const phone = resolvePhone(c, waba, body ?? {});
  if (!phone.ok) return c.json({ ok: false, error: phone.error }, phone.status);
  const { request } = parsed;
  const started = await startBroadcast({
    stub: getGatewayStubForWaba(c.env, waba.wabaId),
    createdVia: "api",
    cfg: tenantConfig(getAppConfig(c.env), {
      wabaId: waba.wabaId,
      phoneNumberId: phone.phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: watched(c, waba.wabaId),
    }),
    accountId: account.accountId,
    phoneNumberId: phone.phoneNumberId,
    ratePerMinute: sendRatePerMinute(c.env, account.accountId),
    storage: waba.storage,
    templateName: request.templateName,
    language: request.language,
    ...(key !== undefined ? { key } : {}),
    bodyHash: await sendBodyHash(phone.phoneNumberId, request),
    notVerified: bulkRefusal(waba.sendState),
    build: () => parsed,
  });
  if (!started.ok) {
    const refused = broadcastRefusal(c, started, waba);
    logEvent("broadcast_create", cid, refused.status, { wabaId: waba.wabaId, reason: started.code });
    return refused;
  }
  logEvent("broadcast_create", cid, 202, {
    wabaId: waba.wabaId,
    broadcastId: started.broadcast.id,
    recipients: request.recipients.length,
    replayed: started.replayed,
  });
  return c.json({ ok: true, broadcast: started.broadcast }, 202);
}

/** The HTTP answer for a broadcast the shared path refused. */
function broadcastRefusal(c: AppContext, started: Extract<BroadcastStart, { ok: false }>, waba: AccountWaba): Response {
  switch (started.code) {
    case RELAY_ONLY:
      return c.json({ ok: false, error: RELAY_ONLY }, 409);
    case "send_not_verified":
    case "send_blocked":
      return bulkRefused(c, waba) ?? c.json({ ok: false, error: started.code }, 409);
    case "key_reused":
      return c.json({ ok: false, error: "idempotency_key_reused" }, 422);
    case "too_many_running":
      return c.json({ ok: false, error: "too many running broadcasts on this WABA; wait for one to finish or cancel one" }, 409);
    case "templates_unreachable":
      return c.json({ ok: false, error: started.upstream }, 502);
    case "template_not_approved":
      return c.json({ ok: false, error: started.code, templateStatus: started.templateStatus }, 422);
    default:
      return c.json({ ok: false, error: started.code }, 422);
  }
}

/** The account's WABA stub, or the response that ends the request. */
async function broadcastStub(c: AppContext) {
  const account = c.get("account") ?? null;
  if (!account) return { error: c.json({ ok: false, error: "unauthorized" }, 401) } as const;
  const wabaId = requestedWabaId(c);
  if (!(await ownsWaba(c.env, account, wabaId))) {
    return { error: c.json({ ok: false, error: "WABA is not configured" }, 404) } as const;
  }
  return { account, wabaId, stub: getGatewayStubForWaba(c.env, wabaId) } as const;
}

app.post("/v1/wabas/:wabaId/broadcasts", createBroadcastRoute);
app.post("/v1/wabas/:wabaId/phones/:phoneNumberId/broadcasts", createBroadcastRoute);

app.get("/v1/wabas/:wabaId/broadcasts", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const n = Number(c.req.query("limit") ?? 20);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 50) : 20;
  return c.json({ ok: true, broadcasts: await repeatRead("listBroadcasts", () => getGatewayStubForWaba(c.env, scope.wabaId).listBroadcasts(scope.account.accountId, limit)) });
});

app.get("/v1/wabas/:wabaId/broadcasts/:broadcastId", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const broadcast = await repeatRead("getBroadcast", () => getGatewayStubForWaba(c.env, scope.wabaId).getBroadcast(scope.account.accountId, c.req.param("broadcastId")));
  return broadcast ? c.json({ ok: true, broadcast }) : c.json({ ok: false, error: "broadcast not found" }, 404);
});

app.get("/v1/wabas/:wabaId/broadcasts/:broadcastId/recipients", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const status = c.req.query("status");
  if (status !== undefined && !RECIPIENT_STATUSES.has(status)) {
    return c.json({ ok: false, error: "invalid status" }, 400);
  }
  const after = Number(c.req.query("after") ?? -1);
  const n = Number(c.req.query("limit") ?? 500);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 1000) : 500;
  const recipients = await repeatRead("listBroadcastRecipients", () => getGatewayStubForWaba(c.env, scope.wabaId).listBroadcastRecipients(scope.account.accountId, c.req.param("broadcastId"), {
    ...(status ? { status: status as RecipientStatus } : {}),
    ...(Number.isSafeInteger(after) && after >= 0 ? { after } : {}),
    limit,
  }));
  if (!recipients) return c.json({ ok: false, error: "broadcast not found" }, 404);
  const last = recipients.at(-1);
  return c.json({
    ok: true,
    recipients: recipients.map((row) => ({ ...row, error: parseStoredError(row.error) })),
    ...(recipients.length === limit && last ? { next: last.seq } : {}),
  });
});

app.post("/v1/wabas/:wabaId/broadcasts/:broadcastId/cancel", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const broadcast = await scope.stub.cancelBroadcast(scope.account.accountId, c.req.param("broadcastId"));
  return broadcast ? c.json({ ok: true, broadcast }) : c.json({ ok: false, error: "broadcast not found" }, 404);
});

// --- Scheduled sends (src/scheduled.ts) -------------------------------------

const scheduledJson = (row: ScheduledSend) => ({ ...row, error: parseStoredError(row.error) });

async function putScheduledRoute(c: AppContext) {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const key = c.req.param("key") ?? "";
  if (!SCHEDULE_KEY.test(key)) {
    return c.json({ ok: false, error: "key must be 1-128 characters: letters, digits, . _ : -" }, 400);
  }
  const waba = await getControlPlane(c.env).getWabaForSend(account.accountId, requestedWabaId(c));
  if (waba === ACCOUNT_SUSPENDED) return c.json(SEND_SUSPENDED, 403);
  if (waba === WABA_SUSPENDED) return c.json(SEND_WABA_SUSPENDED, 403);
  if (waba === SUBSCRIPTION_REQUIRED) return c.json(SEND_REFUSED, 402);
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  const relay = relayOnly(c, cid, "scheduled_put", waba.wabaId, waba.storage);
  if (relay) return relay;
  const paused = bulkPaused(c, waba);
  if (paused) {
    logEvent("scheduled_put", cid, 409, { wabaId: waba.wabaId, reason: "bulk_paused" });
    return paused;
  }
  const notVerified = bulkRefused(c, waba);
  if (notVerified) {
    logEvent("scheduled_put", cid, 409, { wabaId: waba.wabaId, reason: waba.sendState });
    return notVerified;
  }
  if (Number(c.req.header("content-length") ?? 0) > MAX_SCHEDULED_BODY_BYTES) {
    return c.json({ ok: false, error: "request body is too large" }, 413);
  }
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseScheduledRequest(body, Date.now());
  if (!parsed.ok) {
    logEvent("scheduled_put", cid, 400, { wabaId: waba.wabaId, reason: "invalid_request" });
    return c.json({ ok: false, error: parsed.error }, 400);
  }
  const phone = resolvePhone(c, waba, body ?? {});
  if (!phone.ok) return c.json({ ok: false, error: phone.error }, phone.status);
  const refusal = await templateRefusal(c, cid, "scheduled_put", waba, phone.phoneNumberId, parsed.request.templateName, parsed.request.language);
  if (refusal) return refusal;

  const put = await getGatewayStubForWaba(c.env, waba.wabaId).putScheduled({
    accountId: account.accountId,
    key,
    phoneNumberId: phone.phoneNumberId,
    request: parsed.request,
    storage: waba.storage,
  });
  const status = put.state === "created" ? 201 : put.state === "replaced" ? 200 : 409;
  logEvent("scheduled_put", cid, status, { wabaId: waba.wabaId, state: put.state });
  if (put.state === RELAY_ONLY) return c.json({ ok: false, error: RELAY_ONLY }, 409);
  if (put.state === "full") return c.json({ ok: false, error: "too_many_scheduled_sends" }, 409);
  if (put.state === "not_pending") {
    return c.json({ ok: false, error: "scheduled_send_not_pending", status: put.scheduled?.status }, 409);
  }
  return c.json({ ok: true, scheduled: put.scheduled && scheduledJson(put.scheduled) }, status);
}

app.put("/v1/wabas/:wabaId/scheduled/:key", putScheduledRoute);
app.put("/v1/wabas/:wabaId/phones/:phoneNumberId/scheduled/:key", putScheduledRoute);

app.get("/v1/wabas/:wabaId/scheduled/:key", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const row = await repeatRead("getScheduled", () => getGatewayStubForWaba(c.env, scope.wabaId).getScheduled(scope.account.accountId, c.req.param("key")));
  return row ? c.json({ ok: true, scheduled: scheduledJson(row) }) : c.json({ ok: false, error: "scheduled send not found" }, 404);
});

app.delete("/v1/wabas/:wabaId/scheduled/:key", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const { state, scheduled } = await scope.stub.cancelScheduled(scope.account.accountId, c.req.param("key"));
  if (state === "missing") return c.json({ ok: false, error: "scheduled send not found" }, 404);
  if (state === "not_pending") {
    return c.json({ ok: false, error: "scheduled_send_not_pending", status: scheduled?.status }, 409);
  }
  return c.json({ ok: true, scheduled: scheduled && scheduledJson(scheduled) });
});

app.get("/v1/wabas/:wabaId/scheduled", async (c) => {
  const scope = await broadcastStub(c);
  if ("error" in scope) return scope.error;
  const status = c.req.query("status");
  if (status !== undefined && !SCHEDULED_STATUSES.has(status)) {
    return c.json({ ok: false, error: "invalid status" }, 400);
  }
  const after = c.req.query("after");
  const n = Number(c.req.query("limit") ?? 100);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 1000) : 100;
  const rows = await repeatRead("listScheduledSends", () => getGatewayStubForWaba(c.env, scope.wabaId).listScheduledSends(scope.account.accountId, {
    ...(status ? { status: status as ScheduledStatus } : {}),
    ...(after !== undefined && SCHEDULE_KEY.test(after) ? { after } : {}),
    limit,
  }));
  const last = rows.at(-1);
  return c.json({
    ok: true,
    scheduled: rows.map(scheduledJson),
    ...(rows.length === limit && last ? { next: last.key } : {}),
  });
});

app.get("/v1/wabas/:wabaId/events", async (c) => {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  // Trimmed as ownership and the stub trim it, so a padded id cannot open its own rate-limit bucket.
  const wabaId = requestedWabaId(c).trim();
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const parsed = parseEventsQuery((name) => c.req.query(name));
  if (!parsed.ok) {
    logEvent("events_list", cid, 400, { wabaId });
    return c.json({ ok: false, error: parsed.error }, 400);
  }
  const waba = await ownedAccess(c.env, account, wabaId);
  if (!waba) {
    logEvent("events_list", cid, 404, { wabaId });
    return c.json({ ok: false, error: "WABA is not configured" }, 404);
  }
  const relay = relayOnly(c, cid, "events_list", wabaId, waba.storage);
  if (relay) return relay;
  const limiter = c.env.READ_RATE_LIMITER;
  if (limiter && !(await limiter.limit({ key: `${account.accountId}:${wabaId}` })).success) {
    logEvent("events_list", cid, 429, { wabaId });
    return c.json({ ok: false, error: "rate limited" }, 429);
  }
  const page = await repeatRead("listEventsAfter", () => getGatewayStubForWaba(c.env, wabaId).listEventsAfter(parsed.query));
  logEvent("events_list", cid, 200, { wabaId, count: page.events.length, hasMore: page.next !== null });
  noStore(c);
  return c.json({
    ok: true,
    events: page.events.map(({ id, receivedAt, payload }) => ({ id, receivedAt, event: JSON.parse(payload) })),
    next: page.next,
  });
});

app.get("/v1/wabas/:wabaId/export", async (c) => {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  const wabaId = requestedWabaId(c);
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  if (!(await ownsWaba(c.env, account, wabaId))) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  const stub = getGatewayStubForWaba(c.env, wabaId);
  const claimStarted = Date.now();
  const claim = await stub.claimExport(exportCooldownMs(c.env));
  const claimMs = Date.now() - claimStarted;
  if (!claim.ok) {
    logEvent("export", cid, 429, { wabaId, retryAfter: claim.retryAfter, claimMs });
    c.header("Retry-After", String(claim.retryAfter));
    return c.json({ ok: false, error: "export rate limited", retryAfter: claim.retryAfter }, 429);
  }
  const body = exportStream(
    { page: (section, after) => stub.exportPage(section, after), config: () => stub.exportConfig() },
    (end, counts, error) => {
      if (error) Sentry.captureException(error);
      logEvent("export", cid, end === "failed" ? 500 : 200, {
        wabaId,
        ...(end === "done" ? {} : { end }),
        claimMs,
        inbound: counts.inbound,
        outbound: counts.outbound,
        deliveries: counts.deliveries,
      });
    },
  );
  return c.body(body, 200, { "Content-Type": "application/json" });
});

const MEDIA_ID_PATTERN = /^\d{1,32}$/;

/** A relay-only account's file, straight from Meta: nothing is stored. */
async function liveMedia(c: AppContext, cid: string, account: RequestAccount, mediaId: string): Promise<Response> {
  // Hono answers HEAD with this route, and would leave the download open.
  if (c.req.method === "HEAD") return c.json({ ok: false, error: "method not allowed" }, 405, { allow: "GET" });
  const waba = await ownedWaba(c.env, account, requestedWabaId(c));
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  const { wabaId } = waba;
  const phone = resolvePhone(c, waba, { phone_number_id: c.req.query("phone_number_id") });
  if (!phone.ok) {
    logEvent("media_get", cid, 400, { wabaId, reason: "invalid_phone" });
    return c.json({ ok: false, error: phone.error }, 400);
  }
  const limiter = c.env.READ_RATE_LIMITER;
  if (limiter && !(await limiter.limit({ key: `${account.accountId}:${wabaId}` })).success) {
    logEvent("media_get", cid, 429, { wabaId });
    return c.json({ ok: false, error: "rate limited" }, 429);
  }
  const media = await openLiveMedia({
    mediaId,
    phoneNumberId: phone.phoneNumberId,
    token: waba.metaAccessToken,
    graphVersion: getAppConfig(c.env).META_GRAPH_VERSION,
    fetch: watched(c, wabaId),
  });
  if (!media.ok) {
    logEvent("media_get", cid, media.status, { wabaId, reason: media.reason });
    return c.json({ ok: false, error: media.error }, media.status);
  }
  logEvent("media_get", cid, 200, { wabaId, size: media.size });
  return new Response(media.body, { headers: media.headers });
}

app.get("/v1/wabas/:wabaId/media/:mediaId", async (c) => {
  const cid = correlationId(c);
  const account = c.get("account") ?? null;
  const wabaId = requestedWabaId(c);
  const mediaId = c.req.param("mediaId");
  if (!account) return c.json({ ok: false, error: "unauthorized" }, 401);
  const waba = await ownedAccess(c.env, account, wabaId);
  if (!waba) return c.json({ ok: false, error: "WABA is not configured" }, 404);
  if (!MEDIA_ID_PATTERN.test(mediaId)) return c.json({ ok: false, error: "media not found" }, 404);
  if (isRelayOnly(waba.storage)) return liveMedia(c, cid, account, mediaId);
  const state = await repeatRead("mediaState", () => getGatewayStubForWaba(c.env, wabaId).mediaState(mediaId));
  const stored = state === "stored" ? await getMedia(c.env.MEDIA, wabaId, mediaId) : null;
  if (!stored) {
    if (state === "pending") {
      logEvent("media_get", cid, 409, { wabaId, reason: "pending" });
      c.header("retry-after", "30");
      return c.json({ ok: false, error: "media_not_ready" }, 409);
    }
    logEvent("media_get", cid, 404, { wabaId });
    return c.json({ ok: false, error: "media not found" }, 404);
  }
  logEvent("media_get", cid, 200, { wabaId, size: stored.size });
  return new Response(stored.body, {
    headers: {
      "content-type": stored.contentType ?? "application/octet-stream",
      "content-length": String(stored.size),
      ...(stored.sha256 ? { "x-media-sha256": stored.sha256 } : {}),
      ...FILE_HEADERS,
    },
  });
});

/** A cron step that fails must not stop the next ones, but it must say why. Sentry already gets what a Durable Object throws. */
const cronFailed = (area: string, event: string) => (error: unknown) => {
  const { name, message } = error instanceof Error ? error : { name: typeof error, message: "" };
  console.warn(JSON.stringify(scrubReport({ level: "warn", area, event, error: name, message })));
};

const worker = {
  fetch: app.fetch,
  scheduled: async (_controller: ScheduledController, env: Bindings): Promise<void> => {
    await reconcilePendingWabas(env).catch(cronFailed("provisioning", "reconcile-error"));
    // Platform notices whose handoff right after the change failed.
    await getControlPlane(env)
      .deliverWabaNotices()
      .catch(cronFailed("notices", "handoff-error"));
    await getControlPlane(env)
      .runFunnelTimers()
      .catch(cronFailed("funnel", "timers-error"));
    // Before the mail below, so a fresh alert's email goes out on the same tick.
    await scanProactiveAlerts(env).catch(cronFailed("alerts", "scan-error"));
    await getControlPlane(env)
      .sendFunnelMail()
      .catch(cronFailed("funnel", "mail-error"));
    // Last: up to 20 Graph reads must not delay the funnel's timers and mail.
    await checkActiveWabas(env).catch(cronFailed("meta_check", "meta-check-error"));
    await purgeRemovedWabas(env).catch(cronFailed("purge", "purge-error"));
    await runStoragePurges(env).catch(cronFailed("purge", "storage-purge-error"));
    await runRetentionPasses(env).catch(cronFailed("retention", "pass-error"));
  },
};

export default Sentry.withSentry(sentryOptions, worker);
