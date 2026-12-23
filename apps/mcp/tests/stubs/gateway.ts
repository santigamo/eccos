/**
 * A stand-in for the gateway's `GatewayRPC` entrypoint, for the Worker tests. Only the methods
 * the MCP tools call exist. Every call records the account id it was made for, so a test can
 * prove an actor of one account never reaches another; a WABA the account does not own is
 * refused, as the real ownership check does. Secret claims follow the control plane's rules
 * (apps/gateway/src/secret-claims.ts): a token shaped `<selector>.<secret>`, 20 pending per
 * account, a subscriber claim cancels the WABA's older ones and needs a WABA the account owns.
 */
import { WorkerEntrypoint } from "cloudflare:workers";
import type {
  AccountKeyResource,
  AccountWebhook,
  AccountResources,
  CreateTemplateInput,
  CreateTemplateResult,
  DeleteTemplateInput,
  DeleteTemplateResult,
  EditTemplateInput,
  EditTemplateResult,
  SendTemplateTestInput,
  SendTemplateTestResult,
  ConnectLinkSummary,
  ConnectSessionResult,
  CopilotDiagnosis,
  DeliveryListOpts,
  DeliveryRecord,
  InboundListOpts,
  InboundRow,
  OutboundListOpts,
  OutboundRow,
  ReplayHeldResult,
  RetryDeliveryResult,
  RetryFailedResult,
  RetryFailedWindow,
  ScopedOrg,
  ScopedRead,
  GatewayStatus,
  IssuedApiKey,
  IssuedConnectLink,
  IssuedSecretClaim,
  ReconcileWabaResult,
  ResubscribeResult,
  SecretClaim,
  SecretClaimCreator,
  SecretClaimRequest,
  PlatformWaba,
  SetWabaReferenceResult,
  StorageMode,
  StorageModeState,
  SubscriberConfig,
  TemplatesResult,
  WabaHealthReport,
} from "@eccos/gateway-contract";

export interface AccountFixture {
  resources: AccountResources;
  /** `full` when unset. */
  storageMode?: StorageMode;
  subscriber?: Record<string, SubscriberConfig>;
  /** The account's own forwarding target; unset when absent. */
  accountWebhook?: AccountWebhook;
  templates?: Record<string, TemplatesResult>;
  /** What each write answers; a write without one succeeds. */
  results?: {
    createTemplate?: CreateTemplateResult;
    editTemplate?: EditTemplateResult;
    deleteTemplate?: DeleteTemplateResult;
    sendTemplateTest?: SendTemplateTestResult;
  };
  status?: Record<string, GatewayStatus>;
  reconcile?: Record<string, ReconcileWabaResult>;
  resubscribe?: Record<string, ResubscribeResult>;
  connectLink?: ConnectLinkSummary;
  /** Pending claims, newest last; a test may seed them to fill the account's quota. */
  claims?: SecretClaim[];
  /** What `GET /v1/wabas` adds per WABA. */
  platform?: Record<string, Pick<PlatformWaba, "reason" | "sessionId">>;
  health?: Record<string, WabaHealthReport>;
  /** What `getCopilotDiagnosis` answers per WABA; it fails for a WABA without one. */
  diagnosis?: Record<string, CopilotDiagnosis>;
  /** What `startConnectSession` answers; a session is made when unset. */
  connectSession?: ConnectSessionResult;
  /** Each WABA's stored rows, in any order; reads return them newest (highest id) first. */
  inbound?: Record<string, InboundRow[]>;
  outbound?: Record<string, OutboundRow[]>;
  deliveries?: Record<string, DeliveryRecord[]>;
  /** What `replayHeldEvents` answers; the held events across the WABAs are replayed when unset. */
  replayHeld?: ReplayHeldResult;
}

export interface GatewayCall {
  method: string;
  accountId: string;
  /** The write's input, as the gateway received it. */
  input?: unknown;
}

export interface ConnectLinkIssue {
  accountId: string;
  creatorUserId: string;
  replace: boolean | undefined;
}

const EMPTY: AccountResources = { account: null, keys: [], wabas: [], phones: [] };
const LINK_TTL_MS = 7 * 86_400_000;
const CLAIM_TTL_MS = 10 * 60_000;
const MAX_PENDING_CLAIMS = 20;
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

let accounts = new Map<string, AccountFixture>();
let calls: GatewayCall[] = [];
let failing: { method: string; message: string } | null = null;
let issues: ConnectLinkIssue[] = [];
let tokens: string[] = [];

function owned(method: string, accountId: string, wabaId?: string, input?: unknown): AccountFixture {
  calls.push({ method, accountId, ...(input === undefined ? {} : { input }) });
  if (failing?.method === method) throw new Error(failing.message);
  const fixture = accounts.get(accountId) ?? { resources: EMPTY };
  if (wabaId !== undefined && !fixture.resources.wabas.some((waba) => waba.wabaId === wabaId)) {
    throw new Error(`WABA "${wabaId}" is not owned by account "${accountId}"`);
  }
  return fixture;
}

/** As the gateway's DO reads: ids below `before`, newest first, at most `limit` (default 50, capped at 200). */
function page<R extends { id: number }>(rows: R[] | undefined, opts: { before?: number; limit?: number }, keep: (row: R) => boolean = () => true): R[] {
  const limit = Math.min(opts.limit && opts.limit > 0 ? Math.floor(opts.limit) : 50, 200);
  return (rows ?? [])
    .filter((row) => row.id < (opts.before ?? Number.MAX_SAFE_INTEGER) && keep(row))
    .sort((a, b) => b.id - a.id)
    .slice(0, limit);
}

const eventCount = (row: DeliveryRecord) => (row.payload ? ((JSON.parse(row.payload) as { events?: unknown[] }).events?.length ?? 0) : 0);

const isLive = (link: ConnectLinkSummary | undefined) => link?.state === "pending" || link?.state === "opened";

export class GatewayRPC extends WorkerEntrypoint {
  async listAccountResources(accountId: string): Promise<AccountResources> {
    return owned("listAccountResources", accountId).resources;
  }

  async getStorageMode(accountId: string): Promise<StorageModeState> {
    return { mode: owned("getStorageMode", accountId).storageMode ?? "full", purge: "done" };
  }

  async listApiKeys(accountId: string): Promise<AccountKeyResource[]> {
    return owned("listApiKeys", accountId).resources.keys;
  }

  async getSubscriberConfig(wabaId: string, accountId: string): Promise<SubscriberConfig> {
    const fixture = owned("getSubscriberConfig", accountId, wabaId);
    const config = fixture.subscriber?.[wabaId] ?? { url: null, hasSecret: false, lastForward: null };
    // As the real one: the WABA's own target unless a fixture says it is the account's.
    return { source: config.url === null ? null : "waba", ...config };
  }

  async hasSubscriber(wabaId: string, accountId: string): Promise<boolean> {
    const fixture = owned("hasSubscriber", accountId, wabaId);
    return (fixture.subscriber?.[wabaId]?.url ?? null) !== null;
  }

  async hasAccountWebhook(accountId: string): Promise<boolean> {
    return (owned("hasAccountWebhook", accountId).accountWebhook?.url ?? null) !== null;
  }

  async getAccountWebhook(accountId: string): Promise<AccountWebhook> {
    return owned("getAccountWebhook", accountId).accountWebhook ?? { url: null, hasSecret: false };
  }

  async listTemplates(wabaId: string, _limit: number | undefined, accountId: string, options?: { after?: string; name?: string }): Promise<TemplatesResult> {
    const fixture = owned("listTemplates", accountId, wabaId, options);
    // A later page is seeded under `${wabaId}@${after}`.
    const page = options?.after ? fixture.templates?.[`${wabaId}@${options.after}`] : undefined;
    return page ?? fixture.templates?.[wabaId] ?? { ok: true, data: { data: [] } };
  }

  async createTemplate(input: CreateTemplateInput, accountId: string): Promise<CreateTemplateResult> {
    const fixture = owned("createTemplate", accountId, input.wabaId, input);
    return fixture.results?.createTemplate ?? { ok: true, id: "990001", status: "PENDING", category: input.category };
  }

  async editTemplate(input: EditTemplateInput, accountId: string): Promise<EditTemplateResult> {
    return owned("editTemplate", accountId, input.wabaId, input).results?.editTemplate ?? { ok: true };
  }

  async deleteTemplate(input: DeleteTemplateInput, accountId: string): Promise<DeleteTemplateResult> {
    return owned("deleteTemplate", accountId, input.wabaId, input).results?.deleteTemplate ?? { ok: true };
  }

  /** Like the real one: an unowned or non-active WABA throws, an unknown phone is a result. */
  async sendTemplateTest(input: SendTemplateTestInput, accountId: string): Promise<SendTemplateTestResult> {
    const fixture = owned("sendTemplateTest", accountId, input.wabaId, input);
    const waba = fixture.resources.wabas.find((candidate) => candidate.wabaId === input.wabaId);
    if (waba?.status !== "active") throw new Error(`WABA "${input.wabaId}" is not owned by account "${accountId}"`);
    if (!waba.phones.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
      return { ok: false, code: "no_phone", detail: null };
    }
    return fixture.results?.sendTemplateTest ?? { ok: true, messageId: "wamid.STUB1" };
  }

  /** As the real one (control plane `getWaba`): only an active or disconnected WABA the account owns has a status. */
  async getStatus(wabaId: string, accountId: string): Promise<GatewayStatus> {
    const fixture = owned("getStatus", accountId);
    const waba = fixture.resources.wabas.find(
      (candidate) => candidate.wabaId === wabaId && (candidate.status === "active" || candidate.status === "disconnected"),
    );
    if (!waba) throw new Error(`WABA "${wabaId}" is not owned by account "${accountId}"`);
    return (
      fixture.status?.[wabaId] ?? {
        name: "eccos",
        version: "0.1.0",
        health: "healthy",
        connection: { wabaId, phoneNumberId: null, displayPhone: null, connectedAt: null },
        counts: { inbound: 0, outbound: {}, deliveries: {} },
      }
    );
  }

  /** As the real one: an unowned WABA is a refusal value, not a throw. */
  async getCopilotDiagnosis(wabaId: string, accountId: string): Promise<CopilotDiagnosis> {
    const diagnosis = owned("getCopilotDiagnosis", accountId, wabaId).diagnosis?.[wabaId];
    if (!diagnosis) throw new Error(`no diagnosis seeded for WABA "${wabaId}"`);
    return diagnosis;
  }

  async reconcileWaba(wabaId: string, accountId: string): Promise<ReconcileWabaResult> {
    const fixture = owned("reconcileWaba", accountId);
    if (!fixture.resources.wabas.some((waba) => waba.wabaId === wabaId)) {
      return { ok: false, error: `WABA "${wabaId}" is not owned by account "${accountId}"` };
    }
    return fixture.reconcile?.[wabaId] ?? { ok: true, status: "active", error: null };
  }

  async resubscribe(wabaId: string, accountId: string): Promise<ResubscribeResult> {
    const fixture = owned("resubscribe", accountId);
    if (!fixture.resources.wabas.some((waba) => waba.wabaId === wabaId)) {
      return { ok: false, error: `WABA "${wabaId}" is not owned by account "${accountId}"` };
    }
    return fixture.resubscribe?.[wabaId] ?? { ok: true };
  }

  async issueApiKey(accountId: string, label?: string): Promise<IssuedApiKey> {
    const fixture = owned("issueApiKey", accountId, undefined, { label });
    const keyId = `key_${crypto.randomUUID().replaceAll("-", "")}`;
    const apiKey = `ek_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
    fixture.resources.keys = [...fixture.resources.keys, { keyId, label: label ?? null, createdAt: Date.now(), revokedAt: null }];
    accounts.set(accountId, fixture);
    return { keyId, apiKey };
  }

  /** As the control plane: false for a key that is not the account's or is already revoked. */
  async revokeApiKey(accountId: string, keyId: string): Promise<boolean> {
    const fixture = owned("revokeApiKey", accountId, undefined, { keyId });
    const key = fixture.resources.keys.find((candidate) => candidate.keyId === keyId && candidate.revokedAt === null);
    if (!key) return false;
    key.revokedAt = Date.now();
    return true;
  }

  async createSecretClaim(
    accountId: string,
    request: SecretClaimRequest,
    creator: SecretClaimCreator,
  ): Promise<IssuedSecretClaim | "too_many_pending"> {
    const wabaId = request.kind === "subscriber_secret" ? request.wabaId : undefined;
    const fixture = owned("createSecretClaim", accountId, wabaId, { request, creator });
    const now = Date.now();
    const pending = (fixture.claims ?? []).filter(
      (claim) => claim.expiresAt > now && !(claim.kind === "subscriber_secret" && claim.wabaId === wabaId),
    );
    if (pending.length >= MAX_PENDING_CLAIMS) return "too_many_pending";
    const claimId = base64url(crypto.getRandomValues(new Uint8Array(8)));
    const token = `${claimId}.${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
    const base = {
      claimId,
      accountId,
      organizationId: `org-of-${accountId}`,
      creatorUserId: creator.userId,
      clientId: creator.clientId,
      createdAt: now,
      expiresAt: now + CLAIM_TTL_MS,
    };
    const claim: SecretClaim =
      request.kind === "api_key" ? { ...base, kind: "api_key", label: request.label ?? null } : { ...base, kind: "subscriber_secret", wabaId: request.wabaId };
    fixture.claims = [...pending, claim];
    accounts.set(accountId, fixture);
    tokens.push(token);
    return { claimId, token, expiresAt: claim.expiresAt };
  }

  async listSecretClaims(accountId: string): Promise<SecretClaim[]> {
    const now = Date.now();
    return (owned("listSecretClaims", accountId).claims ?? []).filter((claim) => claim.expiresAt > now).reverse();
  }

  async getConnectLink(accountId: string): Promise<ConnectLinkSummary | null> {
    return owned("getConnectLink", accountId).connectLink ?? null;
  }

  /** As the control plane: a live link is kept unless `replace`, which supersedes it. */
  async issueConnectLink(accountId: string, creatorUserId: string, replace?: boolean): Promise<IssuedConnectLink | "exists"> {
    const fixture = owned("issueConnectLink", accountId);
    issues.push({ accountId, creatorUserId, replace });
    if (!replace && isLive(fixture.connectLink)) return "exists";
    const issued = { token: `ecl_${crypto.randomUUID().replaceAll("-", "")}`, expiresAt: Date.now() + LINK_TTL_MS };
    fixture.connectLink = { state: "pending", expiresAt: issued.expiresAt, connectedPhone: null, creatorUserId };
    accounts.set(accountId, fixture);
    return issued;
  }

  async listWabas(accountId: string): Promise<PlatformWaba[]> {
    const fixture = owned("listWabas", accountId);
    return fixture.resources.wabas.map(({ wabaId, reference, status, phones }) => ({
      wabaId,
      reference,
      status,
      ...fixture.platform?.[wabaId],
      phones,
    }));
  }

  /** As the control plane: an empty reference is filled, the same one changes nothing, another is a conflict. */
  async setWabaReference(wabaId: string, reference: string, accountId: string): Promise<SetWabaReferenceResult> {
    const fixture = owned("setWabaReference", accountId, undefined, { wabaId, reference });
    const waba = fixture.resources.wabas.find((candidate) => candidate.wabaId === wabaId);
    if (!waba) return { ok: false, code: "not_found" };
    if (reference.trim() === "") return { ok: false, code: "invalid_reference" };
    if (waba.reference !== null && waba.reference !== reference) return { ok: false, code: "reference_conflict" };
    waba.reference = reference;
    return { ok: true, waba: { wabaId, reference, status: waba.status, phones: waba.phones } };
  }

  async getWabaHealth(wabaId: string, accountId: string): Promise<WabaHealthReport | null> {
    const fixture = owned("getWabaHealth", accountId);
    const waba = fixture.resources.wabas.find((candidate) => candidate.wabaId === wabaId);
    if (!waba) return null;
    return (
      fixture.health?.[wabaId] ?? {
        wabaId,
        // As apps/gateway/src/health.ts wabaHealth: a failed or disconnected WABA is not connected.
        ...(waba.status === "failed" || waba.status === "disconnected"
          ? { health: "unhealthy" as const, reason: "not_connected" as const }
          : { health: "healthy" as const, reason: null }),
        status: waba.status,
        target: "waba",
        lastForward: null,
        held: 0,
        sendState: waba.capabilities.send.status,
        blockCode: null,
        bulkPause: null,
        quality: null,
      }
    );
  }

  async startConnectSession(accountId: string, input: { reference: string; returnUrl: string }): Promise<ConnectSessionResult> {
    const fixture = owned("startConnectSession", accountId, undefined, input);
    return fixture.connectSession ?? { ok: true, url: "https://gateway.example.test/connect?state=st_stub", sessionId: "cs_stub", expiresAt: Date.UTC(2027, 0, 1) };
  }

  async listInbound(opts: InboundListOpts, accountId: string): Promise<InboundRow[]> {
    const fixture = owned("listInbound", accountId, opts.wabaId, opts);
    return page(fixture.inbound?.[opts.wabaId], opts, (row) => (!opts.type || row.type === opts.type) && (!opts.deliveryStatus || row.delivery_status === opts.deliveryStatus));
  }

  async listOutbound(opts: OutboundListOpts, accountId: string): Promise<OutboundRow[]> {
    const fixture = owned("listOutbound", accountId, opts.wabaId, opts);
    return page(fixture.outbound?.[opts.wabaId], opts, (row) => !opts.status || row.status === opts.status);
  }

  /** As the real one: the organization resolves to its account (`org-x` is `acct-x`'s here), then the WABA must be its own. */
  async readOutboundMessage(org: ScopedOrg & { wabaId: string }, opts: { messageId: string }): Promise<ScopedRead<OutboundRow | null>> {
    const accountId = org.organizationId.replace(/^org-/, "acct-");
    const fixture = owned("readOutboundMessage", accountId, org.wabaId, opts);
    return {
      scope: { accountId, wabaId: org.wabaId, resources: fixture.resources },
      data: fixture.outbound?.[org.wabaId]?.find((row) => row.transport_message_id === opts.messageId) ?? null,
    };
  }

  async listDeliveries(opts: DeliveryListOpts, accountId: string): Promise<DeliveryRecord[]> {
    const fixture = owned("listDeliveries", accountId, opts.wabaId, opts);
    return page(fixture.deliveries?.[opts.wabaId], opts, (row) => !opts.status || row.status === opts.status);
  }

  async getDelivery(id: number, wabaId: string, accountId: string): Promise<DeliveryRecord | null> {
    return owned("getDelivery", accountId, wabaId, { id }).deliveries?.[wabaId]?.find((row) => row.id === id) ?? null;
  }

  /** As the DO: a missing row has no previous status, a held one waits for replayHeldEvents, a redacted one cannot be replayed. */
  async retryDelivery(id: number, wabaId: string, accountId: string): Promise<RetryDeliveryResult> {
    const row = owned("retryDelivery", accountId, wabaId, { id }).deliveries?.[wabaId]?.find((candidate) => candidate.id === id);
    if (!row) return { ok: false, previousStatus: null };
    if (row.status === "held") return { ok: false, previousStatus: "held", code: "held" };
    if (row.payload === "") return { ok: false, previousStatus: row.status };
    const previousStatus = row.status;
    Object.assign(row, { status: "pending", attempts: 0, last_error: null, finished_at: null });
    return { ok: true, previousStatus };
  }

  async retryFailedDeliveries(window: RetryFailedWindow, wabaId: string, accountId: string): Promise<RetryFailedResult> {
    const rows = owned("retryFailedDeliveries", accountId, wabaId, window).deliveries?.[wabaId] ?? [];
    const failed = rows.filter((row) => row.status === "failed" && row.created_at >= window.from && row.created_at <= window.to);
    const requeued = failed.filter((row) => row.payload !== "");
    for (const row of requeued) Object.assign(row, { status: "pending", attempts: 0, last_error: null, finished_at: null });
    return { requeued: requeued.length, skippedRedacted: failed.length - requeued.length };
  }

  async replayHeldEvents(accountId: string): Promise<ReplayHeldResult> {
    const fixture = owned("replayHeldEvents", accountId);
    if (fixture.replayHeld) return fixture.replayHeld;
    const held = Object.values(fixture.deliveries ?? {}).flat().filter((row) => row.status === "held");
    for (const row of held) row.status = "pending";
    return { ok: true, replayed: held.reduce((sum, row) => sum + eventCount(row), 0) };
  }

  // Test controls.

  async reset(): Promise<void> {
    accounts = new Map();
    calls = [];
    failing = null;
    issues = [];
    tokens = [];
  }

  async seed(accountId: string, fixture: AccountFixture): Promise<void> {
    accounts.set(accountId, fixture);
  }

  /** Make `method` throw with `message`, as a failing gateway would. */
  async fail(method: string, message: string): Promise<void> {
    failing = { method, message };
  }

  async calls(): Promise<GatewayCall[]> {
    return calls;
  }

  async connectLinkIssues(): Promise<ConnectLinkIssue[]> {
    return issues;
  }

  /** Every claim token handed out, so a test can look for it where it must not be. */
  async claimTokens(): Promise<string[]> {
    return tokens;
  }
}

export default { fetch: () => new Response("Not Found", { status: 404 }) };
