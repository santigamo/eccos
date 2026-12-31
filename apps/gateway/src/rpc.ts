import { WorkerEntrypoint } from "cloudflare:workers";
import type { HealthDataAnswer, HealthDataState } from "@eccos/gateway-contract/health-data";
import type { ProactiveAlertRef } from "@eccos/gateway-contract/proactive-alerts";
import { getGatewayStubForWaba } from "./gateway-stub";
import { effectiveSubscriberConfig } from "./effective-target";
import { RECIPIENT_STATUSES, type RecipientStatus } from "./broadcasts";
import { parseScheduledRequest, SCHEDULE_KEY, SCHEDULED_STATUSES } from "./scheduled";
import { getControlPlaneStub } from "./control-plane-stub";
import { openConnectSession, platformWaba, setReference } from "./platform-api";
import { readWabaHealth } from "./waba-health";
import {
  connectReturnParams,
  connectReturnUrl,
  exchangeAndRegisterAll,
  registerWabasForToken,
  startConnectForAccount,
} from "./routes/connect";
import { inspectToken, probeWabaWithToken, unsubscribeApp, wabaMatchesForTargetIds } from "./meta/connect-api";
import { diagnoseWaba } from "./meta/waba-diagnostics";
import { copilotDiagnosis } from "./copilot-diagnosis";
import { getAppConfig, tenantConfig, type TenantConfig } from "./tenant-config";
import { type TokenHealth, watchGraph } from "./token-health";
import {
  createTemplate,
  deleteTemplate,
  editTemplate,
  findTemplate,
  listTemplates,
} from "@eccos/core/templates";
import { uploadMessageMedia, uploadTemplateSample } from "@eccos/core/uploads";
import { isBsuid } from "@eccos/core/bsuid";
import { HEADER_MEDIA_DAYS, TEMPLATE_ID_PATTERN, TEMPLATE_NAME_PATTERN, buildSendComponents, headerMediaExpires } from "@eccos/core/template-rules";
import { templateDraftRequest, templateEditRequest, templateSendRequest } from "./template-requests";
import { type HeaderSample, headerFile, resolveHeader } from "./template-samples";
import { metaErrorCodes, sendMessage, sendOutcomeUnknown, type SendResult } from "@eccos/core/send";
import { isPublicConfigKey } from "./private-config-keys";
import { reconcileWaba, resubscribeWaba } from "./provisioning";
import { blocksSends } from "@eccos/gateway-contract/billing-status";
import { selectWaba } from "@eccos/gateway-contract/select-waba";
import { getMedia as getStoredMedia } from "./media-store";
import { isIdempotencyKey, resolveRetentionDays, sendBodyHash, type TargetCaller } from "./gateway";
import { validateSubscriberUrl } from "@eccos/core/subscriber-url";
import { checkSendRate } from "./send-rate-limit";
import { isSubscriptionRequired, SUBSCRIPTION_REQUIRED } from "./connect-policy";
import { ACCOUNT_SUSPENDED, ACCOUNT_SUSPENDED_ERROR } from "./account-suspension";
import { broadcastPreflight, createConsoleBroadcast } from "./broadcast-rpc";
import type { BulkPauseLift } from "./bulk-pause";
import { bulkRefusal, type CapabilityEvidence, type KnownCapabilities } from "./capabilities";
import type { CapabilityReview } from "./capability-backfill";
import type { CoexistenceSyncKind } from "./coexistence";
import type { UsageReview } from "./usage-facts";
import { RELAY_ONLY, type StorageStamp, isRelayOnly } from "./relay-storage";
import { setStorageMode } from "./storage-mode";
import { purgeWaba } from "./waba-purge";
import type {
  AccountKeyResource,
  ConnectSessionResult,
  CopilotDiagnosis,
  PlatformSettings,
  PlatformWaba,
  SetWabaReferenceResult,
  WabaHealthReport,
  BroadcastPreflight,
  CreateBroadcastInput,
  CreateBroadcastResult,
  BroadcastDetail,
  BroadcastListOpts,
  BroadcastOpts,
  BroadcastSummary,
  AccountBilling,
  AccountBillingInput,
  AccountResources,
  BilledAccount,
  ConnectExchangeResult,
  ConnectLinkClaim,
  ConnectLinkGrant,
  ConnectLinkSettled,
  ConnectSessionExchange,
  ConnectSessionGrant,
  HeldEvents,
  ReplayHeldResult,
  ConnectLinkSettlement,
  ConnectLinkSummary,
  ConnectStartResult,
  IssuedConnectLink,
  IssuedSecretClaim,
  RedeemedSecretClaim,
  SecretClaim,
  SecretClaimCreator,
  SecretClaimRefusal,
  SecretClaimRequest,
  ConversationListOpts,
  ConversationOpts,
  ConversationSummary,
  ThreadView,
  CreateTemplateFailureCode,
  CreateTemplateInput,
  CreateTemplateResult,
  EditTemplateFailureCode,
  EditTemplateInput,
  EditTemplateResult,
  CursorPage,
  DeleteTemplateInput,
  DeleteTemplateResult,
  DeliveryListOpts,
  DeliveryRecord,
  EnsuredOrganizationAccount,
  EraseByPhoneResult,
  GatewayExport,
  GatewayApi,
  GatewayStatus,
  InboundListOpts,
  IssuedApiKey,
  InboundRow,
  ManualConnectResult,
  MediaObject,
  MediaRequest,
  MessageRecord,
  OrganizationAccountLink,
  OutboundListOpts,
  OutboundRow,
  OutboundSource,
  ReconcileWabaResult,
  RemoveWabaResult,
  ResubscribeResult,
  RetryDeliveryResult,
  RetryFailedResult,
  RetryFailedWindow,
  SendTemplateTestInput,
  SendTemplateTestResult,
  SendTestFailureCode,
  SendTextFailureCode,
  SendReactionInput,
  SendTextInput,
  SendTextResult,
  SetSubscriberConfigInput,
  SetWabaSubscriberInput,
  StorageMode,
  StorageModePreview,
  StorageModeState,
  SubscriberConfig,
  AccountWebhook,
  TemplatesResult,
  UploadHeaderMediaInput,
  UploadHeaderMediaResult,
  UploadTemplateSampleInput,
  UploadTemplateSampleResult,
  OrganizationAccountContext,
  ScheduledCancelResult,
  ScheduleSendInput,
  ScheduleSendResult,
  ScheduledListOpts,
  ScheduledPage,
  ScopedOrg,
  ScopedRead,
  AccountWabaResource,
} from "@eccos/gateway-contract";

function publicConfig(config: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(config).filter(([key]) => isPublicConfigKey(key)));
}

/** Audit line for an operator sync recovery; ids only. */
function logOperatorSyncAction(
  event: string,
  accountId: string,
  wabaId: string,
  syncKind: CoexistenceSyncKind,
  changed: boolean,
): void {
  console.log(JSON.stringify({ event, accountId, wabaId, syncKind, changed }));
}

/** Long enough for the calls already on their way to a WABA's object when a restore closes it. */
const RESTORE_DRAIN_MS = 5_000;

/** Bookmarks, counts and ids only: `undo` is what the operator needs if everything else is lost. */
function logRestore(event: string, accountId: string, wabaId: string, detail: object): void {
  console.warn(JSON.stringify({ level: "warn", area: "restore", event, accountId, wabaId, ...detail }));
}

/** Names the account and WABA an RPC call acts on. Workers Logs adds the RPC method to
 * the line, so console traffic can be attributed to a customer. Ids only. */
function logScope(accountId: string, wabaId: string): void {
  console.log(JSON.stringify({ level: "info", area: "rpc", event: "rpc_scope", accountId, wabaId }));
}

/** The `outbound_send` line of a console send, shaped like the HTTP route's. Ids and codes only. */
function logSend(source: string, wabaId: string, phoneNumberId: string, messageType: string, result: SendResult): void {
  const outcome = result.ok
    ? { ok: true, messageId: result.id }
    : { ok: false, httpStatus: result.status, ...metaErrorCodes(result.error) };
  console.log(
    JSON.stringify({ level: result.ok ? "info" : "error", area: "rpc", event: "outbound_send", source, wabaId, phoneNumberId, messageType, ...outcome }),
  );
}

/** The one source a caller may declare on this send; anything else is a regressed caller. */
function declaredSource<S extends string>(value: unknown, allowed: S): S | undefined {
  if (value === undefined) return undefined;
  if (value !== allowed) throw new Error(`source must be "${allowed}"`);
  return allowed;
}

function clampLimit(n: number | undefined, max: number, fallback: number): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), max) : fallback;
}

function requireAccountId(accountId: string | undefined, message: string): string {
  const id = accountId?.trim();
  if (!id) throw new Error(message);
  return id;
}

/** Digits only, E.164's 15-digit ceiling. The console normalizes; this re-checks. */
const TO_PATTERN = /^[0-9]{5,15}$/;
const TO_ERROR = "to must be 5-15 digits or a BSUID";
/** Meta's ceiling for a free-text message body. */
const MAX_TEXT_LENGTH = 4096;
/** Code units a reaction's emoji may span; the one-grapheme rule is the dashboard validator's. */
const MAX_EMOJI_LENGTH = 32;
/** What the console's template list reads. Named explicitly: quality, rejection
 * reason and last edit are not in Meta's default response. */
const TEMPLATE_LIST_FIELDS = [
  "id",
  "name",
  "language",
  "status",
  "category",
  "sub_category",
  "previous_category",
  "components",
  "parameter_format",
  "rejected_reason",
  "quality_score",
  "last_updated_time",
] as const;
/**
 * A pasted Meta access token: printable ASCII, no whitespace. Meta's tokens are
 * long opaque base64url-ish strings; the shape check exists to refuse a paste
 * that obviously is not one (a whole curl command, a wrapped multi-line copy)
 * before it reaches Graph, not to model Meta's alphabet.
 */
const META_TOKEN_PATTERN = /^[\x21-\x7e]{20,1024}$/;
/**
 * A WABA id named on the pasted-token path: the control plane's charset plus
 * a ceiling. The console validator is the strict one (digits only); this is
 * the mirrored throw, loose enough for the registry's own ids.
 */
const WABA_SELECTOR_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Graph error codes worth naming, from Meta's Cloud API error reference.
 *
 * The map is small on purpose: anything not listed degrades to `graph` with
 * Meta's own message as the detail, which is legible and can never be wrong.
 * Adding a code here is a promise that the console has better words for it than
 * Meta does.
 */
const GRAPH_ERROR_CODES: Record<number, SendTestFailureCode> = {
  131030: "recipient_not_allowlisted",
  132000: "parameter_mismatch",
  132001: "template_not_found",
};

/** The free-text send vocabulary: the window refusal is the one a composer must name. */
const TEXT_GRAPH_ERROR_CODES: Record<number, SendTextFailureCode> = {
  131030: "recipient_not_allowlisted",
  131047: "window_closed",
};

/** Pull Meta's `{ error: { code, error_subcode, message } }` out of a parsed
 * Graph body. The subcode matters because Meta reuses code 100 for every
 * malformed-request case and only the subcode says which one it was. */
function graphError(error: unknown): {
  code: number | null;
  subcode: number | null;
  message: string | null;
} {
  const body = error as
    | { error?: { code?: unknown; error_subcode?: unknown; message?: unknown } }
    | null;
  const inner = body && typeof body === "object" ? body.error : undefined;
  const message = typeof inner?.message === "string" ? inner.message.trim() : "";
  return {
    code: typeof inner?.code === "number" ? inner.code : null,
    subcode: typeof inner?.error_subcode === "number" ? inner.error_subcode : null,
    // A blank message is as good as no message: the caller falls back to the
    // HTTP status rather than rendering an empty detail line.
    message: message || null,
  };
}

/**
 * Why a template creation was refused, in the console's closed vocabulary.
 *
 * Kept separate from {@link GRAPH_ERROR_CODES} on purpose: that map is the
 * SEND vocabulary and is keyed on `code` alone, while this one has to read the
 * SUBCODE first — Meta answers a duplicate name+language with code 100,
 * subcode 2388024, and answers half a dozen unrelated format problems with a
 * bare code 100. Anything unlisted degrades to `graph` with Meta's own
 * sentence, which is legible and can never be wrong.
 */
function createTemplateFailure(code: number | null, subcode: number | null): CreateTemplateFailureCode {
  if (subcode === 2388024) return "name_taken";
  if (code === 80008) return "rate_limited";
  if (code === 100) return "invalid";
  return "graph";
}

function sampleFailure(sample: Extract<HeaderSample, { ok: false }>) {
  if (sample.code === "sample_unavailable") return { ok: false as const, code: sample.code, detail: null };
  const { code, message } = graphError(sample.error);
  return { ok: false as const, code: code === 80008 ? ("rate_limited" as const) : ("graph" as const), detail: message ?? httpStatus(sample.status) };
}

/** `null` when there was no answer at all. */
const httpStatus = (status: number) => (status ? `HTTP ${status}` : null);

/**
 * Operator API for the Eccos dashboard.
 *
 * RPC-only: reachable solely through a Cloudflare service binding
 * (entrypoint "GatewayRPC") from the dashboard Worker — never exposed as public
 * HTTP. All state lives in the EccosGateway Durable Object; these methods are
 * thin readers plus a retry trigger. The public HTTP surface (`/v1/wabas/:wabaId/*`,
 * `/webhooks/meta`) stays in the Hono app.
 *
 * The gateway is unconditionally account-scoped: every method requires a
 * non-empty `accountId` and verifies, via the control-plane registry, that the
 * requested WABA is owned by that account before touching its Durable Object;
 * credentials come from the registry, never from global env secrets.
 */
export class GatewayRPC extends WorkerEntrypoint<Env> implements GatewayApi {
  private watchedFetch(wabaId: string): typeof fetch {
    return watchGraph(this.env, (work) => this.ctx.waitUntil(work), wabaId);
  }

  private stubFor(wabaId: string) {
    return getGatewayStubForWaba(this.env, wabaId);
  }

  /** Resolves the WABA's stub with an ownership + configuration context.
   * The control plane is the authority: a WABA not registered to the account
   * fails closed.
   *
   * `anyStatus` widens that to a WABA the account owns whatever its
   * provisioning status. Deliberately asymmetric: reads and writes of
   * WABA-LEVEL resources — the template list, the subscriber config — need only
   * the WABA id and its stored Meta token, and are exactly what an operator
   * prepares on an account still waiting for its phone number. The DATA PLANE
   * is not safe that way and stays active-only: sends, logs and status keep
   * `getWaba`; erasure and export check ownership only (`ownedStub`). Ownership
   * is enforced either way — `getWabaRecord` is account-scoped too. */
  private async scoped(
    wabaId: string,
    accountId?: string,
    opts?: { anyStatus?: boolean },
  ): Promise<{
    stub: ReturnType<GatewayRPC["stubFor"]>;
    wabaId: string;
    phoneNumberId: string | null;
    config: TenantConfig;
    callbackUrl: string | null;
    displayPhone: string | null;
    provisionedAt: number | null;
    caller: TargetCaller;
    storage: StorageStamp;
  }> {
    const account = requireAccountId(accountId, "accountId is required");
    const controlPlane = getControlPlaneStub(this.env);
    const waba = opts?.anyStatus
      ? await controlPlane.getWabaRecord(account, wabaId)
      : await controlPlane.getWaba(account, wabaId);
    if (!waba) throw new Error(`WABA "${wabaId}" is not owned by account "${account}"`);
    logScope(account, waba.wabaId);
    const phoneNumberId = waba.phones[0]?.phoneNumberId ?? "";
    const config = tenantConfig(getAppConfig(this.env), {
      wabaId: waba.wabaId,
      phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: this.watchedFetch(waba.wabaId),
    });
    return {
      stub: this.stubFor(wabaId),
      wabaId: waba.wabaId,
      phoneNumberId: phoneNumberId || null,
      config,
      callbackUrl: waba.callbackUrl ?? null,
      displayPhone: waba.phones[0]?.displayPhoneNumber || null,
      provisionedAt: waba.provisionedAt ?? null,
      caller: { accountId: account, operational: waba.status === "active" || waba.status === "disconnected" },
      storage: waba.storage,
    };
  }

  async getStatus(wabaId: string, accountId: string): Promise<GatewayStatus> {
    const { stub, wabaId: scopedWabaId, phoneNumberId, displayPhone, provisionedAt } = await this.scoped(wabaId, accountId);
    return this.statusOf(stub, requireAccountId(accountId, "accountId is required"), scopedWabaId, phoneNumberId, displayPhone, provisionedAt);
  }

  private async statusOf(
    stub: ReturnType<GatewayRPC["stubFor"]>,
    accountId: string,
    wabaId: string,
    phoneNumberId: string | null,
    displayPhone: string | null,
    provisionedAt: number | null,
  ): Promise<GatewayStatus> {
    const [counts, { health, signals }] = await Promise.all([
      stub.getCounts(),
      this.accountWebhook(accountId).then((webhook) => stub.getHealth(webhook.url !== null)),
    ]);
    return {
      name: "eccos",
      version: "0.1.0",
      health,
      signals,
      connection: {
        wabaId,
        phoneNumberId,
        displayPhone,
        connectedAt: provisionedAt === null ? null : new Date(provisionedAt).toISOString(),
      },
      counts,
    };
  }

  /**
   * Organization-scoped read: one control-plane hop, then the WABA is selected
   * and its ownership enforced HERE with the shared `selectWaba`. The
   * `organizationId` is the one the console's auth layer validated — the same
   * trust the other methods place in the console's `accountId`.
   */
  private async selected(org: ScopedOrg) {
    const orgId = requireAccountId(org?.organizationId, "organizationId is required");
    const { accountId, resources } = await getControlPlaneStub(this.env).resolveOrganizationContext(orgId);
    const waba = selectWaba(accountId, resources.wabas, org.wabaId, org.rejectUnknown, org.mode);
    logScope(accountId, waba.wabaId);
    const scope = { accountId, wabaId: waba.wabaId, resources };
    return { waba, scope, stub: this.stubFor(waba.wabaId) };
  }

  async readStatus(org: ScopedOrg): Promise<ScopedRead<GatewayStatus>> {
    const { waba, scope, stub } = await this.selected(org);
    return { scope, data: await this.statusOfWaba(stub, waba) };
  }

  private statusOfWaba(stub: ReturnType<GatewayRPC["stubFor"]>, waba: AccountWabaResource) {
    const first = [...waba.phones].sort((a, b) => a.phoneNumberId.localeCompare(b.phoneNumberId))[0];
    return this.statusOf(
      stub,
      waba.accountId,
      waba.wabaId,
      first?.phoneNumberId || null,
      first?.displayPhoneNumber || null,
      waba.provisionedAt ?? null,
    );
  }

  async readInbound(org: ScopedOrg, opts: Omit<InboundListOpts, "wabaId">): Promise<ScopedRead<InboundRow[]>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.listInbound(opts) };
  }

  async readOutbound(org: ScopedOrg, opts: Omit<OutboundListOpts, "wabaId">): Promise<ScopedRead<OutboundRow[]>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.listOutbound(opts) };
  }

  /** Always `rejectUnknown`: a message id names one WABA's row, so there is no WABA to fall back to. */
  async readOutboundMessage(
    org: ScopedOrg & { wabaId: string },
    opts: { messageId: string },
  ): Promise<ScopedRead<OutboundRow | null>> {
    const wabaId = requireAccountId(org?.wabaId, "wabaId is required");
    const messageId = requireAccountId(opts?.messageId, "messageId is required");
    const { scope, stub } = await this.selected({ ...org, wabaId, rejectUnknown: true });
    return { scope, data: await stub.getOutbound(messageId) };
  }

  async readDeliveries(
    org: ScopedOrg,
    opts: Omit<DeliveryListOpts, "wabaId">,
  ): Promise<ScopedRead<DeliveryRecord[]>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.listDeliveries(opts) };
  }

  async readBroadcasts(
    org: ScopedOrg,
    opts: BroadcastListOpts,
  ): Promise<ScopedRead<CursorPage<BroadcastSummary>>> {
    const { scope, stub } = await this.selected(org);
    const limit = clampLimit(opts?.limit, 50, 20);
    const { items, hasMore } = await stub.listBroadcastPage(scope.accountId, limit, opts?.cursor);
    return { scope, data: { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null } };
  }

  async readBroadcast(org: ScopedOrg, opts: BroadcastOpts): Promise<ScopedRead<BroadcastDetail | null>> {
    const { scope, stub } = await this.selected(org);
    const id = requireAccountId(opts?.broadcastId, "broadcastId is required");
    if (opts.status !== undefined && !RECIPIENT_STATUSES.has(opts.status)) throw new Error("invalid status");
    const after = opts.cursor === undefined ? undefined : Number(opts.cursor);
    if (after !== undefined && !(Number.isSafeInteger(after) && after >= 0)) throw new Error("invalid cursor");
    const limit = clampLimit(opts.limit, 500, 100);
    const broadcast = await stub.getBroadcast(scope.accountId, id);
    if (!broadcast) return { scope, data: null };
    const rows =
      (await stub.listBroadcastRecipients(scope.accountId, id, {
        ...(opts.status ? { status: opts.status as RecipientStatus } : {}),
        ...(after !== undefined ? { after } : {}),
        limit: limit + 1,
      })) ?? [];
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    const nextCursor = rows.length > limit && last ? String(last.seq) : null;
    return { scope, data: { broadcast, recipients: { items, nextCursor } } };
  }

  async cancelBroadcast(
    input: { wabaId: string; broadcastId: string },
    accountId: string,
  ): Promise<BroadcastSummary | null> {
    // Ownership only, whatever the WABA's status: stopping sends is always safe.
    const { stub } = await this.ownedStub(input.wabaId, accountId);
    return stub.cancelBroadcast(accountId, input.broadcastId);
  }

  async createBroadcast(input: CreateBroadcastInput, accountId: string): Promise<CreateBroadcastResult> {
    const account = requireAccountId(accountId, "accountId is required");
    return createConsoleBroadcast(this.env, (wabaId) => this.watchedFetch(wabaId), input, account);
  }

  async readBroadcastPreflight(org: ScopedOrg): Promise<ScopedRead<BroadcastPreflight>> {
    const { scope } = await this.selected(org);
    return { scope, data: await broadcastPreflight(this.env, scope.wabaId, scope.accountId) };
  }

  async readScheduled(org: ScopedOrg, opts: ScheduledListOpts): Promise<ScopedRead<ScheduledPage>> {
    const { scope, stub } = await this.selected(org);
    const status = opts?.status ?? "pending";
    if (!SCHEDULED_STATUSES.has(status)) throw new Error("invalid status");
    if (opts?.cursor !== undefined && !SCHEDULE_KEY.test(opts.cursor)) throw new Error("invalid cursor");
    const limit = clampLimit(opts?.limit, 100, 50);
    const { items, hasMore, counts } = await stub.listScheduledPage(scope.accountId, {
      status,
      cursor: opts?.cursor,
      limit,
    });
    return { scope, data: { items, counts, nextCursor: hasMore ? (items.at(-1)?.key ?? null) : null } };
  }

  async cancelScheduled(input: { wabaId: string; key: string }, accountId: string): Promise<ScheduledCancelResult> {
    // Ownership only, whatever the WABA's status: stopping a send is always safe.
    if (!SCHEDULE_KEY.test(input?.key ?? "")) throw new Error("invalid key");
    const { stub } = await this.ownedStub(input.wabaId, accountId);
    const { state, scheduled } = await stub.cancelScheduled(accountId, input.key);
    return { state, scheduled };
  }

  /**
   * The console's scheduled send: the HTTP PUT's rules (ownership, billing, time limits, an
   * approved template) with the template fields of `sendTemplateTest`, but create-only, so a
   * typed key can never replace the send an integration holds under it.
   */
  async scheduleSend(input: ScheduleSendInput, accountId: string): Promise<ScheduleSendResult> {
    const account = requireAccountId(accountId, "accountId is required");
    if (!SCHEDULE_KEY.test(input?.key ?? "")) throw new Error("invalid key");
    const waba = await getControlPlaneStub(this.env).getWabaForSend(account, input.wabaId);
    if (typeof waba === "string") return { ok: false, code: waba, detail: null };
    if (!waba) throw new Error(`WABA "${input.wabaId}" is not owned by account "${account}"`);
    if (isRelayOnly(waba.storage)) return { ok: false, code: RELAY_ONLY, detail: null };
    if (waba.bulkPause) return { ok: false, code: "bulk_paused", detail: waba.bulkPause };
    const notVerified = bulkRefusal(waba.sendState);
    if (notVerified) return { ok: false, code: notVerified, detail: null };
    if (!waba.phones.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
      return { ok: false, code: "no_phone", detail: null };
    }
    if (!TO_PATTERN.test(input.to) && !isBsuid(input.to)) throw new Error(TO_ERROR);
    const { templateName, languageCode, bodyParams, bodyValues, buttonParams, headerMedia } = templateSendRequest(input);
    const components = buildSendComponents({ body: bodyValues ?? bodyParams, buttons: buttonParams, headerMedia });
    const parsed = parseScheduledRequest(
      {
        to: input.to,
        template: { name: templateName, language: languageCode, ...(components.length > 0 ? { components } : {}) },
        sendAt: input.sendAt,
        expiresAt: input.expiresAt,
      },
      Date.now(),
    );
    if (!parsed.ok) return { ok: false, code: parsed.time ? "invalid_time" : "invalid_request", detail: parsed.error };
    if (headerMediaExpires(headerMedia, parsed.request.expiresAt, Date.now())) {
      return { ok: false, code: "invalid_time", detail: `an uploaded file lasts ${HEADER_MEDIA_DAYS} days; send a link for a later time` };
    }

    const cfg = tenantConfig(getAppConfig(this.env), {
      wabaId: waba.wabaId,
      phoneNumberId: input.phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: this.watchedFetch(waba.wabaId),
    });
    const found = await findTemplate(cfg, templateName, languageCode, ["name", "language", "status"]);
    if (!found.ok) return { ok: false, code: "templates_unreachable", detail: null };
    if (!found.template) return { ok: false, code: "template_not_found", detail: null };
    if (found.template.status !== "APPROVED") {
      return { ok: false, code: "template_not_approved", detail: null, templateStatus: String(found.template.status) };
    }

    const { state, scheduled } = await this.stubFor(waba.wabaId).createScheduled({
      accountId: account,
      key: input.key,
      phoneNumberId: input.phoneNumberId,
      request: parsed.request,
      storage: waba.storage,
    });
    if (state === RELAY_ONLY) return { ok: false, code: RELAY_ONLY, detail: null };
    if (state === "exists" && scheduled) return { ok: false, code: "key_exists", detail: null, existing: scheduled };
    if (state === "created" && scheduled) return { ok: true, scheduled };
    return { ok: false, code: "too_many_pending", detail: null };
  }

  async readConversations(
    org: ScopedOrg,
    opts: Omit<ConversationListOpts, "wabaId">,
  ): Promise<ScopedRead<CursorPage<ConversationSummary>>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.listConversations(opts) };
  }

  async readConversation(
    org: ScopedOrg,
    opts: Omit<ConversationOpts, "wabaId">,
  ): Promise<ScopedRead<CursorPage<MessageRecord>>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.getConversation(opts) };
  }

  async readThreadView(org: ScopedOrg, opts: Omit<ConversationOpts, "wabaId">): Promise<ScopedRead<ThreadView>> {
    const { scope, stub } = await this.selected(org);
    return { scope, data: await stub.getThreadView(opts) };
  }

  async markConversation(org: ScopedOrg, opts: { waId: string; read: boolean }): Promise<ScopedRead<void>> {
    const { scope, stub } = await this.selected(org);
    await stub.markConversation(opts);
    return { scope, data: undefined };
  }

  async readSubscriberConfig(org: ScopedOrg): Promise<ScopedRead<SubscriberConfig>> {
    const { waba, scope, stub } = await this.selected(org);
    const operational = waba.status === "active" || waba.status === "disconnected";
    return { scope, data: await effectiveSubscriberConfig(this.env, stub, { accountId: scope.accountId, operational }) };
  }

  private accountWebhook(accountId: string): Promise<AccountWebhook> {
    return getControlPlaneStub(this.env).accountWebhook(accountId);
  }

  async getAccountWebhook(accountId: string): Promise<AccountWebhook> {
    return this.accountWebhook(requireAccountId(accountId, "accountId is required"));
  }

  /** Whether the account's forwarding target is set, without the URL: the view-level read. */
  async hasAccountWebhook(accountId: string): Promise<boolean> {
    return (await this.getAccountWebhook(accountId)).url !== null;
  }

  /** A save wakes the account's WABAs, and a new URL starts their pending batches again; one that
   * cannot be reached does it on its next alarm. */
  async setAccountWebhook(
    input: SetSubscriberConfigInput,
    accountId: string,
  ): Promise<{ ok: true; savedAt: number; changed: boolean }> {
    const account = requireAccountId(accountId, "accountId is required");
    const url = input.url === null ? null : validateSubscriberUrl(input.url);
    const { changed, before, wabaIds } = await getControlPlaneStub(this.env).setAccountWebhook(account, { ...input, url });
    const woken = await Promise.allSettled(wabaIds.map((wabaId) => this.stubFor(wabaId).accountTargetChanged(account, url, before)));
    const unwoken = woken.filter((result) => result.status === "rejected").length;
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "account_webhook_set", accountId: account, changed, unwoken }));
    return { ok: true, savedAt: Date.now(), changed };
  }

  async setAccountNotices(accountId: string, enabled: boolean): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    if (typeof enabled !== "boolean") throw new Error("enabled must be a boolean");
    const saved = await getControlPlaneStub(this.env).setAccountNotices(account, enabled);
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "account_notices_set", accountId: account, enabled: saved }));
    return saved;
  }

  /** Turned on, what is stored starts to go out. When a WABA could not be reached nothing else would start it, so the
   * preference goes back to what it was and this throws, to be asked again. */
  async setAccountHistory(accountId: string, enabled: boolean): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    if (typeof enabled !== "boolean") throw new Error("enabled must be a boolean");
    const controlPlane = getControlPlaneStub(this.env);
    const { before, wabaIds } = await controlPlane.setAccountHistory(account, enabled);
    const started = await Promise.allSettled(wabaIds.map((wabaId) => this.stubFor(wabaId).startHistory(account)));
    const unwoken = started.filter((result) => result.status === "rejected").length;
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "account_history_set", accountId: account, enabled, unwoken }));
    if (unwoken > 0 && !before) await controlPlane.setAccountHistory(account, false);
    if (unwoken > 0) throw new Error("imported history could not start on every WABA; try again");
    return enabled;
  }

  /**
   * Makes a change that may end the account's hold, and then wakes its WABAs: imported history waits out a hold with no
   * row queued, so nothing else would. The rows held stay held (`replayHeldEvents`). Each WABA reads the hold again, so
   * one that something else keeps sends nothing.
   */
  private async resuming<T>(accountId: string, change: () => Promise<T>, resumes: (result: T) => boolean): Promise<T> {
    const { held, wabaIds } = await getControlPlaneStub(this.env).forwardingScope(accountId);
    const result = await change();
    if (held && resumes(result)) {
      const woken = await Promise.allSettled(wabaIds.map((wabaId) => this.stubFor(wabaId).wakeForwarding()));
      const unwoken = woken.filter((outcome) => outcome.status === "rejected").length;
      console.log(JSON.stringify({ level: "info", area: "rpc", event: "forwarding_resumed", accountId, wabas: wabaIds.length, unwoken }));
    }
    return result;
  }

  async getPlatform(accountId: string): Promise<PlatformSettings | null> {
    return getControlPlaneStub(this.env).platform(requireAccountId(accountId, "accountId is required"));
  }

  async setPlatformReturnOrigin(accountId: string, origin: string | null): Promise<string | null> {
    const account = requireAccountId(accountId, "accountId is required");
    const saved = await getControlPlaneStub(this.env).setPlatformReturnOrigin(account, origin);
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "platform_return_origin_set", accountId: account, set: saved !== null }));
    return saved;
  }

  async readDashboardState(org: Pick<ScopedOrg, "organizationId" | "wabaId">) {
    const orgId = requireAccountId(org?.organizationId, "organizationId is required");
    const { accountId, resources, alerts = [] } = await getControlPlaneStub(this.env).resolveOrganizationContext(orgId, true);
    // No active WABA is "nothing to read yet", not a failure (see the console's root loader).
    // A disconnected one still has its history to read.
    if (resources.wabas.every((waba) => waba.status !== "active" && waba.status !== "disconnected")) {
      return { accountId, resources, status: null, alerts };
    }
    const waba = selectWaba(accountId, resources.wabas, org.wabaId);
    logScope(accountId, waba.wabaId);
    const scope = { accountId, wabaId: waba.wabaId, resources };
    return { accountId, resources, status: { scope, data: await this.statusOfWaba(this.stubFor(waba.wabaId), waba) }, alerts };
  }

  async getConfig(wabaId: string, accountId: string): Promise<Record<string, string>> {
    const { stub } = await this.scoped(wabaId, accountId);
    return publicConfig(await stub.getAllConfig());
  }

  async listInbound(opts: InboundListOpts, accountId: string): Promise<InboundRow[]> {
    const { stub } = await this.scoped(opts.wabaId, accountId);
    return stub.listInbound(opts);
  }

  async listOutbound(opts: OutboundListOpts, accountId: string): Promise<OutboundRow[]> {
    const { stub } = await this.scoped(opts.wabaId, accountId);
    return stub.listOutbound(opts);
  }

  // Conversation store (eccos-yqbz.2): the per-number read model over `messages`.
  async listConversations(opts: ConversationListOpts, accountId: string): Promise<CursorPage<ConversationSummary>> {
    const { stub } = await this.scoped(opts.wabaId, accountId);
    return stub.listConversations(opts);
  }

  async getConversation(opts: ConversationOpts, accountId: string): Promise<CursorPage<MessageRecord>> {
    const { stub } = await this.scoped(opts.wabaId, accountId);
    return stub.getConversation(opts);
  }

  async listDeliveries(opts: DeliveryListOpts, accountId: string): Promise<DeliveryRecord[]> {
    const { stub } = await this.scoped(opts.wabaId, accountId);
    return stub.listDeliveries(opts);
  }

  async getDelivery(id: number, wabaId: string, accountId: string): Promise<DeliveryRecord | null> {
    const { stub } = await this.scoped(wabaId, accountId);
    return stub.getDelivery(id);
  }

  /** Retry a failed delivery (or replay a delivered one) — re-enqueues + wakes the alarm. */
  async retryDelivery(id: number, wabaId: string, accountId: string): Promise<RetryDeliveryResult> {
    const { stub, storage } = await this.scoped(wabaId, accountId);
    return stub.retryDelivery(id, storage);
  }

  /** Bulk re-enqueue of failed deliveries inside an explicit window (eccos-r92o). */
  async retryFailedDeliveries(
    window: RetryFailedWindow,
    wabaId: string,
    accountId: string,
  ): Promise<RetryFailedResult> {
    const { stub, storage } = await this.scoped(wabaId, accountId);
    return stub.retryFailedDeliveries(window.from, window.to, storage);
  }

  async getHeldEvents(accountId: string): Promise<HeldEvents> {
    const { wabaIds } = await getControlPlaneStub(this.env).forwardingScope(requireAccountId(accountId, "accountId is required"));
    const counts = await Promise.all(wabaIds.map((wabaId) => this.stubFor(wabaId).heldEvents()));
    return counts.reduce((sum, c) => ({ events: sum.events + c.events, messages: sum.messages + c.messages }), { events: 0, messages: 0 });
  }

  async dismissProactiveAlert(accountId: string, alert: ProactiveAlertRef): Promise<boolean> {
    return getControlPlaneStub(this.env).dismissProactiveAlert(requireAccountId(accountId, "accountId is required"), alert);
  }

  async recordConnectFailure(accountId: string, code: string, sessionId: string | null): Promise<void> {
    await getControlPlaneStub(this.env).recordConnectFailure(requireAccountId(accountId, "accountId is required"), code, sessionId);
  }

  /** Refused while the account is still paused or suspended: the drain would only hold the backlog again. */
  async replayHeldEvents(accountId: string): Promise<ReplayHeldResult> {
    const { held, suspended, wabaIds, storage } = await getControlPlaneStub(this.env).forwardingScope(requireAccountId(accountId, "accountId is required"));
    if (held) return { ok: false, code: suspended ? ACCOUNT_SUSPENDED : SUBSCRIPTION_REQUIRED };
    let replayed = 0;
    for (const wabaId of wabaIds) replayed += await this.stubFor(wabaId).replayHeld(storage);
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "held_replayed", accountId, replayed }));
    return { ok: true, replayed };
  }

  /** WABA-level read: the Graph call needs only the WABA id and its token, so a
   * connected-but-unprovisioned WABA can list its templates. */
  async listTemplates(
    wabaId: string,
    limit: number | undefined,
    accountId: string,
    options: { after?: string; name?: string } = {},
  ): Promise<TemplatesResult> {
    const { config: cfg } = await this.scoped(wabaId, accountId, { anyStatus: true });
    const page = { ...(options.after ? { after: options.after } : {}), ...(options.name ? { name: options.name } : {}) };
    const result = await listTemplates(cfg, limit, { fields: TEMPLATE_LIST_FIELDS, ...page });
    // The review fields are extras: if Meta ever refuses one of them, the list
    // still loads with its default fields rather than not at all. With a cursor,
    // a 100 is more likely the cursor itself, which a retry would only repeat.
    if (!result.ok && !options.after && graphError(result.error).code === 100) return listTemplates(cfg, limit, page);
    return result;
  }

  /**
   * Create one message template on the WABA ("New template").
   *
   * WABA-level **write**, reachable on a WABA of any provisioning status — the
   * same asymmetry `setSubscriberConfig` documents: the Graph call needs only
   * the WABA id and its stored token, and preparing templates on an account
   * still waiting for its phone number is exactly the awaiting-a-phone use
   * case. Ownership is still enforced (`getWabaRecord` is account-scoped).
   *
   * Deliberately does NOT draw on `SEND_RATE_LIMITER`: that budget is the send
   * budget, shared with the API-key path, and burning it on authoring would let
   * template creation starve message delivery. Meta's own 80008 is the creation
   * limiter, and it maps to `rate_limited`.
   *
   * Nothing is sent, so there is no `logOutbound` row — and no line of this
   * method ever logs the body text or an example value.
   */
  async createTemplate(input: CreateTemplateInput, accountId: string): Promise<CreateTemplateResult> {
    const { config: cfg } = await this.scoped(input.wabaId, accountId, { anyStatus: true });

    // The gateway is where the template rules hold for every caller (console,
    // MCP server, anything on the binding), as throws. The console runs the
    // same core rules first, so its messages are unchanged. Only the
    // normalized values reach Meta.
    const draft = templateDraftRequest(input);
    const sample = await resolveHeader(cfg, () => this.metaAppId(), draft.header);
    if (!sample.ok) return sampleFailure(sample);

    const result = await createTemplate(cfg, {
      ...(sample.header ? { header: sample.header } : {}),
      name: draft.name,
      language: draft.language,
      category: draft.category,
      bodyText: draft.bodyText,
      ...(draft.bodyExamples ? { examples: draft.bodyExamples } : {}),
      ...(draft.footerText !== undefined ? { footerText: draft.footerText } : {}),
      ...(draft.buttons ? { buttons: draft.buttons } : {}),
    });
    if (!result.ok) {
      const { code, subcode, message } = graphError(result.error);
      const mapped = createTemplateFailure(code, subcode);
      return {
        ok: false,
        code: mapped,
        detail: mapped === "graph" ? (message ?? `HTTP ${result.status}`) : message,
      };
    }

    // Meta's answer, not the console's request: `category` here is the one it
    // ASSIGNED, which may differ from the one asked for, and the console says
    // so rather than pretending otherwise.
    const data = result.data as { id?: unknown; status?: unknown; category?: unknown } | null;
    return {
      ok: true,
      id: typeof data?.id === "string" ? data.id : "",
      status: typeof data?.status === "string" ? data.status : "PENDING",
      category: typeof data?.category === "string" ? data.category : draft.category,
    };
  }

  /** Upload a media header's sample. The handle it returns is what `createTemplate` and `editTemplate` take. */
  async uploadTemplateSample(input: UploadTemplateSampleInput, accountId: string): Promise<UploadTemplateSampleResult> {
    const { config: cfg } = await this.scoped(input.wabaId, accountId, { anyStatus: true });
    const result = await uploadTemplateSample(cfg, this.metaAppId(), headerFile(input));
    if (result.ok) return result;
    return { ok: false, detail: graphError(result.error).message ?? httpStatus(result.status) };
  }

  async uploadHeaderMedia(input: UploadHeaderMediaInput, accountId: string): Promise<UploadHeaderMediaResult> {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaForSend(account, input.wabaId);
    if (typeof waba === "string") return { ok: false, code: waba, detail: null };
    if (!waba) throw new Error(`WABA "${input.wabaId}" is not owned by account "${account}"`);
    if (!waba.phones.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
      throw new Error(`phone "${input.phoneNumberId}" is not registered on this WhatsApp Business account`);
    }
    const cfg = tenantConfig(getAppConfig(this.env), {
      wabaId: waba.wabaId,
      phoneNumberId: input.phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: this.watchedFetch(waba.wabaId),
    });
    const result = await uploadMessageMedia(cfg, input.phoneNumberId, headerFile(input));
    if (result.ok) return result;
    return { ok: false, detail: graphError(result.error).message ?? httpStatus(result.status) };
  }

  private metaAppId(): string {
    const appId = getAppConfig(this.env).META_APP_ID;
    if (!appId) throw new Error("META_APP_ID is not configured");
    return appId;
  }

  /**
   * Replace one translation's content ("Edit"). Same reachability, role and
   * limiter stance as {@link GatewayRPC.createTemplate}.
   *
   * Meta's edit is addressed to the template id alone, so the id is first
   * looked up among THIS WABA's templates of that name and language: a token
   * that can reach another WABA's template must still not edit it from here.
   */
  async editTemplate(input: EditTemplateInput, accountId: string): Promise<EditTemplateResult> {
    const { config: cfg, stub } = await this.scoped(input.wabaId, accountId, { anyStatus: true });
    const edit = templateEditRequest(input);

    const found = await findTemplate(cfg, edit.name, edit.language, ["id", "name", "language"]);
    if (!found.ok) {
      const { message } = graphError(found.error);
      return { ok: false, code: "graph", detail: message ?? `HTTP ${found.status}` };
    }
    if (found.template?.id !== edit.templateId) {
      return { ok: false, code: "not_found", detail: null };
    }

    const sample = await resolveHeader(cfg, () => this.metaAppId(), edit.header);
    if (!sample.ok) return sampleFailure(sample);

    const result = await editTemplate(cfg, edit.templateId, {
      ...(sample.header ? { header: sample.header } : {}),
      bodyText: edit.bodyText,
      ...(edit.bodyExamples ? { examples: edit.bodyExamples } : {}),
      ...(edit.footerText !== undefined ? { footerText: edit.footerText } : {}),
      ...(edit.buttons ? { buttons: edit.buttons } : {}),
      ...(edit.category ? { category: edit.category } : {}),
    });
    if (!result.ok) {
      const { code, message } = graphError(result.error);
      const mapped: EditTemplateFailureCode =
        code === 80008 ? "rate_limited" : code === 100 ? "invalid" : "graph";
      return { ok: false, code: mapped, detail: message ?? `HTTP ${result.status}` };
    }
    // Best effort: the change is made at Meta, and a missed drop only lasts the cache lifetime.
    await stub.forgetTemplate(edit.name).catch(() => {});
    return { ok: true };
  }

  /** Delete ONE translation of a template (by `hsm_id`). Same WABA-level
   * reachability and ownership rules as {@link GatewayRPC.createTemplate}.
   * `wabaId` is re-read from the scoped record so the Graph call can never be
   * addressed at a WABA the account does not own. */
  async deleteTemplate(input: DeleteTemplateInput, accountId: string): Promise<DeleteTemplateResult> {
    const { config: cfg, stub } = await this.scoped(input.wabaId, accountId, { anyStatus: true });
    // Enforced here for every caller on the binding, as throws.
    if (!TEMPLATE_NAME_PATTERN.test(input.name)) throw new Error("invalid template name");
    if (!TEMPLATE_ID_PATTERN.test(input.templateId)) throw new Error("invalid template id");

    const result = await deleteTemplate(cfg, { name: input.name, hsmId: input.templateId });
    if (!result.ok) {
      const { message } = graphError(result.error);
      return { ok: false, code: "graph", detail: message ?? `HTTP ${result.status}` };
    }
    // Best effort: the change is made at Meta, and a missed drop only lasts the cache lifetime.
    await stub.forgetTemplate(input.name).catch(() => {});
    return { ok: true };
  }

  /** Operator-visible forwarding target: the WABA's own, else the account's. Never returns the secret.
   * WABA-level: the forwarding target is what you set up BEFORE traffic exists.
   * Carries `lastForward` — the newest delivery row — so the console can answer
   * "is my receiver getting events?" without a second round-trip. */
  async getSubscriberConfig(wabaId: string, accountId: string): Promise<SubscriberConfig> {
    const { stub, caller } = await this.scoped(wabaId, accountId, { anyStatus: true });
    return effectiveSubscriberConfig(this.env, stub, caller);
  }

  /** Whether a forwarding target is set, without the URL: the view-level read.
   * Ownership is checked exactly as {@link getSubscriberConfig} checks it. */
  async hasSubscriber(wabaId: string, accountId: string): Promise<boolean> {
    return (await this.getSubscriberConfig(wabaId, accountId)).url !== null;
  }

  /** Write the forwarding target. Persists to DO config; see
   * {@link SetWabaSubscriberInput} for what each field means — a null `url`
   * removes the target and a null `secret` removes the secret, as separate
   * intentions. WABA-level, and safe in the awaiting-a-phone state: the
   * provisioning saga's own `saveConfig` writes only the META_ and CONNECTED_AT
   * keys, so a SUBSCRIBER_ value written here survives the WABA turning active. */
  async setSubscriberConfig(
    input: SetWabaSubscriberInput,
    wabaId: string,
    accountId: string,
  ): Promise<{ ok: true; savedAt: number }> {
    const { stub, caller } = await this.scoped(wabaId, accountId, { anyStatus: true });
    const account = await this.accountWebhook(caller.accountId);
    await stub.setSubscriberConfig(input, caller, account.url);
    const savedAt = Date.now();
    if (input.secret !== undefined) await getControlPlaneStub(this.env).cancelSubscriberSecretClaims(accountId, wabaId);
    return { ok: true, savedAt };
  }

  /** Right-to-erasure (GDPR Art. 17): delete/redact every stored trace of a customer,
   * named by phone number or by BSUID. Returns per-table counts as erasure evidence. */
  async eraseByPhone(phone: string, wabaId: string, accountId: string): Promise<EraseByPhoneResult> {
    const { stub, storage } = await this.ownedStub(wabaId, accountId);
    return stub.eraseByPhone(phone, storage);
  }

  async exportData(wabaId: string, accountId: string): Promise<GatewayExport> {
    return (await this.ownedStub(wabaId, accountId)).stub.exportData();
  }

  /** Ownership only, whatever the WABA's status: erasure and export must reach the content
   * held while it is not active (held-webhooks.ts). */
  private async ownedStub(wabaId: string, accountId: string) {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaById(wabaId);
    if (waba?.accountId !== account) throw new Error(`WABA "${wabaId}" is not owned by account "${account}"`);
    logScope(account, wabaId);
    return { stub: this.stubFor(wabaId), storage: waba.storage };
  }

  /** A stored WhatsApp media object, streamed from R2. Account-scoped like every data-plane
   * read: a WABA the account does not own fails closed before R2 is touched. Only a media id
   * whose state is `stored` is served; an erased one may still have its object until the purge. */
  async getMedia(input: MediaRequest, accountId: string): Promise<MediaObject | null> {
    const { stub, wabaId } = await this.scoped(input.wabaId, accountId);
    if (!(await stub.isMediaStored(input.mediaId))) return null;
    const stored = await getStoredMedia(this.env.MEDIA, wabaId, input.mediaId, input.range);
    if (!stored) return null;
    return {
      body: stored.body,
      contentType: stored.contentType ?? "application/octet-stream",
      size: stored.size,
      range: stored.range,
    };
  }

  /**
   * Re-subscribe this app to the WABA's webhooks on Meta through the control-plane
   * provisioning reconciler.
   */
  async resubscribe(wabaId: string, accountId: string): Promise<ResubscribeResult> {
    try {
      const account = requireAccountId(accountId, "accountId is required");
      const result = await resubscribeWaba(this.env, account, wabaId);
      return result.error ? { ok: false, error: result.error } : { ok: true };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  /**
   * Re-run provisioning for one WABA at the operator's request (eccos-lpk).
   *
   * Unlike every other method here this one does NOT go through `scoped()`: a
   * `pending` WABA has no active registration yet, and it is exactly the row an
   * operator needs to re-check. Ownership is still enforced — `reconcileWaba`
   * reads the row through the account-scoped registry and reports "not owned"
   * as a plain failure. The saga's lease and revision guards make it safe next
   * to the cron; a failure leaves the row pending for the cron to retry.
   */
  async reconcileWaba(wabaId: string, accountId: string): Promise<ReconcileWabaResult> {
    try {
      const account = requireAccountId(accountId, "accountId is required");
      const run = await reconcileWaba(this.env, account, wabaId);
      if (!run.waba) {
        return { ok: false, error: `WABA "${wabaId}" is not owned by account "${account}"` };
      }
      return {
        ok: true,
        status: run.waba.status,
        error: run.waba.provisioningError ?? run.error,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return isSubscriptionRequired(err) ? { ok: false, error, code: SUBSCRIPTION_REQUIRED } : { ok: false, error };
    }
  }

  /**
   * Operator-only: outside `GatewayApi`, so the console's types do not expose it,
   * but the dashboard binds this same entrypoint. See `docs/operations.md`, "Coexistence sync failures".
   */
  async resetUnconfirmedCoexistenceSync(
    wabaId: string,
    accountId: string,
    syncKind: CoexistenceSyncKind,
  ): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    try {
      const changed = await getControlPlaneStub(this.env).resetUnconfirmedCoexistenceSync(
        account,
        wabaId,
        syncKind,
      );
      logOperatorSyncAction("coexistence_sync_reset", account, wabaId, syncKind, changed);
      return changed;
    } catch (err) {
      logOperatorSyncAction("coexistence_sync_reset_refused", account, wabaId, syncKind, false);
      throw err;
    }
  }

  /** Operator-only and outside `GatewayApi`, like the reset above. */
  async settleCoexistenceSyncNotPermitted(
    wabaId: string,
    accountId: string,
    syncKind: CoexistenceSyncKind,
  ): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    const changed = await getControlPlaneStub(this.env).settleCoexistenceSyncNotPermitted(
      account,
      wabaId,
      syncKind,
    );
    logOperatorSyncAction("coexistence_sync_settled_not_permitted", account, wabaId, syncKind, changed);
    return changed;
  }

  /**
   * Operator-only and outside `GatewayApi`, like the reset above: removes a WABA and its
   * phones from the account's registry. See `docs/operations.md`, "Removing a WABA".
   */
  async removeWaba(
    wabaId: string,
    accountId: string,
    options: { confirmActiveWabaId?: string } = {},
  ): Promise<boolean> {
    const result = await this.removeFromRegistry(wabaId, accountId, "operator", options);
    if (!result.ok && result.code === "provisioning") {
      throw new Error(`WABA "${String(wabaId).trim()}" is being provisioned; retry once the attempt finishes (at most a minute)`);
    }
    return result.ok;
  }

  /**
   * Operator-only and outside `GatewayApi`: records that `accountId` removed the WABA at `removedAt`, for one
   * removed before removals were recorded, whose data nothing would ever delete. The cron purges it 30 days
   * after that date, or at once for a relay-only account, for good. Refuses a registered WABA. See
   * `docs/operations.md`, "Removing a WABA".
   */
  async recordWabaRemoval(wabaId: string, accountId: string, removedAt: number): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    const id = String(wabaId).trim();
    const changed = await getControlPlaneStub(this.env).recordPastRemoval(account, id, removedAt);
    console.log(JSON.stringify({ event: "waba_removal_recorded", accountId: account, wabaId: id, removedAt, changed }));
    return changed;
  }

  /** The console's removal: the confirmation is the console's own dialog, so an active WABA needs no repeat of its id. */
  async removeAccountWaba(wabaId: string, accountId: string): Promise<RemoveWabaResult> {
    const id = String(wabaId).trim();
    return this.removeFromRegistry(id, accountId, "console", { confirmActiveWabaId: id });
  }

  /**
   * Removes the WABA from the control plane, asks Meta to drop this app's webhook
   * subscription with the token it held, and stops its scheduled sends and broadcasts.
   * Both are best effort: Meta may already have removed the access, and the removal stands.
   * The data plane is kept for the grace period of `waba-removals.ts`, then purged; a relay-only
   * account's is purged here, and by the cron if that fails.
   */
  private async removeFromRegistry(
    wabaId: string,
    accountId: string,
    by: "operator" | "console",
    options: { confirmActiveWabaId?: string },
  ): Promise<RemoveWabaResult> {
    const account = requireAccountId(accountId, "accountId is required");
    const id = String(wabaId).trim();
    const controlPlane = getControlPlaneStub(this.env);
    const log = (event: string, fields: Record<string, unknown>) =>
      console.log(JSON.stringify({ event, accountId: account, wabaId: id, by, ...fields }));
    try {
      const token = await controlPlane
        .getWabaRecord(account, id)
        .then((waba) => waba?.metaAccessToken ?? null)
        .catch(() => null);
      const removed = await controlPlane.removeWaba(account, id, options);
      if (removed === "provisioning") {
        log("waba_remove_refused", { changed: false, error: "provisioning" });
        return { ok: false, code: "provisioning" };
      }
      if (removed === null) {
        log("waba_removed", { changed: false, phoneNumberIds: [] });
        return { ok: false, code: "not_found" };
      }
      const unsubscribed = token
        ? await Promise.resolve()
            .then(() => unsubscribeApp(getAppConfig(this.env), id, token))
            .then(
            () => true,
            () => false,
          )
        : false;
      // Without this they would wait for a token that never comes, and expire.
      const stopped = await this.stubFor(id)
        .stopOutbound()
        .catch(() => null);
      const phoneNumberIds = removed.map((phone) => phone.phoneNumberId);
      log("waba_removed", { changed: true, phoneNumberIds, unsubscribed, stopped });
      const purge = await controlPlane.wabaPurge(id).catch(() => null);
      if (purge) await purgeWaba(this.env, purge);
      return { ok: true, phoneNumberIds, unsubscribed };
    } catch (err) {
      log("waba_remove_refused", { changed: false, error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  }

  /** Operator-only and outside `GatewayApi`, like the reset above: read-only Graph view of a WABA. */
  async diagnoseWaba(wabaId: string, accountId: string) {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaRecord(account, wabaId);
    if (!waba) throw new Error(`WABA "${wabaId}" is not owned by account "${account}"`);
    return diagnoseWaba(
      getAppConfig(this.env),
      waba.wabaId,
      waba.phones[0]?.phoneNumberId ?? null,
      waba.metaAccessToken,
    );
  }

  /**
   * Operator-only and outside `GatewayApi`: DELETE then POST `subscribed_apps`. For a WABA whose
   * subscription Meta still lists but no longer delivers (health_status: "not subscribed to the
   * message webhook"), where the console's POST-only Re-subscribe changes nothing.
   */
  async resetWabaSubscription(wabaId: string, accountId: string) {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWaba(account, wabaId);
    if (!waba) throw new Error(`WABA "${wabaId}" is not owned by account "${account}" or not active`);
    await unsubscribeApp(getAppConfig(this.env), waba.wabaId, waba.metaAccessToken);
    const { attempted, error } = await resubscribeWaba(this.env, account, wabaId);
    console.log(JSON.stringify({ event: "waba_subscription_reset", accountId: account, wabaId, attempted, error }));
    return { attempted, error };
  }

  /**
   * Send one template message on the operator's behalf ("Send test").
   *
   * Deliberately does NOT go through `scoped()`: that helper configures for
   * `phones[0]`, and a test send names its own phone. The internals are mirrored
   * from the HTTP send path in `worker.ts` instead — same `getWaba` (not
   * `getWabaRecord`, so a non-active WABA fails closed exactly as
   * `POST /v1/wabas/:wabaId/messages` does), same rate-limiter key, same
   * outbound log row — so the console can never become a softer send surface
   * than the public API.
   */
  async sendTemplateTest(
    input: SendTemplateTestInput,
    accountId: string,
  ): Promise<SendTemplateTestResult> {
    const account = requireAccountId(accountId, "accountId is required");
    const source = declaredSource(input.source, "mcp") ?? "console_test";
    const waba = await getControlPlaneStub(this.env).getWabaForSend(account, input.wabaId);
    if (typeof waba === "string") return { ok: false, code: waba, detail: null };
    if (!waba) throw new Error(`WABA "${input.wabaId}" is not owned by account "${account}"`);

    // A result, not a throw: the account's phones genuinely change between the
    // page load that offered this phone and the click that used it.
    if (!waba.phones.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
      return {
        ok: false,
        code: "no_phone",
        detail: `phone "${input.phoneNumberId}" is not registered on this WhatsApp Business account`,
      };
    }

    // The gateway is where the template rules hold for every caller (console,
    // MCP server, anything on the binding), as throws. The console runs the
    // same core rules first, so its messages are unchanged. Only the
    // normalized values reach Meta.
    if (!TO_PATTERN.test(input.to) && !isBsuid(input.to)) throw new Error(TO_ERROR);
    const { templateName, languageCode, bodyParams, bodyValues, buttonParams, headerMedia } = templateSendRequest(input);

    if (!(await checkSendRate(this.env, account, waba.wabaId))) {
      return { ok: false, code: "rate_limited", detail: null };
    }

    // A wrong fill maps to parameter_mismatch via GRAPH_ERROR_CODES.
    const components = buildSendComponents({ body: bodyValues ?? bodyParams, buttons: buttonParams, headerMedia });

    const metaBody: Record<string, unknown> = {
      to: input.to,
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(components.length > 0 ? { components } : {}),
      },
    };

    const cfg = tenantConfig(getAppConfig(this.env), {
      wabaId: waba.wabaId,
      phoneNumberId: input.phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: this.watchedFetch(waba.wabaId),
    });
    const stub = this.stubFor(waba.wabaId);
    const keyed = { key: input.idempotencyKey, bodyHash: await sendBodyHash(input.phoneNumberId, metaBody) };
    return this.sendOnce(stub, account, waba, keyed, async (): Promise<SendTemplateTestResult> => {
      const result = await sendMessage(cfg, metaBody);
      logSend("send_test", waba.wabaId, input.phoneNumberId, "template", result);

      if (!result.ok) {
        // The data-plane log carries the full body, parameters included — it is
        // retention- and erasure-governed exactly like an API send. The AUDIT log
        // is the one that must stay content-free.
        await stub.logOutbound(
          null,
          input.to,
          JSON.stringify(metaBody),
          "failed",
          JSON.stringify(result.error),
          source,
          input.phoneNumberId,
          null,
          undefined,
          waba.storage,
        );
        if (sendOutcomeUnknown(result)) return { ok: false, code: "unknown", detail: null };
        const { code, message } = graphError(result.error);
        const mapped = code === null ? undefined : GRAPH_ERROR_CODES[code];
        return {
          ok: false,
          code: mapped ?? "graph",
          detail: mapped ? message : (message ?? `HTTP ${result.status}`),
        };
      }

      await stub.logOutbound(
        result.id,
        input.to,
        JSON.stringify(metaBody),
        "sent",
        null,
        source,
        input.phoneNumberId,
        result.waId,
        undefined,
        waba.storage,
      );
      return { ok: true, messageId: result.id, sendState: waba.sendState };
    });
  }

  /**
   * Send one free-text message from the conversation composer.
   *
   * Mirrors `sendTemplateTest` on every rule that matters (see
   * {@link sendConsoleMessage}). Free-form bodies are only deliverable inside
   * Meta's 24-hour customer service window, so 131047 is an expected answer the
   * console turns into "send a template", not a fault to chase.
   */
  async sendText(input: SendTextInput, accountId: string): Promise<SendTextResult> {
    if (typeof input.text !== "string" || input.text.length === 0 || input.text.length > MAX_TEXT_LENGTH) {
      throw new Error("text must be 1-4096 characters");
    }
    return this.sendConsoleMessage(
      accountId,
      input,
      "send_text",
      {
        to: input.to,
        type: "text",
        text: { body: input.text, preview_url: false },
        ...(input.replyToMessageId ? { context: { message_id: input.replyToMessageId } } : {}),
      },
      declaredSource(input.source, "console_test") ?? "console_reply",
    );
  }

  /** React to one message from the conversation: `emoji` "" removes the reaction. */
  async sendReaction(input: SendReactionInput, accountId: string): Promise<SendTextResult> {
    if (typeof input.messageId !== "string" || input.messageId === "") throw new Error("messageId is required");
    if (typeof input.emoji !== "string" || input.emoji.length > MAX_EMOJI_LENGTH) {
      throw new Error("emoji must be one emoji, or empty");
    }
    return this.sendConsoleMessage(accountId, input, "send_reaction", {
      to: input.to,
      type: "reaction",
      reaction: { message_id: input.messageId, emoji: input.emoji },
    });
  }

  /**
   * The send both console messages share: the same `getWaba` ownership read (a
   * non-active WABA fails closed), the same `accountId:wabaId` limiter key, the
   * same idempotent claim and the same outbound row. `metaBody` is the Graph
   * message object, built by the caller from the validated input.
   */
  private async sendConsoleMessage(
    accountId: string,
    input: { wabaId: string; phoneNumberId: string; to: string; idempotencyKey?: string },
    source: "send_text" | "send_reaction",
    metaBody: Record<string, unknown>,
    outboundSource: OutboundSource = "console_reply",
  ): Promise<SendTextResult> {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaForSend(account, input.wabaId);
    if (typeof waba === "string") return { ok: false, code: waba, detail: null };
    if (!waba) throw new Error(`WABA "${input.wabaId}" is not owned by account "${account}"`);

    if (!waba.phones.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
      return {
        ok: false,
        code: "no_phone",
        detail: `phone "${input.phoneNumberId}" is not registered on this WhatsApp Business account`,
      };
    }

    // Defense in depth: the dashboard validator is the strict one, so a failure here
    // is a regressed caller, not a UI state.
    if (!TO_PATTERN.test(input.to) && !isBsuid(input.to)) throw new Error(TO_ERROR);

    if (!(await checkSendRate(this.env, account, waba.wabaId))) {
      return { ok: false, code: "rate_limited", detail: null };
    }

    const cfg = tenantConfig(getAppConfig(this.env), {
      wabaId: waba.wabaId,
      phoneNumberId: input.phoneNumberId,
      metaAccessToken: waba.metaAccessToken,
      fetch: this.watchedFetch(waba.wabaId),
    });
    const stub = this.stubFor(waba.wabaId);
    const keyed = { key: input.idempotencyKey, bodyHash: await sendBodyHash(input.phoneNumberId, metaBody) };
    return this.sendOnce(stub, account, waba, keyed, async (): Promise<SendTextResult> => {
      const result = await sendMessage(cfg, metaBody);
      logSend(source, waba.wabaId, input.phoneNumberId, String(metaBody.type), result);

      if (!result.ok) {
        await stub.logOutbound(
          null,
          input.to,
          JSON.stringify(metaBody),
          "failed",
          JSON.stringify(result.error),
          outboundSource,
          input.phoneNumberId,
          null,
          undefined,
          waba.storage,
        );
        if (sendOutcomeUnknown(result)) return { ok: false, code: "unknown", detail: null };
        const { code, message } = graphError(result.error);
        const mapped = code === null ? undefined : TEXT_GRAPH_ERROR_CODES[code];
        return { ok: false, code: mapped ?? "graph", detail: message ?? `HTTP ${result.status}` };
      }

      await stub.logOutbound(
        result.id,
        input.to,
        JSON.stringify(metaBody),
        "sent",
        null,
        outboundSource,
        input.phoneNumberId,
        result.waId,
        undefined,
        waba.storage,
      );
      // Sent from the open thread, so its operator has read it, whatever the list showed.
      // Best effort: the message is out, and a failed mark must not read as a failed send.
      await stub.markConversation({ waId: result.waId ?? input.to, read: true }).catch(() => {});
      return { ok: true, messageId: result.id, sendState: waba.sendState };
    });
  }

  /**
   * Runs `send` at most once per (account, key) on the WABA's Durable Object.
   * The claim is stored before `send` runs, so a concurrent duplicate gets
   * `in_progress` and sends nothing; a later one gets the stored result back.
   * Every answer is stored, a Meta refusal included: a retry with the same key
   * never resends, and sending again is a new key. An `unknown` outcome is not
   * stored, so the key stays pending and a retry gets `in_progress`. A key reused
   * for another body gets `key_reused`. No key: `send` just runs.
   */
  private async sendOnce<T extends SendTemplateTestResult | SendTextResult>(
    stub: ReturnType<GatewayRPC["stubFor"]>,
    accountId: string,
    { wabaId, storage }: { wabaId: string; storage: StorageStamp },
    { key, bodyHash }: { key: string | undefined; bodyHash: string },
    send: () => Promise<T>,
  ): Promise<T | { ok: false; code: "in_progress" | "key_reused"; detail: null }> {
    if (key === undefined) return send();
    if (!isIdempotencyKey(key)) throw new Error("invalid idempotencyKey");
    const claim = await stub.claimSendKey(accountId, key, bodyHash, undefined, storage);
    if (claim.state === "pending") return { ok: false, code: "in_progress", detail: null };
    if (claim.state === "reused") return { ok: false, code: "key_reused", detail: null };
    if (claim.state === "done") {
      console.log(JSON.stringify({ level: "info", area: "rpc", event: "outbound_send", wabaId, deduped: true }));
      return JSON.parse(claim.result) as T;
    }
    const result = await send();
    if (result.ok || result.code !== "unknown") await stub.settleSendKey(accountId, key, JSON.stringify(result), storage);
    return result;
  }

  /** One control-plane hop from organization to account + resources (see
   * {@link GatewayApi.resolveOrganizationScope}). */
  async resolveOrganizationScope(organizationId: string): Promise<OrganizationAccountContext> {
    return getControlPlaneStub(this.env).resolveOrganizationContext(organizationId);
  }

  /** Enumerate the durable resources owned by one account (registry). */
  async listAccountResources(accountId: string): Promise<AccountResources> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).listAccountResources(account);
  }

  async listWabas(accountId: string): Promise<PlatformWaba[]> {
    const account = requireAccountId(accountId, "accountId is required");
    return (await getControlPlaneStub(this.env).listWabas(account)).map(platformWaba);
  }

  async setWabaReference(wabaId: string, reference: string, accountId: string): Promise<SetWabaReferenceResult> {
    return setReference(this.env, requireAccountId(accountId, "accountId is required"), wabaId, reference);
  }

  async getWabaHealth(wabaId: string, accountId: string): Promise<WabaHealthReport | null> {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaById(wabaId);
    return waba?.accountId === account ? readWabaHealth(this.env, waba) : null;
  }

  /** Any provisioning status, like `diagnoseWaba`: a pending WABA is the one worth diagnosing. */
  async getCopilotDiagnosis(wabaId: string, accountId: string): Promise<CopilotDiagnosis> {
    const account = requireAccountId(accountId, "accountId is required");
    const waba = await getControlPlaneStub(this.env).getWabaRecord(account, wabaId);
    if (!waba) throw new Error(`WABA "${wabaId}" is not owned by account "${account}"`);
    logScope(account, waba.wabaId);
    return copilotDiagnosis(
      { ...getAppConfig(this.env), fetch: this.watchedFetch(waba.wabaId) },
      {
        wabaId: waba.wabaId,
        phoneNumberId: waba.phones[0]?.phoneNumberId ?? null,
        token: waba.metaAccessToken,
        sendState: waba.sendState,
        sendBlockCode: waba.sendBlockCode,
        coexistence: waba.coexistence,
        recentErrors: this.stubFor(waba.wabaId).recentSendErrors(),
        lastDeliveredAt: this.stubFor(waba.wabaId).lastDeliveredSendAt(),
      },
    );
  }

  async startConnectSession(accountId: string, input: { reference: string; returnUrl: string }): Promise<ConnectSessionResult> {
    const account = requireAccountId(accountId, "accountId is required");
    const publicOrigin = this.env.GATEWAY_PUBLIC_URL?.trim();
    if (!publicOrigin) return { ok: false, code: "connect_unconfigured", detail: "GATEWAY_PUBLIC_URL is required for connect sessions" };
    return openConnectSession(this.env, account, publicOrigin, input);
  }

  async getPublicOrigin(): Promise<string | null> {
    return this.env.GATEWAY_PUBLIC_URL?.trim() || null;
  }

  async getContentRetentionDays(): Promise<number> {
    return resolveRetentionDays(this.env).contentDays;
  }

  /** Account-key management for the console (eccos-bm92): the same control-plane
   * methods the admin HTTP routes use, scoped to the dashboard-resolved account. */
  async listApiKeys(accountId: string): Promise<AccountKeyResource[]> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).listApiKeys(account);
  }

  async issueApiKey(accountId: string, label?: string): Promise<IssuedApiKey> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).issueApiKey(account, label);
  }

  async revokeApiKey(accountId: string, keyId: string): Promise<boolean> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).revokeApiKey(account, keyId);
  }

  async createSecretClaim(
    accountId: string,
    request: SecretClaimRequest,
    creator: SecretClaimCreator,
  ): Promise<IssuedSecretClaim | "too_many_pending"> {
    const account = requireAccountId(accountId, "accountId is required");
    const wabaId = request?.kind === "subscriber_secret" ? request.wabaId : undefined;
    const revision =
      wabaId === undefined
        ? undefined
        : await (await this.scoped(wabaId, account, { anyStatus: true })).stub.subscriberSecretRevision();
    const issued = await getControlPlaneStub(this.env).createSecretClaim(account, request, creator, revision);
    if (issued === "too_many_pending") return issued;
    console.log(
      JSON.stringify({ level: "info", area: "rpc", event: "secret_claim_created", accountId: account, claimId: issued.claimId, kind: request.kind, wabaId }),
    );
    return issued;
  }

  async resolveSecretClaim(token: string): Promise<SecretClaim | SecretClaimRefusal | null> {
    return getControlPlaneStub(this.env).resolveSecretClaim(token);
  }

  /** The control plane spends the claim (and issues an API key in that same call); a
   * subscriber secret is generated after the claim is spent and stored only if the WABA's
   * secret revision is still the claim's, so a secret written since cancels the claim and a
   * failed write leaves the previous secret in force. The target URL is not touched. */
  async redeemSecretClaim(token: string): Promise<RedeemedSecretClaim | SecretClaimRefusal | null> {
    const controlPlane = getControlPlaneStub(this.env);
    const spent = await controlPlane.redeemSecretClaim(token);
    if (spent === null || typeof spent === "string") return spent;
    const { claim } = spent;
    if ("keyId" in spent) {
      console.log(
        JSON.stringify({ level: "info", area: "rpc", event: "secret_claim_redeemed", accountId: claim.accountId, claimId: claim.claimId, kind: claim.kind, keyId: spent.keyId }),
      );
      return spent;
    }
    if (claim.kind !== "subscriber_secret") throw new Error("secret claim spent without a key");
    const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const ids = { accountId: claim.accountId, claimId: claim.claimId, kind: claim.kind, wabaId: claim.wabaId };
    let written: boolean;
    try {
      const waba = await controlPlane.getWabaRecord(claim.accountId, claim.wabaId);
      if (!waba) throw new Error("the WABA left the account");
      const operational = waba.status === "active" || waba.status === "disconnected";
      written = await this.stubFor(claim.wabaId).setSubscriberSecret(secret, spent.secretRevision, { accountId: claim.accountId, operational });
    } catch (error) {
      await controlPlane.markSecretClaimFailed(claim.claimId).catch(() => {});
      console.log(
        JSON.stringify({ level: "error", area: "rpc", event: "secret_claim_write_failed", ...ids, error: error instanceof Error ? error.message : String(error) }),
      );
      return "write_failed";
    }
    if (!written) {
      await controlPlane.cancelSecretClaim(claim.claimId).catch(() => {});
      return "cancelled";
    }
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "secret_claim_redeemed", ...ids }));
    return { claim, secret };
  }

  async listSecretClaims(accountId: string): Promise<SecretClaim[]> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).listSecretClaims(account);
  }

  /** Conversation retention for the account: null keeps conversations forever. */
  async getConversationRetention(accountId: string): Promise<number | null> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).getConversationRetentionDays(account);
  }

  /** Stores the account's conversation retention. The control plane is the only copy. */
  async setConversationRetention(accountId: string, days: number | null): Promise<number | null> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).setConversationRetentionDays(account, days);
  }

  async getStorageMode(accountId: string): Promise<StorageModeState> {
    return getControlPlaneStub(this.env).storageMode(requireAccountId(accountId, "accountId is required"));
  }

  async previewStorageMode(accountId: string): Promise<StorageModePreview> {
    const account = requireAccountId(accountId, "accountId is required");
    const { wabaIds } = await getControlPlaneStub(this.env).forwardingScope(account);
    const open = await Promise.all(wabaIds.map((wabaId) => this.stubFor(wabaId).openOutbound(account)));
    return {
      scheduledSends: open.reduce((sum, waba) => sum + waba.scheduled, 0),
      runningBroadcasts: open.reduce((sum, waba) => sum + waba.broadcasts, 0),
    };
  }

  /** No billing check: what an account keeps is its own choice, paused or not. */
  async setStorageMode(accountId: string, mode: StorageMode): Promise<StorageModeState> {
    return setStorageMode(this.env, requireAccountId(accountId, "accountId is required"), mode);
  }

  async getHealthData(accountId: string): Promise<HealthDataState> {
    return getControlPlaneStub(this.env).healthData(requireAccountId(accountId, "accountId is required"));
  }

  async setHealthData(accountId: string, answer: HealthDataAnswer): Promise<{ retentionDays: number | null }> {
    const account = requireAccountId(accountId, "accountId is required");
    return { retentionDays: await getControlPlaneStub(this.env).setHealthData(account, answer) };
  }

  async getAccountBilling(accountId: string): Promise<AccountBilling | null> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).getAccountBilling(account);
  }

  async setAccountBilling(accountId: string, billing: AccountBillingInput): Promise<AccountBilling> {
    const account = requireAccountId(accountId, "accountId is required");
    return this.resuming(
      account,
      () => getControlPlaneStub(this.env).setAccountBilling(account, billing),
      ({ billingStatus }) => !blocksSends(billingStatus),
    );
  }

  /**
   * Operator-only and outside `GatewayApi`: pauses the account at `endsAt` (Unix ms) unless it
   * has subscribed by then; null clears it. See `docs/operations.md`, "Ending early access".
   */
  async setEarlyAccessEnd(accountId: string, endsAt: number | null): Promise<number | null> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).setEarlyAccessEnd(account, endsAt);
  }

  /**
   * Operator-only and outside `GatewayApi`: the platform permission (connect sessions and
   * notices). Returns when it was first enabled, null once disabled. See `docs/operations.md`,
   * "Platform permission".
   */
  async setPlatformEnabled(accountId: string, enabled: boolean): Promise<number | null> {
    const account = requireAccountId(accountId, "accountId is required");
    if (typeof enabled !== "boolean") throw new Error("enabled must be a boolean");
    return getControlPlaneStub(this.env).setPlatformEnabled(account, enabled);
  }

  /**
   * Operator-only and outside `GatewayApi`: suspends the account under a snake_case reason code,
   * or lifts the suspension with null. Billing never touches it. See `docs/operations.md`,
   * "Suspending an account".
   */
  async setAccountSuspension(accountId: string, reason: string | null): Promise<{ reason: string; at: number } | null> {
    const account = requireAccountId(accountId, "accountId is required");
    return this.resuming(
      account,
      () => getControlPlaneStub(this.env).setAccountSuspension(account, reason),
      (suspension) => suspension === null,
    );
  }

  /**
   * Operator-only and outside `GatewayApi`: suspends one WABA, connected or not, under a snake_case
   * reason code, or lifts the suspension with null. See `docs/operations.md`, "Suspending one WABA".
   */
  async setWabaSuspension(wabaId: string, reason: string | null): Promise<{ reason: string; at: number } | null> {
    return getControlPlaneStub(this.env).setWabaSuspension(wabaId, reason);
  }

  /** Operator-only and outside `GatewayApi`: the bookmarks {@link restoreWaba} takes, and the restore under way if one was cut short. */
  async getRestorePoint(
    wabaId: string,
    accountId: string,
    at?: number,
  ): Promise<{ now: string; at: string | null; underWay: { undo: string | null; startedAt: number } | null }> {
    const account = requireAccountId(accountId, "accountId is required");
    const underWay = await getControlPlaneStub(this.env).restoreUnderWay(account, wabaId);
    if (!underWay) await this.ownedStub(wabaId, account);
    return { ...(await this.stubFor(wabaId).restorePoint(at)), underWay };
  }

  /**
   * Operator-only and outside `GatewayApi`: puts a WABA's data back to a bookmark of the last 30 days,
   * losing what arrived since. The WABA is closed meanwhile (`waba-restore.ts`). `undo` is the bookmark
   * that takes it back. See `docs/operations.md`, "Restoring a WABA's data".
   */
  async restoreWaba(
    wabaId: string,
    accountId: string,
    bookmark: string,
  ): Promise<{ undo: string; erased: number; scheduled: number; broadcasts: number }> {
    const account = requireAccountId(accountId, "accountId is required");
    const controlPlane = getControlPlaneStub(this.env);
    await controlPlane.closeWabaForRestore(account, wabaId);
    // The calls that looked the WABA up before it closed end first.
    await scheduler.wait(RESTORE_DRAIN_MS);
    const undo = (await this.stubFor(wabaId).restorePoint()).now;
    await controlPlane.setRestoreUndo(wabaId, undo);
    logRestore("waba_restore_started", account, wabaId, { bookmark, undo });
    let failure: string;
    try {
      const kept = await this.stubFor(wabaId).armRestore(bookmark);
      await this.restartObject(wabaId);
      const settled = await this.stubFor(wabaId).settleRestore(kept, account);
      if (settled.ok) {
        const { ok: _, ...counts } = settled;
        await this.reopen(wabaId);
        logRestore("waba_restored", account, wabaId, counts);
        return { undo, ...counts };
      }
      failure = settled.reason;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    await this.undoWabaRestore(wabaId, account);
    throw new Error(`restore undone: ${failure}`);
  }

  /**
   * Operator-only and outside `GatewayApi`: takes back a restore cut short and opens the WABA again. Nobody
   * reached the data meanwhile, so it is exactly as before. Safe to repeat until it answers.
   */
  async undoWabaRestore(wabaId: string, accountId: string): Promise<void> {
    const account = requireAccountId(accountId, "accountId is required");
    const underWay = await getControlPlaneStub(this.env).restoreUnderWay(account, wabaId);
    if (!underWay) throw new Error("no restore is under way for this WABA");
    if (underWay.undo) {
      // One still armed applies now, as only then can another be armed.
      await this.restartObject(wabaId);
      await this.stubFor(wabaId).armRestore(underWay.undo);
      await this.restartObject(wabaId);
      await this.stubFor(wabaId).assertRestored();
    }
    await this.reopen(wabaId);
    logRestore("waba_restore_undone", account, wabaId, { undo: underWay.undo });
  }

  private async reopen(wabaId: string): Promise<void> {
    await getControlPlaneStub(this.env).reopenWaba(wabaId);
    // What was due before the restore has no alarm of its own any more.
    await this.stubFor(wabaId).wakeForwarding();
  }

  /** The restart breaks the call that asks for it, so its failure is the expected end. */
  private async restartObject(wabaId: string): Promise<void> {
    await this.stubFor(wabaId)
      .restart()
      .catch(() => undefined);
  }

  /**
   * Operator-only and outside `GatewayApi`: lifts the WABA's bulk pause, whatever its reason.
   * Returns the reason lifted and the number's `sendState`, null when no WABA has the id.
   * See `docs/operations.md`, "Bulk pause".
   */
  async liftBulkPause(wabaId: string): Promise<BulkPauseLift | null> {
    return getControlPlaneStub(this.env).liftBulkPause(wabaId);
  }

  async setAccountName(accountId: string, name: string): Promise<void> {
    const account = requireAccountId(accountId, "accountId is required");
    return getControlPlaneStub(this.env).setAccountName(account, name);
  }

  async listBilledAccounts(): Promise<BilledAccount[]> {
    return getControlPlaneStub(this.env).listBilledAccounts();
  }

  /**
   * Operator-only and outside `GatewayApi`: every WABA's stored capabilities with the evidence
   * its history holds, for the backfill (`docs/operations.md`, "Number capabilities").
   */
  async reviewWabaCapabilities(): Promise<CapabilityReview[]> {
    const rows = await getControlPlaneStub(this.env).listWabaCapabilities();
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        // Only an active WABA takes evidence; reading another would create its object for nothing.
        facts:
          row.status === "active"
            ? await getGatewayStubForWaba(this.env, row.wabaId)
                .capabilityFacts()
                .catch(() => null)
            : null,
      })),
    );
  }

  /** Operator-only and outside `GatewayApi`: every active WABA's last four weeks, for `bun run ops:usage`. */
  async reviewUsage(): Promise<UsageReview[]> {
    const owners = await getControlPlaneStub(this.env).listActiveWabaOwners();
    return Promise.all(
      owners.map(async (owner) => ({
        ...owner,
        facts: await getGatewayStubForWaba(this.env, owner.wabaId)
          .usageFacts(owner.accountWebhook)
          .catch(() => null),
      })),
    );
  }

  /** Operator-only: writes the backfill's evidence for one WABA through the data plane's own path. */
  async applyWabaCapabilities(wabaId: string, evidence: CapabilityEvidence, suspect: boolean): Promise<KnownCapabilities | null> {
    const known = await getControlPlaneStub(this.env).applyWabaCapabilities(wabaId, evidence, suspect);
    console.log(JSON.stringify({ level: "info", area: "rpc", event: "capabilities_applied", wabaId, known }));
    return known;
  }

  /** Idempotent organization→account provisioning (contract §2). Creates no API
   * key; concurrent/retried calls converge to one account and one link. */
  async ensureOrganizationAccount(
    organizationId: string,
    name?: string,
  ): Promise<EnsuredOrganizationAccount> {
    return getControlPlaneStub(this.env).ensureOrganizationAccount(organizationId, name);
  }

  /** Read the organization→account link. Unknown org → null; pending/disabled
   * links are returned so callers fail closed (contract §10). */
  async getOrganizationAccountLink(organizationId: string): Promise<OrganizationAccountLink | null> {
    return getControlPlaneStub(this.env).getOrganizationAccountLink(organizationId);
  }

  /** Start Embedded Signup for a resolved account (contract §Reconciliation):
   * the installation key is replaced by the server-resolved account id.
   * `returnTo` is where Meta's callback hands the operator back (eccos-5z9);
   * the control plane re-validates it before storing. */
  async startConnectForAccountId(accountId: string, returnTo?: string): Promise<ConnectStartResult> {
    const id = requireAccountId(accountId, "accountId is required");
    const resources = await getControlPlaneStub(this.env).listAccountResources(id);
    if (!resources.account) throw new Error(`Account "${id}" is not configured`);
    const publicOrigin = this.env.GATEWAY_PUBLIC_URL?.trim();
    if (!publicOrigin) throw new Error("GATEWAY_PUBLIC_URL is required for dashboard Embedded Signup");
    return startConnectForAccount(this.env, id, publicOrigin, returnTo);
  }

  /**
   * Finish Embedded Signup for a code that came from the JavaScript SDK.
   *
   * The dashboard's SDK page gets the code from `FB.login()` and posts it to a
   * server function, which calls this. That indirection is the point: the code
   * has to be exchanged with the app secret, and the browser must never hold an
   * account API key, so the only public surface is a session-authenticated
   * dashboard route and the exchange itself never leaves the private binding.
   *
   * `state` is consumed here — single-use, account-bound, and re-checked
   * against the caller's account, so a code minted for one tenant cannot be
   * redeemed by another. No `redirect_uri` is sent: the SDK flow never had one.
   */
  async exchangeConnectCodeForAccountId(
    accountId: string,
    code: string,
    state: string,
    wabaId?: string,
  ): Promise<ConnectExchangeResult> {
    const id = requireAccountId(accountId, "accountId is required");
    const authorizationCode = code?.trim();
    if (!authorizationCode) throw new Error("code is required");
    const oauthState = state?.trim();
    if (!oauthState) throw new Error("state is required");
    const publicOrigin = this.env.GATEWAY_PUBLIC_URL?.trim();
    if (!publicOrigin) throw new Error("GATEWAY_PUBLIC_URL is required for dashboard Embedded Signup");

    const controlPlane = getControlPlaneStub(this.env);
    if (await controlPlane.accountSuspension(id)) return { ok: false, error: ACCOUNT_SUSPENDED_ERROR, code: "failed" };
    // Single-use and account-bound. Consuming before the exchange means a
    // replayed post cannot start a second registration even if the first is
    // still in flight.
    const consumed = await controlPlane.consumeConnectStateForAccount(oauthState, id);
    if (!consumed) {
      return { ok: false, error: "invalid or expired OAuth state", code: "state" };
    }
    const result = await exchangeAndRegisterAll(
      this.env,
      (work) => this.ctx.waitUntil(work),
      authorizationCode,
      id,
      // No redirect_uri: an `FB.login()` code was never bound to one, and Meta
      // rejects the exchange if one is sent.
      undefined,
      publicOrigin,
      wabaId?.trim() || undefined,
    );
    if (result.ok || !result.ownedWabaIds) return result;
    const { ownedWabaIds, ...failure } = result;
    return { ...failure, ownerOrganizationIds: await controlPlane.organizationsHoldingWabas(ownedWabaIds) };
  }

  async getConnectLink(accountId: string): Promise<ConnectLinkSummary | null> {
    return getControlPlaneStub(this.env).getConnectLink(requireAccountId(accountId, "accountId is required"));
  }

  async issueConnectLink(accountId: string, creatorUserId: string, replace?: boolean): Promise<IssuedConnectLink | "exists"> {
    return getControlPlaneStub(this.env).issueConnectLink(
      requireAccountId(accountId, "accountId is required"),
      creatorUserId,
      replace,
    );
  }

  async resolveConnectLink(token: string): Promise<ConnectLinkGrant | null> {
    return getControlPlaneStub(this.env).resolveConnectLink(token);
  }

  async markConnectLinkOpened(linkId: string): Promise<void> {
    await getControlPlaneStub(this.env).markConnectLinkOpened(linkId);
  }

  async claimConnectLink(token: string): Promise<ConnectLinkClaim | "busy" | null> {
    return getControlPlaneStub(this.env).claimConnectLink(token);
  }

  async settleConnectLink(claimId: string, outcome: ConnectLinkSettlement): Promise<ConnectLinkSettled | null> {
    return getControlPlaneStub(this.env).settleConnectLink(claimId, outcome);
  }

  /**
   * A throw from the exchange comes from before Meta is called (configuration,
   * the state lookup), so it is an ordinary failure and the link stays usable.
   * Only a failure once the registration write has started (`partial`) spends
   * the link without a clean result.
   */
  async exchangeConnectCodeForClaim(
    claimId: string,
    code: string,
    state: string,
  ): Promise<(ConnectLinkSettled & { result: ConnectExchangeResult | null }) | null> {
    const controlPlane = getControlPlaneStub(this.env);
    const accountId = await controlPlane.connectLinkAccount(claimId);
    if (!accountId) return null;
    let result: ConnectExchangeResult;
    try {
      result = await this.exchangeConnectCodeForAccountId(accountId, code, state);
    } catch (err) {
      result = { ok: false, error: errorDetail(err), code: "failed" };
    }
    const unknown = !result.ok && result.partial === true;
    const settled = await controlPlane.settleConnectLink(
      claimId,
      unknown
        ? { kind: "unknown" }
        : result.ok
          ? { kind: "connected", phone: result.display_phone_number || null }
          : { kind: "failed", code: result.code },
    );
    return settled && { ...settled, result: unknown ? null : result };
  }

  async resolveConnectSession(state: string): Promise<ConnectSessionGrant | null> {
    const controlPlane = getControlPlaneStub(this.env);
    const grant = await controlPlane.connectSessionGrant(state);
    return grant && { ...grant, back: await this.sessionReturn(state, { connectError: "denied" }) };
  }

  /**
   * The console's connect page runs the session's Embedded Signup through the SDK, so the code
   * is exchanged with no `redirect_uri`, as `exchangeConnectCodeForAccountId` does. A session
   * state spent or expired since its page opened still finds the platform's way back.
   */
  async exchangeConnectSessionCode(state: string, code: string): Promise<ConnectSessionExchange | null> {
    const authorizationCode = code?.trim();
    if (!authorizationCode) throw new Error("code is required");
    const publicOrigin = this.env.GATEWAY_PUBLIC_URL?.trim();
    if (!publicOrigin) throw new Error("GATEWAY_PUBLIC_URL is required for connect sessions");
    const controlPlane = getControlPlaneStub(this.env);
    const live = await controlPlane.getConnectState(state);
    if (live && !live.session) return null;
    const answer = async (result: ConnectExchangeResult): Promise<ConnectSessionExchange> => ({
      result,
      back: await this.sessionReturn(state, connectReturnParams(result)),
    });
    const stale: ConnectExchangeResult = { ok: false, error: "invalid or expired OAuth state", code: "state" };
    if (!live) {
      const back = await this.sessionReturn(state, connectReturnParams(stale));
      return back ? { result: stale, back } : null;
    }
    if (await controlPlane.accountSuspension(live.accountId)) return answer({ ok: false, error: ACCOUNT_SUSPENDED_ERROR, code: "failed" });
    const consumed = await controlPlane.consumeConnectStateRecord(state);
    if (!consumed?.session) return answer(stale);
    const result = await exchangeAndRegisterAll(
      this.env,
      (work) => this.ctx.waitUntil(work),
      authorizationCode,
      consumed.accountId,
      undefined,
      publicOrigin,
      undefined,
      consumed.session,
    );
    if (result.ok) return answer(result);
    const { ownedWabaIds: _owned, ...failure } = result;
    return answer(failure);
  }

  /** A session's return URL with the session id and `params`; null for any other state. */
  private async sessionReturn(state: string, params: Record<string, string>): Promise<string | null> {
    const back = await getControlPlaneStub(this.env).connectReturn(state);
    return back?.sessionId ? connectReturnUrl(back.returnTo, { session: back.sessionId, ...params }) : null;
  }

  /**
   * Connect a WABA from a token the operator pasted into the console
   * (eccos-up9).
   *
   * WHY THIS EXISTS. Embedded Signup onboards *businesses*, so it never
   * surfaces Meta's own Cloud API test WABA — and that test number is what App
   * Review screencasts are filmed on. Pasting its token is the only way to
   * attach it. The alternative was an admin API key plus a curl; removing the
   * need for that shortcut is the point of this method.
   *
   * WHY IT CANNOT BE A GENERAL "ATTACH ANY TOKEN" DOOR. `debug_token` only
   * introspects tokens issued by the app doing the asking, so this deployment
   * can classify its OWN app's tokens and nothing else. That limitation is the
   * gate: a managed customer's own-app token comes back `foreign_app` and is
   * sent to Embedded Signup, which is the flow built for them. Workability is a
   * property of the token, not of the deployment, so there is no config flag —
   * a flag would either hide the form from the one operator it exists for, or
   * show a working form to every customer it cannot serve.
   *
   * THE TOKEN'S PATH ENDS AT REST. It is inspected, used as a Bearer for
   * discovery, and handed to `registerWabasForToken`, which seals it into the
   * control plane's AES-256-GCM envelope. It is never logged, never thrown in a
   * message, and never part of the returned shape.
   *
   * WHY THE SELECTOR SEEDS DISCOVERY. `debug_token`'s `target_ids` is
   * nullable and, measured on a System User token with the WABA assigned as
   * an asset, simply absent — so a token that reads the WABA perfectly well
   * would answer `no_waba` and there was no way to attach an id known for
   * days. When the operator names a WABA, discovery is skipped and the token
   * is proven against that id directly with `probeWabaWithToken`: Meta's live
   * answer to the read is a stronger authorization check than issuance-time
   * metadata it may omit. Meta refusing fails closed (`no_access`); another
   * account owning it still fails closed (`owned`, decided by the shared
   * registration path, which this never bypasses).
   *
   * `onboardingType: "standard"` is deliberate and is the one thing that must
   * not be copied from the Embedded Signup call site: a pasted token had no ES
   * handoff, so claiming `coexistence` would invent a once-only sync obligation
   * out of an omission — the rule `connect.ts` states.
   */
  async connectWabaWithToken(
    accountId: string,
    token: string,
    wabaId?: string,
  ): Promise<ManualConnectResult> {
    const account = requireAccountId(accountId, "accountId is required");

    // Defense in depth, throw-not-code, the `sendTemplateTest` pattern: the
    // dashboard validator is the strict one and the only caller, so reaching
    // these means it regressed. The messages name the SHAPE, never the value —
    // an error string carrying a live credential would be the one leak this
    // whole path is built to avoid.
    const businessToken = typeof token === "string" ? token.trim() : "";
    if (!businessToken) throw new Error("token is required");
    if (!META_TOKEN_PATTERN.test(businessToken)) throw new Error("token is malformed");
    const selector = wabaId?.trim() || undefined;
    if (selector !== undefined && !WABA_SELECTOR_PATTERN.test(selector)) {
      throw new Error("wabaId is malformed");
    }

    const publicOrigin = this.env.GATEWAY_PUBLIC_URL?.trim();
    // Same rule as `startConnectForAccountId`: there is no request to derive an
    // origin from, and a webhook callback URL guessed wrong is a number that
    // registers and then never delivers.
    if (!publicOrigin) throw new Error("GATEWAY_PUBLIC_URL is required to connect a pasted token");

    const appConfig = getAppConfig(this.env);
    let discovered: Awaited<ReturnType<typeof wabaMatchesForTargetIds>>;
    let health: TokenHealth | null = null;
    try {
      // Always first, selector or not: the two token verdicts gate every read,
      // and no id an operator types can make a foreign or dead token usable.
      const inspection = await inspectToken(appConfig, businessToken);
      if (inspection.kind !== "ok") {
        // The console owns the wording for both verdicts, and for `foreign_app`
        // it says something Meta's sentence does not: use Embedded Signup. So
        // no detail travels — Meta's text here would only compete with it.
        return { ok: false, code: inspection.kind, detail: null };
      }
      health = inspection.health;
      if (selector) {
        // Seed, not filter — see the method comment. `target_ids` is not
        // consulted at all here; Meta's answer to the read is the check.
        const probe = await probeWabaWithToken(appConfig, selector, businessToken);
        if (probe.kind === "no_access") {
          return { ok: false, code: "no_access", detail: probe.error.graphMessage };
        }
        if (probe.phones.length === 0) {
          return { ok: false, code: "no_phone", detail: null };
        }
        discovered = [{ wabaId: selector, phones: probe.phones }];
      } else {
        if (inspection.targetIds.length === 0) {
          // Real and measured: `granular_scopes[].target_ids` is nullable. A
          // question, not a verdict — the console asks for the id.
          return { ok: false, code: "no_waba", detail: null };
        }
        discovered = await wabaMatchesForTargetIds(appConfig, inspection.targetIds, businessToken);
        if (discovered.length === 0) {
          return { ok: false, code: "no_waba", detail: null };
        }
        // Ambiguity NEVER auto-attaches. A system-user token can see every WABA
        // a business manages, so registering them all on one paste would
        // mass-attach an agency's clients — the Embedded Signup semantics are
        // safe there only because the customer picked the account inside Meta's
        // own dialog. One extra round-trip on the resubmit is the price of
        // asking.
        if (discovered.length > 1) {
          return {
            ok: false,
            code: "multiple",
            detail: null,
            candidates: discovered.map((match) => ({
              wabaId: match.wabaId,
              phones: match.phones.map((phone) => ({
                phoneNumberId: phone.id,
                displayPhoneNumber: phone.display_phone_number ?? "",
              })),
            })),
          };
        }
      }
    } catch (err) {
      return { ok: false, code: "failed", detail: errorDetail(err) };
    }

    const result = await registerWabasForToken(this.env, (work) => this.ctx.waitUntil(work), {
      accountId: account,
      businessToken,
      callbackOrigin: publicOrigin,
      onboardingType: "standard",
      ...(selector ? { wabaSelector: selector } : {}),
      discovered,
      health,
    });
    if (result.ok) {
      const { ok: _ok, ...rest } = result;
      return { ok: true, ...rest };
    }
    // The shared path answers in the Embedded Signup vocabulary; only three of
    // its codes are reachable from here, and anything else is `failed` rather
    // than a code this surface has no words for. Its `no_waba` is now
    // unreachable by construction — `discovered` is never empty when we get
    // here — and stays mapped as defence, not as a live branch.
    const code =
      result.code === "no_waba" || result.code === "owned" || result.code === "subscription_required"
        ? result.code
        : "failed";
    return { ok: false, code, detail: result.error };
  }
}

/** An error's message, for a `detail` line. Never a token: the only values that
 * reach here are Graph's own sentences and this module's shape complaints. */
function errorDetail(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
