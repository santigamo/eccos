import { DurableObject } from "cloudflare:workers";
import type {
  AccountFunnel,
  AccountBilling,
  AccountBillingInput,
  AccountKeyResource,
  AccountPhoneResource,
  AccountResources as ContractAccountResources,
  AccountSummary,
  AccountWabaResource,
  BilledAccount,
  ConnectLinkClaim,
  ConnectLinkGrant,
  ConnectLinkSettled,
  ConnectLinkSettlement,
  ConnectLinkSummary,
  EnsuredOrganizationAccount,
  IssuedApiKey,
  IssuedConnectLink,
  IssuedSecretClaim,
  OrganizationAccountLink,
  OwnerBusiness,
  PlatformSettings,
  ProvisioningStatus,
  SecretClaim,
  SecretClaimCreator,
  SecretClaimRefusal,
  SecretClaimRequest,
  SetSubscriberConfigInput,
  StorageMode,
  StorageModeState,
  AccountWebhook,
} from "@eccos/gateway-contract";
import {
  CONNECT_LINKS_SCHEMA,
  type ConnectLinkRow,
  claimConnectLink,
  issueConnectLink,
  markConnectLinkOpened,
  resolveConnectLink,
  settleConnectLink,
  summarizeConnectLink,
} from "./connect-links";
import {
  SECRET_CLAIMS_ADDED_COLUMNS,
  SECRET_CLAIMS_SCHEMA,
  type SecretClaimRow,
  cancelSubscriberSecretClaims,
  createSecretClaim,
  findSecretClaim,
  isPendingSecretClaim,
  markSecretClaim,
  pendingSecretClaims,
  spendSecretClaim,
} from "./secret-claims";
import { parseReturnOrigin } from "@eccos/core/return-origin";
import { blocksSends, isBillingStatus, mayAddNumber, type BillingStatus } from "@eccos/gateway-contract/billing-status";
import type { UsageOwner } from "./usage-facts";
import { effectiveBillingStatus, SUBSCRIPTION_REQUIRED, SUBSCRIPTION_REQUIRED_ERROR } from "./connect-policy";
import type { FunnelMailInput } from "@eccos/gateway-contract/funnel-mail";
import {
  ACTIVATION_WINDOW_MS,
  type ActivationTrigger,
  CANCELLED_MAIL_DELAY_MS,
  FUNNEL_COLUMNS,
  FUNNEL_MAIL_MAX_AGE_MS,
  FUNNEL_MAIL_SCHEMA,
  funnelEvent,
  funnelMailer,
  funnelOf,
  type FunnelRow,
  nudgeDue,
  PAUSE_NOTICE_MS,
  pendingPause,
  warningAt,
} from "./funnel";
import { withTimeout } from "./with-timeout";
import type { HealthDataAnswer, HealthDataState } from "@eccos/gateway-contract/health-data";
import type { ProactiveAlert, ProactiveAlertRef } from "@eccos/gateway-contract/proactive-alerts";
import {
  type AlertFacts,
  alertConditions,
  alertMailKind,
  alertView,
  dismissAlert,
  noteConnectFailure,
  openAlerts,
  PROACTIVE_ALERTS_SCHEMA,
  proactiveAlertsOn,
  reconcileAlerts,
} from "./proactive-alerts";
import { sha256Hex, toBase64Url } from "./encoding";
import {
  coexistenceSyncStatus,
  historySyncDeadline,
  isWabaOnboardingType,
  syncUnavailableError,
  syncUnavailableMarker,
  HISTORY_SYNC_EXPIRED_ERROR,
  SYNC_UNCONFIRMED_ERROR,
  type CoexistenceState,
  type CoexistenceSyncKind,
  type CoexistenceSyncStatus,
  type WabaOnboardingType,
} from "./coexistence";
import {
  SEALED_TOKEN_PREFIX,
  accountWebhookAad,
  openToken,
  requireTokenEncryptionKey,
  sealToken,
  wabaTokenAad,
} from "./token-crypto";
import { opsAlertsEnabled, sendOpsAlert } from "./ops-alert";
import { type TokenHealth, tokenFingerprint } from "./token-health";
import { AWAITING_PHONE_NUMBER_ERROR } from "./provisioning-messages";
import { claimRetentionPasses, endRetentionPasses, RETENTION_PASSES_SCHEMA, type RetentionPass } from "./retention-pass";
import {
  WABA_PURGING_ERROR,
  WABA_REMOVALS_SCHEMA,
  type WabaPurge,
  type WabaRegistration,
  addImmediatePurge,
  addNeverConnected,
  cancelOwnRemoval,
  claimPurges,
  clearRemoval,
  currentPurge,
  neverConnected,
  recordRemoval,
  registrationOf,
  removedOwnerOf,
} from "./waba-removals";
import { STORAGE_COLUMNS, type StorageStamp, storageOf } from "./relay-storage";
import {
  STORAGE_PURGES_SCHEMA,
  changeStorageMode,
  claimStoragePurges,
  dropPurge,
  settlePurge,
  type StorageModeChange,
  type StoragePurge,
  storageModeState,
} from "./storage-mode";
import { parseWabaReference } from "./waba-reference";
import {
  WABA_NOTICE_HANDOFFS_SCHEMA,
  cancelNotices,
  dueNotices,
  expireNotices,
  noticeFailed,
  noticeHandedOver,
  queueConnected,
  queueNotice,
  type PlatformNotice,
} from "./platform-notices";
import { getGatewayStubForWaba } from "./gateway-stub";
import { ACCOUNT_SUSPENDED, ACCOUNT_SUSPENDED_ERROR, SUSPENSION_COLUMNS, suspensionOf, validateSuspensionReason } from "./account-suspension";
import { MAX_RESTORE_STARTS, type PendingRestore, RESTORE_PART_BYTES, type RestoreOutcome, WABA_RESTORES_SCHEMA } from "./waba-restore";
import { WABA_SUSPENDED, WABA_SUSPENSIONS_SCHEMA, storeWabaSuspension, wabaSuspensionOf } from "./waba-suspension";
import { BULK_PAUSE_COLUMNS, type BulkPauseLift, applyQualityPause, bulkPauseOf, isBulkPauseReason, liftPause, pauseFor368 } from "./bulk-pause";
import {
  HEALTH_CATEGORY_COLUMNS,
  HEALTH_DATA_COLUMNS,
  type HealthCategoryRead,
  healthDataOf,
  requireHealthWindow,
  storeHealthCategories,
  storeHealthData,
} from "./health-data";
import { PHONE_QUALITY_COLUMNS, type PhoneQualityRead, qualityOf, storeQuality } from "./phone-quality";
import { PHONE_PINS_SCHEMA, claimPin } from "./phone-pins";
import { PHONE_STATUS_COLUMNS, resetPhoneStatus, storePhoneStatus } from "./phone-status";
import {
  DISCONNECT_COLUMNS,
  META_CHECK_STATE_SCHEMA,
  type MetaCheckVerdict,
  claimMetaChecks,
  disconnectionOf,
  markDisconnected,
  recordMetaCheck,
  claimMassAlert,
  reinstateCoexistenceLapsed,
  reinstateDisabled,
} from "./waba-disconnect";
import type {
  BulkPause,
  BulkPauseReason,
  PhoneQuality,
  SendState,
  WabaDisconnectReason,
} from "@eccos/gateway-contract";
import {
  type BulkHold,
  type CapabilityEvidence,
  type KnownCapabilities,
  bulkRefusal,
  capabilitiesOf,
  coexistenceSuspect,
  isSendState,
  readinessOf,
} from "./capabilities";
import {
  CAPABILITY_COLUMN_LIST,
  CAPABILITY_COLUMNS,
  CAPABILITY_RESET,
  markSendSuspect,
  recordCapabilityEvidence,
} from "./capability-store";

/**
 * Control plane of the account-scoped gateway.
 *
 * Message data stays in the per-WABA `EccosGateway` Durable Objects; account
 * ownership, API keys, WABA registration and the Embedded Signup connect flow
 * live here, in one Durable Object. RPC-only — never exposed as public HTTP.
 *
 * Secrets policy: only SHA-256 hashes of API keys are stored; a raw key exists
 * exactly once, in the `createAccount`/`issueApiKey` return value. Meta access
 * tokens must be presented to the Meta Graph API from the control plane, so
 * they cannot be hashed — they are encrypted instead (`src/token-crypto.ts`,
 * AES-256-GCM under a key derived from the `ECCOS_TOKEN_ENCRYPTION_KEY` Worker
 * secret) and `wabas.meta_access_token` only ever holds the `ecs1.` envelope.
 * Sealing happens in exactly one place (`prepareWabas`) and opening in exactly
 * one place (`decryptStoredToken`); no other code path may touch the column.
 */
export const API_KEY_PREFIX = "ek_";
export const API_KEY_RAW_BYTES = 32;
/** Meta WABA / phone-number ids are numeric; the existing gateway routing
 * (`gatewayObjectName`) already accepts `[A-Za-z0-9_-]+`, so keep that same
 * alphabet here. */
export const WABA_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
export const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const STATE_MAX_LENGTH = 512;
/** Bound on the stored OAuth redirect_uri / console return URL. */
export const URL_MAX_LENGTH = 1024;
export const PHONE_NUMBER_ID_PATTERN = /^[A-Za-z0-9_:-]+$/;
const MAX_NAME_LENGTH = 200;
const PROVISIONING_MAX_ATTEMPTS = 6;
const PROVISIONING_LEASE_MS = 60_000;
/** Exported for tests: a claim that survives `completeWabaProvisioning` is a
 * no-op unless the row still matches the claim's revision and attempt. */
export const PROVISIONING_MAX_ATTEMPTS_AT_RUNTIME = PROVISIONING_MAX_ATTEMPTS;
export const PROVISIONING_LEASE_MS_AT_RUNTIME = PROVISIONING_LEASE_MS;
const PROVISIONING_BATCH = 20;
const PROVISIONING_RETRY_BASE_MS = 5_000;
const PROVISIONING_RETRY_MAX_MS = 3_600_000;
const ORGANIZATION_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const ORGANIZATION_ID_MAX_LENGTH = 128;
/** An OAuth client id or a client metadata URL: printable, no spaces. */
const CLIENT_ID_PATTERN = /^[\x21-\x7E]{1,256}$/;

/**
 * Public shape of an account; never carries credentials. `Required` because the contract's
 * optional fields are optional only for an older gateway: this one always sends them.
 */
export type AccountRecord = Required<AccountSummary>;

/** One registered phone number under a WABA. */
export type PhoneRecord = Omit<AccountPhoneResource, "wabaId">;

/** Owned WABA registration: account_id + credentials + phones. */
export interface AccountWaba {
  accountId: string;
  wabaId: string;
  metaAccessToken: string;
  callbackUrl: string | null;
  createdAt: number;
  provisionedAt: number | null;
  status: ProvisioningStatus;
  provisioningError: string | null;
  phones: PhoneRecord[];
  /** Coexistence onboarding obligations and their 24-hour deadline (eccos-vss). */
  coexistence: CoexistenceState;
  sendState: SendState;
  /** Meta's code that blocked sending, null unless `sendState` is `blocked`. */
  sendBlockCode: string | null;
  bulkPause: BulkPauseReason | null;
  storage: StorageStamp;
}

/** Where a WABA's events go when it has no target of its own. */
export interface ForwardTarget {
  url: string;
  secret: string | null;
}

/** See `EccosControlPlane.forwardingRoute`. `owner` is null when no account has the WABA. */
export interface ForwardingRoute {
  owner: string | null;
  /** Active or disconnected: Meta may still deliver, so the WABA still forwards. */
  operational: boolean;
  removedOwner: string | null;
  /** The owner's; null without one. */
  registration: WabaRegistration | null;
  held: boolean;
  target: ForwardTarget | null;
  /** Whether imported history is forwarded too (`history-forward.ts`). */
  historyEnabled: boolean;
  /** The owner's conversation window in days; null keeps everything. */
  retentionDays: number | null;
  /** The owner's; null without one. */
  storage: StorageStamp | null;
}

/**
 * Ownership metadata of a WABA — every credential is excluded. `Required` as in `AccountRecord`.
 * `reference` is set once, by `PATCH /v1/wabas/{wabaId}` or by a connect session.
 */
export interface WabaAccess extends Required<AccountWabaResource> {
  /** By the operator (`waba-suspension.ts`). Never why: this record reaches the account. */
  suspended: boolean;
  /** The connect session of the WABA's last connection, when it came through one. */
  sessionId: string | null;
  tokenDataAccessExpiresAt: number | null;
  storage: StorageStamp;
}

/** Fails to compile when `Provided` lacks, or makes optional, any field of `Contract`. */
type Provides<Contract, Provided extends Required<Contract>> = Provided;
export type ContractFieldsProvided = [
  Provides<AccountSummary, AccountRecord>,
  Provides<AccountWabaResource, WabaAccess>,
];

export interface WabaCapabilityRow extends Pick<WabaAccess, "accountId" | "wabaId" | "status" | "capabilities"> {
  /** A coexistence sync was refused with a permission error. */
  coexistenceRefused: boolean;
}

export type IssueApiKeyResult = IssuedApiKey;

export interface CreateAccountResult extends IssueApiKeyResult {
  account: Omit<AccountRecord, "billingStatus" | "canAddNumber" | "funnel">;
}

export interface RegisterWabaInput {
  accountId: string;
  wabaId: string;
  metaAccessToken: string;
  callbackUrl?: string;
  provisioningStatus?: ProvisioningStatus;
  phones: Array<{ phoneNumberId: string; displayPhoneNumber?: string }>;
  /**
   * How this WABA was onboarded. Defaults to `standard`, so only a caller that
   * actually ran the WhatsApp Business app onboarding flow (`/connect`) opts a
   * WABA into the coexistence obligations — an omission can never invent one.
   */
  onboardingType?: WabaOnboardingType;
  /** What Meta said about the token at connect time; stored with it by `beginWabaProvisioningBatch`. */
  tokenHealth?: TokenHealth;
  /** The connect session this registration completes (`POST /v1/connect-sessions`). */
  session?: ConnectSession;
}

export interface ConnectSession {
  id: string;
  reference: string;
}

export interface RegisterWabaResult {
  waba: AccountWaba;
  phones: PhoneRecord[];
  /** Named phones left out because the account may not add numbers. Absent when none were. */
  refusedPhones?: PhoneRecord[];
}

export type ProvisioningFailureKind =
  | "meta"
  | "gateway"
  | "configuration"
  | "unknown"
  /**
   * The WABA is connected but carries no business phone number yet.
   *
   * Embedded Signup v4 lets a customer finish the flow with a verified, an
   * unverified, or **no** phone number, where v2 always produced a verified
   * one. That is not a misconfiguration and not the customer's mistake — it is
   * a documented completion state — so it is retryable and its message says
   * what is actually missing rather than blaming the configuration.
   */
  | "awaiting_phone_number"
  /** The coexistence step failed before issuing anything; safe to try again. */
  | "coexistence"
  /** A sync was issued and never confirmed. Terminal: Meta allows it only once. */
  | "coexistence_unconfirmed"
  /** The 24-hour message-history window closed. Terminal: offboard the customer. */
  | "coexistence_expired";

export interface ProvisioningFailure {
  kind: ProvisioningFailureKind;
  status?: number;
  retryable: boolean;
}

export interface WabaProvisioningClaim {
  accountId: string;
  wabaId: string;
  metaAccessToken: string;
  callbackUrl: string | null;
  phones: PhoneRecord[];
  revision: number;
  attempt: number;
  /** Coexistence obligations carried into the claim so the saga step needs no
   * extra control-plane round trip to know what is owed and by when. */
  coexistence: CoexistenceState;
  /** An active WABA's reconnect: its gateway keeps its configuration until the claim wins
   * (`completeWabaProvisioning` writes it then). */
  reprovision: boolean;
  registration: WabaRegistration;
  storage: StorageStamp;
}

/**
 * Coexistence acceptances recorded alongside a provisioning attempt's outcome.
 *
 * `verifiedOnboardingType` is null while the saga has not managed to read what
 * Meta reports the onboarding actually was. Sticky in storage: it only ever
 * moves from null to a value, so a later attempt that cannot reach Meta never
 * erases an answer an earlier one already got.
 */
export type CoexistenceSyncProgress = Pick<
  CoexistenceState,
  "contactsRequestId" | "historyRequestId" | "verifiedOnboardingType" | "error"
>;

interface PreparedWaba {
  accountId: string;
  wabaId: string;
  /** `ecs1.` envelope — the plaintext token is never carried past `prepareWabas`. */
  sealedToken: string;
  /** SHA-256 of the *plaintext* token: the provisioning fingerprint must stay
   * stable across re-registrations, and every envelope has a fresh random IV. */
  tokenHash: string;
  callbackUrl: string | null;
  status: ProvisioningStatus;
  phones: PhoneRecord[];
  createdAt: number;
  onboardingType: WabaOnboardingType;
  /** Stored with the token in one upsert, so a slower connect cannot leave an older token's expiry on a newer one. */
  tokenExpiresAt: number | null;
  tokenDataAccessExpiresAt: number | null;
  session: ConnectSession | null;
}

/**
 * What a reconnect of an active WABA changes, kept aside in `wabas.reprovision` until its
 * provisioning succeeds, so the WABA keeps sending and receiving on what it has meanwhile.
 */
interface Reprovision {
  /** `ecs1.` envelope under the same AAD as `meta_access_token`. */
  token: string;
  callbackUrl: string | null;
  /** Empty when the handoff named no phone: the WABA keeps its own. */
  phones: PhoneRecord[];
  tokenExpiresAt: number | null;
  tokenDataAccessExpiresAt: number | null;
  /** The reconnect's connect session, recorded only once it succeeds. */
  session: ConnectSession | null;
}

function parseReprovision(raw: unknown): Reprovision | null {
  return typeof raw === "string" ? (JSON.parse(raw) as Reprovision) : null;
}

/** A row the provisioning saga works on: a pending WABA, or an active one reconnected with new credentials or phones. */
const PROVISIONING_WORK = "(status = 'pending' OR (status = 'active' AND provisioning_next_attempt_at > 0))";

interface ProvisioningRow {
  account_id: string;
  waba_id: string;
  provisioning_revision: number;
}

export interface ConnectStateRecord {
  accountId: string;
  redirectUri: string | null;
  /** Where the gateway sends the browser back once Meta's callback is handled: the
   * console's URL, set over the RPC service binding, or a connect session's
   * `returnUrl`, on the return origin the platform set for the account. */
  returnTo: string | null;
  session: ConnectSession | null;
}

export const PLATFORM_NOT_ENABLED = "platform_not_enabled";
export const RETURN_URL_NOT_ALLOWED = "return_url_not_allowed";
export const RETURN_ORIGIN_NOT_SET = "return_origin_not_set";

/** The operator's platform permission. The return origin used to be it, so an account with one stays a platform. */
export function addPlatformPermission(sql: SqlStorage): void {
  sql.exec("ALTER TABLE accounts ADD COLUMN platform_enabled_at INTEGER");
  sql.exec("UPDATE accounts SET platform_enabled_at = ? WHERE platform_return_origin IS NOT NULL", Date.now());
}

export type ApiKeySummary = AccountKeyResource;

export interface AccountResources extends ContractAccountResources {
  account: AccountRecord | null;
  wabas: WabaAccess[];
}

function validateWabaId(wabaId: string, field: string): string {
  const v = wabaId.trim();
  if (!WABA_ID_PATTERN.test(v)) {
    throw new Error(`invalid ${field}: expected letters, digits, "_" or "-"`);
  }
  return v;
}

function validateAccountId(accountId: string): string {
  const v = accountId.trim();
  if (!ACCOUNT_ID_PATTERN.test(v)) {
    throw new Error('invalid accountId: expected letters, digits, "_" or "-"');
  }
  return v;
}

function validateOrganizationId(organizationId: string): string {
  const v = organizationId?.trim() ?? "";
  if (!v || v.length > ORGANIZATION_ID_MAX_LENGTH || !ORGANIZATION_ID_PATTERN.test(v)) {
    throw new Error(
      `invalid organizationId: expected 1-${ORGANIZATION_ID_MAX_LENGTH} letters, digits, "_" or "-"`,
    );
  }
  return v;
}

/** Null keeps conversations forever; a number is a retention window in days. */
export const CONVERSATION_RETENTION_MIN_DAYS = 30;
export const CONVERSATION_RETENTION_MAX_DAYS = 3650;

function validateConversationRetentionDays(days: number | null): number | null {
  if (days === null) return null;
  if (
    !Number.isInteger(days) ||
    days < CONVERSATION_RETENTION_MIN_DAYS ||
    days > CONVERSATION_RETENTION_MAX_DAYS
  ) {
    throw new Error(
      `invalid conversation retention: expected null (keep forever) or an integer from ${CONVERSATION_RETENTION_MIN_DAYS} to ${CONVERSATION_RETENTION_MAX_DAYS} days`,
    );
  }
  return days;
}

function validateLabel(
  label: string | null | undefined,
  field: string,
): string | null {
  if (label === undefined || label === null || label.trim() === "") return null;
  const v = label.trim();
  if (v.length > MAX_NAME_LENGTH) {
    throw new Error(`invalid ${field}: at most ${MAX_NAME_LENGTH} characters`);
  }
  return v;
}

/** Keeps the connect state out of URLs and headers (state is attacker-visible
 * in the OAuth round trip), and bounds the primary-key column. */
function validateState(state: string | null): string {
  const v = state?.trim() ?? "";
  if (!v || v.length > STATE_MAX_LENGTH) {
    throw new Error(`invalid state: expected 1-${STATE_MAX_LENGTH} characters`);
  }
  return v;
}

function validateCallbackUrl(callbackUrl: string | undefined): string | null {
  if (
    callbackUrl === undefined ||
    callbackUrl === null ||
    callbackUrl.trim() === ""
  )
    return null;
  const v = callbackUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(v);
  } catch {
    throw new Error("invalid callbackUrl: must be a valid URL");
  }
  if (parsed.protocol !== "https:")
    throw new Error("invalid callbackUrl: must use https");
  if (parsed.username || parsed.password) throw new Error("invalid callbackUrl: credentials are not allowed");
  if (parsed.hash) throw new Error("invalid callbackUrl: fragments are not allowed");
  return v;
}

/** Absolute http(s) URL, https-only off localhost, no embedded credentials.
 * Shared by the OAuth redirect_uri and the console return URL. */
function validateAbsoluteUrl(input: string | undefined, field: string): string | null {
  if (input === undefined || input.trim() === "") return null;
  const value = input.trim();
  if (value.length > URL_MAX_LENGTH) {
    throw new Error(`invalid ${field}: expected at most ${URL_MAX_LENGTH} characters`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`invalid ${field}: must be a valid URL`);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname.toLowerCase());
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) {
    throw new Error(`invalid ${field}: must use https`);
  }
  if (parsed.username || parsed.password) throw new Error(`invalid ${field}: credentials are not allowed`);
  return value;
}

/** An https URL on exactly `origin`, with no credentials. */
function onOrigin(url: string, origin: string): boolean {
  const parsed = URL.parse(url);
  return parsed !== null && parsed.protocol === "https:" && parsed.origin === origin && !parsed.username && !parsed.password;
}

function validateRedirectUri(redirectUri: string | undefined): string | null {
  return validateAbsoluteUrl(redirectUri, "redirectUri");
}

function validateReturnTo(returnTo: string | undefined): string | null {
  return validateAbsoluteUrl(returnTo, "returnTo");
}

/** Row -> record, so every read path returns the same shape. */
function connectStateRecord(row: Record<string, unknown>): ConnectStateRecord {
  return {
    accountId: row.account_id as string,
    redirectUri: (row.redirect_uri as string | null) ?? null,
    returnTo: (row.return_to as string | null) ?? null,
    session: typeof row.session_id === "string" ? { id: row.session_id, reference: row.reference as string } : null,
  };
}

const CONNECT_STATE_COLUMNS = "account_id, expires_at, redirect_uri, return_to, session_id, reference";

function validateProvisioningStatus(status: ProvisioningStatus | undefined): ProvisioningStatus {
  if (status === undefined) {
    // Direct registration must be explicit about the row's status: a silent
    // default would let a caller mark a WABA active without ever provisioning
    // it. `beginWabaProvisioning*` bypasses this by forcing "pending".
    throw new Error("provisioningStatus is required for direct WABA registration");
  }
  if (status === "pending" || status === "active" || status === "failed") return status;
  throw new Error("invalid provisioningStatus");
}

/**
 * Unlike the provisioning status, an absent onboarding type defaults instead of
 * throwing — and it defaults to `standard`. The coexistence obligations (and the
 * 24-hour clock they start) only ever attach to a caller that says so
 * explicitly, so no registration path can drift a plain WABA into them by
 * omission (eccos-vss).
 */
function validateOnboardingType(value: WabaOnboardingType | undefined): WabaOnboardingType {
  if (value === undefined) return "standard";
  if (!isWabaOnboardingType(value)) throw new Error("invalid onboardingType");
  return value;
}

export function provisioningErrorMessage(failure: ProvisioningFailure): string {
  if (failure.kind === "meta") {
    return failure.status === undefined
      ? "subscribed_apps request failed"
      : `subscribed_apps failed with HTTP ${failure.status}`;
  }
  if (failure.kind === "gateway") return "gateway configuration sync failed";
  if (failure.kind === "configuration") return "Meta subscription configuration is invalid";
  if (failure.kind === "awaiting_phone_number") return AWAITING_PHONE_NUMBER_ERROR;
  // The one an operator has to be able to act on: no retry can help, and the
  // remedy Meta prescribes is offboarding the customer.
  if (failure.kind === "coexistence_expired") return HISTORY_SYNC_EXPIRED_ERROR;
  if (failure.kind === "coexistence_unconfirmed") return SYNC_UNCONFIRMED_ERROR;
  if (failure.kind === "coexistence") return "coexistence sync could not be started";
  return "WABA provisioning failed";
}

function provisioningBackoffMs(attempt: number): number {
  return Math.min(PROVISIONING_RETRY_BASE_MS * 5 ** Math.max(0, attempt - 1), PROVISIONING_RETRY_MAX_MS);
}

function withProvisioningJitter(ms: number): number {
  const spread = ms * 0.1;
  return Math.round(ms - spread + Math.random() * spread * 2);
}

/**
 * Columns every WABA read needs to reconstruct the coexistence state.
 *
 * ONE list, and both spellings derived from it. A read that misses a column
 * does not fail — `coexistenceOf` simply recomputes the status from a `null`
 * that is not really null, and hands back a confident wrong answer. That is
 * exactly what happened when `listAccountResources` kept its own hand-written
 * copy of this list and did not gain `coexistence_verified_type` with the
 * rest: the console, whose only read path that is, showed `expired` — "offboard
 * the customer" — on WABAs that owed Meta nothing. So the joined form is
 * generated rather than written out again.
 */
const COEXISTENCE_COLUMN_NAMES = [
  "onboarding_type",
  "coexistence_verified_type",
  "coexistence_sync_status",
  "coexistence_sync_deadline_at",
  "coexistence_sync_error",
  "contacts_sync_started_at",
  "contacts_sync_request_id",
  "history_sync_started_at",
  "history_sync_request_id",
] as const;

const COEXISTENCE_COLUMNS = COEXISTENCE_COLUMN_NAMES.join(", ");

/** Everything `wabaAccessOf` reads, generated for the same reason as the coexistence list. */
const WABA_ACCESS_COLUMN_NAMES = [
  "account_id",
  "waba_id",
  "callback_url",
  "created_at",
  "provisioned_at",
  "last_connected_at",
  "status",
  "provisioning_error",
  "token_expires_at",
  "token_data_access_expires_at",
  "disconnected_at",
  "disconnect_reason",
  "reference",
  "session_id",
  "owner_business_id",
  "owner_business_name",
  ...COEXISTENCE_COLUMN_NAMES,
  ...(Object.keys(CAPABILITY_COLUMNS) as (keyof typeof CAPABILITY_COLUMNS)[]),
];

/** Those columns, and whether the WABA is suspended, for a read that calls `wabas` `alias`. */
function wabaAccessColumnsFor(alias: string): string {
  const columns = WABA_ACCESS_COLUMN_NAMES.map((column) => `${alias}.${column}`).join(", ");
  return `${columns}, EXISTS (SELECT 1 FROM waba_suspensions s WHERE s.waba_id = ${alias}.waba_id) AS suspended`;
}

function wabaAccessOf(row: Record<string, unknown>, phones: PhoneRecord[], storage: StorageStamp): WabaAccess {
  const status = (row.status as ProvisioningStatus) ?? "active";
  const coexistence = coexistenceOf(row);
  const capabilities = capabilitiesOf(row, coexistence);
  return {
    accountId: row.account_id as string,
    wabaId: row.waba_id as string,
    callbackUrl: (row.callback_url as string | null) ?? null,
    createdAt: row.created_at as number,
    provisionedAt: (row.provisioned_at as number | null) ?? null,
    lastConnectedAt: (row.last_connected_at as number | null) ?? null,
    status,
    suspended: row.suspended === 1,
    provisioningError: (row.provisioning_error as string | null) ?? null,
    reference: (row.reference as string | null) ?? null,
    sessionId: (row.session_id as string | null) ?? null,
    tokenExpiresAt: (row.token_expires_at as number | null) ?? null,
    tokenDataAccessExpiresAt: (row.token_data_access_expires_at as number | null) ?? null,
    phones,
    coexistence,
    disconnection: disconnectionOf(row),
    readiness: readinessOf(status, capabilities.send.status),
    capabilities,
    ownerBusiness: row.owner_business_id
      ? { id: row.owner_business_id as string, name: (row.owner_business_name as string | null) ?? null }
      : null,
    storage,
  };
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** Status a freshly written row starts at, before anything has been initiated. */
function initialCoexistenceStatus(onboardingType: WabaOnboardingType): CoexistenceSyncStatus {
  return onboardingType === "coexistence" ? "pending" : "not_applicable";
}

/** A non-coexistence WABA owes nothing, so it carries no deadline at all. */
function initialCoexistenceDeadline(
  onboardingType: WabaOnboardingType,
  onboardedAt: number,
): number | null {
  return onboardingType === "coexistence" ? historySyncDeadline(onboardedAt) : null;
}

/**
 * Where the 24-hour clock starts, and — just as importantly — where it does not.
 *
 * It starts at a *registration*, because every registration is the moment an
 * Embedded Signup handoff completed, and that handoff is exactly what starts
 * Meta's window. A genuinely new handoff therefore gets a genuinely new window,
 * which is what lets a customer who was offboarded be onboarded again.
 *
 * It does **not** restart on a retry. `retryWabaProvisioning`,
 * `claimProvisioning` and `completeWabaProvisioning` never write this column, so
 * no amount of internal re-attempting hands the customer time Meta is not
 * giving them. `beginWabaProvisioningBatch` also short-circuits on an unchanged
 * fingerprint, so a replayed connect callback does not restart it either.
 */
function registrationDeadline(
  onboardingType: WabaOnboardingType,
  registeredAt: number,
): number | null {
  return initialCoexistenceDeadline(onboardingType, registeredAt);
}

/**
 * Rebuild the coexistence state from a row.
 *
 * The stored `coexistence_sync_status` is what the last write decided; the
 * deadline, though, keeps running while nothing writes. So `pending` is
 * re-derived against the clock on every read: a WABA whose window closed at
 * 02:00 reads as `expired` at 03:00 even if no attempt has run since. The
 * operator sees the truth, not the last thing that happened to be persisted.
 */
function coexistenceOf(row: Record<string, unknown>, now = Date.now()): CoexistenceState {
  const onboardingType: WabaOnboardingType = isWabaOnboardingType(row.onboarding_type)
    ? row.onboarding_type
    : "standard";
  const contactsStartedAt = nullableNumber(row.contacts_sync_started_at);
  const contactsRequestId = (row.contacts_sync_request_id as string | null) ?? null;
  const historyStartedAt = nullableNumber(row.history_sync_started_at);
  const historyRequestId = (row.history_sync_request_id as string | null) ?? null;
  const deadlineAt = nullableNumber(row.coexistence_sync_deadline_at);
  const verifiedOnboardingType: WabaOnboardingType | null = isWabaOnboardingType(
    row.coexistence_verified_type,
  )
    ? row.coexistence_verified_type
    : null;
  return {
    onboardingType,
    verifiedOnboardingType,
    status: coexistenceSyncStatus({
      onboardingType,
      verifiedOnboardingType,
      contactsStartedAt,
      contactsRequestId,
      historyStartedAt,
      historyRequestId,
      deadlineAt,
      now,
    }),
    deadlineAt,
    contactsStartedAt,
    contactsRequestId,
    historyStartedAt,
    historyRequestId,
    error: (row.coexistence_sync_error as string | null) ?? null,
  };
}

function newApiKey(): string {
  return `${API_KEY_PREFIX}${toBase64Url(crypto.getRandomValues(new Uint8Array(API_KEY_RAW_BYTES)))}`;
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
}

function phonesOf(wabaId: string, sql: SqlStorage): PhoneRecord[] {
  return sql
    .exec(
      "SELECT phone_number_id, display_phone_number FROM phones WHERE waba_id = ? ORDER BY phone_number_id",
      wabaId,
    )
    .toArray()
    .map((p) => ({
      phoneNumberId: p.phone_number_id as string,
      displayPhoneNumber: (p.display_phone_number as string | null) ?? "",
    }));
}

function parsePhonesJson(raw: string): PhoneRecord[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (
          p,
        ): p is { phoneNumberId: string; displayPhoneNumber: string | null } =>
          p !== null &&
          typeof p === "object" &&
          typeof (p as { phoneNumberId?: unknown }).phoneNumberId === "string",
      )
      .map((p) => ({
        phoneNumberId: p.phoneNumberId,
        displayPhoneNumber: p.displayPhoneNumber ?? "",
      }));
  } catch {
    return [];
  }
}

/** Stored on a WABA whose `meta_access_token` is not an `ecs1.` envelope. */
export const UNSEALED_TOKEN_ERROR =
  "meta access token is not encrypted; reconnect the number";

/**
 * Rows written before application-layer token encryption existed cannot be
 * opened: the plaintext is not an envelope and there is deliberately no
 * plaintext-tolerant read path (Eccos Cloud is multi-tenant by default and
 * legacy/shadow/dual-path compatibility is forbidden — decision 2026-08-27).
 *
 * Rather than migrating them in place, the control plane *quarantines* them on
 * every Durable Object init: the WABA is marked `failed` with an actionable
 * error, so the dashboard shows "reconnect the number" instead of failing with
 * an opaque crypto error deep inside a send. Reconnecting through Embedded
 * Signup upserts the row with a sealed envelope and clears the quarantine.
 *
 * Idempotent: a row already quarantined with this exact error is not rewritten,
 * so the returned count is 0 on every run after the first.
 */
export function quarantineUnsealedWabas(sql: SqlStorage): number {
  return sql
    .exec(
      `UPDATE wabas
          SET status = 'failed',
              provisioning_error = ?,
              provisioning_next_attempt_at = 0,
              provisioning_lease_until = NULL
        WHERE substr(meta_access_token, 1, ?) <> ?
          AND (status <> 'failed' OR provisioning_error IS NOT ?)
       RETURNING waba_id`,
      UNSEALED_TOKEN_ERROR,
      SEALED_TOKEN_PREFIX.length,
      SEALED_TOKEN_PREFIX,
      UNSEALED_TOKEN_ERROR,
    )
    .toArray().length;
}

/**
 * The funnel release's one-time migration, run when `connected_at` arrives. An account that
 * already has a number connected before the funnel: `connected_at = 0` keeps its clock off for
 * good. A `closed` stored before the funnel only stopped new numbers; it now refuses sends and
 * holds forwarding, so it is forgotten (NULL, the deployment default) and only a `closed`
 * written from here on blocks. The daily billing reconcile re-derives any live subscription.
 */
export function addFunnelClock(sql: SqlStorage): void {
  sql.exec("ALTER TABLE accounts ADD COLUMN connected_at INTEGER");
  sql.exec(
    `UPDATE accounts SET connected_at = 0 WHERE account_id IN
       (SELECT w.account_id FROM wabas w JOIN phones p ON p.waba_id = w.waba_id)`,
  );
  sql.exec("UPDATE accounts SET connect_policy = NULL WHERE connect_policy = 'closed'");
}

/** How long one funnel-email call may take before it is left for the next tick. */
const FUNNEL_MAIL_TIMEOUT_MS = 5_000;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export class EccosControlPlane extends DurableObject<Env> {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS accounts (
        account_id TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS api_keys (
        key_id     TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        label      TEXT,
        hash       TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        revoked_at INTEGER
      );`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_api_keys_account
        ON api_keys (account_id);`);
      this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_api_keys_hash
        ON api_keys (hash);`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS wabas (
        account_id        TEXT NOT NULL,
        waba_id           TEXT PRIMARY KEY,
        meta_access_token TEXT NOT NULL,
        callback_url      TEXT,
        created_at        INTEGER NOT NULL,
        status            TEXT NOT NULL DEFAULT 'active',
        provisioning_error TEXT,
        provisioning_attempts INTEGER NOT NULL DEFAULT 0,
        provisioning_next_attempt_at INTEGER NOT NULL DEFAULT 0,
        provisioning_lease_until INTEGER,
        provisioning_revision INTEGER NOT NULL DEFAULT 0,
        provisioning_fingerprint TEXT,
        provisioned_at INTEGER,
        -- Every successful connection's end, a reconnect of an active WABA included (provisioned_at keeps the first).
        last_connected_at INTEGER,
        -- Coexistence onboarding obligations (eccos-vss). Provisioning state
        -- only: what Meta was asked to synchronise and by when it must be. No
        -- contact ever lands here.
        onboarding_type TEXT NOT NULL DEFAULT 'standard',
        coexistence_verified_type TEXT,
        coexistence_sync_status TEXT NOT NULL DEFAULT 'not_applicable',
        coexistence_sync_deadline_at INTEGER,
        coexistence_sync_error TEXT,
        contacts_sync_started_at INTEGER,
        contacts_sync_request_id TEXT,
        history_sync_started_at INTEGER,
        history_sync_request_id TEXT,
        token_expires_at INTEGER,
        token_data_access_expires_at INTEGER,
        token_rejected_at INTEGER,
        token_alert_lost INTEGER,
        disconnected_at INTEGER,
        disconnect_reason TEXT,
        meta_check_next_at INTEGER NOT NULL DEFAULT 0,
        meta_check_failures INTEGER NOT NULL DEFAULT 0,
        reinstated_at INTEGER,
        reference TEXT,
        session_id TEXT,
        session_reference TEXT,
        reprovision TEXT,
        owner_business_id TEXT,
        owner_business_name TEXT
      );`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_wabas_account
        ON wabas (account_id);`);
      this.sql.exec(`CREATE TABLE IF NOT EXISTS phones (
        waba_id              TEXT NOT NULL,
        phone_number_id      TEXT PRIMARY KEY,
        display_phone_number TEXT NOT NULL
      );`);
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_phones_waba
        ON phones (waba_id);`);
      const phoneColumns = this.sql.exec("PRAGMA table_info(phones)").toArray();
      for (const [column, type] of Object.entries({ ...PHONE_QUALITY_COLUMNS, ...PHONE_STATUS_COLUMNS, ...HEALTH_CATEGORY_COLUMNS })) {
        if (!phoneColumns.some((row) => row.name === column)) this.sql.exec(`ALTER TABLE phones ADD COLUMN ${column} ${type}`);
      }
      this.sql.exec(`CREATE TABLE IF NOT EXISTS connect_states (
        state      TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        redirect_uri TEXT,
        return_to  TEXT,
        session_id TEXT,
        reference  TEXT,
        consumed_at INTEGER
      );`);
      this.sql.exec(CONNECT_LINKS_SCHEMA);
      this.sql.exec(WABA_NOTICE_HANDOFFS_SCHEMA);
      this.sql.exec(FUNNEL_MAIL_SCHEMA);
      for (const statement of PROACTIVE_ALERTS_SCHEMA) this.sql.exec(statement);
      this.sql.exec(SECRET_CLAIMS_SCHEMA);
      this.sql.exec(WABA_REMOVALS_SCHEMA);
      this.sql.exec(PHONE_PINS_SCHEMA);
      this.sql.exec(RETENTION_PASSES_SCHEMA);
      this.sql.exec(STORAGE_PURGES_SCHEMA);
      this.sql.exec(WABA_SUSPENSIONS_SCHEMA);
      this.sql.exec(WABA_RESTORES_SCHEMA);
      this.sql.exec(META_CHECK_STATE_SCHEMA);
      const secretClaimColumns = this.sql.exec("PRAGMA table_info(secret_claims)").toArray();
      for (const column of SECRET_CLAIMS_ADDED_COLUMNS) {
        if (!secretClaimColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE secret_claims ADD COLUMN ${column} INTEGER`);
        }
      }
      // Identity-plane link (docs/auth-tenancy-contract.md section 2): one Better
      // Auth organization <-> one Eccos account. PRIMARY KEY on organization_id +
      // UNIQUE on account_id enforce the one-to-one mapping at the storage layer;
      // the link is immutable - it is never re-pointed, only created or read.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS organization_accounts (
        organization_id TEXT PRIMARY KEY,
        account_id      TEXT NOT NULL UNIQUE,
        status          TEXT NOT NULL DEFAULT 'active',
        created_at      INTEGER NOT NULL
      );`);
      // NULL is the default and means keep forever (see `setConversationRetentionDays`).
      const accountColumns = this.sql.exec("PRAGMA table_info(accounts)").toArray();
      if (!accountColumns.some((row) => row.name === "conversation_retention_days")) {
        this.sql.exec("ALTER TABLE accounts ADD COLUMN conversation_retention_days INTEGER");
      }
      // connect_policy holds the BillingStatus; NULL follows CONNECT_POLICY_DEFAULT. The billing ids are stored, never interpreted.
      for (const column of ["connect_policy", "billing_customer_id", "billing_subscription_id"]) {
        if (!accountColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE accounts ADD COLUMN ${column} TEXT`);
        }
      }
      // The account's forwarding target: webhook_secret holds only an `ecs1.` envelope.
      // platform_return_origin: the one origin the platform's connect sessions return to.
      for (const column of ["webhook_url", "webhook_secret", "platform_return_origin"]) {
        if (!accountColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE accounts ADD COLUMN ${column} TEXT`);
        }
      }
      if (!accountColumns.some((row) => row.name === "platform_enabled_at")) addPlatformPermission(this.sql);
      // NULL, so off, for an account that predates it; set when one is created (see `setAccountNotices`).
      if (!accountColumns.some((row) => row.name === "notices_enabled_at")) {
        this.sql.exec("ALTER TABLE accounts ADD COLUMN notices_enabled_at INTEGER");
      }
      if (!accountColumns.some((row) => row.name === "connected_at")) addFunnelClock(this.sql);
      for (const [column, type] of Object.entries(SUSPENSION_COLUMNS)) {
        if (!accountColumns.some((row) => row.name === column)) this.sql.exec(`ALTER TABLE accounts ADD COLUMN ${column} ${type}`);
      }
      for (const [column, type] of Object.entries({ ...STORAGE_COLUMNS, ...HEALTH_DATA_COLUMNS })) {
        if (!accountColumns.some((row) => row.name === column)) this.sql.exec(`ALTER TABLE accounts ADD COLUMN ${column} ${type}`);
      }
      addImmediatePurge(this.sql);
      for (const [column, type] of [
        ["activated_at", "INTEGER"],
        ["warning_due_at", "INTEGER"],
        ["paused_reason", "TEXT"],
        ["early_access_ends_at", "INTEGER"],
        // Since when imported history goes to the webhook: set on new accounts, NULL (off) on those that predate it.
        ["history_enabled_at", "INTEGER"],
      ]) {
        if (!accountColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE accounts ADD COLUMN ${column} ${type}`);
        }
      }
      const wabaColumns = this.sql.exec("PRAGMA table_info(wabas)").toArray();
      if (!wabaColumns.some((row) => row.name === "status")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_error")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_error TEXT");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_attempts")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_attempts INTEGER NOT NULL DEFAULT 0");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_next_attempt_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_next_attempt_at INTEGER NOT NULL DEFAULT 0");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_lease_until")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_lease_until INTEGER");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_revision")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_revision INTEGER NOT NULL DEFAULT 0");
      }
      if (!wabaColumns.some((row) => row.name === "provisioning_fingerprint")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioning_fingerprint TEXT");
      }
      // NULL means never read; 0 means Meta says it never expires.
      for (const column of ["token_expires_at", "token_data_access_expires_at", "token_rejected_at", "token_alert_lost"]) {
        if (!wabaColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE wabas ADD COLUMN ${column} INTEGER`);
        }
      }
      if (!wabaColumns.some((row) => row.name === "provisioned_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN provisioned_at INTEGER");
      }
      // Coexistence obligations (eccos-vss). Rows written before this existed
      // default to `standard`/`not_applicable`: a WABA that predates the column
      // is never retro-fitted with a 24-hour clock that already ran out, which
      // would fail every one of them at once. Reconnecting through Embedded
      // Signup is what records a real coexistence onboarding and its deadline.
      if (!wabaColumns.some((row) => row.name === "onboarding_type")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN onboarding_type TEXT NOT NULL DEFAULT 'standard'");
      }
      // Null on every existing row, which is exactly right: nothing has been
      // verified yet, and a WABA registered before this column existed is a
      // WABA whose asserted coexistence was never checked against Meta.
      if (!wabaColumns.some((row) => row.name === "coexistence_verified_type")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN coexistence_verified_type TEXT");
      }
      if (!wabaColumns.some((row) => row.name === "coexistence_sync_status")) {
        this.sql.exec(
          "ALTER TABLE wabas ADD COLUMN coexistence_sync_status TEXT NOT NULL DEFAULT 'not_applicable'",
        );
      }
      if (!wabaColumns.some((row) => row.name === "coexistence_sync_deadline_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN coexistence_sync_deadline_at INTEGER");
      }
      if (!wabaColumns.some((row) => row.name === "coexistence_sync_error")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN coexistence_sync_error TEXT");
      }
      if (!wabaColumns.some((row) => row.name === "contacts_sync_started_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN contacts_sync_started_at INTEGER");
      }
      if (!wabaColumns.some((row) => row.name === "contacts_sync_request_id")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN contacts_sync_request_id TEXT");
      }
      if (!wabaColumns.some((row) => row.name === "history_sync_started_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN history_sync_started_at INTEGER");
      }
      if (!wabaColumns.some((row) => row.name === "history_sync_request_id")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN history_sync_request_id TEXT");
      }
      for (const [column, type] of Object.entries({ ...DISCONNECT_COLUMNS, ...CAPABILITY_COLUMNS, ...BULK_PAUSE_COLUMNS })) {
        if (!wabaColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE wabas ADD COLUMN ${column} ${type}`);
        }
      }
      for (const column of ["reference", "session_id", "session_reference", "reprovision", "owner_business_id", "owner_business_name"]) {
        if (!wabaColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE wabas ADD COLUMN ${column} TEXT`);
        }
      }
      if (!wabaColumns.some((row) => row.name === "last_connected_at")) {
        this.sql.exec("ALTER TABLE wabas ADD COLUMN last_connected_at INTEGER");
        this.sql.exec("UPDATE wabas SET last_connected_at = provisioned_at");
      }
      addNeverConnected(this.sql);
      this.sql.exec("CREATE INDEX IF NOT EXISTS idx_wabas_account_reference ON wabas (account_id, reference)");
      const stateColumns = this.sql.exec("PRAGMA table_info(connect_states)").toArray();
      if (!stateColumns.some((row) => row.name === "redirect_uri")) {
        this.sql.exec("ALTER TABLE connect_states ADD COLUMN redirect_uri TEXT");
      }
      for (const [column, type] of [
        ["return_to", "TEXT"],
        ["session_id", "TEXT"],
        ["reference", "TEXT"],
        ["consumed_at", "INTEGER"],
      ]) {
        if (!stateColumns.some((row) => row.name === column)) {
          this.sql.exec(`ALTER TABLE connect_states ADD COLUMN ${column} ${type}`);
        }
      }
      this.sql.exec(`CREATE INDEX IF NOT EXISTS idx_wabas_provisioning
        ON wabas (status, provisioning_next_attempt_at);`);
      // Fail-closed cut-over for rows predating token encryption: quarantine,
      // never migrate — there is no plaintext read path.
      quarantineUnsealedWabas(this.sql);
    });
  }

  /** The one place a stored envelope is opened. Every caller that needs the
   * plaintext token goes through here, so the crypto never spreads out into
   * the routes, the RPC entrypoint, or the provisioning loop. */
  private async decryptStoredToken(
    accountId: string,
    wabaId: string,
    stored: unknown,
  ): Promise<string> {
    if (typeof stored !== "string" || stored === "") {
      throw new Error(`WABA "${wabaId}" has no stored meta access token`);
    }
    if (!stored.startsWith(SEALED_TOKEN_PREFIX)) {
      throw new Error(`WABA "${wabaId}": ${UNSEALED_TOKEN_ERROR}`);
    }
    const secret = requireTokenEncryptionKey(this.env);
    return openToken(secret, wabaTokenAad(accountId, wabaId), stored);
  }

  async createAccount(
    input: { accountId?: string; name?: string } = {},
  ): Promise<CreateAccountResult> {
    const accountId = validateAccountId(input.accountId ?? newId("acc"));
    const name = validateLabel(input.name ?? null, "name") ?? "";
    const createdAt = Date.now();
    const apiKey = newApiKey();
    const keyId = newId("key");
    const hash = await sha256Hex(apiKey);

    // The existence check lives inside the transaction so two concurrent
    // `createAccount` calls for the same id cannot both pass the pre-check.
    this.ctx.storage.transactionSync(() => {
      const existing = this.sql
        .exec("SELECT 1 FROM accounts WHERE account_id = ?", accountId)
        .toArray();
      if (existing.length > 0)
        throw new Error(`account "${accountId}" already exists`);
      this.sql.exec(
        "INSERT INTO accounts (account_id, name, created_at, notices_enabled_at, history_enabled_at) VALUES (?, ?, ?, ?, ?)",
        accountId,
        name,
        createdAt,
        createdAt,
        createdAt,
      );
      this.sql.exec(
        "INSERT INTO api_keys (key_id, account_id, label, hash, created_at, revoked_at) VALUES (?, ?, NULL, ?, ?, NULL)",
        keyId,
        accountId,
        hash,
        createdAt,
      );
    });

    return { account: { accountId, name, createdAt }, apiKey, keyId };
  }

  async issueApiKey(
    accountId: string,
    label?: string,
  ): Promise<IssueApiKeyResult> {
    const id = this.requireAccount(accountId);
    const cleanLabel = validateLabel(label ?? null, "label");
    const apiKey = newApiKey();
    const keyId = newId("key");
    const hash = await sha256Hex(apiKey);
    this.sql.exec(
      "INSERT INTO api_keys (key_id, account_id, label, hash, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)",
      keyId,
      id,
      cleanLabel,
      hash,
      Date.now(),
    );
    return { keyId, apiKey };
  }

  /** Returns true only when the key existed, was owned by `accountId`, and was
   * not already revoked. */
  revokeApiKey(accountId: string, keyId: string): boolean {
    const id = this.requireAccount(accountId);
    const revoked = this.sql
      .exec(
        "UPDATE api_keys SET revoked_at = ? WHERE key_id = ? AND account_id = ? AND revoked_at IS NULL RETURNING key_id",
        Date.now(),
        keyId,
        id,
      )
      .toArray();
    return revoked.length > 0;
  }

  /** The workspace's conversation retention in days; null keeps them forever. */
  getConversationRetentionDays(accountId: string): number | null {
    return this.conversationRetentionOf(this.requireAccount(accountId));
  }

  /** The retention of the account whose data a WABA's gateway holds, asked on its retention tick: `dataOwner`, else
   * the one that removed it, else the registered one. Null, so the caller deletes nothing, unless the registry or the
   * removal names that account: one workspace's window never prunes another's. */
  getConversationRetentionDaysForWaba(wabaId: string, dataOwner: string | null = null): { days: number | null } | null {
    const id = validateWabaId(wabaId, "wabaId");
    const registered = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", id).toArray()[0]?.account_id ?? null;
    const removed = removedOwnerOf(this.sql, id);
    const row = this.sql
      .exec(
        "SELECT conversation_retention_days AS days FROM accounts WHERE account_id = ? AND account_id IN (?, ?)",
        dataOwner ?? removed ?? registered,
        removed,
        registered,
      )
      .toArray()[0];
    return row ? { days: (row.days as number | null) ?? null } : null;
  }

  /** The plaintext Meta token of a WABA, for its gateway's media downloads on the alarm.
   * Asked by the WABA's own Durable Object by name, so no account id is needed.
   * Null for a WABA the control plane does not know. The token is never stored in the gateway object. */
  async getMetaAccessTokenForWaba(wabaId: string): Promise<string | null> {
    const id = validateWabaId(wabaId, "wabaId");
    const row = this.sql
      .exec("SELECT account_id, meta_access_token FROM wabas WHERE waba_id = ?", id)
      .toArray()[0];
    if (!row) return null;
    return this.decryptStoredToken(row.account_id as string, id, row.meta_access_token);
  }

  /**
   * As {@link getMetaAccessTokenForWaba}, for a broadcast or scheduled send: a suspended account,
   * a suspended WABA, a status that blocks sends and a bulk pause each get their code, and a number
   * whose sending is not verified a hold. Running broadcasts and scheduled sends wait on the four codes.
   */
  async getBulkSendTokenForWaba(
    wabaId: string,
  ): Promise<string | typeof ACCOUNT_SUSPENDED | typeof WABA_SUSPENDED | typeof SUBSCRIPTION_REQUIRED | "bulk_paused" | BulkHold | null> {
    const id = validateWabaId(wabaId, "wabaId");
    const row = this.sql
      .exec("SELECT account_id, status, send_state, send_block_code, bulk_pause_reason FROM wabas WHERE waba_id = ?", id)
      .toArray()[0];
    // Scheduled sends wait (and expire); a broadcast halts as "no longer connected".
    if (row?.status === "disconnected") return null;
    if (row && suspensionOf(this.sql, row.account_id as string)) return ACCOUNT_SUSPENDED;
    if (row && wabaSuspensionOf(this.sql, id)) return WABA_SUSPENDED;
    if (row && blocksSends(this.billingStatusOf(row.account_id as string))) return SUBSCRIPTION_REQUIRED;
    if (isBulkPauseReason(row?.bulk_pause_reason)) return "bulk_paused";
    const refused = row && bulkRefusal(isSendState(row.send_state) ? row.send_state : "unverified");
    if (refused) return { refused, blockCode: (row.send_block_code as string | null) ?? null };
    return this.getMetaAccessTokenForWaba(id);
  }

  /** The data plane's evidence about what the WABA can do (`capability-store.ts`). */
  recordWabaCapabilities(
    wabaId: string,
    evidence: CapabilityEvidence,
  ): { known: KnownCapabilities; verified: boolean } | null {
    return recordCapabilityEvidence(this.sql, validateWabaId(wabaId, "wabaId"), evidence);
  }

  /** Every WABA with its stored capabilities, for the operator's backfill review. */
  listWabaCapabilities(): WabaCapabilityRow[] {
    return this.sql
      .exec(`SELECT account_id, waba_id, status, ${CAPABILITY_COLUMN_LIST}, ${COEXISTENCE_COLUMNS} FROM wabas ORDER BY waba_id`)
      .toArray()
      .map((row) => {
        const coexistence = coexistenceOf(row);
        return {
          accountId: row.account_id as string,
          wabaId: row.waba_id as string,
          status: row.status as ProvisioningStatus,
          capabilities: capabilitiesOf(row, coexistence),
          coexistenceRefused: coexistenceSuspect(coexistence),
        };
      });
  }

  /** Every active WABA with its account's organization and billing status, for the operator's usage read. */
  listActiveWabaOwners(): UsageOwner[] {
    return this.sql
      .exec(
        `SELECT w.account_id, w.waba_id, a.webhook_url FROM wabas w LEFT JOIN accounts a ON a.account_id = w.account_id
         WHERE w.status = 'active' ORDER BY w.waba_id`,
      )
      .toArray()
      .map((row) => {
        const accountId = row.account_id as string;
        return {
          accountId,
          wabaId: row.waba_id as string,
          accountWebhook: row.webhook_url !== null,
          organizationId: this.organizationOf(accountId),
          billingStatus: this.billingStatusOf(accountId),
        };
      });
  }

  /** The operator's backfill: the same evidence path as the data plane's, plus the coexistence hint. */
  applyWabaCapabilities(wabaId: string, evidence: CapabilityEvidence, suspect: boolean): KnownCapabilities | null {
    const id = validateWabaId(wabaId, "wabaId");
    return this.ctx.storage.transactionSync(() => {
      const recorded = recordCapabilityEvidence(this.sql, id, evidence);
      if (suspect) markSendSuspect(this.sql, id, true);
      return recorded?.known ?? null;
    });
  }

  /**
   * What one drain of the WABA needs, in one read: who owns it, whether it is operational,
   * the account a pending removal names, whether billing holds forwarding (the rule that
   * blocks sends), the account's forwarding target, and whether imported history goes to it and from which window.
   */
  async forwardingRoute(wabaId: string): Promise<ForwardingRoute> {
    const id = validateWabaId(wabaId, "wabaId");
    const removedOwner = removedOwnerOf(this.sql, id);
    const row = this.sql
      .exec(
        `SELECT w.account_id, w.status, w.created_at, w.never_connected, w.last_connected_at, a.webhook_url, a.webhook_secret,
                a.history_enabled_at, a.conversation_retention_days
         FROM wabas w LEFT JOIN accounts a ON a.account_id = w.account_id WHERE w.waba_id = ?`,
        id,
      )
      .toArray()[0];
    if (!row) {
      return {
        owner: null,
        operational: false,
        removedOwner,
        registration: null,
        held: false,
        target: null,
        historyEnabled: false,
        retentionDays: null,
        storage: null,
      };
    }
    const owner = row.account_id as string;
    const url = (row.webhook_url as string | null) ?? null;
    return {
      owner,
      operational: row.status === "active" || row.status === "disconnected",
      removedOwner,
      registration: registrationOf(row),
      held: this.forwardingHeld(owner),
      target: url === null ? null : { url, secret: await this.openWebhookSecret(owner, row.webhook_secret) },
      historyEnabled: row.history_enabled_at !== null,
      retentionDays: row.conversation_retention_days as number | null,
      storage: storageOf(this.sql, owner),
    };
  }

  /** The account's forwarding target as the console sees it: the secret never leaves. */
  accountWebhook(accountId: string): AccountWebhook {
    const id = this.requireAccount(accountId);
    const row = this.sql.exec("SELECT webhook_url, webhook_secret, notices_enabled_at, history_enabled_at FROM accounts WHERE account_id = ?", id).one();
    return {
      url: (row.webhook_url as string | null) ?? null,
      hasSecret: row.webhook_secret !== null,
      notices: row.notices_enabled_at !== null,
      history: row.history_enabled_at !== null,
    };
  }

  /** The account's own preference, for the notices queued from now on (`queueNotice`). It grants nothing else. */
  setAccountNotices(accountId: string, enabled: boolean): boolean {
    const id = this.requireAccount(accountId);
    this.sql.exec(
      "UPDATE accounts SET notices_enabled_at = CASE WHEN ? THEN COALESCE(notices_enabled_at, ?) END WHERE account_id = ?",
      enabled ? 1 : 0,
      Date.now(),
      id,
    );
    return enabled;
  }

  /**
   * Writes the account's forwarding target, with `SetSubscriberConfigInput`'s meaning per
   * field; `url` arrives validated (`GatewayRPC.setAccountWebhook`). Returns whether anything
   * changed, the URL there was, and the account's WABAs to wake: saved as it was, a target gets a fresh try too.
   */
  async setAccountWebhook(
    accountId: string,
    input: SetSubscriberConfigInput,
  ): Promise<{ changed: boolean; before: string | null; wabaIds: string[] }> {
    const id = this.requireAccount(accountId);
    if (typeof input.secret === "string" && input.secret.trim() === "") {
      throw new Error("invalid subscriber secret: pass null to clear it, never an empty string");
    }
    const stored = this.sql.exec("SELECT webhook_url, webhook_secret FROM accounts WHERE account_id = ?", id).one();
    const storedSecret = await this.openWebhookSecret(id, stored.webhook_secret);
    const secret = input.secret === undefined ? storedSecret : input.secret;
    const before = (stored.webhook_url as string | null) ?? null;
    const wabaIds = this.wabaIdsOf(id);
    if (input.url === before && secret === storedSecret) return { changed: false, before, wabaIds };
    const sealed = secret === null ? null : await sealToken(requireTokenEncryptionKey(this.env), accountWebhookAad(id), secret);
    this.sql.exec("UPDATE accounts SET webhook_url = ?, webhook_secret = ? WHERE account_id = ?", input.url, sealed, id);
    return { changed: true, before, wabaIds };
  }

  /** The account's own preference, as `setAccountNotices`. Returns what it was, and the WABAs to start, which is all of them
   * when it is on: turned on again, it retries what the subscriber did not take. */
  setAccountHistory(accountId: string, enabled: boolean): { before: boolean; wabaIds: string[] } {
    const id = this.requireAccount(accountId);
    const before = this.sql.exec("SELECT history_enabled_at FROM accounts WHERE account_id = ?", id).one().history_enabled_at !== null;
    this.sql.exec(
      "UPDATE accounts SET history_enabled_at = CASE WHEN ? THEN COALESCE(history_enabled_at, ?) END WHERE account_id = ?",
      enabled ? 1 : 0,
      Date.now(),
      id,
    );
    return { before, wabaIds: enabled ? this.wabaIdsOf(id) : [] };
  }

  private wabaIdsOf(accountId: string): string[] {
    return this.sql
      .exec("SELECT waba_id FROM wabas WHERE account_id = ? ORDER BY waba_id", accountId)
      .toArray()
      .map((row) => row.waba_id as string);
  }

  private async openWebhookSecret(accountId: string, stored: unknown): Promise<string | null> {
    if (typeof stored !== "string") return null;
    return openToken(requireTokenEncryptionKey(this.env), accountWebhookAad(accountId), stored);
  }

  /** The account's WABAs, and whether its forwarding is still held (`suspended` says when by the operator): what a replay needs. */
  forwardingScope(accountId: string): { held: boolean; suspended: boolean; wabaIds: string[]; storage: StorageStamp } {
    const id = this.requireAccount(accountId);
    return {
      held: this.forwardingHeld(id),
      suspended: suspensionOf(this.sql, id) !== null,
      wabaIds: this.wabaIdsOf(id),
      storage: storageOf(this.sql, id),
    };
  }

  /** Billing that blocks sends, or the operator's suspension, holds the account's forwarding. */
  private forwardingHeld(accountId: string): boolean {
    return suspensionOf(this.sql, accountId) !== null || blocksSends(this.billingStatusOf(accountId));
  }

  /**
   * Meta rejected the WABA's token (Graph error 190): alerts the operator the first time only.
   * Nothing is claimed while ops alerts are off. The WABA is claimed before the alert, and the
   * post is one attempt, never retried (ops-alert contract).
   */
  async reportRejectedToken(wabaId: string, fingerprint: string): Promise<"sent" | "already" | "stale" | "disabled" | "failed"> {
    const id = validateWabaId(wabaId, "wabaId");
    if (!opsAlertsEnabled(this.env)) return "disabled";
    const stored = this.sql.exec("SELECT account_id, meta_access_token FROM wabas WHERE waba_id = ?", id).toArray()[0];
    if (!stored) return "stale";
    try {
      const current = await this.decryptStoredToken(stored.account_id as string, id, stored.meta_access_token);
      if ((await tokenFingerprint(current)) !== fingerprint) return "stale";
    } catch {
      return "stale";
    }
    const row = this.sql
      .exec(
        `UPDATE wabas SET token_rejected_at = ? WHERE waba_id = ? AND meta_access_token = ? AND token_rejected_at IS NULL
         RETURNING account_id`,
        Date.now(),
        id,
        stored.meta_access_token as string,
      )
      .toArray()[0];
    if (!row) return "already";
    const sent = await sendOpsAlert(this.env, "Eccos: Meta rejected a WABA token (Graph error 190)", {
      accountId: row.account_id as string,
      wabaId: id,
    });
    return sent === "sent" ? "sent" : "failed";
  }

  /** Queues Meta's template status change as a notice to the WABA's owner, when it gets notices (`queueNotice`). Returns whether it queued. */
  async queueTemplateStatus(wabaId: string, notice: Extract<PlatformNotice, { type: "template_status" }>): Promise<boolean> {
    const id = validateWabaId(wabaId, "wabaId");
    const row = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", id).toArray()[0];
    const queued = row !== undefined && queueNotice(this.sql, row.account_id as string, id, notice);
    if (queued) await this.deliverWabaNotices(id);
    return queued;
  }

  /** The data plane saw Meta's error 368 on one of the WABA's own sends at `at` (`capability-evidence.ts`). */
  async recordBulkPause368(wabaId: string, at: number): Promise<void> {
    const id = validateWabaId(wabaId, "wabaId");
    const accountId = pauseFor368(this.sql, id, at);
    if (accountId) await this.reportBulkPause(id, accountId, "paused", "meta_368", "send");
  }

  /**
   * The daily check's Graph read of the WABA's numbers (`meta-check.ts`): stores quality and
   * Cloud API phone status, pauses or lifts `quality_red`, disconnects as `coexistence_lapsed`
   * when every registered phone dropped twice in a row, and reactivates when one returns.
   */
  async recordWabaQuality(accountId: string, wabaId: string, read: PhoneQualityRead[]): Promise<"disconnected" | "reinstated" | "held" | null> {
    const id = validateWabaId(wabaId, "wabaId");
    if (!this.ownsWaba(accountId, id)) return null;
    const now = Date.now();
    let queued = false;
    const { pauseChange, statusChange } = this.ctx.storage.transactionSync(() => {
      const current = this.sql.exec("SELECT status FROM wabas WHERE waba_id = ?", id).toArray()[0]?.status as string | undefined;
      const ratings = storeQuality(this.sql, id, read, now);
      const { status, held } = storePhoneStatus(this.sql, id, read, now);
      let statusChange: "disconnected" | "reinstated" | "held" | null = held ? "held" : null;
      if (status === "all_dropped") {
        const owner = markDisconnected(this.sql, id, "coexistence_lapsed", null, now);
        if (owner) {
          queued = queueNotice(this.sql, owner, id, { type: "waba_disconnected", at: now, reason: "coexistence_lapsed" });
          statusChange = "disconnected";
        }
      } else if (status === "has_connected") {
        const revive = this.mayRevive(accountId, phonesOf(id, this.sql).length);
        const owner = reinstateCoexistenceLapsed(this.sql, id, now, revive);
        if (owner) {
          queued = queueConnected(this.sql, id, now, false);
          statusChange = "reinstated";
        }
      }
      const shouldPause = statusChange === "reinstated" || (current === "active" && statusChange !== "disconnected");
      const pauseChange = shouldPause ? applyQualityPause(this.sql, id, ratings, now) : null;
      return { pauseChange, statusChange };
    });
    if (queued) await this.deliverWabaNotices(id);
    if (pauseChange) await this.reportBulkPause(id, accountId, pauseChange, "quality_red", "meta_check");
    return statusChange;
  }

  /** Keeps, for the WABA's numbers, whether Meta's business category is health (`health-data.ts`). */
  recordHealthCategories(accountId: string, wabaId: string, read: HealthCategoryRead[]): void {
    const id = validateWabaId(wabaId, "wabaId");
    if (this.ownsWaba(accountId, id)) storeHealthCategories(this.sql, id, read);
  }

  /** Keeps the portfolio Meta says owns the WABA; null (an unanswered read) keeps what was known. */
  recordWabaOwner(accountId: string, wabaId: string, owner: OwnerBusiness | null): void {
    const id = validateWabaId(wabaId, "wabaId");
    if (!owner || !this.ownsWaba(accountId, id)) return;
    this.sql.exec("UPDATE wabas SET owner_business_id = ?, owner_business_name = ? WHERE waba_id = ?", owner.id, owner.name, id);
  }

  /** Operator-only: lifts the WABA's bulk pause, whatever its reason; null when no WABA has the id. */
  async liftBulkPause(wabaId: string): Promise<BulkPauseLift | null> {
    const id = validateWabaId(wabaId, "wabaId");
    const owner = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", id).toArray()[0]?.account_id as string | undefined;
    const lift = liftPause(this.sql, id, Date.now());
    if (lift?.lifted && owner) await this.reportBulkPause(id, owner, "lifted", lift.lifted, "operator");
    return lift;
  }

  /** The WABA's bulk pause and its numbers' quality, for `GET /v1/wabas/{wabaId}/health`. */
  wabaReputation(wabaId: string): { bulkPause: BulkPause | null; quality: PhoneQuality[] | null } {
    const id = validateWabaId(wabaId, "wabaId");
    const row = this.sql.exec("SELECT bulk_pause_reason, bulk_pause_at FROM wabas WHERE waba_id = ?", id).toArray()[0];
    return { bulkPause: row ? bulkPauseOf(row) : null, quality: qualityOf(this.sql, id) };
  }

  /** Logs a bulk pause change (ids and enums only) and alerts the operator. */
  private async reportBulkPause(
    wabaId: string,
    accountId: string,
    change: "paused" | "lifted",
    reason: BulkPauseReason,
    source: "send" | "meta_check" | "operator",
  ): Promise<void> {
    const event = change === "paused" ? "bulk_paused" : "bulk_pause_lifted";
    console.log(JSON.stringify({ level: change === "paused" ? "warn" : "info", area: "bulk-pause", event, accountId, wabaId, reason, source }));
    await sendOpsAlert(this.env, `Eccos: bulk sends ${change} (${reason}, by ${source})`, { accountId, wabaId });
  }

  /**
   * Operator-only: suspends the account under a reason code, or lifts the suspension with null.
   * Billing never reads or writes it (`account-suspension.ts`).
   */
  setAccountSuspension(accountId: string, reason: string | null): { reason: string; at: number } | null {
    const id = this.requireAccount(accountId);
    const code = validateSuspensionReason(reason);
    this.sql.exec(
      "UPDATE accounts SET suspended_reason = ?, suspended_at = ? WHERE account_id = ?",
      code,
      code === null ? null : Date.now(),
      id,
    );
    const event = code === null ? "account_unsuspended" : "account_suspended";
    console.log(JSON.stringify({ level: "warn", area: "suspension", event, accountId: id, reason: code }));
    return suspensionOf(this.sql, id);
  }

  accountSuspension(accountId: string): { reason: string; at: number } | null {
    return suspensionOf(this.sql, validateAccountId(accountId));
  }

  /**
   * Operator-only: suspends one WABA under a reason code, connected or not, or lifts it with null
   * (`waba-suspension.ts`). The owner, when it gets notices, is told only when the WABA becomes
   * suspended or stops being it: repeating the state changes nothing, another reason only replaces the code.
   */
  async setWabaSuspension(wabaId: string, reason: string | null): Promise<{ reason: string; at: number } | null> {
    const id = validateWabaId(wabaId, "wabaId");
    const code = validateSuspensionReason(reason);
    const before = wabaSuspensionOf(this.sql, id);
    if ((before?.reason ?? null) === code) return before;
    const now = Date.now();
    const queued = this.ctx.storage.transactionSync(() => {
      storeWabaSuspension(this.sql, id, code, now);
      const owner = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", id).toArray()[0]?.account_id as string | undefined;
      if (!owner || (before && code)) return false;
      return queueNotice(this.sql, owner, id, { type: code ? "waba_suspended" : "waba_unsuspended", at: now });
    });
    const event = code ? "waba_suspended" : "waba_unsuspended";
    console.log(JSON.stringify({ level: "warn", area: "suspension", event, wabaId: id, reason: code ?? before?.reason }));
    if (queued) await this.deliverWabaNotices(id);
    return wabaSuspensionOf(this.sql, id);
  }

  /** Stores the retention and returns it. */
  setConversationRetentionDays(accountId: string, days: number | null): number | null {
    const id = this.requireAccount(accountId);
    const value = validateConversationRetentionDays(days);
    requireHealthWindow(this.sql, id, value);
    this.sql.exec(
      "UPDATE accounts SET conversation_retention_days = ? WHERE account_id = ?",
      value,
      id,
    );
    return value;
  }

  healthData(accountId: string): HealthDataState {
    return healthDataOf(this.sql, this.requireAccount(accountId));
  }

  /** Stores the answer and the window it sets, both or neither; returns the stored window. */
  setHealthData(accountId: string, answer: HealthDataAnswer): number | null {
    const id = this.requireAccount(accountId);
    const retentionDays = validateConversationRetentionDays(answer.retentionDays);
    return this.ctx.storage.transactionSync(() => storeHealthData(this.sql, id, { ...answer, retentionDays }));
  }

  storageMode(accountId: string): StorageModeState {
    return storageModeState(this.sql, this.requireAccount(accountId));
  }

  /** Changes the mode and notes what is to be purged (`storage-mode.ts`); null when it already was `mode`. */
  changeStorageMode(accountId: string, mode: StorageMode): StorageModeChange | null {
    const id = this.requireAccount(accountId);
    return this.ctx.storage.transactionSync(() => changeStorageMode(this.sql, id, mode));
  }

  claimStoragePurges(limit: number, accountId: string | null): StoragePurge[] {
    return claimStoragePurges(this.sql, limit, accountId);
  }

  settleStoragePurge(wabaId: string, storage: StorageStamp, done: boolean): void {
    settlePurge(this.sql, validateWabaId(wabaId, "wabaId"), storage, done);
  }

  private conversationRetentionOf(accountId: string): number | null {
    const row = this.sql
      .exec("SELECT conversation_retention_days AS days FROM accounts WHERE account_id = ?", accountId)
      .toArray()[0];
    return (row?.days as number | null) ?? null;
  }

  private billingStatusOf(accountId: string): BillingStatus {
    const row = this.sql.exec("SELECT connect_policy FROM accounts WHERE account_id = ?", accountId).toArray()[0];
    return effectiveBillingStatus(row?.connect_policy, this.env.CONNECT_POLICY_DEFAULT);
  }

  /**
   * What `mayAddNumber` counts: every number the account has except those on a disconnected
   * WABA, which give back the slot they held. Pending and failed ones still hold theirs.
   */
  private numbersOf(accountId: string): number {
    return Number(
      this.sql
        .exec(
          "SELECT COUNT(*) AS n FROM phones p JOIN wabas w ON w.waba_id = p.waba_id WHERE w.account_id = ? AND w.status != 'disconnected'",
          accountId,
        )
        .one().n,
    );
  }

  /**
   * Whether a disconnected WABA may come back with `phones` numbers. They count as numbers added
   * where the count decides (`setup`); a status that adds none still reconnects its own.
   */
  private mayRevive(accountId: string, phones: number): boolean {
    const status = this.billingStatusOf(accountId);
    return !mayAddNumber(status, 0) || mayAddNumber(status, this.numbersOf(accountId) + Math.max(phones, 1) - 1);
  }

  private funnelOf(accountId: string): AccountFunnel {
    const status = this.billingStatusOf(accountId);
    const on = this.billingOn();
    return funnelOf(this.funnelRow(accountId), on && status === "setup", status === "paused");
  }

  private canAddNumber(accountId: string): boolean {
    return mayAddNumber(this.billingStatusOf(accountId), this.numbersOf(accountId));
  }

  /**
   * Keeps every WABA and phone the account already has, so it can be re-registered,
   * and each new phone only while `mayAddNumber` allows one more (a `setup` account
   * gets its first). A disconnected WABA's phones count as new where the count decides
   * (`mayRevive`), including the stored ones it keeps (all of them on a handoff naming
   * none, the unnamed ones too where `keepsUnnamed`); a stored phone refused is removed.
   * Runs inside the registration transaction. Throws when nothing is left to register.
   */
  private refuseNewNumbers(
    prepared: PreparedWaba[],
    keepsUnnamed: boolean,
  ): { kept: PreparedWaba[]; refused: Map<string, PhoneRecord[]> } {
    const refused = new Map<string, PhoneRecord[]>();
    const counts = new Map<string, number>();
    let refusedAny = false;
    const kept = prepared.filter((item) => {
      const status = this.billingStatusOf(item.accountId);
      let count = counts.get(item.accountId) ?? this.numbersOf(item.accountId);
      const owned = this.sql
        .exec("SELECT status FROM wabas WHERE waba_id = ? AND account_id = ?", item.wabaId, item.accountId)
        .toArray()[0];
      const reviving = owned?.status === "disconnected" && mayAddNumber(status, 0);
      const stored = reviving ? phonesOf(item.wabaId, this.sql) : [];
      // A handoff naming no phone brings back all the ones the WABA has, or none of them.
      const keptWhole = item.phones.length === 0 ? stored.length : 0;
      if ((!owned || reviving) && !mayAddNumber(status, count + Math.max(keptWhole, 1) - 1)) {
        refusedAny = true;
        return false;
      }
      count += keptWhole;
      const named = new Set(item.phones.map((phone) => phone.phoneNumberId));
      const unnamed = keepsUnnamed && item.phones.length > 0 ? stored.filter((phone) => !named.has(phone.phoneNumberId)) : [];
      const has = (phone: PhoneRecord) =>
        this.sql
          .exec(
            "SELECT 1 FROM phones p JOIN wabas w ON w.waba_id = p.waba_id WHERE p.phone_number_id = ? AND w.account_id = ?",
            phone.phoneNumberId,
            item.accountId,
          )
          .toArray().length > 0;
      const refusedPhones: PhoneRecord[] = [];
      const admit = (phone: PhoneRecord) => {
        if (!reviving && has(phone)) return true;
        if (!mayAddNumber(status, count)) {
          refusedPhones.push(phone);
          return false;
        }
        count += 1;
        return true;
      };
      item.phones = item.phones.filter(admit);
      unnamed.forEach(admit);
      for (const phone of refusedPhones) {
        this.sql.exec("DELETE FROM phones WHERE waba_id = ? AND phone_number_id = ?", item.wabaId, phone.phoneNumberId);
      }
      counts.set(item.accountId, count);
      if (refusedPhones.length > 0) {
        refusedAny = true;
        refused.set(item.wabaId, refusedPhones);
      }
      return true;
    });
    if (kept.length === 0 && refusedAny) throw new Error(SUBSCRIPTION_REQUIRED_ERROR);
    return { kept, refused };
  }

  getAccountBilling(accountId: string): AccountBilling | null {
    const id = validateAccountId(accountId);
    const row = this.sql
      .exec(
        "SELECT connect_policy, billing_customer_id, billing_subscription_id FROM accounts WHERE account_id = ?",
        id,
      )
      .toArray()[0];
    if (!row) return null;
    return {
      billingStatus: effectiveBillingStatus(row.connect_policy, this.env.CONNECT_POLICY_DEFAULT),
      explicitStatus: isBillingStatus(row.connect_policy),
      customerId: (row.billing_customer_id as string | null) ?? null,
      subscriptionId: (row.billing_subscription_id as string | null) ?? null,
    };
  }

  setAccountBilling(accountId: string, billing: AccountBillingInput): AccountBilling {
    const id = this.requireAccount(accountId);
    if (!isBillingStatus(billing.billingStatus)) throw new Error(`invalid billingStatus: ${String(billing.billingStatus)}`);
    const stored = this.getAccountBilling(id) as AccountBilling;
    if (billing.ifSubscriptionId !== undefined && billing.ifSubscriptionId !== stored.subscriptionId) return stored;
    this.sql.exec(
      "UPDATE accounts SET connect_policy = ?, billing_customer_id = ?, billing_subscription_id = ? WHERE account_id = ?",
      billing.billingStatus,
      billing.customerId || stored.customerId,
      billing.subscriptionId === undefined ? stored.subscriptionId : billing.subscriptionId || null,
      id,
    );
    // A funnel account's first payment; a legacy account moving to `active` is not one.
    const paid = billing.billingStatus === "active" && !["active", "past_due", "cancelled"].includes(stored.billingStatus);
    if (paid && this.funnelRow(id).connected_at) {
      funnelEvent("paid", id, this.organizationOf(id), { from: stored.billingStatus });
    }
    const updated = this.getAccountBilling(id) as AccountBilling;
    const cancelledNow =
      updated.billingStatus === "cancelled" &&
      (stored.billingStatus !== "cancelled" || stored.subscriptionId !== updated.subscriptionId);
    if (cancelledNow && updated.subscriptionId && this.billingOn()) {
      const kind = `cancelled:${updated.subscriptionId}`;
      // Undone and repeated: the delay starts again. An undo itself touches nothing: the console asks Creem before it sends.
      this.sql.exec("DELETE FROM funnel_mail WHERE account_id = ? AND kind = ? AND sent_at IS NULL", id, kind);
      this.queueFunnelMail(id, { kind: "cancelled", subscriptionId: updated.subscriptionId }, kind);
    }
    return updated;
  }

  private billingOn(): boolean {
    return this.env.CONNECT_POLICY_DEFAULT === "closed";
  }

  private funnelRow(accountId: string): FunnelRow {
    return this.sql
      .exec(`SELECT ${FUNNEL_COLUMNS} FROM accounts WHERE account_id = ?`, accountId)
      .one() as unknown as FunnelRow;
  }

  /** Starts the funnel clock of an account that just got its first number. Inside the caller's transaction. */
  private markConnected(accountId: string, at: number): void {
    this.sql.exec("UPDATE accounts SET connected_at = ? WHERE account_id = ? AND connected_at IS NULL", at, accountId);
  }

  /**
   * The account behind `wabaId` activated at `at` (funnel.ts): the data plane reports its
   * first 2xx forward or first own send Meta delivered. Only the first report of an account
   * whose clock runs is kept; a legacy account never activates. A timed one gets its
   * `activated` email right away, or from the next cron tick if that fails.
   */
  async recordActivation(wabaId: string, at: number, trigger: ActivationTrigger): Promise<void> {
    const row = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", validateWabaId(wabaId, "wabaId")).toArray()[0];
    if (!row) return;
    const accountId = row.account_id as string;
    const changed = this.sql.exec(
      // The never-activated warning no longer applies: the window gets its own.
      "UPDATE accounts SET activated_at = ?, warning_due_at = NULL WHERE account_id = ? AND activated_at IS NULL AND connected_at > 0",
      at,
      accountId,
    ).rowsWritten;
    if (changed === 0) return;
    // A queued "nothing went through yet" email is no longer true: dropped unsent, as a stale one is.
    this.sql.exec(
      "UPDATE funnel_mail SET sent_at = 0 WHERE account_id = ? AND sent_at IS NULL AND kind IN ('activation_nudge', 'never_activated_warning')",
      accountId,
    );
    funnelEvent("activated", accountId, this.organizationOf(accountId), { wabaId, trigger });
    if (this.billingOn() && this.billingStatusOf(accountId) === "setup" && !this.funnelRow(accountId).early_access_ends_at) {
      const via = trigger === "webhook_2xx" ? "webhook" : "outbound";
      this.queueFunnelMail(accountId, { kind: "activated", activatedAt: at, via, windowEndsAt: at + ACTIVATION_WINDOW_MS });
      await this.sendFunnelMail(accountId);
    }
  }

  /**
   * Queues one funnel email, once per account and `outboxKind`. An account without an organization
   * has no one to mail; without the `FUNNEL_MAIL` binding nothing is queued, so a binding
   * added later never sends a backlog.
   */
  private queueFunnelMail(
    accountId: string,
    mail: DistributiveOmit<FunnelMailInput, "organizationId" | "accountId">,
    outboxKind: string = mail.kind,
  ): void {
    const organizationId = this.organizationOf(accountId);
    if (!organizationId || !funnelMailer(this.env)) return;
    this.sql.exec(
      "INSERT OR IGNORE INTO funnel_mail (account_id, kind, input, queued_at) VALUES (?, ?, ?, ?)",
      accountId,
      outboxKind,
      JSON.stringify({ ...mail, organizationId, accountId }),
      Date.now(),
    );
  }

  /**
   * Hands every unsent funnel email (or one account's) to the console and marks the ones it
   * acknowledged. A throw or a timeout leaves the row for the next cron tick, until it is
   * older than its `FUNNEL_MAIL_MAX_AGE_MS` and dropped. Billing off or no `FUNNEL_MAIL`
   * binding, nothing is sent.
   */
  async sendFunnelMail(accountId?: string): Promise<{ sent: number; failed: number }> {
    const done = { sent: 0, failed: 0 };
    const mailer = funnelMailer(this.env);
    if (!mailer || !this.billingOn()) return done;
    const now = Date.now();
    for (const [kind, maxAge] of Object.entries(FUNNEL_MAIL_MAX_AGE_MS)) {
      // A proactive alert's kind carries its raise after the name (`alertMailKind`), a cancellation's its subscription.
      this.sql.exec(
        "UPDATE funnel_mail SET sent_at = 0 WHERE sent_at IS NULL AND (kind = ? OR kind LIKE ?) AND queued_at < ?",
        kind,
        `${kind}:%`,
        now - maxAge,
      );
    }
    const rows = this.sql
      .exec(
        // Alert emails go only from the cron's full pass, right after its scan reconciled them, and
        // never while the flag is off: it is also their kill switch.
        `SELECT account_id, kind, input, queued_at FROM funnel_mail WHERE sent_at IS NULL
          AND (kind NOT LIKE 'cancelled:%' OR queued_at <= ?) ${accountId ? "AND account_id = ?" : ""}
          ${accountId || !proactiveAlertsOn(this.env) ? "AND kind NOT LIKE 'proactive_alert:%'" : ""}`,
        now - CANCELLED_MAIL_DELAY_MS,
        ...(accountId ? [accountId] : []),
      )
      .toArray();
    for (const row of rows) {
      try {
        const result = await withTimeout(mailer.sendFunnelEmail(JSON.parse(String(row.input)) as FunnelMailInput), FUNNEL_MAIL_TIMEOUT_MS);
        // `queued_at`: a cancellation undone and repeated during the call queued a new row, still unsent.
        const queued = [row.account_id, row.kind, row.queued_at];
        if (result.status === "skipped" && String(row.kind).startsWith("cancelled:")) {
          // Nobody was asked, so a later cancellation of the subscription still may.
          this.sql.exec("DELETE FROM funnel_mail WHERE account_id = ? AND kind = ? AND queued_at = ?", ...queued);
        } else {
          this.sql.exec("UPDATE funnel_mail SET sent_at = ? WHERE account_id = ? AND kind = ? AND queued_at = ?", Date.now(), ...queued);
        }
        done.sent += 1;
      } catch {
        console.warn(JSON.stringify({ level: "warn", area: "funnel", event: "mail-failed", accountId: row.account_id, kind: row.kind }));
        done.failed += 1;
      }
    }
    return done;
  }

  /**
   * The funnel timers, from the cron: an account in `setup` (stored or by default) whose clock
   * runs is nudged on day 2 without activating, warned 24h before its 72h window ends or on day
   * 12 without activating, and pauses at the deadline but never sooner than 24h after that
   * warning. An operator-scheduled end (`setEarlyAccessEnd`) replaces the clock. Billing off, nothing is timed. Every other status, a paid
   * one included, is never touched: the pause is one conditional UPDATE, so a payment written
   * first wins. Each step queues its funnel email; `sendFunnelMail` sends it.
   */
  runFunnelTimers(now = Date.now()): { paused: number; warned: number } {
    const done = { paused: 0, warned: 0 };
    // FUNNEL_PAUSES=off is the release switch: activation is still recorded, nothing is paused or warned.
    if (!this.billingOn() || this.env.FUNNEL_PAUSES === "off") return done;
    done.paused += this.endDueEarlyAccess(now);
    const rows = this.sql
      .exec(
        `SELECT account_id, ${FUNNEL_COLUMNS} FROM accounts
          WHERE connected_at > 0 AND early_access_ends_at IS NULL AND (connect_policy IS NULL OR connect_policy = 'setup')`,
      )
      .toArray() as unknown as (FunnelRow & { account_id: string })[];
    for (const row of rows) {
      // Queued once per account: a later tick's insert is ignored.
      if (nudgeDue(row, now)) {
        this.queueFunnelMail(row.account_id, { kind: "activation_nudge", connectedAt: Number(row.connected_at) });
      }
      const pause = pendingPause(row);
      const warnAt = warningAt(row);
      if (!pause || warnAt === null) continue;
      // A pause always follows its warning by a day, even for an account whose deadline passed unwarned.
      if (row.warning_due_at !== null && now >= pause.at) {
        this.sql.exec(
          `UPDATE accounts SET connect_policy = 'paused', paused_reason = ?
            WHERE account_id = ? AND (connect_policy IS NULL OR connect_policy = 'setup')`,
          pause.reason,
          row.account_id,
        );
        funnelEvent("paused", row.account_id, this.organizationOf(row.account_id), { reason: pause.reason });
        this.queueFunnelMail(row.account_id, { kind: "paused", pausedAt: now, reason: pause.reason });
        done.paused += 1;
      } else if (row.warning_due_at === null && now >= warnAt) {
        this.sql.exec("UPDATE accounts SET warning_due_at = ? WHERE account_id = ?", now, row.account_id);
        funnelEvent("warning_due", row.account_id, this.organizationOf(row.account_id), { reason: pause.reason });
        const pausesAt = Math.max(pause.at, now + PAUSE_NOTICE_MS);
        this.queueFunnelMail(
          row.account_id,
          row.activated_at
            ? { kind: "window_ending", windowEndsAt: pausesAt }
            : { kind: "never_activated_warning", connectedAt: Number(row.connected_at), pausesAt },
        );
        done.warned += 1;
      }
    }
    return done;
  }

  /**
   * The accounts proactive alerts are for (eccos-vocc.14): the flag is on, billing is on,
   * and the account has connected a number (before the funnel too: `connected_at = 0`), an
   * organization to tell, sends its billing allows and no suspension.
   */
  private alertAccounts(): Set<string> {
    const accounts = new Set<string>();
    if (!proactiveAlertsOn(this.env) || !this.billingOn()) return accounts;
    // Never-connected accounts (NULL) are left out on purpose: a first-time connector already
    // gets `funnel-recovery`, and alerting it too would mail twice.
    const rows = this.sql.exec("SELECT account_id, connect_policy FROM accounts WHERE connected_at IS NOT NULL").toArray();
    for (const row of rows) {
      const id = String(row.account_id);
      if (blocksSends(effectiveBillingStatus(row.connect_policy, this.env.CONNECT_POLICY_DEFAULT))) continue;
      if (suspensionOf(this.sql, id) || !this.organizationOf(id)) continue;
      accounts.add(id);
    }
    return accounts;
  }

  /** The active WABAs whose data plane the cron reads before `runProactiveAlerts`, with whether their account has a target. Empty while off. */
  proactiveAlertProbes(): { accountId: string; wabaId: string; accountTarget: boolean }[] {
    const accounts = this.alertAccounts();
    if (accounts.size === 0) return [];
    return this.sql
      .exec("SELECT w.account_id, w.waba_id, a.webhook_url FROM wabas w JOIN accounts a ON a.account_id = w.account_id WHERE w.status = 'active'")
      .toArray()
      .filter((row) => accounts.has(String(row.account_id)))
      .map((row) => ({ accountId: String(row.account_id), wabaId: String(row.waba_id), accountTarget: row.webhook_url != null }));
  }

  /**
   * One cron pass: raises what holds, clears what stopped, and queues one email per fresh
   * raise in the funnel outbox (`sendFunnelMail` sends it). An account that stops being
   * eligible has its alerts cleared. Off, nothing changes.
   */
  runProactiveAlerts(facts: Record<string, AlertFacts>, now = Date.now()): { raised: number } {
    if (!proactiveAlertsOn(this.env)) return { raised: 0 };
    const accounts = this.alertAccounts();
    const mailer = funnelMailer(this.env);
    // The raises and their emails in one transaction: a crash between them would lose the week's email.
    const raised = this.ctx.storage.transactionSync(() => {
      const fresh = reconcileAlerts(this.sql, alertConditions(this.sql, accounts, new Map(Object.entries(facts)), now), now);
      for (const alert of fresh) {
        const organizationId = this.organizationOf(alert.accountId);
        if (!organizationId || !mailer) continue;
        const input: FunnelMailInput = {
          kind: "proactive_alert",
          organizationId,
          accountId: alert.accountId,
          alert: alertView(this.sql, { category: alert.category, waba_id: alert.wabaId, code: alert.code, raised_at: alert.raisedAt }),
        };
        this.sql.exec(
          "INSERT OR IGNORE INTO funnel_mail (account_id, kind, input, queued_at) VALUES (?, ?, ?, ?)",
          alert.accountId,
          alertMailKind(alert, alert.raisedAt),
          JSON.stringify(input),
          now,
        );
      }
      return fresh;
    });
    for (const alert of raised) {
      console.info(
        JSON.stringify({ level: "info", area: "alerts", event: "raised", accountId: alert.accountId, wabaId: alert.wabaId || null, category: alert.category, code: alert.code }),
      );
    }
    return { raised: raised.length };
  }

  listProactiveAlerts(accountId: string): ProactiveAlert[] {
    const id = validateAccountId(accountId);
    if (!proactiveAlertsOn(this.env)) return [];
    return openAlerts(this.sql, id);
  }

  dismissProactiveAlert(accountId: string, alert: ProactiveAlertRef): boolean {
    return dismissAlert(this.sql, validateAccountId(accountId), alert, Date.now());
  }

  /** A Meta error from inside a connect attempt (`noteConnectFailure`); nothing is kept while the flag is off. */
  recordConnectFailure(accountId: string, code: string, sessionId: string | null): boolean {
    const id = this.requireAccount(accountId);
    return proactiveAlertsOn(this.env) && noteConnectFailure(this.sql, id, code, sessionId, Date.now());
  }

  /**
   * Pauses each `setup` account whose scheduled end of early access has come: a payment written first wins. The schedule is cleared either way.
   * No email: the operator announces it.
   */
  private endDueEarlyAccess(now: number): number {
    let paused = 0;
    const due = this.sql
      .exec("SELECT account_id FROM accounts WHERE early_access_ends_at IS NOT NULL AND early_access_ends_at <= ?", now)
      .toArray();
    for (const { account_id } of due) {
      const accountId = account_id as string;
      if (this.billingStatusOf(accountId) === "setup") {
        this.sql.exec(
          "UPDATE accounts SET connect_policy = 'paused', paused_reason = 'early_access_ended' WHERE account_id = ?",
          accountId,
        );
        funnelEvent("paused", accountId, this.organizationOf(accountId), { reason: "early_access_ended" });
        paused += 1;
      }
      this.sql.exec("UPDATE accounts SET early_access_ends_at = NULL WHERE account_id = ?", accountId);
    }
    return paused;
  }

  /** Operator-only: schedules (or with null clears) the account's end of early access, in Unix ms. */
  setEarlyAccessEnd(accountId: string, endsAt: number | null): number | null {
    const id = this.requireAccount(accountId);
    if (endsAt !== null && !(Number.isSafeInteger(endsAt) && endsAt > 0)) {
      throw new Error("invalid endsAt: Unix ms or null");
    }
    const status = this.billingStatusOf(id);
    if (endsAt !== null && status !== "setup") {
      throw new Error(`account is ${status === "open" ? "operator-open" : status}: only a setup account can be given an end of early access`);
    }
    this.sql.exec("UPDATE accounts SET early_access_ends_at = ? WHERE account_id = ?", endsAt, id);
    if (endsAt !== null) {
      // An unsent funnel email names the clock the deadline replaces.
      this.sql.exec(
        "UPDATE funnel_mail SET sent_at = 0 WHERE account_id = ? AND sent_at IS NULL AND kind IN ('activated', 'activation_nudge', 'window_ending', 'never_activated_warning', 'paused')",
        id,
      );
    }
    funnelEvent("early_access_scheduled", id, this.organizationOf(id), { endsAt });
    return endsAt;
  }

  setAccountName(accountId: string, name: string): void {
    const id = this.requireAccount(accountId);
    const clean = validateLabel(name, "name");
    if (!clean) throw new Error("invalid name: required");
    this.sql.exec("UPDATE accounts SET name = ? WHERE account_id = ?", clean, id);
  }

  listBilledAccounts(): BilledAccount[] {
    return this.sql
      .exec(
        `SELECT a.account_id, a.billing_subscription_id,
                (SELECT COUNT(*) FROM phones p JOIN wabas w ON w.waba_id = p.waba_id
                  WHERE w.account_id = a.account_id AND w.status IN ('active', 'disconnected')) AS numbers
         FROM accounts a WHERE a.billing_subscription_id IS NOT NULL ORDER BY a.account_id`,
      )
      .toArray()
      .map((row) => ({
        accountId: row.account_id as string,
        subscriptionId: row.billing_subscription_id as string,
        billableNumbers: Number(row.numbers),
      }));
  }

  /** Key metadata of one account; the hash never leaves this method. */
  listApiKeys(accountId: string): ApiKeySummary[] {
    return this.keysOf(this.requireAccount(accountId));
  }

  private keysOf(accountId: string): ApiKeySummary[] {
    return this.sql
      .exec(
        "SELECT key_id, label, created_at, revoked_at FROM api_keys WHERE account_id = ? ORDER BY key_id",
        accountId,
      )
      .toArray()
      .map((row) => ({
        keyId: row.key_id as string,
        label: row.label as string | null,
        createdAt: row.created_at as number,
        revokedAt: row.revoked_at as number | null,
      }));
  }

  /** Resolves an API key to its owner. Revoked keys fail closed (return null). */
  async authenticateApiKey(
    raw: string,
  ): Promise<{ accountId: string; keyId: string } | null> {
    if (!raw || typeof raw !== "string" || !raw.startsWith(API_KEY_PREFIX))
      return null;
    const hash = await sha256Hex(raw);
    const row = this.sql
      .exec(
        "SELECT key_id, account_id FROM api_keys WHERE hash = ? AND revoked_at IS NULL",
        hash,
      )
      .toArray()[0];
    if (!row) return null;
    return { accountId: row.account_id as string, keyId: row.key_id as string };
  }

  async registerWaba(input: RegisterWabaInput): Promise<RegisterWabaResult> {
    const result = (await this.registerWabas([input]))[0];
    if (!result) throw new Error("WABA registration failed");
    return result;
  }

  /** The one place a Meta access token is sealed. Validation is unchanged; the
   * plaintext exists only inside this function and is replaced by the `ecs1.`
   * envelope (plus a fingerprint hash) before anything is written. */
  private async prepareWabas(
    inputs: RegisterWabaInput[],
    forcedStatus?: ProvisioningStatus,
  ): Promise<PreparedWaba[]> {
    if (inputs.length === 0) return [];
    const secret = requireTokenEncryptionKey(this.env);
    const prepared = await Promise.all(inputs.map(async (input) => {
      const accountId = this.requireAccount(input.accountId);
      const wabaId = validateWabaId(input.wabaId, "wabaId");
      const metaAccessToken = input.metaAccessToken.trim();
      if (!metaAccessToken) throw new Error("invalid metaAccessToken: must not be empty");
      const callbackUrl = validateCallbackUrl(input.callbackUrl);
      const status = forcedStatus ?? validateProvisioningStatus(input.provisioningStatus);
      const phones = input.phones ?? [];
      // Embedded Signup v4 lets a customer finish the flow with no business
      // phone number at all, so a registration that names none is a real
      // outcome rather than a malformed call — but only on the provisioning
      // path, which starts `pending` and adopts a number once one appears. A
      // registration that declares a WABA already `active` must still name the
      // number it is active with, so "active implies a usable number" holds.
      if (phones.length === 0 && status !== "pending") {
        throw new Error("invalid phones: at least one phone is required");
      }
      const checkedPhones: PhoneRecord[] = [];
      const seenPhoneIds = new Set<string>();
      for (const phone of phones) {
        const phoneNumberId = phone.phoneNumberId.trim();
        if (!PHONE_NUMBER_ID_PATTERN.test(phoneNumberId)) {
          throw new Error('invalid phoneNumberId: expected letters, digits, "_", ":" or "-"');
        }
        if (seenPhoneIds.has(phoneNumberId)) throw new Error(`duplicate phoneNumberId "${phoneNumberId}"`);
        seenPhoneIds.add(phoneNumberId);
        checkedPhones.push({ phoneNumberId, displayPhoneNumber: phone.displayPhoneNumber?.trim() || "" });
      }
      const [sealedToken, tokenHash] = await Promise.all([
        sealToken(secret, wabaTokenAad(accountId, wabaId), metaAccessToken),
        sha256Hex(metaAccessToken),
      ]);
      return {
        accountId,
        wabaId,
        sealedToken,
        tokenHash,
        callbackUrl,
        status,
        phones: checkedPhones,
        createdAt: Date.now(),
        onboardingType: validateOnboardingType(input.onboardingType),
        tokenExpiresAt: input.tokenHealth?.valid ? input.tokenHealth.expiresAt : null,
        tokenDataAccessExpiresAt: input.tokenHealth?.valid ? input.tokenHealth.dataAccessExpiresAt : null,
        session: input.session ?? null,
      };
    }));
    const seenWabaIds = new Set<string>();
    const seenPhoneIds = new Set<string>();
    for (const item of prepared) {
      if (seenWabaIds.has(item.wabaId)) throw new Error(`duplicate wabaId "${item.wabaId}"`);
      seenWabaIds.add(item.wabaId);
      for (const phone of item.phones) {
        if (seenPhoneIds.has(phone.phoneNumberId)) throw new Error(`duplicate phoneNumberId "${phone.phoneNumberId}"`);
        seenPhoneIds.add(phone.phoneNumberId);
      }
    }
    return prepared;
  }

  /** A suspended account connects nothing, whichever path registers the number. */
  private assertNotSuspended(prepared: PreparedWaba[]): void {
    if (prepared.some((item) => suspensionOf(this.sql, item.accountId))) throw new Error(ACCOUNT_SUSPENDED_ERROR);
  }

  /** Whichever account asks, and without naming the one that removed it. */
  private assertNotPurging(prepared: PreparedWaba[]): void {
    if (prepared.some((item) => currentPurge(this.sql, item.wabaId) !== null)) throw new Error(WABA_PURGING_ERROR);
  }

  private assertWabaOwnership(prepared: PreparedWaba[]): void {
    for (const item of prepared) {
      const waba = this.sql
        .exec("SELECT account_id, created_at FROM wabas WHERE waba_id = ?", item.wabaId)
        .toArray()[0];
      if (waba && waba.account_id !== item.accountId) {
        throw new Error(`waba "${item.wabaId}" is already registered to another account`);
      }
      if (waba) item.createdAt = waba.created_at as number;
      for (const phone of item.phones) {
        const owner = this.sql
          .exec(
            `SELECT p.waba_id, w.account_id FROM phones p
             JOIN wabas w ON w.waba_id = p.waba_id
             WHERE p.phone_number_id = ?`,
            phone.phoneNumberId,
          )
          .toArray()[0];
        if (!owner || (owner.waba_id === item.wabaId && owner.account_id === item.accountId)) continue;
        if (owner.account_id !== item.accountId) {
          throw new Error(`phone "${phone.phoneNumberId}" is already registered to another account`);
        }
        throw new Error(`phone "${phone.phoneNumberId}" is already registered to WABA "${owner.waba_id}"`);
      }
    }
  }

  async registerWabas(inputs: RegisterWabaInput[]): Promise<RegisterWabaResult[]> {
    const prepared = await this.prepareWabas(inputs);
    if (prepared.length === 0) return [];
    const registeredAt = Date.now();
    const { kept, refused } = this.ctx.storage.transactionSync(() => {
      this.assertNotSuspended(prepared);
      this.assertNotPurging(prepared);
      this.assertWabaOwnership(prepared);
      const outcome = this.refuseNewNumbers(prepared, true);
      for (const item of outcome.kept) {
        this.sql.exec(
          `INSERT INTO wabas
             (account_id, waba_id, meta_access_token, callback_url, created_at, status,
              provisioning_error, provisioning_attempts, provisioning_next_attempt_at,
              provisioning_lease_until, provisioning_revision, provisioning_fingerprint, provisioned_at,
              onboarding_type, coexistence_sync_status, coexistence_sync_deadline_at,
              coexistence_sync_error, contacts_sync_started_at, contacts_sync_request_id,
              history_sync_started_at, history_sync_request_id, never_connected)
           VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, 1, NULL, NULL, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?)
           ON CONFLICT(waba_id) DO UPDATE SET
             account_id = excluded.account_id,
             meta_access_token = excluded.meta_access_token,
             token_expires_at = NULL,
             token_data_access_expires_at = NULL,
             token_rejected_at = NULL,
             callback_url = COALESCE(excluded.callback_url, wabas.callback_url),
             status = excluded.status,
             provisioning_error = NULL,
             provisioning_attempts = 0,
             -- A claim still in flight keeps its lease; a pending row's next one starts after it.
             provisioning_next_attempt_at = CASE
               WHEN excluded.status = 'pending' AND wabas.provisioning_lease_until > ? THEN wabas.provisioning_lease_until
               ELSE 0
             END,
             provisioning_lease_until = CASE WHEN wabas.provisioning_lease_until > ? THEN wabas.provisioning_lease_until END,
             provisioning_revision = wabas.provisioning_revision + 1,
             provisioning_fingerprint = NULL,
             provisioned_at = CASE
               WHEN excluded.status = 'active' THEN COALESCE(wabas.provisioned_at, excluded.provisioned_at)
               ELSE NULL
             END,
             onboarding_type = excluded.onboarding_type,
             -- Cleared with the rest of the coexistence state: a re-registration
             -- is a *new* Embedded Signup handoff, so last time's verdict says
             -- nothing about this number's new onboarding and must be re-read.
             coexistence_verified_type = NULL,
             coexistence_sync_status = excluded.coexistence_sync_status,
             coexistence_sync_deadline_at = excluded.coexistence_sync_deadline_at,
             coexistence_sync_error = NULL,
             contacts_sync_started_at = NULL,
             contacts_sync_request_id = NULL,
             history_sync_started_at = NULL,
             history_sync_request_id = NULL,
             disconnected_at = NULL,
             disconnect_reason = NULL,
             meta_check_next_at = 0,
             meta_check_failures = 0,
             reprovision = NULL,
             ${CAPABILITY_RESET}`,
          item.accountId,
          item.wabaId,
          item.sealedToken,
          item.callbackUrl,
          item.createdAt,
          item.status,
          item.onboardingType,
          initialCoexistenceStatus(item.onboardingType),
          // `item.createdAt` is rewritten to the row's original creation time on
          // a conflict, so the clock is read here instead of from the item.
          registrationDeadline(item.onboardingType, registeredAt),
          item.status !== "active" && neverConnected(this.sql, item.accountId, item.wabaId) ? 1 : 0,
          registeredAt,
          registeredAt,
        );
        resetPhoneStatus(this.sql, item.wabaId);
        for (const phone of item.phones) {
          this.sql.exec(
            "INSERT OR REPLACE INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, ?, ?)",
            item.wabaId,
            phone.phoneNumberId,
            phone.displayPhoneNumber,
          );
        }
        cancelOwnRemoval(this.sql, item.accountId, item.wabaId);
        if (item.phones.length > 0) this.markConnected(item.accountId, registeredAt);
      }
      return outcome;
    });
    return Promise.all(kept.map(async (item) => {
      const waba = await this.getWabaRecord(item.accountId, item.wabaId);
      if (!waba) throw new Error(`WABA registration failed for "${item.wabaId}"`);
      const refusedPhones = refused.get(item.wabaId);
      return { waba, phones: waba.phones, ...(refusedPhones ? { refusedPhones } : {}) };
    }));
  }

  async beginWabaProvisioning(input: RegisterWabaInput): Promise<RegisterWabaResult> {
    const result = (await this.beginWabaProvisioningBatch([input]))[0];
    if (!result) throw new Error("WABA provisioning failed");
    return result;
  }

  async beginWabaProvisioningBatch(inputs: RegisterWabaInput[]): Promise<RegisterWabaResult[]> {
    const prepared = await this.prepareWabas(inputs, "pending");
    if (prepared.length === 0) return [];
    if (prepared.some((item) => item.callbackUrl === null)) {
      throw new Error("callbackUrl is required for WABA provisioning");
    }
    const fingerprints = await Promise.all(
      prepared.map(async (item) =>
        sha256Hex(
          JSON.stringify({
            wabaId: item.wabaId,
            // Hash of the plaintext, not of the envelope: two registrations of
            // the same token must produce the same fingerprint (the envelope
            // carries a fresh IV every time), or provisioning stops being
            // idempotent and re-subscribes Meta on every retry.
            tokenHash: item.tokenHash,
            callbackUrl: item.callbackUrl,
            phones: [...item.phones].sort((a, b) => a.phoneNumberId.localeCompare(b.phoneNumberId)),
          }),
        ),
      ),
    );
    const now = Date.now();
    const notify: string[] = [];
    const { kept, refused } = this.ctx.storage.transactionSync(() => {
      this.assertNotSuspended(prepared);
      this.assertNotPurging(prepared);
      this.assertWabaOwnership(prepared);
      const outcome = this.refuseNewNumbers(prepared, false);
      for (const item of outcome.kept) {
        const fingerprint = fingerprints[prepared.indexOf(item)];
        if (!fingerprint) throw new Error(`WABA provisioning fingerprint failed for "${item.wabaId}"`);
        const existing = this.sql
          .exec(
            `SELECT status, provisioning_fingerprint, provisioning_revision, provisioning_next_attempt_at
             FROM wabas WHERE waba_id = ? AND account_id = ?`,
            item.wabaId,
            item.accountId,
          )
          .toArray()[0];
        const revision = Number(existing?.provisioning_revision ?? 0) + 1;
        const live = existing?.status === "active";
        const reconnecting = live && Number(existing.provisioning_next_attempt_at) > 0;
        if (existing?.provisioning_fingerprint === fingerprint && (live || existing.status === "pending")) {
          if (reconnecting) {
            // The same reconnect again: its session is the one recorded when it succeeds.
            this.sql.exec(
              "UPDATE wabas SET reprovision = json_set(reprovision, '$.session', json(?)) WHERE waba_id = ?",
              JSON.stringify(item.session),
              item.wabaId,
            );
            continue;
          }
          this.recordSession(item.wabaId, item.session);
          // Already provisioned on exactly this: nothing to redo, only the platform to tell.
          if (live) resetPhoneStatus(this.sql, item.wabaId);
          if (live && queueConnected(this.sql, item.wabaId, now, true)) notify.push(item.wabaId);
          continue;
        }
        if (live) {
          // A reconnect never takes an active WABA down: it keeps sending and receiving on
          // what it has, and what changed waits aside until its provisioning succeeds. A claim
          // of an earlier reconnect still in flight keeps its lease: this one starts after it.
          const reprovision: Reprovision = {
            token: item.sealedToken,
            callbackUrl: item.callbackUrl,
            phones: item.phones,
            tokenExpiresAt: item.tokenExpiresAt,
            tokenDataAccessExpiresAt: item.tokenDataAccessExpiresAt,
            session: item.session,
          };
          this.sql.exec(
            `UPDATE wabas SET reprovision = ?, provisioning_fingerprint = ?, provisioning_revision = ?,
               provisioning_attempts = 0, provisioning_error = NULL,
               provisioning_next_attempt_at = MAX(?, COALESCE(provisioning_lease_until, 0)),
               provisioning_lease_until = CASE WHEN provisioning_lease_until > ? THEN provisioning_lease_until END
             WHERE waba_id = ?`,
            JSON.stringify(reprovision),
            fingerprint,
            revision,
            now,
            now,
            item.wabaId,
          );
          continue;
        }
        this.sql.exec(
          `INSERT INTO wabas
             (account_id, waba_id, meta_access_token, callback_url, created_at, status,
              provisioning_error, provisioning_attempts, provisioning_next_attempt_at,
              provisioning_lease_until, provisioning_revision, provisioning_fingerprint, provisioned_at,
              onboarding_type, coexistence_sync_status, coexistence_sync_deadline_at,
              coexistence_sync_error, contacts_sync_started_at, contacts_sync_request_id,
              history_sync_started_at, history_sync_request_id,
              token_expires_at, token_data_access_expires_at, never_connected)
           VALUES (?, ?, ?, ?, ?, 'pending', NULL, 0, ?, NULL, ?, ?, NULL, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?)
           ON CONFLICT(waba_id) DO UPDATE SET
             account_id = excluded.account_id,
             meta_access_token = excluded.meta_access_token,
             token_expires_at = excluded.token_expires_at,
             token_data_access_expires_at = excluded.token_data_access_expires_at,
             token_rejected_at = NULL,
             callback_url = excluded.callback_url,
             status = 'pending',
             provisioning_error = NULL,
             provisioning_attempts = 0,
             -- As for a reconnect: a claim still in flight keeps its lease, the next one starts after it.
             provisioning_next_attempt_at = MAX(excluded.provisioning_next_attempt_at, COALESCE(wabas.provisioning_lease_until, 0)),
             provisioning_lease_until = CASE
               WHEN wabas.provisioning_lease_until > excluded.provisioning_next_attempt_at THEN wabas.provisioning_lease_until
             END,
             provisioning_revision = excluded.provisioning_revision,
             provisioning_fingerprint = excluded.provisioning_fingerprint,
             provisioned_at = NULL,
             onboarding_type = excluded.onboarding_type,
             -- Cleared with the rest of the coexistence state: a re-registration
             -- is a *new* Embedded Signup handoff, so last time's verdict says
             -- nothing about this number's new onboarding and must be re-read.
             coexistence_verified_type = NULL,
             coexistence_sync_status = excluded.coexistence_sync_status,
             coexistence_sync_deadline_at = excluded.coexistence_sync_deadline_at,
             coexistence_sync_error = NULL,
             contacts_sync_started_at = NULL,
             contacts_sync_request_id = NULL,
             history_sync_started_at = NULL,
             history_sync_request_id = NULL,
             disconnected_at = NULL,
             disconnect_reason = NULL,
             meta_check_next_at = 0,
             meta_check_failures = 0,
             reprovision = NULL,
             ${CAPABILITY_RESET}`,
          item.accountId,
          item.wabaId,
          item.sealedToken,
          item.callbackUrl,
          item.createdAt,
          now,
          revision,
          fingerprint,
          item.onboardingType,
          initialCoexistenceStatus(item.onboardingType),
          registrationDeadline(item.onboardingType, now),
          item.tokenExpiresAt,
          item.tokenDataAccessExpiresAt,
          neverConnected(this.sql, item.accountId, item.wabaId) ? 1 : 0,
        );
        resetPhoneStatus(this.sql, item.wabaId);
        // An empty phone set means the handoff told us nothing about numbers —
        // a v4 completion without one — not that the WABA's existing numbers
        // are gone. Pruning on that would let a reconnect that happened to see
        // no numbers wipe a working WABA's, so it is only ever done when the
        // handoff actually named some.
        if (item.phones.length > 0) {
          const retainedPhones = new Set(item.phones.map((phone) => phone.phoneNumberId));
          for (const row of this.sql.exec("SELECT phone_number_id FROM phones WHERE waba_id = ?", item.wabaId).toArray()) {
            if (!retainedPhones.has(row.phone_number_id as string)) {
              this.sql.exec("DELETE FROM phones WHERE waba_id = ? AND phone_number_id = ?", item.wabaId, row.phone_number_id);
            }
          }
        }
        for (const phone of item.phones) {
          this.sql.exec(
            "INSERT OR REPLACE INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, ?, ?)",
            item.wabaId,
            phone.phoneNumberId,
            phone.displayPhoneNumber,
          );
        }
        cancelOwnRemoval(this.sql, item.accountId, item.wabaId);
        if (item.phones.length > 0) this.markConnected(item.accountId, now);
        this.recordSession(item.wabaId, item.session);
      }
      return outcome;
    });
    for (const wabaId of notify) await this.deliverWabaNotices(wabaId);
    return Promise.all(kept.map(async (item) => {
      const waba = await this.getWabaRecord(item.accountId, item.wabaId);
      if (!waba) throw new Error(`WABA provisioning failed for "${item.wabaId}"`);
      const refusedPhones = refused.get(item.wabaId);
      return { waba, phones: waba.phones, ...(refusedPhones ? { refusedPhones } : {}) };
    }));
  }

  /** The connect session of the registration (none clears the last one), and its reference
   * when the WABA has none yet: a reference, once set, is never overwritten. */
  private recordSession(wabaId: string, session: ConnectSession | null): void {
    const reference = session?.reference ?? null;
    this.sql.exec(
      "UPDATE wabas SET session_id = ?, session_reference = ?, reference = COALESCE(reference, ?) WHERE waba_id = ?",
      session?.id ?? null,
      reference,
      reference,
      wabaId,
    );
  }

  /** Full registration incl. credentials + phones — only for the owning account.
   * Non-active registrations resolve to `null` *before* the token is opened, so
   * a quarantined row reads as "not configured" instead of throwing here. */
  async getWaba(accountId: string, wabaId: string): Promise<AccountWaba | null> {
    const row = this.readWabaRow(accountId, wabaId);
    const status = (row?.status as ProvisioningStatus | undefined) ?? "active";
    if (!row || (status !== "active" && status !== "disconnected")) return null;
    return this.hydrateWaba(row);
  }

  /** As {@link getWaba}, for a send: a disconnected WABA is refused, a suspended account gets
   * `account_suspended`, a suspended WABA `waba_suspended` and a status that blocks sends
   * `subscription_required`. A disconnected one still reads and receives. */
  async getWabaForSend(
    accountId: string,
    wabaId: string,
  ): Promise<AccountWaba | typeof ACCOUNT_SUSPENDED | typeof WABA_SUSPENDED | typeof SUBSCRIPTION_REQUIRED | null> {
    const waba = await this.getWaba(accountId, wabaId);
    if (!waba || waba.status === "disconnected") return null;
    if (suspensionOf(this.sql, waba.accountId)) return ACCOUNT_SUSPENDED;
    if (wabaSuspensionOf(this.sql, waba.wabaId)) return WABA_SUSPENDED;
    if (blocksSends(this.billingStatusOf(waba.accountId))) return SUBSCRIPTION_REQUIRED;
    return waba;
  }

  /** Whether the account owns the WABA, whatever its status; credentials stay sealed. */
  ownsWaba(accountId: string, wabaId: string): boolean {
    return this.readWabaRow(accountId, wabaId) !== null;
  }

  async getWabaRecord(accountId: string, wabaId: string): Promise<AccountWaba | null> {
    const row = this.readWabaRow(accountId, wabaId);
    return row ? this.hydrateWaba(row) : null;
  }

  /** Raw owned row, credentials still sealed. */
  private readWabaRow(accountId: string, wabaId: string): Record<string, unknown> | null {
    const id = validateAccountId(accountId);
    const owned = this.sql
      .exec("SELECT account_id FROM accounts WHERE account_id = ?", id)
      .toArray()[0];
    if (!owned) return null;
    const wabaIdN = validateWabaId(wabaId, "wabaId");
    const row = this.sql
      .exec(
        `SELECT account_id, waba_id, meta_access_token, callback_url, created_at, provisioned_at, status, provisioning_error, send_state, send_block_code, bulk_pause_reason, ${COEXISTENCE_COLUMNS} FROM wabas WHERE waba_id = ? AND account_id = ?`,
        wabaIdN,
        id,
      )
      .toArray()[0];
    return row ?? null;
  }

  private async hydrateWaba(row: Record<string, unknown>): Promise<AccountWaba> {
    const accountId = row.account_id as string;
    const wabaId = row.waba_id as string;
    return {
      accountId,
      wabaId,
      metaAccessToken: await this.decryptStoredToken(accountId, wabaId, row.meta_access_token),
      callbackUrl: (row.callback_url as string | null) ?? null,
      createdAt: row.created_at as number,
      provisionedAt: (row.provisioned_at as number | null) ?? null,
      status: (row.status as ProvisioningStatus) ?? "active",
      provisioningError: (row.provisioning_error as string | null) ?? null,
      phones: phonesOf(wabaId, this.sql),
      coexistence: coexistenceOf(row),
      sendState: isSendState(row.send_state) ? row.send_state : "unverified",
      sendBlockCode: (row.send_block_code as string | null) ?? null,
      bulkPause: isBulkPauseReason(row.bulk_pause_reason) ? row.bulk_pause_reason : null,
      storage: storageOf(this.sql, accountId),
    };
  }

  /** Ownership metadata only — never the access token. */
  getWabaById(wabaId: string): WabaAccess | null {
    const wabaIdN = validateWabaId(wabaId, "wabaId");
    const row = this.sql
      .exec(
        `SELECT ${wabaAccessColumnsFor("wabas")} FROM wabas WHERE waba_id = ?`,
        wabaIdN,
      )
      .toArray()[0];
    if (!row) return null;
    return wabaAccessOf(row, phonesOf(wabaIdN, this.sql), storageOf(this.sql, row.account_id as string));
  }

  /** Notes a restore of the WABA's object before it happens (`waba-restore.ts`). Throws while another is under way. */
  openRestore(wabaId: string, { token, accountId, undo, kept }: PendingRestore): void {
    if (this.lastRestore(wabaId)?.outcome === null) throw new Error("a restore of this WABA is already under way");
    const bytes = new TextEncoder().encode(JSON.stringify(kept));
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM waba_restore_parts WHERE waba_id = ?", wabaId);
      for (let i = 0; i * RESTORE_PART_BYTES < bytes.length; i++) {
        const chunk = bytes.slice(i * RESTORE_PART_BYTES, (i + 1) * RESTORE_PART_BYTES);
        this.sql.exec("INSERT INTO waba_restore_parts (waba_id, ordinal, chunk) VALUES (?, ?, ?)", wabaId, i, chunk.buffer);
      }
      this.sql.exec(
        "INSERT OR REPLACE INTO waba_restores (waba_id, token, account_id, undo, started_at) VALUES (?, ?, ?, ?, ?)",
        wabaId,
        token,
        accountId,
        undo,
        Date.now(),
      );
    });
  }

  /** What the WABA's object asks each time it starts, which counts the start. */
  pendingRestore(wabaId: string): PendingRestore | null {
    const row = this.sql
      .exec(
        "UPDATE waba_restores SET starts = starts + 1 WHERE waba_id = ? AND outcome IS NULL RETURNING token, account_id, undo, undoing, starts",
        wabaId,
      )
      .toArray()[0];
    if (!row) return null;
    const parts = this.sql.exec("SELECT chunk FROM waba_restore_parts WHERE waba_id = ? ORDER BY ordinal", wabaId).toArray();
    const decoder = new TextDecoder();
    const kept = parts.map((part) => decoder.decode(part.chunk as ArrayBuffer, { stream: true })).join("");
    return {
      token: row.token as string,
      accountId: row.account_id as string,
      undo: row.undo as string,
      kept: JSON.parse(kept) as PendingRestore["kept"],
      undoing: (row.undoing as string | null) ?? (Number(row.starts) > MAX_RESTORE_STARTS ? "settle_failed" : null),
    };
  }

  undoRestore(wabaId: string, token: string, reason: string): void {
    this.sql.exec("UPDATE waba_restores SET undoing = ? WHERE waba_id = ? AND token = ? AND outcome IS NULL", reason, wabaId, token);
  }

  /** What was kept goes: it names people and holds the forwarding secret. The undo bookmark stays on record. */
  closeRestore(wabaId: string, token: string, outcome: RestoreOutcome): void {
    const closed = this.sql
      .exec("UPDATE waba_restores SET outcome = ? WHERE waba_id = ? AND token = ? AND outcome IS NULL RETURNING 1", JSON.stringify(outcome), wabaId, token)
      .toArray();
    if (closed.length === 0) return;
    this.sql.exec("DELETE FROM waba_restore_parts WHERE waba_id = ?", wabaId);
    console.warn(JSON.stringify({ level: "warn", area: "restore", event: "waba_restore_ended", wabaId, ...outcome }));
  }

  /** The WABA's last restore; `outcome` is null while it is under way. */
  lastRestore(wabaId: string): { token: string; undo: string; startedAt: number; outcome: RestoreOutcome | null } | null {
    const row = this.sql.exec("SELECT token, undo, started_at, outcome FROM waba_restores WHERE waba_id = ?", wabaId).toArray()[0];
    if (!row) return null;
    const outcome = row.outcome === null ? null : (JSON.parse(row.outcome as string) as RestoreOutcome);
    return { token: row.token as string, undo: row.undo as string, startedAt: Number(row.started_at), outcome };
  }

  /** Whether the plan lets a disconnected WABA's numbers come back. */
  mayReviveWaba(accountId: string, wabaId: string): boolean {
    return this.mayRevive(this.requireAccount(accountId), phonesOf(validateWabaId(wabaId, "wabaId"), this.sql).length);
  }

  async retryWabaProvisioning(accountId: string, wabaId: string): Promise<AccountWaba | null> {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      const disconnected = this.sql
        .exec("SELECT 1 FROM wabas WHERE account_id = ? AND waba_id = ? AND status = 'disconnected'", account, id)
        .toArray().length > 0;
      if (disconnected && !this.mayRevive(account, phonesOf(id, this.sql).length)) throw new Error(SUBSCRIPTION_REQUIRED_ERROR);
      const retried = this.sql.exec(
        // `coexistence_sync_deadline_at` and the two `*_sync_started_at` columns
        // are deliberately untouched: a retry is not a new onboarding, so it must
        // not buy the customer more of Meta's 24 hours, and it must not re-issue a
        // sync that already landed. Only the recorded failure is cleared, so a
        // requeued row reads as "pending, nothing failed yet" (eccos-vss).
        `UPDATE wabas
         SET status = 'pending', provisioning_error = NULL, provisioning_attempts = 0,
             provisioning_next_attempt_at = ?, provisioning_lease_until = NULL,
             provisioning_revision = provisioning_revision + 1, provisioned_at = NULL,
             coexistence_sync_error = NULL, disconnected_at = NULL, disconnect_reason = NULL,
             meta_check_failures = 0, meta_check_next_at = 0, reprovision = NULL
         WHERE account_id = ? AND waba_id = ? AND status IN ('pending', 'failed', 'disconnected')
           AND substr(meta_access_token, 1, ?) = ?`,
        now,
        account,
        id,
        SEALED_TOKEN_PREFIX.length,
        SEALED_TOKEN_PREFIX,
      ).rowsWritten;
      if (retried > 0) resetPhoneStatus(this.sql, id);
    });
    // A quarantined WABA stays `failed`: retrying it could never succeed, and
    // `getWabaRecord` below surfaces the actionable "reconnect the number".
    return this.getWabaRecord(account, id);
  }

  async claimWabaProvisioning(accountId: string, wabaId: string): Promise<WabaProvisioningClaim | null> {
    const account = this.requireAccount(accountId);
    return this.claimProvisioning(account, validateWabaId(wabaId, "wabaId"), Date.now());
  }

  async claimPendingWabaProvisioning(limit = PROVISIONING_BATCH): Promise<WabaProvisioningClaim[]> {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
      throw new Error("limit must be an integer between 1 and 100");
    }
    const now = Date.now();
    const rows = this.sql
      .exec(
        `SELECT account_id, waba_id, provisioning_revision
         FROM wabas
         WHERE ${PROVISIONING_WORK}
           AND provisioning_next_attempt_at <= ?
           AND (provisioning_lease_until IS NULL OR provisioning_lease_until <= ?)
           AND substr(meta_access_token, 1, ?) = ?
         ORDER BY provisioning_next_attempt_at, waba_id
         LIMIT ?`,
        now,
        now,
        SEALED_TOKEN_PREFIX.length,
        SEALED_TOKEN_PREFIX,
        limit,
      )
      .toArray() as unknown as ProvisioningRow[];
    const claims: WabaProvisioningClaim[] = [];
    for (const row of rows) {
      const claim = await this.claimProvisioning(row.account_id, row.waba_id, now, row.provisioning_revision);
      if (claim) claims.push(claim);
    }
    return claims;
  }

  private async claimProvisioning(
    accountId: string,
    wabaId: string,
    now: number,
    revision?: number,
  ): Promise<WabaProvisioningClaim | null> {
    const leaseUntil = now + PROVISIONING_LEASE_MS;
    const revisionClause = revision === undefined ? "" : " AND provisioning_revision = ?";
    const revisionArgs = revision === undefined ? [] : [revision];
    const claimed = this.ctx.storage.transactionSync(() =>
      this.sql
        .exec(
          `UPDATE wabas
           SET provisioning_attempts = provisioning_attempts + 1,
               provisioning_next_attempt_at = ?, provisioning_lease_until = ?
           WHERE account_id = ? AND waba_id = ? AND ${PROVISIONING_WORK}
             AND provisioning_next_attempt_at <= ?
             AND (provisioning_lease_until IS NULL OR provisioning_lease_until <= ?)
             ${revisionClause}
            RETURNING account_id, waba_id, status, meta_access_token, callback_url, provisioning_attempts,
                      provisioning_revision, reprovision, created_at, never_connected, last_connected_at, ${COEXISTENCE_COLUMNS}`,
          leaseUntil,
          leaseUntil,
          accountId,
          wabaId,
          now,
          now,
          ...revisionArgs,
        )
        .toArray()[0],
    );
    if (!claimed) return null;
    // A reconnected active WABA is provisioned on what the reconnect brought.
    const reprovision = claimed.status === "active" ? parseReprovision(claimed.reprovision) : null;
    return {
      accountId: claimed.account_id as string,
      wabaId: claimed.waba_id as string,
      metaAccessToken: await this.decryptStoredToken(
        claimed.account_id as string,
        claimed.waba_id as string,
        reprovision?.token ?? claimed.meta_access_token,
      ),
      callbackUrl: reprovision?.callbackUrl ?? (claimed.callback_url as string | null) ?? null,
      phones: reprovision?.phones.length ? reprovision.phones : phonesOf(wabaId, this.sql),
      revision: claimed.provisioning_revision as number,
      attempt: claimed.provisioning_attempts as number,
      // Derived against the claim's own clock, so the saga step sees the window
      // as it stands at the moment it is about to act.
      coexistence: coexistenceOf(claimed, now),
      reprovision: claimed.status === "active",
      registration: registrationOf(claimed),
      storage: storageOf(this.sql, accountId),
    };
  }

  /**
   * Adopt business phone numbers that appeared on a WABA after it was
   * registered.
   *
   * Embedded Signup v4 lets a customer finish with no phone number, so a
   * connected WABA can legitimately arrive empty and grow a number later, in
   * WhatsApp Manager or a second pass of the flow. Without this the saga would
   * be stuck asserting a fact from the handoff for ever; with it, the ordinary
   * provisioning retry picks the number up on its own.
   *
   * Deliberately *only* fills a gap: it refuses when the WABA already has any
   * phone, so it can never quietly rewrite the set of numbers an onboarding
   * established — that remains the registration paths' job, where it is
   * transactional with the credentials and the coexistence clock. Guarded on
   * the same lease revision and attempt as the rest of the saga, so a stale
   * claim cannot write.
   */
  async adoptWabaPhones(input: {
    accountId: string;
    wabaId: string;
    revision: number;
    attempt: number;
    phones: PhoneRecord[];
  }): Promise<PhoneRecord[]> {
    const account = this.requireAccount(input.accountId);
    const id = validateWabaId(input.wabaId, "wabaId");
    if (!Number.isSafeInteger(input.revision) || !Number.isSafeInteger(input.attempt)) {
      throw new Error("invalid provisioning claim");
    }
    if (input.phones.length === 0) return [];
    return this.ctx.storage.transactionSync(() => {
      const owned = this.sql
        .exec(
          `SELECT waba_id FROM wabas
            WHERE account_id = ? AND waba_id = ? AND status = 'pending'
              AND provisioning_revision = ? AND provisioning_attempts = ?`,
          account,
          id,
          input.revision,
          input.attempt,
        )
        .toArray();
      if (owned.length !== 1) return [];
      // Gap-filling only: a WABA that already has numbers is not this method's
      // business.
      if (phonesOf(id, this.sql).length > 0) return [];
      const status = this.billingStatusOf(account);
      let count = this.numbersOf(account);
      for (const phone of input.phones) {
        if (!mayAddNumber(status, count++)) break;
        this.sql.exec(
          "INSERT OR REPLACE INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, ?, ?)",
          id,
          phone.phoneNumberId,
          phone.displayPhoneNumber,
        );
      }
      const phones = phonesOf(id, this.sql);
      if (phones.length > 0) this.markConnected(account, Date.now());
      return phones;
    });
  }

  /** The PIN to register one of the account's numbers with (`phone-registration.ts`), counted as an attempt. */
  async claimPhoneRegistration(
    accountId: string,
    wabaId: string,
    phoneNumberId: string,
  ): Promise<{ pin: string } | "not_registered_here" | "limit_reached"> {
    if (!this.ownsWaba(accountId, wabaId) || !phonesOf(wabaId, this.sql).some((p) => p.phoneNumberId === phoneNumberId)) {
      return "not_registered_here";
    }
    const pin = await claimPin(this.sql, requireTokenEncryptionKey(this.env), phoneNumberId, Date.now());
    return pin === null ? "limit_reached" : { pin };
  }

  /**
   * The token a phone reconcile reads Meta with (`phone-reconcile.ts`): null unless the WABA is
   * the account's and active. `reconnecting` while a reconnect waits in `reprovision`: the stored
   * token may be the one it replaces.
   */
  async phoneReconcileAccess(accountId: string, wabaId: string): Promise<{ token: string; reconnecting: boolean; storage: StorageStamp } | null> {
    const account = validateAccountId(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    const row = this.sql
      .exec("SELECT meta_access_token, reprovision FROM wabas WHERE account_id = ? AND waba_id = ? AND status = 'active'", account, id)
      .toArray()[0];
    if (!row) return null;
    return {
      token: await this.decryptStoredToken(account, id, row.meta_access_token),
      reconnecting: row.reprovision !== null,
      storage: storageOf(this.sql, account),
    };
  }

  /**
   * Adopts the numbers Meta lists on an active WABA that the registry lacks: one added after
   * onboarding (`phone-reconcile.ts`). Each needs `mayAddNumber`, so a number added in WhatsApp
   * Manager cannot get round the plan or a pause; one registered to another WABA is left alone.
   * Queues `waba_connected` with the new list when it adopted any, and adds them to a reconnect
   * in flight, whose phones were read before. Returns the WABA's phones and the numbers the plan
   * refused; null when the WABA is no longer the account's and active.
   */
  async adoptLatePhones(
    accountId: string,
    wabaId: string,
    listed: PhoneRecord[],
  ): Promise<{ phones: PhoneRecord[]; refused: string[] } | null> {
    const account = validateAccountId(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    const refused: string[] = [];
    const adopted: PhoneRecord[] = [];
    let queued = false;
    const phones = this.ctx.storage.transactionSync(() => {
      const active = this.sql
        .exec("SELECT reprovision FROM wabas WHERE account_id = ? AND waba_id = ? AND status = 'active'", account, id)
        .toArray()[0];
      if (!active) return null;
      const status = this.billingStatusOf(account);
      let count = this.numbersOf(account);
      for (const phone of listed) {
        if (this.sql.exec("SELECT 1 FROM phones WHERE phone_number_id = ?", phone.phoneNumberId).toArray().length > 0) continue;
        if (!mayAddNumber(status, count)) {
          refused.push(phone.phoneNumberId);
          continue;
        }
        this.sql.exec(
          "INSERT INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, ?, ?)",
          id,
          phone.phoneNumberId,
          phone.displayPhoneNumber,
        );
        count += 1;
        adopted.push(phone);
      }
      if (adopted.length > 0) {
        // A reconnect naming no phone keeps the WABA's own, these included.
        const reprovision = parseReprovision(active.reprovision);
        if (reprovision?.phones.length) {
          const listed = new Set(reprovision.phones.map((phone) => phone.phoneNumberId));
          reprovision.phones.push(...adopted.filter((phone) => !listed.has(phone.phoneNumberId)));
        }
        // A reconnect on the same token must not match the list before this one.
        this.sql.exec(
          "UPDATE wabas SET provisioning_fingerprint = NULL, reprovision = ? WHERE waba_id = ?",
          reprovision && JSON.stringify(reprovision),
          id,
        );
        queued = queueConnected(this.sql, id, Date.now(), false);
      }
      return phonesOf(id, this.sql);
    });
    if (queued) await this.deliverWabaNotices(id);
    return phones && { phones, refused };
  }

  /**
   * Operator recovery: forget one sync recorded as issued and unconfirmed, so the
   * next re-check issues it again. Only for a failed WABA whose failure was read
   * as a refusal from Meta. The saga posts to every phone of the WABA while Meta's
   * once-only rule is per phone, so on a multi-phone WABA the repeat would reach a
   * phone that already accepted, get `2593107` and be recorded as `already_synced`
   * for a sync that did run: that case throws. Returns whether a row changed.
   */
  async resetUnconfirmedCoexistenceSync(
    accountId: string,
    wabaId: string,
    syncKind: CoexistenceSyncKind,
  ): Promise<boolean> {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    if (syncKind !== "contacts" && syncKind !== "history") throw new Error("invalid syncKind");
    const started = syncKind === "contacts" ? "contacts_sync_started_at" : "history_sync_started_at";
    const requestId = syncKind === "contacts" ? "contacts_sync_request_id" : "history_sync_request_id";
    const owned = this.sql
      .exec("SELECT 1 FROM wabas WHERE account_id = ? AND waba_id = ?", account, id)
      .toArray();
    if (owned.length === 1 && phonesOf(id, this.sql).length > 1) {
      throw new Error(
        "cannot reset a coexistence sync on a WABA with several phones: Meta's once-only rule is per phone and the log does not record which phone accepted",
      );
    }
    const updated = this.sql
      .exec(
        `UPDATE wabas SET ${started} = NULL
         WHERE account_id = ? AND waba_id = ? AND status = 'failed'
           AND ${started} IS NOT NULL AND ${requestId} IS NULL
         RETURNING waba_id`,
        account,
        id,
      )
      .toArray();
    return updated.length === 1;
  }

  /**
   * Operator recovery: record that Meta refused a sync with a permission error, so
   * the next re-check moves on to the other sync. Same row guards as the reset above,
   * but allowed on a multi-phone WABA, where it marks the whole sync unavailable.
   */
  async settleCoexistenceSyncNotPermitted(
    accountId: string,
    wabaId: string,
    syncKind: CoexistenceSyncKind,
  ): Promise<boolean> {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    if (syncKind !== "contacts" && syncKind !== "history") throw new Error("invalid syncKind");
    const started = syncKind === "contacts" ? "contacts_sync_started_at" : "history_sync_started_at";
    const requestId = syncKind === "contacts" ? "contacts_sync_request_id" : "history_sync_request_id";
    const updated = this.sql
      .exec(
        `UPDATE wabas SET ${requestId} = ?
         WHERE account_id = ? AND waba_id = ? AND status = 'failed'
           AND ${started} IS NOT NULL AND ${requestId} IS NULL
         RETURNING waba_id`,
        syncUnavailableMarker("not_permitted"),
        account,
        id,
      )
      .toArray();
    return updated.length === 1;
  }

  /**
   * Operator recovery: forget a WABA and its phones, so routing, `mayAddNumber`,
   * billing and the phone ownership check no longer see it. The data plane's
   * history stays, unless the account's storage is relay-only: then it is due to be purged now.
   * An `active` WABA with phones is refused unless `confirmActiveWabaId`
   * repeats its id, and a WABA mid-provisioning is refused: a re-registration would restart
   * its revision at 1, which the in-flight claim would match.
   * Returns the removed phones, null when the account does not own the WABA, or
   * `provisioning` while an attempt holds its lease.
   */
  async removeWaba(
    accountId: string,
    wabaId: string,
    options: { confirmActiveWabaId?: string } = {},
  ): Promise<PhoneRecord[] | null | "provisioning"> {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    return this.ctx.storage.transactionSync(() => {
      const row = this.sql
        .exec("SELECT status, provisioning_lease_until, created_at, never_connected, last_connected_at FROM wabas WHERE account_id = ? AND waba_id = ?", account, id)
        .toArray()[0];
      if (!row) return null;
      // Only a provisioning attempt holds a lease, re-provisioning an active WABA included.
      if (Number(row.provisioning_lease_until ?? 0) > Date.now()) return "provisioning";
      const phones = phonesOf(id, this.sql);
      if (row.status === "active" && phones.length > 0 && options?.confirmActiveWabaId !== id) {
        throw new Error(`WABA "${id}" is active with ${phones.length} phone(s); pass confirmActiveWabaId to remove it`);
      }
      this.sql.exec("DELETE FROM phones WHERE waba_id = ?", id);
      this.sql.exec("DELETE FROM wabas WHERE account_id = ? AND waba_id = ?", account, id);
      cancelSubscriberSecretClaims(this.sql, account, id);
      cancelNotices(this.sql, id);
      dropPurge(this.sql, id);
      recordRemoval(this.sql, account, id, Date.now(), registrationOf(row).firstConnection);
      return phones;
    });
  }

  /** Meta said the WABA is gone or Eccos lost access (`waba-disconnect.ts`). Returns the owning account. */
  async markWabaDisconnected(wabaId: string, reason: WabaDisconnectReason, at: number | null): Promise<string | null> {
    const id = validateWabaId(wabaId, "wabaId");
    let queued = false;
    const accountId = this.ctx.storage.transactionSync(() => {
      const owner = markDisconnected(this.sql, id, reason, at);
      if (owner) queued = queueNotice(this.sql, owner, id, { type: "waba_disconnected", at: at ?? Date.now(), reason });
      return owner;
    });
    if (queued) await this.deliverWabaNotices(id);
    return accountId;
  }

  async reinstateDisabledWaba(wabaId: string, at: number | null): Promise<string | null> {
    const id = validateWabaId(wabaId, "wabaId");
    let queued = false;
    const accountId = this.ctx.storage.transactionSync(() => {
      const row = this.sql.exec("SELECT account_id FROM wabas WHERE waba_id = ?", id).toArray()[0];
      const revive = !row || this.mayRevive(row.account_id as string, phonesOf(id, this.sql).length);
      const owner = reinstateDisabled(this.sql, id, at, revive);
      if (owner) queued = queueConnected(this.sql, id, at ?? Date.now(), false);
      return owner;
    });
    if (queued) await this.deliverWabaNotices(id);
    return accountId;
  }

  /**
   * Hands queued platform notices to their WABA's Durable Object, oldest first: those of one WABA
   * right after the change that queued them, all of them from the cron. One that fails backs off,
   * and the WABA's later ones wait behind it; one not handed over within `NOTICE_RETENTION_MS` is
   * dropped. The object drops a repeat, and refuses (`acceptNotice`) while it holds a previous owner's
   * data: that one backs off too, until the new owner's claim. A removal cancels its own (`cancelNotices`).
   */
  async deliverWabaNotices(wabaId: string | null = null, limit = 50): Promise<number> {
    const now = Date.now();
    for (const dropped of expireNotices(this.sql, now)) {
      console.warn(JSON.stringify({ level: "warn", area: "notices", event: "notice-dropped", ...dropped }));
    }
    const failed = new Set<string>();
    let delivered = 0;
    for (const handoff of dueNotices(this.sql, wabaId, now, limit)) {
      if (failed.has(handoff.wabaId)) continue;
      try {
        const accepted = await getGatewayStubForWaba(this.env, handoff.wabaId).acceptNotice(
          handoff.id,
          handoff.accountId,
          handoff.notice,
          storageOf(this.sql, handoff.accountId),
        );
        if (!accepted) throw new Error("the WABA's data is still a previous owner's");
        noticeHandedOver(this.sql, handoff.id);
        delivered += 1;
      } catch {
        failed.add(handoff.wabaId);
        noticeFailed(this.sql, handoff, now);
        console.warn(JSON.stringify({ level: "warn", area: "notices", event: "handoff-failed", wabaId: handoff.wabaId }));
      }
    }
    return delivered;
  }

  /** The account that last removed the WABA, while its data waits for the purge (`waba-removals.ts`). */
  removedOwnerOfWaba(wabaId: string): string | null {
    return removedOwnerOf(this.sql, validateWabaId(wabaId, "wabaId"));
  }

  /** A removal nobody recorded (`GatewayRPC.recordWabaRemoval`). False when one is recorded already. */
  recordPastRemoval(accountId: string, wabaId: string, removedAt: number): boolean {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    if (!Number.isSafeInteger(removedAt) || removedAt < Date.UTC(2020) || removedAt > Date.now()) {
      throw new Error("invalid removedAt: expected a past time in milliseconds, since 2020");
    }
    return this.ctx.storage.transactionSync(() => {
      if (this.sql.exec("SELECT 1 FROM wabas WHERE waba_id = ?", id).toArray().length > 0) {
        throw new Error(`WABA "${id}" is registered: remove it instead`);
      }
      if (removedOwnerOf(this.sql, id) !== null) return false;
      recordRemoval(this.sql, account, id, removedAt);
      return true;
    });
  }

  clearWabaRemoval(wabaId: string, attempt: number | null = null): void {
    const id = validateWabaId(wabaId, "wabaId");
    clearRemoval(this.sql, id, attempt);
    this.sql.exec("DELETE FROM retention_passes WHERE waba_id = ?", id);
  }

  wabaPurge(wabaId: string): WabaPurge | null {
    return currentPurge(this.sql, validateWabaId(wabaId, "wabaId"));
  }

  /** What a Worker of the release before `wabaPurge` calls, while a deploy or a rollback mixes them. */
  wabaPurgeAttempt(wabaId: string): number | null {
    return this.wabaPurge(wabaId)?.attempt ?? null;
  }

  claimWabaPurges(limit: number, accountId: string | null = null): WabaPurge[] {
    return claimPurges(this.sql, limit, accountId);
  }

  /** WABAs due their daily retention visit (`retention-pass.ts`). */
  claimRetentionPasses(limit: number): RetentionPass[] {
    return claimRetentionPasses(this.sql, limit);
  }

  endRetentionPasses(wabaIds: string[]): void {
    endRetentionPasses(this.sql, wabaIds);
  }

  /** True at most once a day: the daily check's mass-failure alert (`meta-check.ts`). */
  claimMetaCheckAlert(): boolean {
    return claimMassAlert(this.sql);
  }

  claimWabaMetaChecks(limit: number): { accountId: string; wabaId: string; active: boolean }[] {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 100) throw new Error("limit must be an integer between 1 and 100");
    return claimMetaChecks(this.sql, limit);
  }

  async recordWabaMetaCheck(accountId: string, wabaId: string, verdict: MetaCheckVerdict): Promise<number | "disconnected" | null> {
    const account = this.requireAccount(accountId);
    const id = validateWabaId(wabaId, "wabaId");
    let queued = false;
    const result = this.ctx.storage.transactionSync(() => {
      const recorded = recordMetaCheck(this.sql, account, id, verdict);
      if (recorded === "disconnected" && verdict !== "ok" && verdict !== "transient") {
        queued = queueNotice(this.sql, account, id, { type: "waba_disconnected", at: Date.now(), reason: verdict });
      }
      return recorded;
    });
    if (queued) await this.deliverWabaNotices(id);
    return result;
  }

  /**
   * Record that a coexistence sync is *about to be requested*, before the
   * request leaves the Worker (eccos-vss).
   *
   * Meta allows each sync exactly once per phone number: a second call is error
   * `2593107` (maximum syncs exceeded; Meta says repeating needs offboarding and
   * a new onboarding), which is recorded as `already_synced` and hides whether
   * the first one ran. Writing after the call would lose the fact whenever the
   * response is lost — a timeout, an eviction, a dropped connection — and the
   * next attempt would duplicate it. Writing before means the worst case is a
   * sync recorded but never sent, which at least cannot turn a sync that
   * succeeded into a duplicate.
   *
   * Guarded on the same lease revision and attempt as the rest of the saga, so a
   * stale claim can never mark a sync spent. Returns false when the guard
   * rejects, and the caller must not make the call.
   */
  async beginCoexistenceSync(input: {
    accountId: string;
    wabaId: string;
    revision: number;
    attempt: number;
    syncKind: CoexistenceSyncKind;
    at: number;
  }): Promise<boolean> {
    const account = this.requireAccount(input.accountId);
    const id = validateWabaId(input.wabaId, "wabaId");
    if (!Number.isSafeInteger(input.revision) || !Number.isSafeInteger(input.attempt)) {
      throw new Error("invalid provisioning claim");
    }
    if (input.syncKind !== "contacts" && input.syncKind !== "history") {
      throw new Error("invalid syncKind");
    }
    if (!Number.isSafeInteger(input.at)) throw new Error("invalid sync timestamp");
    const column =
      input.syncKind === "contacts" ? "contacts_sync_started_at" : "history_sync_started_at";
    return this.ctx.storage.transactionSync(() => {
      const updated = this.sql
        .exec(
          // `IS NULL` is the once-only guard itself: a sync that has already been
          // started cannot be started again, whatever the caller believes.
          `UPDATE wabas
              SET ${column} = ?
            WHERE account_id = ? AND waba_id = ? AND status = 'pending'
              AND provisioning_revision = ? AND provisioning_attempts = ?
              AND onboarding_type = 'coexistence'
              AND ${column} IS NULL
           RETURNING waba_id`,
          input.at,
          account,
          id,
          input.revision,
          input.attempt,
        )
        .toArray();
      return updated.length === 1;
    });
  }

  async completeWabaProvisioning(input: {
    accountId: string;
    wabaId: string;
    revision: number;
    attempt: number;
    success: boolean;
    failure?: ProvisioningFailure;
    /**
     * What the coexistence step managed to initiate during this attempt.
     * Written in the same guarded transaction as the outcome so a partially
     * finished sync (contacts through, history not) is never lost by a crash
     * between two calls — the next attempt would otherwise re-issue a sync Meta
     * has already accepted (eccos-vss).
     */
    coexistence?: CoexistenceSyncProgress;
  }): Promise<AccountWaba | null> {
    const account = this.requireAccount(input.accountId);
    const id = validateWabaId(input.wabaId, "wabaId");
    if (!Number.isSafeInteger(input.revision) || !Number.isSafeInteger(input.attempt)) {
      throw new Error("invalid provisioning claim");
    }
    const completedAt = Date.now();
    let queued = false;
    let gatewayConfig: Record<string, string> | null = null;
    this.ctx.storage.transactionSync(() => {
      const current = this.sql
        .exec(
          `SELECT status, provisioning_next_attempt_at, reprovision, provisioning_revision, provisioning_attempts,
                  ${COEXISTENCE_COLUMNS}
           FROM wabas WHERE account_id = ? AND waba_id = ?`,
          account,
          id,
        )
        .toArray()[0];
      const live = current?.status === "active" && Number(current.provisioning_next_attempt_at) > 0;
      if (
        !current ||
        (current.status !== "pending" && !live) ||
        current.provisioning_revision !== input.revision ||
        current.provisioning_attempts !== input.attempt
      ) return;
      // A reprovisioned active WABA keeps the coexistence state its onboarding settled.
      if (input.coexistence && !live) {
        const onboardingType: WabaOnboardingType = isWabaOnboardingType(current.onboarding_type)
          ? current.onboarding_type
          : "standard";
        const deadlineAt = nullableNumber(current.coexistence_sync_deadline_at);
        // The `*_started_at` columns are owned by `beginCoexistenceSync`, which
        // wrote them before the request went out; this call only ever adds the
        // acceptance Meta returned. Request ids move from null to set and never
        // back, so an attempt that could not reach Meta cannot erase a sync an
        // earlier attempt already had confirmed.
        const contactsStartedAt = nullableNumber(current.contacts_sync_started_at);
        const historyStartedAt = nullableNumber(current.history_sync_started_at);
        const contactsRequestId =
          ((current.contacts_sync_request_id as string | null) ?? null) ??
          input.coexistence.contactsRequestId;
        const historyRequestId =
          ((current.history_sync_request_id as string | null) ?? null) ??
          input.coexistence.historyRequestId;
        // Sticky in the same way and for the same reason as the request ids:
        // what Meta already told us about a finished onboarding cannot be
        // unlearned by a later attempt that failed to ask.
        const verifiedOnboardingType: WabaOnboardingType | null =
          (isWabaOnboardingType(current.coexistence_verified_type)
            ? current.coexistence_verified_type
            : null) ?? input.coexistence.verifiedOnboardingType;
        this.sql.exec(
          `UPDATE wabas
           SET contacts_sync_request_id = ?, history_sync_request_id = ?,
               coexistence_verified_type = ?,
               coexistence_sync_status = ?, coexistence_sync_error = ?
           WHERE account_id = ? AND waba_id = ?`,
          contactsRequestId,
          historyRequestId,
          verifiedOnboardingType,
          coexistenceSyncStatus({
            onboardingType,
            verifiedOnboardingType,
            contactsStartedAt,
            contactsRequestId,
            historyStartedAt,
            historyRequestId,
            deadlineAt,
            now: completedAt,
          }),
          input.coexistence.error,
          account,
          id,
        );
      }
      if (input.success) this.sql.exec("DELETE FROM connect_failures WHERE account_id = ?", account);
      if (input.success && live) {
        gatewayConfig = this.applyReprovision(account, id, parseReprovision(current.reprovision), completedAt);
        queued = queueConnected(this.sql, id, completedAt, true);
        return;
      }
      if (input.success) {
        const activated = this.sql.exec(
          `UPDATE wabas
           SET status = 'active', provisioning_error = NULL, provisioning_next_attempt_at = 0,
               provisioning_lease_until = NULL, provisioned_at = ?, last_connected_at = ?
           WHERE account_id = ? AND waba_id = ? AND status = 'pending'
             AND provisioning_revision = ? AND provisioning_attempts = ?`,
          completedAt,
          completedAt,
          account,
          id,
          input.revision,
          input.attempt,
        ).rowsWritten;
        if (activated === 0) return;
        queued = queueConnected(this.sql, id, completedAt, true);
        const synced = this.sql
          .exec("SELECT contacts_sync_request_id, history_sync_request_id FROM wabas WHERE account_id = ? AND waba_id = ?", account, id)
          .toArray()[0];
        const suspect = coexistenceSuspect({
          contactsRequestId: (synced?.contacts_sync_request_id as string | null) ?? null,
          historyRequestId: (synced?.history_sync_request_id as string | null) ?? null,
        });
        markSendSuspect(this.sql, id, suspect);
        return;
      }
      const failure = input.failure;
      if (!failure) throw new Error("provisioning failure details are required");
      // Waiting for a phone number is not a failing attempt, it is waiting, and
      // the attempt cap exists to stop something broken from retrying for ever
      // — not to put a deadline on a customer.
      //
      // With the cap applied this dead-ended after six attempts, about 65
      // minutes: a customer who finished Embedded Signup without a number in
      // the evening and added it the next morning would find adoption already
      // stopped, with no way back. The cron only claims `pending` rows, and
      // Re-check is a per-row button while rows are derived from phone numbers,
      // so a zero-phone WABA has no row and therefore no button either. That is
      // the *expected* v4 path, not an edge case.
      //
      // So this one kind keeps polling. The backoff is already capped at an
      // hour, which makes it a slow poll rather than a spin: one
      // `subscribed_apps` (idempotent) and one `phone_numbers` read per hour per
      // waiting WABA. The cost is that an abandoned onboarding polls until
      // somebody deletes it; the cron's batch is ordered by due time, so an
      // hourly row cannot starve a fresh one.
      const capReached =
        input.attempt >= PROVISIONING_MAX_ATTEMPTS && failure.kind !== "awaiting_phone_number";
      const terminal = !failure.retryable || capReached;
      // A reconnect that cannot be provisioned leaves the active WABA as it was, without it;
      // the cleared fingerprint lets the same reconnect be tried again.
      const ended = live
        ? "reprovision = NULL, provisioning_fingerprint = NULL"
        : "status = 'failed'";
      const guard = `account_id = ? AND waba_id = ? AND ${PROVISIONING_WORK}
               AND provisioning_revision = ? AND provisioning_attempts = ?`;
      this.sql.exec(
        terminal
          ? `UPDATE wabas
             SET ${ended}, provisioning_error = ?, provisioning_next_attempt_at = 0, provisioning_lease_until = NULL
             WHERE ${guard}`
          : `UPDATE wabas
             SET provisioning_error = ?, provisioning_next_attempt_at = ?, provisioning_lease_until = NULL
             WHERE ${guard}`,
        provisioningErrorMessage(failure),
        ...(terminal
          ? [account, id, input.revision, input.attempt]
          : [completedAt + withProvisioningJitter(provisioningBackoffMs(input.attempt)), account, id, input.revision, input.attempt]),
      );
    });
    if (gatewayConfig) {
      await getGatewayStubForWaba(this.env, id)
        .saveConfig(gatewayConfig)
        .catch(() => console.warn(JSON.stringify({ level: "warn", area: "provisioning", event: "reconnect-config-failed", wabaId: id })));
    }
    if (queued) await this.deliverWabaNotices(id);
    return this.getWabaRecord(account, id);
  }

  /**
   * A reconnect's provisioning succeeded: the WABA moves to what it brought, keeping its
   * provisioning date, capabilities and coexistence state, and its session is recorded. A number
   * another WABA took meanwhile stays that WABA's. Inside the caller's transaction; returns the
   * configuration its gateway takes once that commits, with the connection's CONNECTED_AT kept.
   */
  private applyReprovision(accountId: string, wabaId: string, reprovision: Reprovision | null, at: number): Record<string, string> | null {
    this.sql.exec(
      `UPDATE wabas SET provisioning_error = NULL, provisioning_next_attempt_at = 0, provisioning_lease_until = NULL,
         reprovision = NULL WHERE waba_id = ?`,
      wabaId,
    );
    if (!reprovision) return null;
    this.recordSession(wabaId, reprovision.session);
    resetPhoneStatus(this.sql, wabaId);
    this.sql.exec(
      `UPDATE wabas SET meta_access_token = ?, callback_url = COALESCE(?, callback_url), token_expires_at = ?,
         token_data_access_expires_at = ?, token_rejected_at = NULL, last_connected_at = ? WHERE waba_id = ?`,
      reprovision.token,
      reprovision.callbackUrl,
      reprovision.tokenExpiresAt,
      reprovision.tokenDataAccessExpiresAt,
      at,
      wabaId,
    );
    const phones = reprovision.phones.filter((phone) => {
      const owner = this.sql
        .exec("SELECT waba_id FROM phones WHERE phone_number_id = ? AND waba_id != ?", phone.phoneNumberId, wabaId)
        .toArray()[0];
      if (owner) {
        console.warn(JSON.stringify({ level: "warn", area: "provisioning", event: "reconnect-phone-taken", wabaId, phoneNumberId: phone.phoneNumberId }));
      }
      return !owner;
    });
    if (phones.length > 0) {
      const kept = new Set(phones.map((phone) => phone.phoneNumberId));
      for (const row of this.sql.exec("SELECT phone_number_id FROM phones WHERE waba_id = ?", wabaId).toArray()) {
        if (!kept.has(row.phone_number_id as string)) {
          this.sql.exec("DELETE FROM phones WHERE waba_id = ? AND phone_number_id = ?", wabaId, row.phone_number_id);
        }
      }
      for (const phone of phones) {
        this.sql.exec(
          "INSERT OR REPLACE INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, ?, ?)",
          wabaId,
          phone.phoneNumberId,
          phone.displayPhoneNumber,
        );
      }
      this.markConnected(accountId, Date.now());
    }
    const primary = phones[0] ?? phonesOf(wabaId, this.sql)[0];
    const callbackUrl = this.sql.exec("SELECT callback_url FROM wabas WHERE waba_id = ?", wabaId).toArray()[0]?.callback_url;
    if (!primary || typeof callbackUrl !== "string") return null;
    return {
      META_WABA_ID: wabaId,
      META_PHONE_NUMBER_ID: primary.phoneNumberId,
      DISPLAY_PHONE_NUMBER: primary.displayPhoneNumber,
      META_WEBHOOK_CALLBACK_URL: callbackUrl,
    };
  }

  /** Everything an account owns, with every credential stripped (no API-key
   * hashes, no Meta tokens). */
  listAccountResources(accountId: string): AccountResources {
    const id = this.requireAccount(accountId);
    const account = this.sql
      .exec(
        "SELECT account_id, name, created_at FROM accounts WHERE account_id = ?",
        id,
      )
      .toArray()[0];
    if (!account) {
      return { account: null, keys: [], wabas: [], phones: [] };
    }
    const keys = this.keysOf(id);
    const wabas = this.wabasOf(id);
    return {
      account: {
        accountId: id,
        name: account.name as string,
        createdAt: account.created_at as number,
        billingStatus: this.billingStatusOf(id),
        canAddNumber: this.canAddNumber(id),
        funnel: this.funnelOf(id),
      },
      keys,
      wabas,
      phones: wabas.flatMap((w) =>
        w.phones.map((p) => ({ ...p, wabaId: w.wabaId })),
      ),
    };
  }

  /** The account's WABAs in every status, credentials stripped, optionally narrowed to one
   * reference or to the WABA holding one phone. */
  listWabas(accountId: string, filter: { reference?: string; phoneNumberId?: string } = {}): WabaAccess[] {
    return this.wabasOf(this.requireAccount(accountId), filter);
  }

  /** Fills an empty reference. The same value again changes nothing; another one is a `conflict`.
   * Null when the account does not own the WABA. */
  setWabaReference(accountId: string, wabaId: string, reference: string): WabaAccess | "conflict" | null {
    const id = this.requireAccount(accountId);
    const wabaIdN = validateWabaId(wabaId, "wabaId");
    const value = parseWabaReference(reference);
    if (value === null) throw new Error("invalid reference");
    const row = this.sql
      .exec("SELECT reference FROM wabas WHERE account_id = ? AND waba_id = ?", id, wabaIdN)
      .toArray()[0];
    if (!row) return null;
    if (row.reference === null) {
      this.sql.exec(
        "UPDATE wabas SET reference = ? WHERE account_id = ? AND waba_id = ? AND reference IS NULL",
        value,
        id,
        wabaIdN,
      );
    } else if (row.reference !== value) {
      return "conflict";
    }
    return this.getWabaById(wabaIdN);
  }

  private wabasOf(accountId: string, filter: { reference?: string; phoneNumberId?: string } = {}): WabaAccess[] {
    const reference = filter.reference ?? null;
    const phoneNumberId = filter.phoneNumberId ?? null;
    const storage = storageOf(this.sql, accountId);
    return this.sql
      .exec(
        `SELECT ${wabaAccessColumnsFor("w")},
                COALESCE(json_group_array(
                  json_object('phoneNumberId', p.phone_number_id,
                              'displayPhoneNumber', p.display_phone_number)), '[]') AS phones
         FROM wabas w
         LEFT JOIN phones p ON p.waba_id = w.waba_id
         WHERE w.account_id = ?
           AND (? IS NULL OR w.reference = ?)
           AND (? IS NULL OR w.waba_id IN (SELECT waba_id FROM phones WHERE phone_number_id = ?))
         GROUP BY w.waba_id
         ORDER BY w.waba_id`,
        accountId,
        reference,
        reference,
        phoneNumberId,
        phoneNumberId,
      )
      .toArray()
      .map((row) => wabaAccessOf(row, parsePhonesJson((row.phones as string | null) ?? "[]"), storage));
  }

  /**
   * Idempotent organization-to-account provisioning saga (contract section 2):
   * resolves the existing one-to-one link for `organizationId`, or creates the
   * Eccos account AND the active link atomically inside one DO transaction.
   * Never issues an API key and never rebinds an existing link; concurrent or
   * retried calls converge to exactly one account and one link row.
   */
  async ensureOrganizationAccount(
    organizationId: string,
    name?: string,
  ): Promise<EnsuredOrganizationAccount> {
    const orgId = validateOrganizationId(organizationId);
    const accountName = validateLabel(name ?? null, "name") ?? "";
    let result: EnsuredOrganizationAccount | null = null;
    this.ctx.storage.transactionSync(() => {
      const existing = this.sql
        .exec(
          "SELECT account_id, status FROM organization_accounts WHERE organization_id = ?",
          orgId,
        )
        .toArray()[0];
      if (existing) {
        const status = existing.status as string;
        // A link exists: never rebind. Only an active link resolves to an account.
        if (status !== "active") {
          throw new Error(`organization "${orgId}" link is ${status}; access fails closed`);
        }
        result = { accountId: existing.account_id as string, status: "existing" };
        return;
      }
      const accountId = newId("acc");
      const createdAt = Date.now();
      this.sql.exec(
        "INSERT INTO accounts (account_id, name, created_at, notices_enabled_at, history_enabled_at) VALUES (?, ?, ?, ?, ?)",
        accountId,
        accountName,
        createdAt,
        createdAt,
        createdAt,
      );
      this.sql.exec(
        "INSERT INTO organization_accounts (organization_id, account_id, status, created_at) VALUES (?, ?, 'active', ?)",
        orgId,
        accountId,
        createdAt,
      );
      result = { accountId, status: "active" };
    });
    if (!result) throw new Error("organization account provisioning failed");
    return result;
  }

  /** The organizations whose accounts hold these WABAs, for the console's `owned` answer. */
  organizationsHoldingWabas(wabaIds: string[]): string[] {
    const ids = wabaIds.map((id) => validateWabaId(id, "wabaId"));
    if (ids.length === 0) return [];
    return this.sql
      .exec(
        `SELECT DISTINCT o.organization_id FROM wabas w
         JOIN organization_accounts o ON o.account_id = w.account_id AND o.status = 'active'
         WHERE w.waba_id IN (SELECT value FROM json_each(?))`,
        JSON.stringify(ids),
      )
      .toArray()
      .map((row) => row.organization_id as string);
  }

  /** Read the one-to-one organization link. `pending`/`disabled` links are
   * returned as-is so callers fail closed; unknown organizations return null. */
  getOrganizationAccountLink(organizationId: string): OrganizationAccountLink | null {
    const orgId = validateOrganizationId(organizationId);
    const row = this.sql
      .exec(
        "SELECT account_id, status FROM organization_accounts WHERE organization_id = ?",
        orgId,
      )
      .toArray()[0];
    if (!row) return null;
    return {
      accountId: row.account_id as string,
      status: row.status as OrganizationAccountLink["status"],
    };
  }

  /** Organization → active account → resources in one hop (contract §1, §2, §10).
   * A missing link self-heals through the idempotent saga; a pending/disabled
   * link or an unconfigured account fails closed. No credential is opened. */
  async resolveOrganizationContext(
    organizationId: string,
    withAlerts = false,
  ): Promise<{ accountId: string; resources: AccountResources; alerts?: ProactiveAlert[] }> {
    let link = this.getOrganizationAccountLink(organizationId);
    if (!link) {
      const ensured = await this.ensureOrganizationAccount(organizationId);
      link = { accountId: ensured.accountId, status: "active" };
    }
    if (link.status !== "active") {
      throw new Error("This organization is not linked to an Eccos account");
    }
    const resources = this.listAccountResources(link.accountId);
    if (!resources.account) throw new Error(`Account "${link.accountId}" is not configured`);
    // The console's banner rides on its root read, so it costs no call of its own.
    if (withAlerts) return { accountId: link.accountId, resources, alerts: this.listProactiveAlerts(link.accountId) };
    return { accountId: link.accountId, resources };
  }

  /** A live link whose account has lost its active organization reads as expired: it no longer resolves. */
  getConnectLink(accountId: string): ConnectLinkSummary | null {
    const summary = summarizeConnectLink(this.sql, this.requireAccount(accountId));
    if (!summary || this.organizationOf(accountId)) return summary;
    return summary.state === "pending" || summary.state === "opened" ? { ...summary, state: "expired" } : summary;
  }

  async issueConnectLink(accountId: string, creatorUserId: string, replace = false): Promise<IssuedConnectLink | "exists"> {
    const id = this.requireAccount(accountId);
    if (!ORGANIZATION_ID_PATTERN.test(creatorUserId) || creatorUserId.length > ORGANIZATION_ID_MAX_LENGTH) {
      throw new Error("invalid creatorUserId");
    }
    return issueConnectLink(this.sql, id, creatorUserId, replace);
  }

  async resolveConnectLink(token: string): Promise<ConnectLinkGrant | null> {
    return this.connectLinkGrant(await resolveConnectLink(this.sql, token));
  }

  markConnectLinkOpened(linkId: string): void {
    markConnectLinkOpened(this.sql, linkId);
  }

  async claimConnectLink(token: string): Promise<ConnectLinkClaim | "busy" | null> {
    const claimed = await claimConnectLink(this.sql, token);
    if (!claimed || claimed === "busy") return claimed;
    const grant = this.connectLinkGrant(claimed.row);
    if (!grant && claimed.claimId) settleConnectLink(this.sql, claimed.claimId, { kind: "released" });
    return grant && { grant, claimId: claimed.claimId };
  }

  /** The account a claim's link belongs to, for the exchange that runs under it. */
  connectLinkAccount(claimId: string): string | null {
    const row = this.sql
      .exec("SELECT account_id FROM connect_links WHERE selector = ?", claimId.split(".")[0] ?? "")
      .toArray()[0];
    return (row?.account_id as string | undefined) ?? null;
  }

  settleConnectLink(claimId: string, outcome: ConnectLinkSettlement): ConnectLinkSettled | null {
    return settleConnectLink(this.sql, claimId, outcome);
  }

  private organizationOf(accountId: string): string | null {
    const link = this.sql
      .exec("SELECT organization_id FROM organization_accounts WHERE account_id = ? AND status = 'active'", accountId)
      .toArray()[0];
    return (link?.organization_id as string | undefined) ?? null;
  }

  /** Fails closed unless the link's account still has an active organization. */
  private connectLinkGrant(row: ConnectLinkRow | null): ConnectLinkGrant | null {
    const organizationId = row && this.organizationOf(row.accountId);
    if (!row || !organizationId) return null;
    return { ...row, organizationId, canAddNumber: this.canAddNumber(row.accountId) };
  }

  /** `secretRevision` is the WABA's subscriber-secret revision, read by the caller for a subscriber claim. */
  async createSecretClaim(
    accountId: string,
    request: SecretClaimRequest,
    creator: SecretClaimCreator,
    secretRevision?: number,
  ): Promise<IssuedSecretClaim | "too_many_pending"> {
    const id = this.requireAccount(accountId);
    if (!this.organizationOf(id)) throw new Error(`account "${id}" has no active organization`);
    const { userId, clientId } = creator ?? {};
    if (typeof userId !== "string" || !ORGANIZATION_ID_PATTERN.test(userId) || userId.length > ORGANIZATION_ID_MAX_LENGTH) {
      throw new Error("invalid creatorUserId");
    }
    if (typeof clientId !== "string" || !CLIENT_ID_PATTERN.test(clientId)) {
      throw new Error("invalid clientId: expected 1-256 printable characters without spaces");
    }
    const intent = { creatorUserId: userId, clientId };
    if (request?.kind === "api_key") {
      const label = validateLabel(request.label ?? null, "label");
      return createSecretClaim(this.sql, id, { ...intent, kind: "api_key", label, wabaId: null, secretRevision: null });
    }
    if (request?.kind !== "subscriber_secret") throw new Error("invalid secret claim kind");
    const wabaId = validateWabaId(request.wabaId, "wabaId");
    if (!this.ownsWaba(id, wabaId)) throw new Error(`WABA "${wabaId}" is not owned by account "${id}"`);
    if (!Number.isSafeInteger(secretRevision)) throw new Error("invalid secretRevision");
    return createSecretClaim(this.sql, id, {
      ...intent,
      kind: "subscriber_secret",
      label: null,
      wabaId,
      secretRevision: secretRevision as number,
    });
  }

  /** Cancels the WABA's pending subscriber claims, for a secret written some other way. */
  cancelSubscriberSecretClaims(accountId: string, wabaId: string): void {
    cancelSubscriberSecretClaims(this.sql, this.requireAccount(accountId), validateWabaId(wabaId, "wabaId"));
  }

  /** Cancels a spent subscriber claim whose secret revision went stale before its write. */
  cancelSecretClaim(claimId: string): void {
    markSecretClaim(this.sql, claimId, "cancelled_at");
  }

  /** Records that a spent subscriber claim's secret write failed. */
  markSecretClaimFailed(claimId: string): void {
    markSecretClaim(this.sql, claimId, "failed_at");
  }

  async resolveSecretClaim(token: string): Promise<SecretClaim | SecretClaimRefusal | null> {
    const row = await findSecretClaim(this.sql, token);
    if (!row) return null;
    if (row.failed_at != null) return "write_failed";
    if (row.cancelled_at != null) return "cancelled";
    return (isPendingSecretClaim(row) && this.secretClaimOf(row)) || "gone";
  }

  /**
   * Spends a claim, once. An API key is issued in the same transaction; a
   * subscriber claim comes back spent, with the secret revision it was made
   * at, for the caller to generate and store its secret. Null for a token that
   * opens no claim; otherwise a refusal (see `SecretClaimRefusal`).
   */
  async redeemSecretClaim(token: string): Promise<
    | { claim: SecretClaim & { kind: "api_key" }; keyId: string; secret: string }
    | { claim: SecretClaim & { kind: "subscriber_secret" }; secretRevision: number }
    | SecretClaimRefusal
    | null
  > {
    const found = await findSecretClaim(this.sql, token);
    if (!found) return null;
    const apiKey = found.kind === "api_key" ? newApiKey() : null;
    const keyId = apiKey && newId("key");
    const hash = apiKey && (await sha256Hex(apiKey));
    return this.ctx.storage.transactionSync(() => {
      const now = Date.now();
      const claim = this.secretClaimOf(found);
      const spent = claim && spendSecretClaim(this.sql, found.selector as string, keyId, now);
      if (!claim || !spent) {
        const row = this.sql
          .exec("SELECT cancelled_at, failed_at FROM secret_claims WHERE selector = ?", found.selector)
          .toArray()[0];
        if (row?.failed_at != null) return "write_failed";
        return row?.cancelled_at != null ? "cancelled" : "gone";
      }
      if (claim.kind === "subscriber_secret") return { claim, secretRevision: spent.secret_revision as number };
      if (!apiKey || !keyId) throw new Error("api_key claim spent without a key");
      this.sql.exec(
        "INSERT INTO api_keys (key_id, account_id, label, hash, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)",
        keyId,
        claim.accountId,
        claim.label,
        hash,
        now,
      );
      return { claim, keyId, secret: apiKey };
    });
  }

  listSecretClaims(accountId: string): SecretClaim[] {
    return pendingSecretClaims(this.sql, this.requireAccount(accountId))
      .map((row) => this.secretClaimOf(row))
      .filter((claim) => claim !== null);
  }

  /** Fails closed unless the claim's account still has an active organization and, for a subscriber secret, its WABA. */
  private secretClaimOf(row: SecretClaimRow): SecretClaim | null {
    const accountId = row.account_id as string;
    const organizationId = this.organizationOf(accountId);
    if (!organizationId) return null;
    const base = {
      claimId: row.selector as string,
      accountId,
      organizationId,
      creatorUserId: row.creator_user_id as string,
      clientId: row.client_id as string,
      createdAt: row.created_at as number,
      expiresAt: row.expires_at as number,
    };
    if (row.kind === "api_key") return { ...base, kind: "api_key", label: (row.label as string | null) ?? null };
    const wabaId = row.waba_id as string;
    return this.ownsWaba(accountId, wabaId) ? { ...base, kind: "subscriber_secret", wabaId } : null;
  }

  purgeExpiredConnectStates(now = Date.now()): void {
    if (!Number.isFinite(now)) throw new Error("invalid now: expected a finite timestamp");
    this.sql.exec("DELETE FROM connect_states WHERE expires_at <= ?", now);
  }

  /**
   * Register a connect state; INSERT OR REPLACE so a retried start wins. A connect session
   * (`POST /v1/connect-sessions`) needs the account's platform permission and a return origin,
   * and its return URL must be https on exactly that origin.
   */
  startConnectState(
    state: string,
    accountId: string,
    expiresAt: number,
    redirectUri?: string,
    returnTo?: string,
    session?: ConnectSession,
  ): void {
    const s = validateState(state);
    const id = this.requireAccount(accountId);
    if (suspensionOf(this.sql, id)) throw new Error(ACCOUNT_SUSPENDED_ERROR);
    if (session) {
      const platform = this.platform(id);
      if (!platform) throw new Error(PLATFORM_NOT_ENABLED);
      const allowed = platform.returnOrigin;
      if (!allowed) throw new Error(RETURN_ORIGIN_NOT_SET);
      if (!returnTo || returnTo.length > URL_MAX_LENGTH || !onOrigin(returnTo, allowed)) throw new Error(RETURN_URL_NOT_ALLOWED);
      if (parseWabaReference(session.reference) !== session.reference) throw new Error("invalid reference");
    }
    const redirect = validateRedirectUri(redirectUri);
    const back = validateReturnTo(returnTo);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw new Error("invalid expiresAt: must be a future timestamp");
    }
    this.sql.exec(
      `INSERT OR REPLACE INTO connect_states (state, account_id, expires_at, redirect_uri, return_to, session_id, reference)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      s,
      id,
      expiresAt,
      redirect,
      back,
      session?.id ?? null,
      session?.reference ?? null,
    );
  }

  /** Single-use: returns the account once. Expired or unknown states return null. */
  consumeConnectState(state: string): string | null {
    return this.consumeConnectStateRecord(state)?.accountId ?? null;
  }

  consumeConnectStateForAccount(state: string, accountId: string): ConnectStateRecord | null {
    return this.consumeState(state, validateAccountId(accountId));
  }

  consumeConnectStateRecord(state: string): ConnectStateRecord | null {
    return this.consumeState(state, null);
  }

  /** Marks the state used rather than deleting it: until it expires it still says where the
   * browser goes back to (`connectReturn`). */
  private consumeState(state: string, accountId: string | null): ConnectStateRecord | null {
    const s = state?.trim() ?? "";
    if (!s || s.length > STATE_MAX_LENGTH) return null;
    const now = Date.now();
    this.sql.exec("DELETE FROM connect_states WHERE state = ? AND expires_at <= ?", s, now);
    const row = this.sql
      .exec(
        `UPDATE connect_states SET consumed_at = ?
         WHERE state = ? AND consumed_at IS NULL AND (? IS NULL OR account_id = ?)
         RETURNING ${CONNECT_STATE_COLUMNS}`,
        now,
        s,
        accountId,
        accountId,
      )
      .toArray()[0];
    return row ? connectStateRecord(row) : null;
  }

  getConnectStateAccount(state: string): string | null {
    return this.getConnectState(state)?.accountId ?? null;
  }

  getConnectState(state: string): ConnectStateRecord | null {
    const s = state?.trim() ?? "";
    if (!s || s.length > STATE_MAX_LENGTH) return null;
    const row = this.sql
      .exec(`SELECT ${CONNECT_STATE_COLUMNS}, consumed_at FROM connect_states WHERE state = ?`, s)
      .toArray()[0];
    if (!row) return null;
    if ((row.expires_at as number) <= Date.now()) {
      this.sql.exec("DELETE FROM connect_states WHERE state = ?", s);
      return null;
    }
    return row.consumed_at === null ? connectStateRecord(row) : null;
  }

  /**
   * Where the browser goes back once Meta's callback for `state` is handled, used or not, until
   * the state expires. A connect session's return URL counts only while the account is still a
   * platform with that return origin; otherwise, as for any unknown state, null keeps the gateway's page.
   */
  connectReturn(state: string): { returnTo: string; sessionId: string | null } | null {
    const s = state?.trim() ?? "";
    if (!s || s.length > STATE_MAX_LENGTH) return null;
    const row = this.sql
      .exec("SELECT account_id, return_to, session_id FROM connect_states WHERE state = ? AND expires_at > ?", s, Date.now())
      .toArray()[0];
    const returnTo = (row?.return_to as string | null) ?? null;
    if (!row || !returnTo) return null;
    const sessionId = (row.session_id as string | null) ?? null;
    if (sessionId !== null) {
      const allowed = this.platform(row.account_id as string)?.returnOrigin;
      if (!allowed || !onOrigin(returnTo, allowed)) return null;
    }
    return { returnTo, sessionId };
  }

  /** A live connect session's account, while it is not suspended and has an active organization. */
  connectSessionGrant(state: string): { accountId: string; organizationId: string; canAddNumber: boolean } | null {
    const record = this.getConnectState(state);
    const organizationId = record?.session && !suspensionOf(this.sql, record.accountId) ? this.organizationOf(record.accountId) : null;
    if (!record || !organizationId) return null;
    return { accountId: record.accountId, organizationId, canAddNumber: this.canAddNumber(record.accountId) };
  }

  /** Operator-only: the platform permission. Enabling keeps the first date; disabling keeps the return origin. */
  setPlatformEnabled(accountId: string, enabled: boolean): number | null {
    const id = this.requireAccount(accountId);
    const row = this.sql
      .exec(
        "UPDATE accounts SET platform_enabled_at = CASE WHEN ? THEN COALESCE(platform_enabled_at, ?) END WHERE account_id = ? RETURNING platform_enabled_at",
        enabled ? 1 : 0,
        Date.now(),
        id,
      )
      .one();
    return (row.platform_enabled_at as number | null) ?? null;
  }

  /** The platform's own setting, from the console: refused unless the operator enabled the account. */
  setPlatformReturnOrigin(accountId: string, origin: string | null): string | null {
    const id = this.requireAccount(accountId);
    if (!this.platform(id)) throw new Error(PLATFORM_NOT_ENABLED);
    const value = origin === null ? null : parseReturnOrigin(origin);
    if (value === null && origin !== null) throw new Error("invalid origin: expected https://host[:port], with no path");
    this.sql.exec("UPDATE accounts SET platform_return_origin = ? WHERE account_id = ?", value, id);
    return value;
  }

  /** Null when the account is not a platform. Creating a session and returning from one both go through here. */
  platform(accountId: string): PlatformSettings | null {
    const row = this.sql
      .exec("SELECT platform_enabled_at, platform_return_origin FROM accounts WHERE account_id = ?", accountId)
      .toArray()[0];
    if (row?.platform_enabled_at == null) return null;
    return { returnOrigin: (row.platform_return_origin as string | null) ?? null };
  }

  /** Cheap liveness probe for readiness checks — no credentials involved. */
  getHealth(): { ok: true; accounts: number; wabas: number } {
    const accountRow = this.sql
      .exec("SELECT COUNT(*) AS c FROM accounts")
      .toArray()[0];
    const wabaRow = this.sql
      .exec("SELECT COUNT(*) AS c FROM wabas")
      .toArray()[0];
    return {
      ok: true,
      accounts: Number(accountRow?.c ?? 0),
      wabas: Number(wabaRow?.c ?? 0),
    };
  }

  private requireAccount(accountId: string): string {
    const id = validateAccountId(accountId);
    const row = this.sql
      .exec("SELECT account_id FROM accounts WHERE account_id = ?", id)
      .toArray()[0];
    if (!row) throw new Error(`account "${id}" does not exist`);
    return id;
  }

  /**
   * Records that Meta refused the message-history sync because history sharing is
   * off (`2593109`), as the history webhook reports it after the handoff. Only a
   * coexistence onboarding owes that sync, so any other WABA is left untouched.
   * Idempotent: applying the same refusal again writes the same row.
   * `dataOwner` is the account whose data the WABA's gateway holds, else the one that removed it: a refusal
   * left from the previous owner never marks the next one's sync.
   */
  markHistorySharingOff(wabaId: string, dataOwner: string | null = null): void {
    const id = validateWabaId(wabaId, "wabaId");
    const historyRequestId = syncUnavailableMarker("history_sharing_off");
    const row = this.sql
      .exec(
        `SELECT ${COEXISTENCE_COLUMNS} FROM wabas WHERE waba_id = ? AND onboarding_type = 'coexistence' AND account_id = COALESCE(?, account_id)`,
        id,
        dataOwner ?? removedOwnerOf(this.sql, id),
      )
      .toArray()[0];
    if (!row) return;
    // The status is what the sync state now is, not "unavailable": the contacts sync may still be pending.
    const { status } = coexistenceOf({ ...row, history_sync_request_id: historyRequestId });
    this.sql.exec(
      `UPDATE wabas
       SET history_sync_request_id = ?, coexistence_sync_status = ?, coexistence_sync_error = ?
       WHERE waba_id = ? AND onboarding_type = 'coexistence'`,
      historyRequestId,
      status,
      syncUnavailableError({
        contactsRequestId: (row.contacts_sync_request_id as string | null) ?? null,
        historyRequestId,
      }),
      id,
    );
  }
}
