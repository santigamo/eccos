import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import type { Auth } from "../auth/auth";
import { getAuthForRequest } from "../auth/request-auth";
import { auditEvent } from "./audit";
import { clientFacts } from "./client-facts";
import { funnelLedgerFailed, noteConnectError, scheduleRecovery } from "./funnel-recovery";
import { billingPage, billingReturnUrl, billingState, checkoutUrl, portalUrl, type BillingPage, type BillingState } from "../billing/account";
import { syncSubscription } from "../billing/webhook";
import { billingEnabled } from "../billing/config";
import { billingFor, type Billing } from "../billing/context";
import { selectWaba, type ScopeMode } from "@eccos/gateway-contract/select-waba";
import { blocksSends } from "@eccos/gateway-contract/billing-status";
import { HEALTH_DATA_LIMIT, HEALTH_DATA_WINDOWS, type HealthDataState } from "@eccos/gateway-contract/health-data";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { validateAlertRef } from "../lib/proactive-alerts";
import { linkPeople } from "./connect-link-people";
import { type MemberWithoutTwoFactor, membersWithoutTwoFactor } from "./two-factor-members";
import { timedProxy } from "./timing";
import { classifyFailure } from "./classify-failure";
import { type BrowserExchangeResult, connectAudit, forBrowser } from "../lib/connect-result";
import { CONNECT_LINK_PATH } from "../lib/connect-link/api";
import { linkIsLive } from "../lib/connect-link/status";
import {
  type EmbeddedSignupConfig,
  embeddedSignupConfig,
  sessionEventResource,
  validateCodeAndState,
  validateSessionEvent,
} from "../lib/embedded-signup";
import { normalizeBroadcastId, normalizeRecipientStatus, normalizeSeqCursor } from "../lib/broadcasts";
import { normalizeScheduledStatus, normalizeScheduleKey } from "../lib/scheduled";
// The console's template rules, shared with the create and send sheets — and,
// by construction, the same module as `analyzeTemplate`, which is what makes
// them agree.
import {
  TEMPLATE_ID_PATTERN,
  TEMPLATE_NAME_PATTERN,
  type TemplateHeaderMediaFormat,
  analyzeHeaderSample,
  isHeaderMediaFormat,
  validateTemplateDraft,
  validateTemplateEdit,
  validateTemplateSend,
} from "@eccos/core/template-rules";
import { isBsuid } from "@eccos/core/bsuid";
import { parseReturnOrigin } from "@eccos/core/return-origin";
import { normalizeCustomerId, normalizeNumberSearch } from "../lib/customer-id";
import {
  requireAuthContext,
  requireGatewayPermission,
} from "../auth/server-auth";
import type { Grant } from "../auth/step-up";
import { ForbiddenError, memberRole, resolveMemberships } from "../auth/tenant";
import { roleAllows } from "../auth/identity";
import type { ForbiddenReason, GatewayAction, Membership } from "../auth/tenant";
import { validateCreateBroadcastInput } from "./broadcast-input";
import type { ConsoleBroadcastFailureCode } from "../lib/broadcast-failure";
import type {
  HeldEvents,
  ReplayHeldResult,
  BroadcastDetail,
  BroadcastPreflight,
  CreateBroadcastResult,
  BroadcastRecipientStatus,
  BroadcastSummary,
  ScheduledCancelResult,
  ScheduleSendInput,
  ScheduleSendResult,
  ScheduledPage,
  ScheduledStatus,
  AccountFunnel,
  AccountKeyResource,
  AccountResources,
  ConnectExchangeResult,
  ConnectLinkSummary,
  ConnectStartResult,
  ConversationListOpts,
  ConversationOpts,
  ConversationSummary,
  CreateTemplateInput,
  CreateTemplateResult,
  CursorPage,
  DeleteTemplateInput,
  DeleteTemplateResult,
  DeliveryListOpts,
  EditTemplateInput,
  EditTemplateResult,
  DeliveryRecord,
  GatewayApi,
  GatewayStatus,
  InboundListOpts,
  InboundRow,
  IssuedApiKey,
  ManualConnectResult,
  MessageRecord,
  OrganizationAccountContext,
  ThreadView,
  OutboundListOpts,
  OutboundRow,
  ReconcileWabaResult,
  RemoveWabaResult,
  ResubscribeResult,
  RetryFailedResult,
  ScopedOrg,
  ScopedRead,
  SendTemplateTestInput,
  SendTemplateTestResult,
  SendReactionInput,
  SendTextInput,
  SendTextResult,
  SetWabaSubscriberInput,
  SubscriberConfig,
  AccountWebhook,
  PlatformSettings,
  StorageMode,
  StorageModePreview,
  StorageModeState,
  UploadHeaderMediaResult,
  UploadTemplateSampleResult,
} from "@eccos/gateway-contract";

type DashboardListOpts = Omit<DeliveryListOpts, "wabaId">;
type DashboardInboundOpts = Omit<InboundListOpts, "wabaId">;
type DashboardOutboundOpts = Omit<OutboundListOpts, "wabaId">;
type DashboardConversationListOpts = Omit<ConversationListOpts, "wabaId">;
type DashboardConversationOpts = Omit<ConversationOpts, "wabaId">;

// Re-export the shared contract types the routes render against, so the whole
// dashboard reads the operator surface from a single source of truth
// (`@eccos/gateway-contract`) — no more hand-mirrored shapes.
export type {
  AccountKeyResource,
  AccountResources,
  BroadcastDetail,
  BroadcastPreflight,
  BroadcastRecipientRow,
  BroadcastRecipientStatus,
  BroadcastStatus,
  BroadcastSummary,
  ScheduledCancelResult,
  ScheduledPage,
  ScheduledSend,
  ScheduledStatus,
  ScheduleSendFailureCode,
  ScheduleSendResult,
  ConnectExchangeResult,
  ConnectStartResult,
  ConversationSummary,
  CreateTemplateFailureCode,
  CreateTemplateResult,
  CursorPage,
  DeleteTemplateResult,
  DeliveryRecord,
  EditTemplateFailureCode,
  EditTemplateResult,
  GatewayStatus,
  Health,
  InboundRow,
  IssuedApiKey,
  ManualConnectFailureCode,
  ManualConnectResult,
  MessageRecord,
  OperatorCounts,
  OutboundRow,
  OutboundTrailEvent,
  ThreadView,
  ProvisioningStatus,
  ReconcileWabaResult,
  RemoveWabaResult,
  HeldEvents,
  ReplayHeldResult,
  ResubscribeResult,
  RetryFailedResult,
  SendTemplateTestResult,
  SendTestFailureCode,
  SendTextFailureCode,
  SendTextResult,
  SetWabaSubscriberInput,
  SubscriberConfig,
  AccountWebhook,
  PlatformSettings,
  TokenWabaCandidate,
} from "@eccos/gateway-contract";

/**
 * Which class of failure a server function hit (eccos-k5a).
 *
 * Decided at the boundary from the THROWN ERROR'S TYPE, never from its message.
 * `UnauthorizedError` / `ForbiddenError` come out of the identity plane long
 * before any RPC is attempted, so a page that receives one must not claim the
 * gateway is unreachable: only `"unreachable"` has established that.
 */
export type FailureKind = "unreachable" | "unauthenticated" | "forbidden";

/** The `{ ok: false }` half of {@link Result}, carrying what actually failed. */
export interface Failure {
  ok: false;
  kind: FailureKind;
  /** The underlying message. Diagnostic detail, never the UI's discriminator. */
  error: string;
  /** Which authorization dead end this is. Present for `kind: "forbidden"`. */
  reason?: ForbiddenReason;
  /** The gateway's own refusal, for the screens that word it (`lib/health-data.ts`). */
  code?: typeof HEALTH_DATA_LIMIT;
  /**
   * The organizations to choose between. Populated only for
   * `reason: "select-organization"`, where the choice IS the remedy.
   */
  organizations?: Membership[];
}

/**
 * Discriminated result wrapper. Every server function narrows an unconfigured
 * or unreachable gateway — and every authorization refusal — to `{ ok: false }`
 * instead of throwing, so pages render a graceful state and a plain
 * `vite build` / SSR without a running gateway never crashes.
 */
export type Result<T> = { ok: true; data: T } | Failure;

export type { ForbiddenReason, Membership } from "../auth/tenant";
export type { BillingPage, BillingState } from "../billing/account";
import type { Activation } from "../lib/activation";

/**
 * Identity-plane access (contract §1/§5): every server function resolves the
 * session server-side and re-validates the organization permission via the
 * `auth/server-auth` seam. There is no installation identity, no
 * browser-supplied accountId, and no cross-request authorization caching.
 */

/** Build the request-scoped auth instance from the Worker bindings. */
function requestAuth(): Auth {
  return getAuthForRequest(getRequest(), env);
}

/** Authenticated actor context for audit events. */
interface ActorContext {
  organizationId: string;
  session: { userId: string; email: string };
}

async function requireActor(grant: Grant): Promise<ActorContext> {
  // One auth instance and one Request per actor resolution; the request-scoped
  // session memo (request-memo.ts) additionally dedupes the underlying
  // `auth.api.getSession` to a single D1 read per request (eccos-ya5).
  const auth = requestAuth();
  const request = getRequest();
  const organizationId = await requireGatewayPermission(auth, request, grant);
  const { session } = await requireAuthContext(auth, request);
  return { organizationId, session };
}

/**
 * Arbitrary JSON value. TanStack Start validates that server-function return
 * types are serializable and rejects bare `unknown`, so the contract's
 * `TemplatesResult` (whose `data` / `error` are `unknown`) is surfaced across
 * the boundary through this JSON type — semantically the same untyped payload,
 * just serialization-checkable. The templates route re-narrows `data`.
 */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type TemplatesResult = { ok: true; data: Json } | { ok: false; error: Json };

export type GatewayStatusResult = { ok: true; status: GatewayStatus } | Failure;

export interface DashboardScope {
  accountId: string;
  selectedWabaId: string;
  resources: AccountResources;
}

export interface DashboardOverview {
  status: GatewayStatus;
  scope: DashboardScope;
}

export type DashboardOverviewResult = Result<DashboardOverview>;
export type DashboardState =
  | { stage: "unassigned" }
  | { stage: "no-organization" }
  | ({ stage: "account-ready"; resources: AccountResources; billing?: BillingFlag; alerts?: ProactiveAlert[] } & RoleFlag)
  | ({ stage: "ready"; status: GatewayStatus; scope: DashboardScope; billing?: BillingFlag; alerts?: ProactiveAlert[] } & RoleFlag);
/**
 * `canAdminister`: the member's role may connect numbers, manage keys and settings; the server refuses either way.
 * `canOperate`: the role may send, schedule and cancel from the console; the server refuses either way.
 * `role`: Better Auth's role string, for display.
 */
export type RoleFlag = { canAdminister: boolean; canOperate: boolean; role: string };
/**
 * Present only while billing is on. `subscribed`: a closed account whose
 * subscription still exists, so billing opens its portal. `canManage`: the
 * member's role may start or manage it, the same permission the checkout requires.
 * `activation`: the first success and the end of its 72h window, from the funnel clock.
 */
export type BillingFlag = { subscribed: boolean; canManage: boolean; activation?: Activation | null };
export type DashboardStateResult = Result<DashboardState>;
export type DashboardScopeInput = { wabaId?: string };

const WABA_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const PHONE_NUMBER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** Digits only, E.164's 15-digit ceiling — what the Cloud API accepts as `to`. */
const RECIPIENT_PATTERN = /^[0-9]{5,15}$/;
/** A pasted Meta access token: printable ASCII, no whitespace. */
const META_TOKEN_PATTERN = /^[\x21-\x7e]+$/;
const MIN_META_TOKEN_LENGTH = 20;
const MAX_META_TOKEN_LENGTH = 1024;
/**
 * A WhatsApp Business Account id the operator TYPED. Every other `wabaId` the
 * console sends came out of its own registry; this one is hand-copied from
 * Business settings, so the shape is Meta's (numeric) and the ceiling is real.
 */
const TYPED_WABA_ID_PATTERN = /^[0-9]{1,32}$/;

function inputRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("invalid dashboard request");
  }
  return input as Record<string, unknown>;
}

function optionalWabaId(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("wabaId must be a string");
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (!WABA_ID_PATTERN.test(normalized)) throw new Error("invalid wabaId");
  return normalized;
}

/**
 * The typed twin of {@link optionalWabaId}, for the one input an operator
 * writes by hand. Same trim / empty→undefined contract; a stricter shape
 * (Meta's ids are digits) and a sentence the panel can show, naming the
 * shape and never the value.
 */
function typedWabaId(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("wabaId must be a string");
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (!TYPED_WABA_ID_PATTERN.test(normalized)) {
    throw new Error(
      "that does not look like a WhatsApp Business Account id — digits only, without spaces or a URL",
    );
  }
  return normalized;
}

function validateScopeInput(input: unknown): DashboardScopeInput | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  return wabaId ? { wabaId } : {};
}

/** One optional short string filter — a status, a kind. Bounded so a hand-built
 * request cannot push an unbounded value into a SQL parameter. */
function optionalFilter(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length === 0 || value.length > 100) {
    throw new Error(`${name} must be a non-empty string`);
  }
  return value;
}

/** A log's number search: at least 3 digits of a number, or a BSUID. */
function optionalNumberSearch(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const needle = normalizeNumberSearch(value);
  if (!needle) throw new Error("to must be at least 3 digits of a phone number, or a BSUID");
  return needle;
}

/** The `before` cursor: a row id, so a positive safe integer and nothing else. */
function optionalCursor(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

function validateDeliveryInput(input: unknown): (DashboardListOpts & DashboardScopeInput) | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const status = optionalFilter(record.status, "status");
  const limit = optionalCursor(record.limit, "limit");
  const before = optionalCursor(record.before, "before");
  return { ...(wabaId ? { wabaId } : {}), ...(status !== undefined ? { status } : {}), ...(limit !== undefined ? { limit } : {}), ...(before !== undefined ? { before } : {}) };
}

/**
 * The event log's narrowing. `type` is an `inbound_events.type` value and
 * `deliveryStatus` a `deliveries.status` value — the route translates the
 * console's words (`waiting`, `forwarded`) before they get here, so the wire
 * carries the database's vocabulary and only that.
 */
function validateInboundInput(input: unknown): (DashboardInboundOpts & DashboardScopeInput) | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const type = optionalFilter(record.type, "type");
  const deliveryStatus = optionalFilter(record.deliveryStatus, "deliveryStatus");
  const to = optionalNumberSearch(record.to);
  const limit = optionalCursor(record.limit, "limit");
  const before = optionalCursor(record.before, "before");
  return {
    ...(wabaId ? { wabaId } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(deliveryStatus !== undefined ? { deliveryStatus } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(before !== undefined ? { before } : {}),
  };
}

const CURSOR_TOKEN_PATTERN = /^[A-Za-z0-9+/=]{1,128}$/;

/** A conversation page cursor is opaque to the console: it is only ever passed back as-is. */
function optionalCursorToken(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !CURSOR_TOKEN_PATTERN.test(value)) {
    throw new Error("cursor must be a page cursor from a previous page");
  }
  return value;
}

const MAX_CONVERSATION_QUERY_LENGTH = 100;

/** The inbox search: a name or a customer id, trimmed. Blank means no filter. */
function optionalConversationQuery(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("q must be a string");
  const q = value.trim();
  if (q.length > MAX_CONVERSATION_QUERY_LENGTH) {
    throw new Error(`q must be at most ${MAX_CONVERSATION_QUERY_LENGTH} characters`);
  }
  return q || undefined;
}

export function validateConversationListInput(
  input: unknown,
): (DashboardConversationListOpts & DashboardScopeInput) | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const limit = optionalCursor(record.limit, "limit");
  const cursor = optionalCursorToken(record.cursor);
  const q = optionalConversationQuery(record.q);
  return {
    ...(wabaId ? { wabaId } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
    ...(q !== undefined ? { q } : {}),
  };
}

/** Marking a conversation read or unread: the customer's number or BSUID, and the flag. */
export function validateMarkConversationInput(input: unknown): { wabaId: string; waId: string; read: boolean } {
  const record = inputRecord(input);
  const waId = normalizeCustomerId(record.waId);
  if (!waId) throw new Error("waId must be a phone number or a BSUID");
  if (typeof record.read !== "boolean") throw new Error("read must be true or false");
  return { ...validateWabaInput(record), waId, read: record.read };
}

/** A thread read needs the customer's number (digits or formatted) or BSUID. */
export function validateConversationInput(input: unknown): DashboardConversationOpts & DashboardScopeInput {
  const record = inputRecord(input);
  const waId = normalizeCustomerId(record.waId);
  if (!waId) throw new Error("waId must be a phone number or a BSUID");
  const wabaId = optionalWabaId(record.wabaId);
  const limit = optionalCursor(record.limit, "limit");
  const cursor = optionalCursorToken(record.cursor);
  return {
    ...(wabaId ? { wabaId } : {}),
    waId,
    ...(limit !== undefined ? { limit } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
  };
}

function validateOutboundInput(input: unknown): (DashboardOutboundOpts & DashboardScopeInput) | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const status = optionalFilter(record.status, "status");
  const to = optionalNumberSearch(record.to);
  const limit = optionalCursor(record.limit, "limit");
  const before = optionalCursor(record.before, "before");
  if (record.outcome !== undefined && record.outcome !== "undelivered") throw new Error("outcome must be undelivered");
  return {
    ...(wabaId ? { wabaId } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(record.outcome === "undelivered" ? { outcome: "undelivered" as const } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(before !== undefined ? { before } : {}),
  };
}

export function validateOutboundMessageInput(input: unknown): { wabaId: string; messageId: string } {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  const id = messageId(record.messageId);
  if (!id) throw new Error("messageId is required");
  return { wabaId, messageId: id };
}

/** Page sizes: a broadcast summary is two aggregate queries over up to 10 000 recipients. */
const BROADCAST_PAGE_SIZE = 20;
const RECIPIENT_PAGE_SIZE = 100;

function requiredBroadcastId(value: unknown): string {
  const id = normalizeBroadcastId(value);
  if (!id) throw new Error("invalid broadcastId");
  return id;
}

export function validateBroadcastListInput(input: unknown): { wabaId?: string; cursor?: string } | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (record.cursor !== undefined) requiredBroadcastId(record.cursor);
  return { ...(wabaId ? { wabaId } : {}), ...(record.cursor !== undefined ? { cursor: record.cursor as string } : {}) };
}

export function validateBroadcastInput(input: unknown): {
  wabaId?: string;
  broadcastId: string;
  status?: BroadcastRecipientStatus;
  cursor?: string;
} {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const broadcastId = requiredBroadcastId(record.broadcastId);
  const status = normalizeRecipientStatus(record.status);
  if (record.status !== undefined && !status) throw new Error("invalid status");
  const cursor = typeof record.cursor === "string" ? normalizeSeqCursor(record.cursor) : undefined;
  if (record.cursor !== undefined && !cursor) throw new Error("invalid cursor");
  return {
    ...(wabaId ? { wabaId } : {}),
    broadcastId,
    ...(status ? { status } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

export function validateCancelBroadcastInput(input: unknown): { wabaId: string; broadcastId: string } {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { wabaId, broadcastId: requiredBroadcastId(record.broadcastId) };
}

const SCHEDULED_PAGE_SIZE = 50;

function requiredScheduleKey(value: unknown): string {
  const key = normalizeScheduleKey(value);
  if (!key) throw new Error("invalid key");
  return key;
}

export function validateScheduledListInput(
  input: unknown,
): { wabaId?: string; status?: ScheduledStatus; cursor?: string } | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  const status = normalizeScheduledStatus(record.status);
  if (record.status !== undefined && !status) throw new Error("invalid status");
  if (record.cursor !== undefined && !normalizeScheduleKey(record.cursor)) throw new Error("invalid cursor");
  return {
    ...(wabaId ? { wabaId } : {}),
    ...(status ? { status } : {}),
    ...(record.cursor !== undefined ? { cursor: record.cursor as string } : {}),
  };
}

export function validateCancelScheduledInput(input: unknown): { wabaId: string; key: string } {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { wabaId, key: requiredScheduleKey(record.key) };
}

export function validateScheduleSendInput(input: unknown): ScheduleSendInput {
  const record = inputRecord(input);
  return {
    ...validateSendTestInput({ ...record, idempotencyKey: undefined }),
    key: requiredScheduleKey(record.key),
    sendAt: epochMs(record.sendAt, "sendAt"),
    expiresAt: epochMs(record.expiresAt, "expiresAt"),
  };
}

function epochMs(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be epoch milliseconds`);
  }
  return value;
}

function validateRetryInput(input: unknown): { id: number; wabaId: string } {
  const record = inputRecord(input);
  if (typeof record.id !== "number" || !Number.isSafeInteger(record.id) || record.id <= 0) {
    throw new Error("id must be a positive integer");
  }
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { id: record.id, wabaId };
}

/**
 * The bulk retry's request: a WABA and a window of epoch milliseconds.
 *
 * Zod refuses what the gateway would otherwise throw on (`NaN`, `Infinity`, a
 * fraction, an inverted window) so the operator reads a sentence naming the
 * field instead of a Durable Object error, and a hand-built request never gets
 * as far as the RPC. Unknown keys are stripped, which is how a browser-supplied
 * `accountId` stays what it always is here: UX input that never reaches the
 * gateway. Both ends are inclusive, matching `RetryFailedWindow`.
 */
const retryFailedInput = z
  .object({
    wabaId: z
      .string("wabaId is required")
      .trim()
      .min(1, "wabaId is required")
      .regex(WABA_ID_PATTERN, "invalid wabaId"),
    from: z
      .number("from must be a number of epoch milliseconds")
      .int("from must be a whole number of epoch milliseconds"),
    to: z
      .number("to must be a number of epoch milliseconds")
      .int("to must be a whole number of epoch milliseconds"),
  })
  .refine((window) => window.from <= window.to, { message: "from must not be after to", path: ["to"] });

export function validateRetryFailedInput(input: unknown): z.infer<typeof retryFailedInput> {
  const parsed = retryFailedInput.safeParse(inputRecord(input));
  // The first issue only, as a plain sentence: a ZodError's own message is a
  // JSON dump of every issue, which is not something to show an operator.
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "invalid dashboard request");
  return parsed.data;
}

/** A WABA the operator is asking about by id; the account is never theirs to pick. */
function validateWabaInput(input: unknown): { wabaId: string } {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { wabaId };
}

/**
 * The forwarding-target write, in the vocabulary the contract now speaks
 * ({@link SetWabaSubscriberInput}): every field states ONE intention.
 *
 * `url` is a string to set the target and `null` to REMOVE it. It used to be
 * `required`, so the console had no way to say "stop forwarding" at all — the
 * only exit was a URL nobody listens on, which keeps failing deliveries against
 * a destination that is gone.
 *
 * `secret` is absent to keep the stored one, a string to replace it, and `null`
 * to remove it. The EMPTY STRING IS REFUSED here exactly as the gateway refuses
 * it: it used to mean "keep", which made an untouched password box and a
 * cleared one the same request. Clearing has its own spelling now, so the
 * ambiguity has nowhere left to live — and a caller that sends `""` is stating
 * something it cannot mean, which is worth an error rather than a guess.
 *
 * `messagesOnly` belongs to a number's own target; the workspace's write drops it.
 */
function validateSubscriberInput(input: unknown): SetWabaSubscriberInput & DashboardScopeInput {
  const record = inputRecord(input);
  if (record.url !== null && (typeof record.url !== "string" || record.url.trim() === "")) {
    throw new Error("url must be a non-empty string, or null to remove the target");
  }
  if (record.secret !== undefined && record.secret !== null && typeof record.secret !== "string") {
    throw new Error("secret must be a string, or null to remove it");
  }
  if (typeof record.secret === "string" && record.secret.trim() === "") {
    throw new Error("secret cannot be empty: pass null to remove it, or omit it to keep the stored one");
  }
  if (record.messagesOnly !== undefined && typeof record.messagesOnly !== "boolean") {
    throw new Error("messagesOnly must be a boolean");
  }
  const wabaId = optionalWabaId(record.wabaId);
  const url = record.url === null ? null : (record.url as string).trim();
  const secret = typeof record.secret === "string" ? record.secret.trim() : record.secret;
  return {
    url,
    ...(secret === undefined ? {} : { secret }),
    ...(record.messagesOnly === undefined ? {} : { messagesOnly: record.messagesOnly }),
    ...(wabaId ? { wabaId } : {}),
  };
}

/**
 * A send's `to`: a BSUID verbatim (the gateway maps it to Meta's `recipient`),
 * or a number as operators paste it — "+34 600-00 00 11", "(600) 000 011" —
 * stripped to the digits the Cloud API accepts.
 */
function validateRecipient(value: unknown): string {
  if (typeof value !== "string") throw new Error("recipient is required");
  if (isBsuid(value.trim())) return value.trim();
  const to = value.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (!RECIPIENT_PATTERN.test(to)) {
    throw new Error("recipient must be 5 to 15 digits in international format, or a BSUID");
  }
  return to;
}

/**
 * The console's send validator — the strict one (the gateway re-checks the same
 * shapes as defense in depth, but this is where an operator's typing is turned
 * into a Meta-shaped request). The template half of it is
 * `validateTemplateSend` in `@eccos/core/template-rules`.
 *
 * `wabaId` and `phoneNumberId` are REQUIRED: a test send must never silently
 * fall back to "the account's first WABA". Which number the message leaves from
 * is the whole point of the exercise.
 *
 * Exported, unlike its siblings, so the refusal matrix can be asserted
 * directly — one call per rejected shape is cheaper than one route call each.
 * That is a convenience, not a necessity: the suite's shared
 * `@tanstack/react-start` fake DOES run `.validator()`
 * (tests/helpers/server-fn-mocks.ts), so route-level normalization is proven
 * through the route itself by the tripwire in tests/gateway.test.ts.
 */
export function validateSendTestInput(input: unknown): SendTemplateTestInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  if (typeof record.phoneNumberId !== "string" || !PHONE_NUMBER_ID_PATTERN.test(record.phoneNumberId.trim())) {
    throw new Error("phoneNumberId is required");
  }
  const to = validateRecipient(record.to);
  return {
    wabaId,
    phoneNumberId: record.phoneNumberId.trim(),
    to,
    ...validateTemplateSend(record),
    ...idempotencyKey(record.idempotencyKey),
  };
}

/** A UUID from the console's send gate; optional, so a missing key just sends. */
function idempotencyKey(value: unknown): { idempotencyKey?: string } {
  if (value === undefined) return {};
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error("invalid idempotency key");
  return { idempotencyKey: value };
}

/** Meta's ceiling for a free-text body. */
const MAX_TEXT_LENGTH = 4096;
/** A Meta message id (`wamid.…`): the charset Meta uses, bounded before it reaches Meta. */
const MESSAGE_ID_PATTERN = /^[A-Za-z0-9.+/=_:-]{1,256}$/;
/** One emoji, as an operator types it: a single grapheme, which is bounded in code units too. */
const MAX_EMOJI_LENGTH = 32;
const EMOJI_GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function messageId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return MESSAGE_ID_PATTERN.test(id) ? id : null;
}

/** The quoted message of a reply; optional, so a plain send carries none. */
function replyToMessageId(value: unknown): { replyToMessageId?: string } {
  if (value === undefined) return {};
  const id = messageId(value);
  if (!id) throw new Error("replyToMessageId is not a valid message id");
  return { replyToMessageId: id };
}

/** The console's test screens mark their sends; the composer sends none. */
function testSource(value: unknown): { source?: "console_test" } {
  if (value === undefined) return {};
  if (value !== "console_test") throw new Error("invalid source");
  return { source: "console_test" };
}

/**
 * The composer's one free-text message. The body is trimmed, because a message
 * of only whitespace is not a message; the recipient is normalized exactly as
 * the template sheet normalizes it.
 */
export function validateSendTextInput(input: unknown): SendTextInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  if (typeof record.phoneNumberId !== "string" || !PHONE_NUMBER_ID_PATTERN.test(record.phoneNumberId.trim())) {
    throw new Error("phoneNumberId is required");
  }
  const to = validateRecipient(record.to);
  if (typeof record.text !== "string") throw new Error("message text is required");
  const text = record.text.trim();
  if (!text) throw new Error("message text is required");
  if (text.length > MAX_TEXT_LENGTH) throw new Error("message text is too long");
  return {
    wabaId,
    phoneNumberId: record.phoneNumberId.trim(),
    to,
    text,
    ...replyToMessageId(record.replyToMessageId),
    ...idempotencyKey(record.idempotencyKey),
    ...testSource(record.source),
  };
}

/**
 * The composer's reaction. `emoji` is one grapheme, or "" to remove the reaction:
 * the gateway passes it to Meta as typed, so this is where a second emoji or a
 * word is refused.
 */
export function validateSendReactionInput(input: unknown): SendReactionInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  if (typeof record.phoneNumberId !== "string" || !PHONE_NUMBER_ID_PATTERN.test(record.phoneNumberId.trim())) {
    throw new Error("phoneNumberId is required");
  }
  const to = validateRecipient(record.to);
  const reactedTo = messageId(record.messageId);
  if (!reactedTo) throw new Error("messageId is required");
  if (typeof record.emoji !== "string") throw new Error("emoji must be a string");
  const emoji = record.emoji;
  if (emoji.length > MAX_EMOJI_LENGTH || (emoji !== "" && [...EMOJI_GRAPHEMES.segment(emoji)].length !== 1)) {
    throw new Error("emoji must be one emoji, or empty to remove the reaction");
  }
  return {
    wabaId,
    phoneNumberId: record.phoneNumberId.trim(),
    to,
    messageId: reactedTo,
    emoji,
    ...idempotencyKey(record.idempotencyKey),
  };
}

/**
 * The console's authoring validator — the strict one, and the place where the
 * agreement with the send surface is enforced on the SERVER rather than only in
 * the sheet.
 *
 * The rules are `validateTemplateDraft` in `@eccos/core/template-rules`, which
 * runs the very `analyzeDraftBody` the form runs, so a request that skipped the
 * UI cannot author a body the "Send test" sheet would later refuse; the gateway
 * re-checks the same shapes and THROWS, which is only unreachable while this
 * stays the strict one.
 *
 * Exported for the same reason as {@link validateSendTestInput}: one call per
 * rejected shape is cheaper than one route call each.
 */
export function validateCreateTemplateInput(input: unknown): CreateTemplateInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { wabaId, ...validateTemplateDraft(record) };
}

interface HeaderFileInput {
  wabaId: string;
  format: TemplateHeaderMediaFormat;
  file: File;
}

/** A media header's file, as the authoring page posts it. */
export function validateHeaderFileInput(input: unknown): HeaderFileInput {
  if (!(input instanceof FormData)) throw new Error("invalid dashboard request");
  const wabaId = optionalWabaId(input.get("wabaId"));
  if (!wabaId) throw new Error("wabaId is required");
  const format = input.get("format");
  if (!isHeaderMediaFormat(format)) throw new Error("header format must be image, video or document");
  const file = input.get("file");
  if (!(file instanceof File)) throw new Error("the header needs a file");
  const analysis = analyzeHeaderSample(format, file);
  if (!analysis.ok) throw new Error(analysis.reason);
  return { wabaId, format, file };
}

/** The same for a send, which names its number. */
export function validateHeaderMediaInput(input: unknown): HeaderFileInput & { phoneNumberId: string } {
  const file = validateHeaderFileInput(input);
  const phoneNumberId = (input as FormData).get("phoneNumberId");
  if (typeof phoneNumberId !== "string" || !phoneNumberId) throw new Error("phoneNumberId is required");
  return { ...file, phoneNumberId };
}

/**
 * One template translation's new content. `name` and `language` identify it
 * and cannot change; `category` is optional because Meta refuses to change an
 * APPROVED template's.
 */
export function validateEditTemplateInput(input: unknown): EditTemplateInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  return { wabaId, ...validateTemplateEdit(record) };
}

/** One translation of one template, named by BOTH its name and its Graph id.
 * The id is required because the name-only Meta call deletes every language. */
export function validateDeleteTemplateInput(input: unknown): DeleteTemplateInput {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  if (!wabaId) throw new Error("wabaId is required");
  if (typeof record.name !== "string" || !TEMPLATE_NAME_PATTERN.test(record.name.trim())) {
    throw new Error("invalid template name");
  }
  if (typeof record.templateId !== "string" || !TEMPLATE_ID_PATTERN.test(record.templateId.trim())) {
    throw new Error("invalid template id");
  }
  return { wabaId, name: record.name.trim(), templateId: record.templateId.trim() };
}

function validateSetupInput(input: unknown): { name?: string } | undefined {
  if (input === undefined) return undefined;
  const record = inputRecord(input);
  if (record.name === undefined) return {};
  if (typeof record.name !== "string") throw new Error("name must be a string");
  const name = record.name.trim();
  if (name.length > 200) throw new Error("name must be at most 200 characters");
  return name ? { name } : {};
}

/**
 * Read the `GATEWAY` service binding and invoke the gateway's RPC entrypoint.
 *
 * `env.GATEWAY` is re-typed as a `Service` over the shared `GatewayApi` contract
 * in `src/env.d.ts` — the same interface the gateway's `GatewayRPC implements` —
 * so no cast is needed here. That declaration is the single type tying the two
 * Workers together. The runtime `if (!gateway)` guard still covers a genuinely
 * missing binding (e.g. running the dashboard without the gateway).
 */
async function withGateway<T>(
  fn: (gateway: GatewayApi, organizationId: string | undefined) => Promise<T>,
  grant?: Grant,
): Promise<Result<T>> {
  const gateway = env.GATEWAY;
  if (!gateway) {
    return { ok: false, kind: "unreachable", error: "GATEWAY service binding is not configured" };
  }
  try {
    // The permission check runs INSIDE the boundary on purpose: an
    // authorization refusal must come back classified as one, not escape as a
    // thrown server-function error (or, worse, get reported as a dead gateway).
    const organizationId = grant
      ? await requireGatewayPermission(requestAuth(), getRequest(), grant)
      : undefined;
    return { ok: true, data: await fn(timedProxy(getRequest().headers, gateway, "rpc-"), organizationId) };
  } catch (err) {
    if (isHealthLimitError(err)) return { ok: false, kind: "forbidden", code: HEALTH_DATA_LIMIT, error: HEALTH_DATA_LIMIT };
    return classifyFailure(err);
  }
}

/** The gateway's refusal crosses the service binding as an error with only its message. */
const isHealthLimitError = (err: unknown) => err instanceof Error && err.message === HEALTH_DATA_LIMIT;

type ResolvedScope = ScopedRead<unknown>["scope"];

type ResolvedAccount = OrganizationAccountContext;

const accountsByRequest = new WeakMap<Headers, { organizationId: string; account: Promise<ResolvedAccount> }>();

/**
 * Resolve the Eccos account for the signed-in user's organization (contract §1):
 * session → membership → organization_accounts link → account. The link is the
 * server-owned mapping in the control plane; a pending/disabled/unknown link
 * fails closed, and a missing one is reconciled there (contract §2) — all in
 * ONE gateway call. The org id is re-validated against membership inside
 * requirePermission before any RPC runs.
 *
 * Memoized per Request (never across requests, contract §5/§10): SSR consumers
 * of one request share a single control-plane trip. A rejection is not cached.
 */
async function resolveOrganizationAccount(
  gateway: GatewayApi,
): Promise<ResolvedAccount> {
  const organizationId = await requireGatewayPermission(requestAuth(), getRequest(), "view");
  const headers = getRequest().headers;
  const cached = accountsByRequest.get(headers);
  if (cached?.organizationId === organizationId) return cached.account;
  const account = gateway.resolveOrganizationScope(organizationId);
  const entry = { organizationId, account };
  accountsByRequest.set(headers, entry);
  account.catch(() => {
    if (accountsByRequest.get(headers) === entry) accountsByRequest.delete(headers);
  });
  return account;
}

function resolveScopeFromAccount(
  account: ResolvedAccount,
  requestedWabaId?: string,
  rejectUnknown = false,
  mode: ScopeMode = "active",
): ResolvedScope {
  const { accountId, resources } = account;
  const { wabaId } = selectWaba(accountId, resources.wabas, requestedWabaId, rejectUnknown, mode);
  return { wabaId, accountId, resources };
}

async function resolveScope(
  gateway: GatewayApi,
  requestedWabaId?: string,
  rejectUnknown = false,
  mode: ScopeMode = "active",
): Promise<ResolvedScope> {
  const account = await resolveOrganizationAccount(gateway);
  return resolveScopeFromAccount(account, requestedWabaId, rejectUnknown, mode);
}

function dashboardScope(scope: ResolvedScope): DashboardScope {
  return {
    accountId: scope.accountId,
    selectedWabaId: scope.wabaId,
    resources: {
      ...scope.resources,
      keys: [...scope.resources.keys].sort((a, b) => a.keyId.localeCompare(b.keyId)),
      wabas: [...scope.resources.wabas]
        .sort((a, b) => a.wabaId.localeCompare(b.wabaId))
        .map((waba) => ({
          ...waba,
          phones: [...waba.phones].sort((a, b) => a.phoneNumberId.localeCompare(b.phoneNumberId)),
        })),
      phones: [...scope.resources.phones].sort(
        (a, b) => a.wabaId.localeCompare(b.wabaId) || a.phoneNumberId.localeCompare(b.phoneNumberId),
      ),
    },
  };
}

/** The WABA comes from the resolved scope, never from the browser's options. */
function withoutWaba<T extends { wabaId?: string }>(opts: T | undefined): Omit<T, "wabaId"> {
  const { wabaId: _wabaId, ...rest } = opts ?? ({} as T);
  return rest;
}

/** What a scoped server function needs from its caller. */
interface ScopedOptions {
  /** What the operation requires, checked inside the failure boundary. */
  action: Grant;
  /** WABA the operator asked about; the account is never theirs to pick. */
  wabaId?: string;
  /** Refuse a WABA the account does not own instead of falling back to its first. */
  rejectUnknown?: boolean;
  /** Whether a not-yet-active WABA is acceptable. Defaults to `"active"`. */
  scope?: ScopeMode;
}

async function withScopedGateway<T>(
  options: ScopedOptions,
  fn: (gateway: GatewayApi, scope: ResolvedScope) => Promise<T>,
): Promise<Result<T>> {
  return withGateway(async (gateway) => {
    const scope = await resolveScope(
      gateway,
      options.wabaId,
      options.rejectUnknown ?? false,
      options.scope ?? "active",
    );
    return fn(gateway, scope);
  }, options.action);
}

/**
 * A scoped READ: one gateway call that resolves the account, enforces WABA
 * ownership and reads the data (`read*`), returning the scope it resolved.
 * `organizationId` is the one the auth layer just validated.
 */
async function withScopedRead<T>(
  options: ScopedOptions,
  read: (gateway: GatewayApi, org: ScopedOrg) => Promise<ScopedRead<T>>,
): Promise<Result<ScopedRead<T>>> {
  return withGateway((gateway, organizationId) => {
    // Always set: the permission check runs because `options.action` is passed.
    if (!organizationId) throw new Error("organization was not resolved");
    return read(gateway, {
      organizationId,
      wabaId: options.wabaId,
      rejectUnknown: options.rejectUnknown,
      mode: options.scope,
    });
  }, options.action);
}

const dataOf = <T>(res: Result<ScopedRead<T>>): Result<T> => (res.ok ? { ok: true, data: res.data.data } : res);

const withScopedData = <T>(
  options: ScopedOptions,
  read: (gateway: GatewayApi, org: ScopedOrg) => Promise<ScopedRead<T>>,
): Promise<Result<T>> => withScopedRead(options, read).then(dataOf);

/** Status page loader — kept returning `{ status }` for the existing route. */
export const getGatewayStatus = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(
    async ({ data }): Promise<GatewayStatusResult> => {
      const res = await withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
        gateway.readStatus(org),
      );
      return res.ok ? { ok: true, status: res.data } : res;
    },
  );

export const getDashboardScope = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(
    ({ data }): Promise<Result<DashboardScope>> =>
      withScopedGateway({ action: "view", wabaId: data?.wabaId }, (_, scope) =>
        Promise.resolve(dashboardScope(scope)),
      ),
  );

export const getDashboardState = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(
    ({ data }): Promise<DashboardStateResult> =>
      withGateway(async (gateway) => {
        // First-run onboarding (before the permission check): a session with
        // zero organization memberships cannot resolve a tenant, so the caller
        // is routed to /onboarding instead of failing closed with a gateway
        // error that reads as an infrastructure outage.
        const auth = requestAuth();
        const request = getRequest();
        await requireAuthContext(auth, request);
        const memberships = await resolveMemberships(auth, request.headers);
        if (memberships.length === 0) {
          return { stage: "no-organization" };
        }
        const organizationId = await requireGatewayPermission(auth, request, "view");
        const state = await gateway.readDashboardState({ organizationId, wabaId: data?.wabaId });
        // "account-ready" means "there is no data plane to show yet", not "there
        // are no WABAs": a WABA still awaiting its phone number is connected but
        // has no Durable Object worth reading, and resolving a scope for it
        // would throw — which the boundary would then report as a dead gateway
        // on EVERY page, /numbers included, where the note explaining the state
        // lives. Both consumers of this stage (the __root redirect and
        // numbers.tsx) already do the right thing with resources present.
        const role = await memberRole(auth, request.headers, organizationId);
        const canAdminister = roleAllows(role, "administer");
        const canOperate = roleAllows(role, "operate");
        const billing = billingEnabled(env)
          ? {
              billing: {
                subscribed: await closedSubscription(gateway, state),
                canManage: canAdminister,
                activation: activationOf(state.resources.account?.funnel),
              },
            }
          : {};
        // Only when there are some, like `billing`.
        const alerts = state.alerts?.length ? { alerts: state.alerts } : {};
        if (!state.status) return { stage: "account-ready", resources: state.resources, canAdminister, canOperate, role, ...alerts, ...billing };
        return {
          stage: "ready",
          canAdminister,
          canOperate,
          role,
          ...alerts,
          status: state.status.data,
          scope: dashboardScope(state.status.scope),
          ...billing,
        };
      }),
  );

function activationOf(funnel: AccountFunnel | undefined): Activation | null {
  return funnel?.activatedAt != null && funnel.pausesAt != null && funnel.pauseReason !== "early_access_ended"
    ? { activatedAt: funnel.activatedAt, pausesAt: funnel.pausesAt }
    : null;
}

/** Read only for an account pointed at billing (no new number, or sends blocked); any other never is. */
async function closedSubscription(
  gateway: GatewayApi,
  state: { accountId: string; resources: AccountResources },
): Promise<boolean> {
  const account = state.resources.account;
  if (!account || (account.canAddNumber !== false && !blocksSends(account.billingStatus))) return false;
  const stored = await gateway.getAccountBilling(state.accountId);
  return Boolean(stored?.subscriptionId && stored.customerId);
}

export const getDashboardOverview = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(
    ({ data }): Promise<DashboardOverviewResult> =>
      withScopedRead({ action: "view", wabaId: data?.wabaId }, (gateway, org) => gateway.readStatus(org)).then(
        (res): DashboardOverviewResult =>
          res.ok ? { ok: true, data: { status: res.data.data, scope: dashboardScope(res.data.scope) } } : res,
      ),
  );

export const getAccountResources = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<AccountResources>> =>
    withGateway(async (gateway) => {
      const account = await resolveOrganizationAccount(gateway);
      return account.resources;
    }, "view"),
);

/**
 * Where Meta's callback hands the operator back (eccos-5z9). Derived from the
 * request origin, which the server entry has already narrowed to the canonical
 * customer host (or localhost in dev) before routing — so this is console
 * configuration, not browser input. The gateway re-validates it anyway.
 */
export const CONNECT_RETURN_PATH = "/numbers";

function connectReturnTo(request: Request): string {
  return new URL(CONNECT_RETURN_PATH, new URL(request.url).origin).href;
}


export const startConnect = createServerFn({ method: "POST" }).validator(shownWorkspace).handler(
  ({ data }): Promise<Result<ConnectStartResult>> =>
    withGateway(async (gateway) => {
      // Embedded Signup is an admin+ mutation without step-up (contract §4); the
      // account comes from the organization link. The state it issues lives 2 hours.
      const actor = await requireActor("administer");
      requireShownWorkspace(actor, data);
      const request = getRequest();
      const returnTo = connectReturnTo(request);
      let link = await gateway.getOrganizationAccountLink(actor.organizationId);
      if (!link) {
        const ensured = await gateway.ensureOrganizationAccount(actor.organizationId);
        link = { accountId: ensured.accountId, status: "active" };
      }
      if (!link || link.status !== "active") {
        throw new Error("This organization is not linked to an Eccos account");
      }
      const result = await gateway.startConnectForAccountId(link.accountId, returnTo);
      auditEvent({
        action: "connect_start",
        actorUserId: actor.session.userId,
        organizationId: actor.organizationId,
        accountId: link.accountId,
        resource: { ...clientFacts(request.headers) },
        outcome: "success",
      });
      await scheduleRecovery(env.DB, { accountId: link.accountId, organizationId: actor.organizationId }).catch(
        funnelLedgerFailed,
      );
      return result;
    }),
);

/**
 * The public Meta identifiers the Embedded Signup JavaScript SDK page needs.
 *
 * `null` means the SDK path is not configured, and that is a supported state
 * rather than an error: the Connect button falls back to the server-side OAuth
 * redirect, which is the flow that has always worked and the only one a
 * self-hoster without a console has. Neither value is a credential — Meta's own
 * implementation guide puts both in client-side JavaScript — but the route is
 * still session-gated, because who may connect a number is an authorization
 * question regardless of how public the identifiers are.
 */
export type { EmbeddedSignupConfig };

export const getEmbeddedSignupConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<EmbeddedSignupConfig | null>> => {
    try {
      await requireActor("administer");
      return { ok: true, data: embeddedSignupConfig(env) };
    } catch (err) {
      return classifyFailure(err);
    }
  },
);

/** Why Connect cannot start; the console words each one (messages/errors). */
export type ConnectReadinessCode = "no-public-origin" | "account-inactive";

/**
 * Whether Connect can start, checked without creating a state or writing an
 * audit event: the caller may administer, the gateway answers, it has a public
 * address for Meta's redirect, and the organization's account (if it has one
 * yet) is active. `startConnect` fails on the same conditions, but only after
 * the customer has been through Meta's window.
 */
export const getConnectReadiness = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<{ ready: true } | { ready: false; reason: ConnectReadinessCode }>> =>
    withGateway(async (gateway, organizationId) => {
      if (!(await gateway.getPublicOrigin())) {
        return { ready: false as const, reason: "no-public-origin" as const };
      }
      const link = organizationId ? await gateway.getOrganizationAccountLink(organizationId) : null;
      if (link && link.status !== "active") {
        return { ready: false as const, reason: "account-inactive" as const };
      }
      return { ready: true as const };
    }, "administer"),
);

/**
 * Resolve the caller's Eccos account for an `administer` action (Embedded
 * Signup, token attach, API keys), creating the link if this is the
 * organization's first one. Shared so those actions cannot drift on who is
 * allowed to perform them. The ones that write name their step-up row.
 */
async function adminActorAccount(
  gateway: GatewayApi,
  grant: Grant = "administer",
): Promise<{ actor: ActorContext; accountId: string }> {
  const actor = await requireActor(grant);
  let link = await gateway.getOrganizationAccountLink(actor.organizationId);
  if (!link) {
    const ensured = await gateway.ensureOrganizationAccount(actor.organizationId);
    link = { accountId: ensured.accountId, status: "active" };
  }
  if (!link || link.status !== "active") {
    throw new Error("This organization is not linked to an Eccos account");
  }
  return { actor, accountId: link.accountId };
}

function validateConnectExchangeInput(input: unknown): {
  code: string;
  state: string;
  wabaId?: string;
} {
  const record = inputRecord(input);
  const wabaId = optionalWabaId(record.wabaId);
  return { ...validateCodeAndState(record), ...(wabaId ? { wabaId } : {}) };
}

/**
 * Finish Embedded Signup for a code the JavaScript SDK handed to the browser.
 *
 * This exists so the browser never needs an account API key. The page holds the
 * code for the length of one `fetch`; everything that can actually mint
 * credentials — the app secret, the token exchange, the registration — happens
 * behind the private service binding, reached only through this
 * session-authenticated route.
 *
 * Meta's code lives **30 seconds**, so this path stays deliberately short:
 * validate, resolve the account, forward. Nothing is queued or retried, because
 * a retry would arrive with an expired code and an already-consumed state.
 *
 * No step-up of its own, for the same reason: the code is single-use and a
 * refusal here would lose it. The account-bound state it must present was
 * issued by `startConnect`, which is the step-up row, minutes earlier.
 */
export const exchangeConnectCode = createServerFn({ method: "POST" })
  .validator(validateConnectExchangeInput)
  .handler(
    ({ data }): Promise<Result<BrowserExchangeResult>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        const answer = await gateway.exchangeConnectCodeForAccountId(
          accountId,
          data.code,
          data.state,
          data.wabaId,
        );
        const owners = !answer.ok && answer.ownerOrganizationIds?.length;
        const memberships = owners
          ? await resolveMemberships(requestAuth(), getRequest().headers).catch(() => [])
          : [];
        const result = forBrowser(answer, memberships, actor.organizationId);
        auditEvent({
          action: "connect_exchange",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          resource: result.ok
            ? { wabaId: result.waba_id, connected: result.connected.length, status: result.status }
            : { code: result.code },
          ...connectAudit(result),
        });
        return result;
      }),
  );

/**
 * A Meta access token an operator pasted, and optionally the WABA they chose.
 *
 * The console's validator is the strict one — the gateway re-checks the same
 * shape and THROWS, which stays unreachable only while this holds. Printable
 * ASCII with no whitespace refuses the two pastes that actually happen: a whole
 * `curl` command, and a token that wrapped across lines in a terminal.
 *
 * It is a shape check and nothing more. Whether the token WORKS is a question
 * only Meta can answer, and the gateway asks it — no amount of validating here
 * can tell an own-app token from a customer's.
 *
 * Exported for the same reason as {@link validateSendTestInput}: one call per
 * rejected shape is cheaper than one route call each.
 *
 * `wabaId`, when present, is either a candidate the gateway offered or an id
 * the operator typed to answer `no_waba`; both are Meta ids, so both must be
 * digits.
 */
export function validateTokenConnectInput(input: unknown): { token: string; wabaId?: string } {
  const record = inputRecord(input);
  if (typeof record.token !== "string") throw new Error("token is required");
  const token = record.token.trim();
  if (!token) throw new Error("token is required");
  if (token.length < MIN_META_TOKEN_LENGTH || token.length > MAX_META_TOKEN_LENGTH) {
    throw new Error("that does not look like a Meta access token");
  }
  if (!META_TOKEN_PATTERN.test(token)) {
    throw new Error("paste only the token — no spaces, quotes, or line breaks");
  }
  const wabaId = typedWabaId(record.wabaId);
  return { token, ...(wabaId ? { wabaId } : {}) };
}

/**
 * Attach a WABA from a token the operator pasted (eccos-up9).
 *
 * `administer`, the same class as `startConnect` / `exchangeConnectCode` and
 * for a stronger reason than either: this action DEPOSITS a long-lived Meta
 * credential into tenant state. `configure` would let a template admin paste
 * tokens, which is the wrong side of the credentials line this codebase draws.
 *
 * ── WHERE THE TOKEN GOES ────────────────────────────────────────────────────
 * In through this POST body, once, over a session-authenticated route; across
 * the private `GATEWAY` binding, never public HTTP; sealed at rest by the
 * control plane. It touches no log line and no audit field — see the
 * `connect_token` doc comment in `./audit.ts`, and the audit record below,
 * which carries identifiers and a failure code only.
 */
export const connectWithToken = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateTokenConnectInput(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<ManualConnectResult>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        requireShownWorkspace(actor, data);
        const result = await gateway.connectWabaWithToken(accountId, data.token, data.wabaId);
        // NO token, and nothing derived from one. `candidates` is counted, not
        // listed, because the count is what makes the line legible; the WABA
        // id the operator named (if any) is recorded because a refusal is
        // about that id, and an id is an identifier, not a credential.
        auditEvent({
          action: "connect_token",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          resource: result.ok
            ? { wabaId: result.waba_id, connected: result.connected.length }
            : {
                code: result.code,
                candidates: result.candidates?.length ?? 0,
                ...(data.wabaId ? { wabaId: data.wabaId } : {}),
              },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

/**
 * Record one Embedded Signup session event in the audit log.
 *
 * This is the whole of what session logging buys that the server side does not
 * already know: which screen a customer abandoned on, and the error code and
 * session id when they report an error from inside the flow. Both are
 * unobtainable any other way, and the session id is the first thing Meta
 * support asks for.
 *
 * It is telemetry, so it never fails the flow — the caller ignores the result.
 * The payload is re-validated here rather than trusted: it originates in a
 * `postMessage` from another window, and although the client parser checks the
 * origin, a server route must never depend on a client-side check.
 */
export const recordConnectSessionEvent = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateSessionEvent(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<{ recorded: true }>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        requireShownWorkspace(actor, data);
        auditEvent({
          action: "connect_session_event",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          resource: { ...sessionEventResource(data), ...clientFacts(getRequest().headers) },
          outcome: data.errorCode ? "failed" : "success",
        });
        if (data.errorCode) {
          await noteConnectError(env.DB, accountId, data.errorCode).catch(funnelLedgerFailed);
          await gateway.recordConnectFailure(accountId, data.errorCode, data.sessionId ?? null).catch(() => {});
        }
        return { recorded: true as const };
      }),
  );

/** The workspace's connection link. `url` is set only by the call that made the link. */
export interface ConnectLinkView {
  link: ConnectLinkSummary;
  url: string | null;
}

/**
 * Read the workspace's connection link, making one when there is none to wait
 * for (never made, expired, or dead with its creator's access) or when `fresh`
 * asks to replace it. `administer` to read, and the `connect-link` step-up row to
 * make one (contract §4): the link lets its bearer add a number to this account.
 */
export const openConnectLink = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ fresh: inputRecord(input ?? {}).fresh === true, ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<ConnectLinkView>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        requireShownWorkspace(actor, data);
        const current = data.fresh ? null : await gateway.getConnectLink(accountId);
        // A live link whose creator may no longer connect resolves for nobody: replace it too.
        const dead =
          current &&
          linkIsLive(current) &&
          !(await linkPeople(env.DB, actor.organizationId, current.creatorUserId));
        if (current && current.state !== "expired" && !dead) return { link: current, url: null };
        await requireActor("connect-link");
        // Without `replace` the gateway keeps a live link, so two dialogs opening at once share one.
        const issued = await gateway.issueConnectLink(accountId, actor.session.userId, data.fresh || Boolean(dead));
        if (issued === "exists") {
          const link = await gateway.getConnectLink(accountId);
          if (!link) throw new Error("the connection link could not be read");
          return { link, url: null };
        }
        auditEvent({
          action: "connect_link_issue",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          outcome: "success",
        });
        return {
          link: {
            state: "pending",
            expiresAt: issued.expiresAt,
            connectedPhone: null,
            creatorUserId: actor.session.userId,
          },
          // In the fragment, so the token reaches no server log and no Referer.
          url: `${new URL(getRequest().url).origin}${CONNECT_LINK_PATH}#${issued.token}`,
        };
      }),
  );

// --- API keys (/api-keys, eccos-bm92) ---

const KEY_ID_PATTERN = /^key_[A-Za-z0-9]{1,64}$/;
const MAX_KEY_LABEL_LENGTH = 200;

export function validateIssueKeyInput(input: unknown): { label?: string } {
  const label = inputRecord(input).label;
  if (label === undefined || label === null) return {};
  if (typeof label !== "string") throw new Error("label must be a string");
  const trimmed = label.trim();
  if (trimmed.length > MAX_KEY_LABEL_LENGTH) {
    throw new Error(`label must be at most ${MAX_KEY_LABEL_LENGTH} characters`);
  }
  return trimmed ? { label: trimmed } : {};
}

export function validateRevokeKeyInput(input: unknown): { keyId: string } {
  const keyId = inputRecord(input).keyId;
  if (typeof keyId !== "string" || !KEY_ID_PATTERN.test(keyId)) throw new Error("invalid keyId");
  return { keyId };
}

/** Key metadata for the caller's account. `administer`, like issuing: which
 * keys exist is part of managing them. */
export const listApiKeys = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<AccountKeyResource[]>> =>
    withGateway(async (gateway) => {
      const { accountId } = await adminActorAccount(gateway);
      return gateway.listApiKeys(accountId);
    }),
);

/** The gateway origin the API-key snippet points at; null when unconfigured. */
export const getGatewayOrigin = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<string | null>> => withGateway((gateway) => gateway.getPublicOrigin(), "view"),
);

/** The same origin for a loader that only fills an example request: null on any failure. */
export function gatewayOriginOrNull(): Promise<string | null> {
  return getGatewayOrigin().then((r) => (r.ok ? r.data : null), () => null);
}

/** Issue an `ek_` key. The raw key crosses this boundary once, in the return
 * value, and never reaches a log or audit line. */
export const issueApiKey = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateIssueKeyInput(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<IssuedApiKey>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        requireShownWorkspace(actor, data);
        const issued = await gateway.issueApiKey(accountId, data.label);
        auditEvent({
          action: "api_key_issue",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          resource: { keyId: issued.keyId },
          outcome: "success",
        });
        return issued;
      }),
  );

/** Revoke one key of the caller's account; `false` when it is not one. */
export const revokeApiKey = createServerFn({ method: "POST" })
  .validator(validateRevokeKeyInput)
  .handler(
    ({ data }): Promise<Result<boolean>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway);
        const revoked = await gateway.revokeApiKey(accountId, data.keyId);
        auditEvent({
          action: "api_key_revoke",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId,
          resource: { keyId: data.keyId },
          outcome: revoked ? "success" : "failed",
        });
        return revoked;
      }),
  );

export const listDeliveries = createServerFn({ method: "GET" })
  .validator(validateDeliveryInput)
  .handler(
    ({ data }): Promise<Result<DeliveryRecord[]>> =>
      withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
        gateway.readDeliveries(org, withoutWaba(data)),
      ),
  );

export const listBroadcasts = createServerFn({ method: "GET" })
  .validator(validateBroadcastListInput)
  .handler(({ data }): Promise<Result<CursorPage<BroadcastSummary>>> =>
    withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
      gateway.readBroadcasts(org, { cursor: data?.cursor, limit: BROADCAST_PAGE_SIZE }),
    ),
  );

/** One broadcast and a page of its recipients; null data when it is not this account's. */
export const getBroadcast = createServerFn({ method: "GET" })
  .validator(validateBroadcastInput)
  .handler(({ data }): Promise<Result<BroadcastDetail | null>> =>
    withScopedData({ action: "view", wabaId: data.wabaId }, (gateway, org) =>
      gateway.readBroadcast(org, {
        broadcastId: data.broadcastId,
        status: data.status,
        cursor: data.cursor,
        limit: RECIPIENT_PAGE_SIZE,
      }),
    ),
  );

/**
 * Stop a running broadcast (`operate`: it changes outbound traffic, it configures
 * nothing). Any WABA status is fine — stopping sends is always safe. The audit line
 * carries ids only, never a recipient (see `SensitiveAction`'s "broadcast_cancel").
 */
export const cancelBroadcast = createServerFn({ method: "POST" })
  .validator(validateCancelBroadcastInput)
  .handler(
    ({ data }): Promise<Result<BroadcastSummary | null>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        const broadcast = await gateway.cancelBroadcast(
          { wabaId: scope.wabaId, broadcastId: data.broadcastId },
          scope.accountId,
        );
        auditEvent({
          action: "broadcast_cancel",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: { wabaId: scope.wabaId, broadcastId: data.broadcastId },
          outcome: broadcast?.status === "cancelled" ? "success" : "failed",
          ...(broadcast?.status === "cancelled" ? {} : { detail: broadcast ? "ended" : "not_found" }),
        });
        return broadcast;
      }),
  );

/** The pace and running count a new broadcast would meet. `operate`: only the creation page reads it. */
export const getBroadcastPreflight = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(({ data }): Promise<Result<BroadcastPreflight>> =>
    withScopedData({ action: "operate", wabaId: data?.wabaId }, (gateway, org) => gateway.readBroadcastPreflight(org)),
  );

export type ConsoleBroadcastResult =
  | Extract<CreateBroadcastResult, { ok: true }>
  | (Omit<Extract<CreateBroadcastResult, { ok: false }>, "code"> & { code: ConsoleBroadcastFailureCode });

/**
 * Start a broadcast from the console (`operate`, like Send test). A workspace in its
 * unpaid setup window is refused here: a list a paste away is not part of the trial.
 * The audit line carries ids and counts only, never a recipient or a value.
 */
export const createBroadcast = createServerFn({ method: "POST" })
  .validator(validateCreateBroadcastInput)
  .handler(
    ({ data }): Promise<Result<ConsoleBroadcastResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        const result: ConsoleBroadcastResult =
          scope.resources.account?.billingStatus === "setup"
            ? { ok: false, code: "setup_window", detail: null }
            : await gateway.createBroadcast({ ...data, wabaId: scope.wabaId }, scope.accountId);
        auditEvent({
          action: "broadcast_create",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            phoneNumberId: data.phoneNumberId,
            template: data.templateName,
            language: data.languageCode,
            recipients: data.recipients.length,
            ...(result.ok ? { broadcastId: result.broadcast.id, replayed: result.replayed ? 1 : 0 } : {}),
          },
          outcome: result.ok ? "success" : result.code === "setup_window" ? "denied" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

/** Scheduled sends of the selected WABA in one status (default pending), with per-status counts. */
export const listScheduled = createServerFn({ method: "GET" })
  .validator(validateScheduledListInput)
  .handler(({ data }): Promise<Result<ScheduledPage>> =>
    withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
      gateway.readScheduled(org, { status: data?.status, cursor: data?.cursor, limit: SCHEDULED_PAGE_SIZE }),
    ),
  );

/**
 * Stop a pending scheduled send (`operate`, like `cancelBroadcast`). The audit line
 * carries ids only, never the recipient (see `SensitiveAction`'s "scheduled_cancel").
 */
export const cancelScheduled = createServerFn({ method: "POST" })
  .validator(validateCancelScheduledInput)
  .handler(
    ({ data }): Promise<Result<ScheduledCancelResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        const result = await gateway.cancelScheduled({ wabaId: scope.wabaId, key: data.key }, scope.accountId);
        // `unchanged` on a send that ended some other way (it expired meanwhile) did nothing.
        const done = result.state === "cancelled" || (result.state === "unchanged" && result.scheduled?.status === "cancelled");
        auditEvent({
          action: "scheduled_cancel",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: { wabaId: scope.wabaId, key: data.key },
          outcome: done ? "success" : "failed",
          ...(done ? {} : { detail: result.state === "unchanged" ? "ended" : result.state }),
        });
        return result;
      }),
  );

/** Schedule one template send (`operate`, like Send test). Create-only at the gateway; the audit line carries ids and counts, never the recipient or a value. */
export const scheduleSend = createServerFn({ method: "POST" })
  .validator(validateScheduleSendInput)
  .handler(
    ({ data }): Promise<Result<ScheduleSendResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        const result = await gateway.scheduleSend({ ...data, wabaId: scope.wabaId }, scope.accountId);
        auditEvent({
          action: "scheduled_create",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            phoneNumberId: data.phoneNumberId,
            key: data.key,
            template: data.templateName,
            language: data.languageCode,
            values: Object.keys(data.bodyValues ?? data.bodyParams ?? {}).length + (data.buttonParams?.length ?? 0),
          },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

export const listInbound = createServerFn({ method: "GET" })
  .validator(validateInboundInput)
  .handler(({ data }): Promise<Result<InboundRow[]>> =>
    withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
      gateway.readInbound(org, withoutWaba(data)),
    ),
  );

export const listOutbound = createServerFn({ method: "GET" })
  .validator(validateOutboundInput)
  .handler(({ data }): Promise<Result<OutboundRow[]>> =>
    withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
      gateway.readOutbound(org, withoutWaba(data)),
    ),
  );

/** One send by the id Meta returned for it; null data when the WABA has no such row. */
export const getOutboundMessage = createServerFn({ method: "GET" })
  .validator(validateOutboundMessageInput)
  .handler(({ data }): Promise<Result<OutboundRow | null>> =>
    withScopedData({ action: "view", wabaId: data.wabaId, rejectUnknown: true }, (gateway, org) =>
      gateway.readOutboundMessage({ ...org, wabaId: data.wabaId }, { messageId: data.messageId }),
    ),
  );

export const listConversations = createServerFn({ method: "GET" })
  .validator(validateConversationListInput)
  .handler(({ data }): Promise<Result<CursorPage<ConversationSummary>>> =>
    withScopedData({ action: "view", wabaId: data?.wabaId }, (gateway, org) =>
      gateway.readConversations(org, withoutWaba(data)),
    ),
  );

export const getConversation = createServerFn({ method: "GET" })
  .validator(validateConversationInput)
  .handler(({ data }): Promise<Result<CursorPage<MessageRecord>>> =>
    withScopedData({ action: "view", wabaId: data.wabaId }, (gateway, org) =>
      gateway.readConversation(org, withoutWaba(data)),
    ),
  );

export const getThreadView = createServerFn({ method: "GET" })
  .validator(validateConversationInput)
  .handler(({ data }): Promise<Result<ThreadView>> =>
    withScopedData({ action: "view", wabaId: data.wabaId }, (gateway, org) =>
      gateway.readThreadView(org, withoutWaba(data)),
    ),
  );

/**
 * Marks a conversation read or unread for the whole workspace. `operate`: the read
 * state belongs to the team, so a viewer may not change it. Not audited: it is not
 * a sensitive action.
 */
export const markConversation = createServerFn({ method: "POST" })
  .validator(validateMarkConversationInput)
  .handler(({ data }): Promise<Result<void>> =>
    withScopedData({ action: "operate", wabaId: data.wabaId, rejectUnknown: true }, (gateway, org) =>
      gateway.markConversation(org, { waId: data.waId, read: data.read }),
    ),
  );

export const listTemplates = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(({ data }): Promise<Result<TemplatesResult>> =>
    withScopedGateway(
      // `scope: "any"`: listing templates needs the WABA id and its stored Meta
      // token, nothing from the data plane — so it works on a connected WABA
      // that is still waiting for its phone number.
      { action: "view", wabaId: data?.wabaId, scope: "any" },
      async (gateway, scope) =>
        (await gateway.listTemplates(scope.wabaId, 100, scope.accountId)) as TemplatesResult,
    ),
  );

export const retryDelivery = createServerFn({ method: "POST" })
  .validator(validateRetryInput)
  .handler(
    ({ data }): Promise<Result<{ ok: boolean; previousStatus: string | null }>> =>
      withScopedGateway(
        { action: "operate", wabaId: data.wabaId, rejectUnknown: true },
        (gateway, scope) => gateway.retryDelivery(data.id, scope.wabaId, scope.accountId),
      ),
  );

/**
 * Re-send every failed delivery of one WABA enqueued inside a window.
 *
 * `operate`, the same class and the same scope rules as `retryDelivery`: it is
 * that act at scale, so it is neither easier nor harder to reach. The WABA is
 * validated against the account resolved from the session (`rejectUnknown`),
 * and the window is the only thing the browser decides. The gateway applies it
 * to the `created_at` of each row, and counts what retention already emptied
 * instead of replaying it.
 *
 * Like `retryDelivery`, it writes no audit line.
 */
export const retryFailedDeliveries = createServerFn({ method: "POST" })
  .validator(validateRetryFailedInput)
  .handler(
    ({ data }): Promise<Result<RetryFailedResult>> =>
      withScopedGateway(
        { action: "operate", wabaId: data.wabaId, rejectUnknown: true },
        (gateway, scope) =>
          gateway.retryFailedDeliveries(
            { from: data.from, to: data.to },
            scope.wabaId,
            scope.accountId,
          ),
      ),
  );

/** Events stored while the workspace was paused that its forwarding target has not seen. */
export const getHeldEvents = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<HeldEvents>> =>
    withGateway(async (gateway) => gateway.getHeldEvents((await resolveOrganizationAccount(gateway)).accountId), "view"),
);

/**
 * Hides an alert for the whole workspace until it is raised again; the gateway raises one at
 * most every 7 days. `operate`: a viewer must not hide a blocker from everyone else.
 */
export const dismissProactiveAlert = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ref: validateAlertRef(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<boolean>> =>
      withGateway(async (gateway, organizationId) => {
        requireShownWorkspace({ organizationId }, data);
        return gateway.dismissProactiveAlert((await resolveOrganizationAccount(gateway)).accountId, data.ref);
      }, "operate"),
  );

/**
 * Forward the events held while the workspace was paused. `administer` (owner
 * or admin): a late backlog can make the customer's tool answer real people
 * hours later, which is the account's call, not an operator's.
 */
export const replayHeldEvents = createServerFn({ method: "POST" }).validator(shownWorkspace).handler(
  ({ data }): Promise<Result<ReplayHeldResult>> =>
    withGateway(async (gateway) => {
      const { actor, accountId } = await adminActorAccount(gateway);
      requireShownWorkspace(actor, data);
      const result = await gateway.replayHeldEvents(accountId);
      auditEvent({
        action: "held_replay",
        actorUserId: actor.session.userId,
        organizationId: actor.organizationId,
        accountId,
        resource: result.ok ? { replayed: result.replayed } : { code: result.code },
        outcome: result.ok ? "success" : "denied",
      });
      return result;
    }),
);

/**
 * Send one template message from the console ("Send test").
 *
 * `operate` (operator+), the same class as `retryDelivery`: it causes outbound
 * traffic on the tenant's behalf but changes no configuration and mints no
 * credentials. `viewer` is excluded because a send has external effect and
 * marginal cost; requiring `configure`/`administer` would be wrong the other
 * way, since an operator smoke-testing a template before a campaign is exactly
 * the persona, and forcing admin would push teams to over-grant admin.
 *
 * `withGateway` without an `action` plus `requireActor` inside is the
 * `startConnect`/`exchangeConnectCode` precedent for an audited mutation: one
 * permission check, with the actor available for the audit record.
 */
export const sendTemplateTest = createServerFn({ method: "POST" })
  .validator(validateSendTestInput)
  .handler(
    ({ data }): Promise<Result<SendTemplateTestResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        const result = await gateway.sendTemplateTest(
          { ...data, wabaId: scope.wabaId },
          scope.accountId,
        );
        // No recipient, no parameter values — ever. See `SensitiveAction`'s
        // "template_test_send" doc comment for why the number stays out.
        auditEvent({
          action: "template_test_send",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            phoneNumberId: data.phoneNumberId,
            template: data.templateName,
            language: data.languageCode,
            ...(result.ok ? { messageId: result.messageId } : {}),
          },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

/**
 * Whether the signed-in member may send from the console (`operate`). Only the
 * composer's presence reads it: the send itself is refused by the server for a
 * viewer whatever the page shows.
 */
export const canSendMessages = createServerFn({ method: "GET" }).handler(
  async (): Promise<boolean> => (await withGateway(async () => true, "operate")).ok,
);

/**
 * One free-text message from the conversation composer.
 *
 * `operate`, like the template send: it causes traffic. The 24-hour window is
 * Meta's to enforce, so nothing here pre-checks it. A closed window comes back
 * as the typed `window_closed` and the composer offers a template instead.
 */
export const sendText = createServerFn({ method: "POST" })
  .validator(validateSendTextInput)
  .handler(
    ({ data }): Promise<Result<SendTextResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        const result = await gateway.sendText({ ...data, wabaId: scope.wabaId }, scope.accountId);
        auditSend("text_send", actor, scope, data.phoneNumberId, result);
        return result;
      }),
  );

/** One emoji reaction from the composer's message menu. `operate`, as `sendText`. */
export const sendReaction = createServerFn({ method: "POST" })
  .validator(validateSendReactionInput)
  .handler(
    ({ data }): Promise<Result<SendTextResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        const result = await gateway.sendReaction({ ...data, wabaId: scope.wabaId }, scope.accountId);
        auditSend("reaction_send", actor, scope, data.phoneNumberId, result);
        return result;
      }),
  );

/** The audit line of a console send: ids and the failure code only, never the recipient or the body. */
function auditSend(
  action: "text_send" | "reaction_send",
  actor: ActorContext,
  scope: { wabaId: string; accountId: string },
  phoneNumberId: string,
  result: SendTextResult,
): void {
  auditEvent({
    action,
    actorUserId: actor.session.userId,
    organizationId: actor.organizationId,
    accountId: scope.accountId,
    resource: {
      wabaId: scope.wabaId,
      phoneNumberId,
      ...(result.ok ? { messageId: result.messageId } : {}),
    },
    outcome: result.ok ? "success" : "failed",
    ...(result.ok ? {} : { detail: result.code }),
  });
}

/**
 * Create one message template ("New template").
 *
 * `configure` (admin+), NOT `operate`. The line this codebase draws is: reads
 * are `view`, acts that cause traffic are `operate`, and acts that change
 * DURABLE TENANT STATE are `configure`. A template is durable state at Meta
 * under the business's name: it counts against the WABA's template quota,
 * a rejected one affects the business's review standing, and — because
 * deleting an approved template locks its name for 30 days — even cleanup is
 * consequential. Splitting create (`operate`) from delete (`configure`) was the
 * alternative, and it is an escalation trap: an operator could author a
 * mistake they then cannot remove.
 *
 * `scope: "any"` (the `listTemplates` precedent, not `sendTemplateTest`'s
 * active-only rule): creation is a WABA-level write that needs the WABA id and
 * its stored token, nothing from the data plane. An account whose number is
 * still provisioning is exactly the one preparing its templates — authoring
 * precedes provisioning.
 */
export const createTemplate = createServerFn({ method: "POST" })
  .validator(validateCreateTemplateInput)
  .handler(
    ({ data }): Promise<Result<CreateTemplateResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("configure");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        const result = await gateway.createTemplate(
          { ...data, wabaId: scope.wabaId },
          scope.accountId,
        );
        // NO body text and NO example value — ever. See `SensitiveAction`'s
        // "template_create" doc comment: both are message content, and the
        // audit log is not retention- or erasure-governed, so anything content
        // shaped written here could never be erased again. The template NAME is
        // an identifier and is already precedented by `template_test_send`.
        auditEvent({
          action: "template_create",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            template: data.name,
            language: data.language,
            category: data.category,
            ...(result.ok ? { templateId: result.id, status: result.status } : {}),
          },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

/** Upload a media header's sample to Meta: nothing is created until the template that names its handle is. */
export const uploadTemplateSample = createServerFn({ method: "POST" })
  .validator(validateHeaderFileInput)
  .handler(
    ({ data }): Promise<Result<UploadTemplateSampleResult>> =>
      withGateway(async (gateway) => {
        await requireActor("configure");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        return gateway.uploadTemplateSample(
          { wabaId: scope.wabaId, format: data.format, mimeType: data.file.type, bytes: await data.file.arrayBuffer() },
          scope.accountId,
        );
      }),
  );

/** Upload a file to send in a media header. `operate`, like the send it is for; the file goes to Meta and is not kept. */
export const uploadHeaderMedia = createServerFn({ method: "POST" })
  .validator(validateHeaderMediaInput)
  .handler(
    ({ data }): Promise<Result<UploadHeaderMediaResult>> =>
      withGateway(async (gateway) => {
        await requireActor("operate");
        const scope = await resolveScope(gateway, data.wabaId, true);
        return gateway.uploadHeaderMedia(
          {
            wabaId: scope.wabaId,
            phoneNumberId: data.phoneNumberId,
            format: data.format,
            mimeType: data.file.type,
            bytes: await data.file.arrayBuffer(),
          },
          scope.accountId,
        );
      }),
  );

/** Replace one template translation's content ("Edit"). `configure`, like
 * creation: it changes durable state at Meta under the business's name. */
export const editTemplate = createServerFn({ method: "POST" })
  .validator(validateEditTemplateInput)
  .handler(
    ({ data }): Promise<Result<EditTemplateResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("configure");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        const result = await gateway.editTemplate({ ...data, wabaId: scope.wabaId }, scope.accountId);
        // Identifiers only, never the body or an example (see "template_create").
        auditEvent({
          action: "template_edit",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            template: data.name,
            language: data.language,
            templateId: data.templateId,
            ...(data.category ? { category: data.category } : {}),
          },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

/**
 * Delete ONE translation of a template.
 *
 * `configure` for the same reason as creation, and with more force: deleting an
 * APPROVED template blocks its name from reuse for 30 days, which is the most
 * durable consequence anything on this page has.
 */
export const deleteTemplate = createServerFn({ method: "POST" })
  .validator(validateDeleteTemplateInput)
  .handler(
    ({ data }): Promise<Result<DeleteTemplateResult>> =>
      withGateway(async (gateway) => {
        const actor = await requireActor("configure");
        const scope = await resolveScope(gateway, data.wabaId, true, "any");
        const result = await gateway.deleteTemplate(
          { ...data, wabaId: scope.wabaId },
          scope.accountId,
        );
        auditEvent({
          action: "template_delete",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: scope.accountId,
          resource: {
            wabaId: scope.wabaId,
            template: data.name,
            templateId: data.templateId,
          },
          outcome: result.ok ? "success" : "failed",
          ...(result.ok ? {} : { detail: result.code }),
        });
        return result;
      }),
  );

// --- Operator actions (webhooks page) ---

/** Read the current outbound-forwarding target. The secret is never exposed. */
/** Conversation retention for the caller's account; null keeps them forever. */
export const getConversationRetention = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<number | null>> =>
    withGateway(async (gateway) => {
      const { accountId } = await adminActorAccount(gateway);
      return gateway.getConversationRetention(accountId);
    }),
);

/**
 * Sets the window for conversation history. `days` is null (keep forever) or a
 * whole number of days within the bounds the control plane enforces too.
 */
export function validateRetentionInput(input: unknown): { days: number | null; organizationId: string } {
  const { days } = inputRecord(input);
  if (days !== null && (typeof days !== "number" || !Number.isInteger(days) || days < 30 || days > 3650)) {
    throw new Error("days must be null (keep forever) or a whole number from 30 to 3650");
  }
  return { days, ...validateShownWorkspace(input) };
}

export const setConversationRetention = createServerFn({ method: "POST" })
  .validator(validateRetentionInput)
  .handler(
    ({ data }): Promise<Result<number | null>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway, "conversation-retention");
        const audit = (outcome: "success" | "denied", days: number | null, detail?: string) =>
          auditEvent({
            action: "conversation_retention_set",
            actorUserId: actor.session.userId,
            organizationId: actor.organizationId,
            accountId,
            resource: { days },
            outcome,
            detail,
          });
        if (actor.organizationId !== data.organizationId) {
          audit("denied", data.days, "workspace-changed");
          throw workspaceChanged();
        }
        const stored = await gateway.setConversationRetention(accountId, data.days);
        audit("success", stored);
        return stored;
      }),
  );

/** `canChange`: the role may turn relay-only storage on or off; the server refuses either way. */
export interface StorageModeView extends StorageModeState {
  canChange: boolean;
}

/** `noWebhook`: messages to at least one number, or to the first one connected, would reach no webhook. */
export interface StorageModeWarning extends StorageModePreview {
  noWebhook: boolean;
}

export const getStorageMode = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<StorageModeView>> =>
    withGateway(async (gateway) => {
      const { actor, accountId } = await adminActorAccount(gateway, "view");
      const [state, role] = await Promise.all([
        gateway.getStorageMode(accountId),
        memberRole(requestAuth(), getRequest().headers, actor.organizationId),
      ]);
      return { ...state, canChange: roleAllows(role, "erase") };
    }),
);

/** As `validateShownWorkspace`, for writes older tabs send without it: they are told to reload instead of failing. */
function shownWorkspace(input: unknown): { organizationId: string | null } {
  const { organizationId } = inputRecord(input ?? {});
  return { organizationId: typeof organizationId === "string" && organizationId ? organizationId : null };
}

/** Refuses a write whose page shows another workspace than the session's: another tab switched it. */
function requireShownWorkspace(actor: { organizationId?: string }, shown: { organizationId: string | null }): void {
  if (actor.organizationId !== shown.organizationId) throw workspaceChanged();
}

/** The page's workspace: a check against the session's, never the tenant's source. */
function validateShownWorkspace(input: unknown): { organizationId: string } {
  const { organizationId } = inputRecord(input);
  if (typeof organizationId !== "string" || !organizationId) throw new Error("organizationId is required");
  return { organizationId };
}

const workspaceChanged = () => new ForbiddenError("session moved to another workspace", "workspace-changed");

/** What turning relay-only storage on would stop now, and whether messages would then be kept nowhere. */
export const previewStorageMode = createServerFn({ method: "GET" })
  .validator(validateShownWorkspace)
  .handler(({ data }): Promise<Result<StorageModeWarning>> =>
    withGateway(async (gateway, organizationId) => {
      if (organizationId !== data.organizationId) throw workspaceChanged();
      const { accountId, resources } = await resolveOrganizationAccount(gateway);
      const [preview, account] = await Promise.all([
        gateway.previewStorageMode(accountId),
        gateway.getAccountWebhook(accountId),
      ]);
      if (account.url !== null) return { ...preview, noWebhook: false };
      const own = await Promise.all(resources.wabas.map((waba) => gateway.getSubscriberConfig(waba.wabaId, accountId)));
      return { ...preview, noWebhook: own.length === 0 || own.some((config) => config.url === null) };
    }, "erase"),
);

export function validateStorageModeInput(input: unknown): { mode: StorageMode; organizationId: string } {
  const { mode } = inputRecord(input);
  if (mode !== "full" && mode !== "relay") throw new Error("mode must be full or relay");
  return { mode, ...validateShownWorkspace(input) };
}

export const setStorageMode = createServerFn({ method: "POST" })
  .validator(validateStorageModeInput)
  .handler(
    ({ data }): Promise<Result<StorageModeState>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway, "storage-mode");
        const audit = (outcome: "success" | "denied" | "failed", detail?: string) =>
          auditEvent({
            action: "storage_mode_set",
            actorUserId: actor.session.userId,
            organizationId: actor.organizationId,
            accountId,
            resource: { mode: data.mode },
            outcome,
            detail,
          });
        if (actor.organizationId !== data.organizationId) {
          audit("denied", "workspace-changed");
          throw workspaceChanged();
        }
        try {
          const state = await gateway.setStorageMode(accountId, data.mode);
          audit("success");
          return state;
        } catch (err) {
          if (isHealthLimitError(err)) audit("denied", HEALTH_DATA_LIMIT);
          else audit("failed");
          throw err;
        }
      }),
  );

/** `canAnswer`: only an owner may; the server refuses either way. `viewer` is the signed-in user, who dismisses the notice for themselves. */
export interface HealthDataView extends Pick<HealthDataState, "healthNumber" | "needsWindow"> {
  answer: Pick<NonNullable<HealthDataState["answer"]>, "handles" | "at"> | null;
  canAnswer: boolean;
  viewer: string;
}

export const getHealthData = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<HealthDataView>> =>
    withGateway(async (gateway) => {
      const { actor, accountId } = await adminActorAccount(gateway, "view");
      const [{ healthNumber, answer, needsWindow }, role] = await Promise.all([
        gateway.getHealthData(accountId),
        memberRole(requestAuth(), getRequest().headers, actor.organizationId),
      ]);
      return {
        healthNumber,
        answer: answer && { handles: answer.handles, at: answer.at },
        needsWindow,
        canAnswer: roleAllows(role, "erase"),
        viewer: actor.session.userId,
      };
    }),
);

export function validateHealthDataInput(input: unknown): { handles: boolean; days: number | null; organizationId: string } {
  const { handles, days } = inputRecord(input);
  if (typeof handles !== "boolean") throw new Error("handles must be true or false");
  if (days !== null && !(HEALTH_DATA_WINDOWS as readonly unknown[]).includes(days)) throw new Error("days must be null, 30, 60 or 90");
  return { handles, days: days as number | null, ...validateShownWorkspace(input) };
}

/** Whether the workspace handles health data regularly. `days` is the window a yes sets when history is kept for longer than the limit. */
export const setHealthData = createServerFn({ method: "POST" })
  .validator(validateHealthDataInput)
  .handler(
    ({ data }): Promise<Result<{ retentionDays: number | null }>> =>
      withGateway(async (gateway) => {
        const { actor, accountId } = await adminActorAccount(gateway, "health-data");
        const audit = (outcome: "success" | "denied" | "failed", days: number | null, detail?: string) =>
          auditEvent({
            action: "health_data_set",
            actorUserId: actor.session.userId,
            organizationId: actor.organizationId,
            accountId,
            resource: { handles: data.handles, days },
            outcome,
            detail,
          });
        if (actor.organizationId !== data.organizationId) {
          audit("denied", data.days, "workspace-changed");
          throw workspaceChanged();
        }
        try {
          const saved = await gateway.setHealthData(accountId, { handles: data.handles, userId: actor.session.userId, retentionDays: data.days });
          audit("success", saved.retentionDays);
          return saved;
        } catch (err) {
          if (isHealthLimitError(err)) audit("denied", data.days, HEALTH_DATA_LIMIT);
          else audit("failed", data.days);
          throw err;
        }
      }),
  );

/** The workspace the list is of, which may no longer be the page's. */
export interface MembersWithoutTwoFactor {
  organizationId: string;
  members: MemberWithoutTwoFactor[];
}

/** For owners and admins of a workspace that handles health data. */
export const getMembersWithoutTwoFactor = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<MembersWithoutTwoFactor>> =>
    withGateway(async () => {
      const { organizationId } = await requireActor("administer");
      return { organizationId, members: await membersWithoutTwoFactor(env.DB, organizationId) };
    }),
);

function requireBilling(): Billing {
  const billing = billingFor(env);
  if (!billing) throw new Error("Billing is not enabled");
  return billing;
}

/** The workspace's billing state; null when billing is off. */
export const getBilling = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<BillingState | null>> =>
    withGateway(async (gateway) => {
      if (!billingEnabled(env)) return null;
      const { accountId } = await adminActorAccount(gateway);
      return billingState(gateway, accountId);
    }),
);

/** /billing for every role; a member gets no payments and no way into the portal. Null when billing is off. */
export const getBillingPage = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<BillingPage | null>> =>
    withGateway(async (gateway) => {
      const billing = billingFor(env);
      if (!billing) return null;
      const { actor, accountId } = await adminActorAccount(gateway, "view");
      const role = await memberRole(requestAuth(), getRequest().headers, actor.organizationId);
      return billingPage(billing, accountId, roleAllows(role, "administer"));
    }),
);

export function validateConfirmCheckoutInput(input: unknown): { subscriptionId: string } {
  const subscriptionId = inputRecord(input).subscriptionId;
  if (typeof subscriptionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(subscriptionId)) {
    throw new Error("subscriptionId is malformed");
  }
  return { subscriptionId };
}

/**
 * The checkout return: reads the subscription from Creem now instead of waiting
 * for its webhook. Answers its status, or null when it is not this account's.
 */
export const confirmCheckout = createServerFn({ method: "POST" })
  .validator(validateConfirmCheckoutInput)
  .handler(
    ({ data }): Promise<Result<string | null>> =>
      withGateway(async (gateway) => {
        const billing = requireBilling();
        const { accountId } = await adminActorAccount(gateway);
        return (await syncSubscription(billing, data.subscriptionId, accountId))?.status ?? null;
      }),
  );

export const startCheckout = createServerFn({ method: "POST" }).validator(shownWorkspace).handler(
  ({ data }): Promise<Result<{ url: string }>> =>
    withGateway(async (gateway) => {
      const billing = requireBilling();
      const { actor, accountId } = await adminActorAccount(gateway);
      requireShownWorkspace(actor, data);
      const successUrl = billingReturnUrl(env.BETTER_AUTH_URL, getRequest().url);
      const { url } = await checkoutUrl(billing, { accountId, email: actor.session.email, successUrl });
      auditEvent({
        action: "funnel_checkout_started",
        actorUserId: actor.session.userId,
        organizationId: actor.organizationId,
        accountId,
        outcome: "success",
      });
      return { url };
    }),
);

export const openPortal = createServerFn({ method: "POST" }).validator(shownWorkspace).handler(
  ({ data }): Promise<Result<{ url: string }>> =>
    withGateway(async (gateway) => {
      const billing = requireBilling();
      const { actor, accountId } = await adminActorAccount(gateway);
      requireShownWorkspace(actor, data);
      return { url: await portalUrl(billing, accountId) };
    }),
);

export const getSubscriberConfig = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(({ data }): Promise<Result<SubscriberConfig>> =>
    // `scope: "any"`: the forwarding target is what an operator sets up BEFORE
    // any traffic arrives, so refusing to show it until a number exists gets
    // the order backwards.
    withScopedData({ action: "operate", wabaId: data?.wabaId, scope: "any" }, (gateway, org) =>
      gateway.readSubscriberConfig(org),
    ),
  );

/**
 * Whether a forwarding target exists: the one setup fact the root loader
 * cannot already see (`lib/setup-checklist.ts`).
 *
 * Not the config, on purpose: this rides every page load, and the URL itself is
 * nobody's business outside the Webhooks page. `action: "view"`, because seeing
 * that a step is done is not configuring anything.
 *
 * `null` when the read failed. The held banner fires on a single pending row,
 * so a failed read must not pass for "no target" on an account that has one.
 */
export const hasForwardingTarget = createServerFn({ method: "GET" })
  .validator(validateScopeInput)
  .handler(async ({ data }): Promise<boolean | null> => {
    const res = await withScopedRead({ action: "view", wabaId: data?.wabaId, scope: "any" }, (gateway, org) =>
      gateway.readSubscriberConfig(org),
    );
    return res.ok ? res.data.data.url !== null : null;
  });

/** `hasForwardingTarget` before the first number, when the account's target is the only one. */
export const hasAccountWebhook = createServerFn({ method: "GET" }).handler(async (): Promise<boolean | null> => {
  const res = await withGateway(
    async (gateway) => (await gateway.getAccountWebhook((await resolveOrganizationAccount(gateway)).accountId)).url !== null,
    "view",
  );
  return res.ok ? res.data : null;
});

/** The account's forwarding target, which every number without its own forwards to. Readable before any number. */
export const getAccountWebhook = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<AccountWebhook>> =>
    withGateway(async (gateway) => gateway.getAccountWebhook((await resolveOrganizationAccount(gateway)).accountId), "operate"),
);

/** Deployment-wide facts the console quotes; each is null when unset or unread. */
export interface Deployment {
  /** `SUPPORT_EMAIL`: where "contact Eccos support" leads. */
  supportEmail: string | null;
  /** The gateway's content window, which also bounds how long an event is held. */
  contentRetentionDays: number | null;
}

export const getDeployment = createServerFn({ method: "GET" }).handler(async (): Promise<Deployment> => {
  // A session is enough: these are the deployment's facts, not an organization's.
  const days = await withGateway(async (gateway) => {
    await requireAuthContext(requestAuth(), getRequest());
    return gateway.getContentRetentionDays();
  });
  return {
    supportEmail: (env as { SUPPORT_EMAIL?: string }).SUPPORT_EMAIL?.trim() || null,
    contentRetentionDays: days.ok ? Math.round(days.data) : null,
  };
});

/**
 * Write the account's forwarding target. Changing or removing one that exists redirects every
 * number's events, so it takes step-up (`forwarding-target`, a fresh code for a user with two-factor); the first one does not.
 */
export const setAccountWebhook = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateSubscriberInput(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<{ ok: true; savedAt: number; changed: boolean }>> =>
      withGateway(async (gateway) => {
        const { accountId } = await resolveOrganizationAccount(gateway);
        let actor = await requireActor("configure");
        requireShownWorkspace(actor, data);
        if ((await gateway.getAccountWebhook(accountId)).url !== null) actor = await requireActor("forwarding-target");
        const { wabaId: _wabaId, messagesOnly: _messagesOnly, organizationId: _organizationId, ...input } = data;
        const audit = (outcome: "success" | "failed", changed: boolean | null) =>
          auditEvent({
            action: "subscriber_config_write",
            actorUserId: actor.session.userId,
            organizationId: actor.organizationId,
            accountId,
            resource: { scope: "account", target: input.url === null ? "removed" : "set", secret: secretChange(input.secret) },
            outcome,
            detail: changed === false ? "unchanged" : undefined,
          });
        try {
          const saved = await gateway.setAccountWebhook(input, accountId);
          audit("success", saved.changed);
          return saved;
        } catch (err) {
          audit("failed", null);
          throw err;
        }
      }),
  );

export function validateEnabledInput(input: unknown): { enabled: boolean } {
  const { enabled } = inputRecord(input);
  if (typeof enabled !== "boolean") throw new Error("enabled must be a boolean");
  return { enabled };
}

/** Always with step-up: a number can forward to its own target when the account has none. */
async function writeAccountPreference(
  preference: "notices" | "history",
  { enabled, ...shown }: { enabled: boolean; organizationId: string | null },
  write: (gateway: GatewayApi, accountId: string) => Promise<boolean>,
): Promise<Result<boolean>> {
  return withGateway(async (gateway) => {
    const { accountId } = await resolveOrganizationAccount(gateway);
    requireShownWorkspace(await requireActor("configure"), shown);
    const actor = await requireActor("forwarding-target");
    const audit = (outcome: "success" | "failed") =>
      auditEvent({
        action: `account_${preference}_write`,
        actorUserId: actor.session.userId,
        organizationId: actor.organizationId,
        accountId,
        resource: { [preference]: enabled ? "on" : "off" },
        outcome,
      });
    try {
      const saved = await write(gateway, accountId);
      audit("success");
      return saved;
    } catch (err) {
      audit("failed");
      throw err;
    }
  });
}

/** Turn the workspace's notices on or off. */
export const setAccountNotices = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateEnabledInput(input), ...shownWorkspace(input) }))
  .handler(({ data }) => writeAccountPreference("notices", data, (gateway, accountId) => gateway.setAccountNotices(accountId, data.enabled)));

/** Turn the forwarding of imported history on or off. On again, it retries what did not arrive. */
export const setAccountHistory = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateEnabledInput(input), ...shownWorkspace(input) }))
  .handler(({ data }) => writeAccountPreference("history", data, (gateway, accountId) => gateway.setAccountHistory(accountId, data.enabled)));

/** The account's platform settings, null when it is not a platform: whether /webhooks shows the return origin. */
export const getPlatform = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<PlatformSettings | null>> =>
    withGateway(async (gateway) => gateway.getPlatform((await resolveOrganizationAccount(gateway)).accountId), "operate"),
);

export function validateReturnOriginInput(input: unknown): { origin: string | null } {
  const { origin } = inputRecord(input);
  if (origin === null) return { origin: null };
  const parsed = typeof origin === "string" ? parseReturnOrigin(origin) : null;
  if (parsed === null) throw new Error("origin must be https://host[:port] with no path, or null to remove it");
  return { origin: parsed };
}

/**
 * Write the platform's return origin. Changing or removing one that exists sends customers somewhere
 * else, so it takes step-up (`return-origin`); the first one does not.
 */
export const setPlatformReturnOrigin = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateReturnOriginInput(input), ...shownWorkspace(input) }))
  .handler(
    ({ data }): Promise<Result<string | null>> =>
      withGateway(async (gateway) => {
        const { accountId } = await resolveOrganizationAccount(gateway);
        let actor = await requireActor("configure");
        requireShownWorkspace(actor, data);
        const platform = await gateway.getPlatform(accountId);
        if (platform === null) throw new ForbiddenError("platform access is not enabled for this workspace");
        if (platform.returnOrigin !== null) actor = await requireActor("return-origin");
        const audit = (outcome: "success" | "failed") =>
          auditEvent({
            action: "platform_return_origin_write",
            actorUserId: actor.session.userId,
            organizationId: actor.organizationId,
            accountId,
            resource: { target: data.origin === null ? "removed" : "set" },
            outcome,
          });
        try {
          const saved = await gateway.setPlatformReturnOrigin(accountId, data.origin);
          audit("success");
          return saved;
        } catch (err) {
          audit("failed");
          throw err;
        }
      }),
  );

function secretChange(secret: string | null | undefined): string {
  if (secret === undefined) return "kept";
  return secret === null ? "removed" : "set";
}

/** Rotate the forwarding target. `secret` is only sent when the operator sets it. */
export const setSubscriberConfig = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ ...validateSubscriberInput(input), ...validateWabaInput(input) }))
  .handler(
    ({ data }): Promise<Result<{ ok: true; savedAt: number }>> =>
      withScopedGateway(
        // `scope: "any"`, for the same reason as the read: a subscriber URL
        // written in the awaiting-a-phone state survives provisioning, because
        // the saga's own `saveConfig` only ever writes META_*/CONNECTED_AT keys.
        { action: "configure", wabaId: data.wabaId, rejectUnknown: true, scope: "any" },
        async (gateway, scope) => {
          const { wabaId: _wabaId, ...input } = data;
          // The number's own target overrides the workspace's, so replacing whichever one it
          // forwards to takes the same step-up as changing the workspace target.
          const existing = (await gateway.getSubscriberConfig(scope.wabaId, scope.accountId)).url !== null;
          const actor = await requireActor(existing ? "forwarding-target" : "configure");
          const audit = (outcome: "success" | "failed") =>
            auditEvent({
              action: "subscriber_config_write",
              actorUserId: actor.session.userId,
              organizationId: actor.organizationId,
              accountId: scope.accountId,
              resource: { scope: "waba", wabaId: scope.wabaId, target: input.url === null ? "removed" : "set", secret: secretChange(input.secret) },
              outcome,
            });
          try {
            const saved = await gateway.setSubscriberConfig(input, scope.wabaId, scope.accountId);
            audit("success");
            return saved;
          } catch (err) {
            audit("failed");
            throw err;
          }
        },
      ),
  );

/**
 * Re-run the Meta webhook subscription handshake. Two layers: the outer
 * `Result` reports gateway reachability; the inner `ResubscribeResult` reports
 * whether Meta accepted the (re)subscription.
 */
export const resubscribe = createServerFn({ method: "POST" })
  .validator(validateWabaInput)
  .handler(({ data }): Promise<Result<ResubscribeResult>> =>
    withScopedGateway(
      { action: "resubscribe", wabaId: data.wabaId, rejectUnknown: true },
      (gateway, scope) => gateway.resubscribe(scope.wabaId, scope.accountId),
    ),
  );


/**
 * Re-run provisioning for one number the account owns (eccos-lpk).
 *
 * The connect callback normally leaves a number `active` before the operator
 * lands here, so this exists for the tail: a Meta hiccup left the row `pending`
 * and the operator should not have to sit through the five-minute cron without
 * a button. `withScopedGateway` is deliberately not used — it refuses a pending
 * WABA, which is the only kind worth re-checking. The account still comes from
 * the organization link and the WABA is re-checked against that account's own
 * registry before the RPC runs; the gateway verifies ownership again.
 */
export const recheckNumber = createServerFn({ method: "POST" })
  .validator(validateWabaInput)
  .handler(({ data }): Promise<Result<ReconcileWabaResult>> =>
    withGateway(async (gateway) => {
      const account = await resolveOrganizationAccount(gateway);
      if (!account.resources.wabas.some((waba) => waba.wabaId === data.wabaId)) {
        throw new Error(`WABA "${data.wabaId}" is not owned by account "${account.accountId}"`);
      }
      return gateway.reconcileWaba(data.wabaId, account.accountId);
    }, "configure"),
  );

/**
 * Remove one WABA, and its numbers, from the workspace: the same removal the
 * operator's `removeWaba` runs. Admin+ and step-up (the `remove-number`
 * row). The page's AlertDialog is the confirmation, so
 * an active WABA is removed too.
 */
export const removeNumber = createServerFn({ method: "POST" })
  .validator(validateWabaInput)
  .handler(({ data }): Promise<Result<RemoveWabaResult>> =>
    withGateway(async (gateway) => {
      const actor = await requireActor("remove-number");
      const account = await resolveOrganizationAccount(gateway);
      const audit = (outcome: "success" | "denied" | "failed", detail?: string, phones: number | null = null) =>
        auditEvent({
          action: "waba_remove",
          actorUserId: actor.session.userId,
          organizationId: actor.organizationId,
          accountId: account.accountId,
          resource: { wabaId: data.wabaId, phones },
          outcome,
          detail,
        });
      if (!account.resources.wabas.some((waba) => waba.wabaId === data.wabaId)) {
        audit("denied", "not_owned");
        return { ok: false, code: "not_found" } satisfies RemoveWabaResult;
      }
      let result: RemoveWabaResult;
      try {
        result = await gateway.removeAccountWaba(data.wabaId, account.accountId);
      } catch (err) {
        audit("failed", "error");
        throw err;
      }
      if (result.ok) audit("success", result.unsubscribed ? undefined : "not_unsubscribed", result.phoneNumberIds.length);
      else audit("failed", result.code);
      return result;
    }),
  );
