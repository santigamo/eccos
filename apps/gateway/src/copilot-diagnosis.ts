import type {
  CopilotDiagnosis,
  CopilotHealthEntity,
  CopilotRead,
  CopilotSendError,
  CopilotSyncCode,
  SendState,
} from "@eccos/gateway-contract";
import { GRAPH_CODE_OAUTH, metaErrorCodes } from "@eccos/core/send";
import { type CoexistenceState, syncUnavailableReason } from "./coexistence";
import { extractTokenTargetIds, healthFromDebugData } from "./meta/connect-api";
import { type Cfg, read } from "./meta/waba-diagnostics";

type Raw = Record<string, unknown>;

const WABA_FIELDS = [
  "account_review_status", "business_verification_status", "ownership_type", "country", "currency",
  "timezone_id", "owner_business_info", "on_behalf_of_business_info", "health_status",
];
const PHONE_FIELDS = [
  "status", "is_on_biz_app", "platform_type", "code_verification_status", "name_status", "account_mode",
  "quality_rating", "messaging_limit_tier", "health_status",
];
const HEALTH_ENTITIES = new Set(["WABA", "PHONE_NUMBER", "BUSINESS", "APP"]);
/** A refusal that is not about one field: retrying field by field would only repeat it. */
const NODE_WIDE_CODES = new Set([GRAPH_CODE_OAUTH, 4, 17, 613, 80008]);

const record = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
/** A Meta enum value; anything that does not look like one (free text) reads as null. */
const code = (value: unknown) => (typeof value === "string" && /^[\w.-]{1,64}$/.test(value) ? value : null);
const bool = (value: unknown) => (typeof value === "boolean" ? value : null);

type Answer = Awaited<ReturnType<typeof read>>;

/** A failed request (network, timeout) reads as status 0: its exception text can carry the URL's token. */
const safeRead = (cfg: Cfg, path: string, auth: string): Promise<Answer> =>
  read(cfg, path, auth).catch(() => ({ status: 0, code: null, subcode: null, message: null }));

/** A Graph answer with Meta's error message dropped. */
function sanitized(answer: Answer): CopilotRead<unknown> {
  if ("value" in answer) return answer;
  return { error: { status: answer.status, code: num(answer.code), subcode: num(answer.subcode) } };
}

function project<T>(answer: CopilotRead<unknown>, fn: (value: unknown) => T): CopilotRead<T> {
  return "value" in answer ? { value: fn(answer.value) } : answer;
}

type Node = (field: string) => CopilotRead<unknown>;

/** One request per node; per-field reads only after a 400 about the fields, so one cannot hide the rest. */
async function readNode(cfg: Cfg, node: string, fields: string[], token: string): Promise<Node> {
  const pick = (answer: Answer, field: string) => project(sanitized(answer), (value) => (value as Raw)[field] ?? null);
  const all = await safeRead(cfg, `${node}?fields=${fields.join(",")}`, token);
  if ("value" in all || all.status !== 400 || NODE_WIDE_CODES.has(num(all.code) ?? -1)) return (field) => pick(all, field);
  const answers = new Map(
    await Promise.all(fields.map(async (field) => [field, pick(await safeRead(cfg, `${node}?fields=${field}`, token), field)] as const)),
  );
  return (field) => answers.get(field) ?? { value: null };
}

/** Only this deployment's app among `APP` entities, and no ids or Meta sentences. */
function healthOf(raw: unknown, appId: string | undefined): CopilotHealthEntity[] | null {
  const health = record(raw);
  if (!health) return null;
  const entities = (Array.isArray(health.entities) ? health.entities : []).map(record).filter(
    (entity): entity is Raw =>
      !!entity &&
      HEALTH_ENTITIES.has(entity.entity_type as string) &&
      (entity.entity_type !== "APP" || (!!appId && String(entity.id) === appId)),
  );
  return entities.map((entity) => ({
    entityType: entity.entity_type as string,
    canSendMessage: code(entity.can_send_message),
    errors: (Array.isArray(entity.errors) ? entity.errors : [])
      .map(record)
      .filter((error): error is Raw => error !== null)
      .map((error) => ({ code: num(error.error_code), subcode: num(error.error_subcode) })),
  }));
}

function ownerOf(value: unknown) {
  const owner = record(value);
  if (typeof owner?.id !== "string" || !/^\d{1,32}$/.test(owner.id)) return null;
  const name = typeof owner.name === "string" ? owner.name.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 80) : "";
  return { id: owner.id, name: name || null };
}

/** A stored failed send (`outbound_messages.error`) as codes; the recipient, request and Meta message stay behind. */
export function sendErrorOf(errorJson: string | null, createdAt: number): CopilotSendError {
  let envelope: unknown = null;
  try {
    envelope = errorJson ? JSON.parse(errorJson) : null;
  } catch {}
  const { errorCode, errorSubcode } = metaErrorCodes(envelope);
  return { code: errorCode, subcode: errorSubcode, createdAt, fbtraceId: code(record(record(envelope)?.error)?.fbtrace_id) };
}

function syncCode(startedAt: number | null, requestId: string | null): CopilotSyncCode {
  if (requestId) return syncUnavailableReason(requestId) ?? "accepted";
  return startedAt === null ? "not_started" : "unconfirmed";
}

function tokenOf(value: unknown, wabaId: string) {
  const data = record(record(value)?.data) ?? {};
  const health = healthFromDebugData(data);
  const scopes = Array.isArray(data.scopes) ? data.scopes : [];
  return {
    valid: health?.valid ?? null,
    expiresAt: health?.expiresAt ?? null,
    dataAccessExpiresAt: health?.dataAccessExpiresAt ?? null,
    scopes: {
      management: scopes.includes("whatsapp_business_management"),
      messaging: scopes.includes("whatsapp_business_messaging"),
    },
    coversWaba: extractTokenTargetIds(value).includes(wabaId),
  };
}

function subscribedAppsOf(value: unknown, appId: string | undefined) {
  const data = record(value)?.data;
  const apps = Array.isArray(data) ? data : [];
  const ours = apps.filter((app) => !!appId && String(record(record(app)?.whatsapp_business_api_data)?.id) === appId).length;
  return { eccosSubscribed: ours > 0, otherApps: apps.length - ours };
}

export interface CopilotDiagnosisInput {
  wabaId: string;
  phoneNumberId: string | null;
  token: string;
  sendState: SendState;
  sendBlockCode: string | null;
  coexistence: CoexistenceState;
  recentErrors: Promise<CopilotSendError[]>;
  lastDeliveredAt: Promise<number | null>;
}

/** `cfg.fetch` carries the customer token's reads (the token watcher); `debug_token` runs on the app token, outside it. */
export async function copilotDiagnosis(cfg: Cfg, input: CopilotDiagnosisInput): Promise<CopilotDiagnosis> {
  const { wabaId, phoneNumberId, token, coexistence } = input;
  const [debug, waba, apps, phone, recentErrors, lastDeliveredAt] = await Promise.all([
    safeRead({ ...cfg, fetch: undefined }, `debug_token?input_token=${encodeURIComponent(token)}`, `${cfg.META_APP_ID}|${cfg.META_APP_SECRET}`),
    readNode(cfg, wabaId, WABA_FIELDS, token),
    safeRead(cfg, `${wabaId}/subscribed_apps`, token),
    phoneNumberId ? readNode(cfg, phoneNumberId, PHONE_FIELDS, token) : null,
    input.recentErrors,
    input.lastDeliveredAt,
  ]);
  const field = (node: Node, name: string) => project(node(name), code);

  return {
    token: project(sanitized(debug), (value) => tokenOf(value, wabaId)),
    waba: {
      accountReviewStatus: field(waba, "account_review_status"),
      businessVerificationStatus: field(waba, "business_verification_status"),
      ownershipType: field(waba, "ownership_type"),
      country: field(waba, "country"),
      currency: field(waba, "currency"),
      timezoneId: field(waba, "timezone_id"),
      owner: project(waba("owner_business_info"), ownerOf),
      onBehalfOf: project(waba("on_behalf_of_business_info"), (value) => record(value) !== null),
      health: project(waba("health_status"), (value) => healthOf(value, cfg.META_APP_ID)),
    },
    subscribedApps: project(sanitized(apps), (value) => subscribedAppsOf(value, cfg.META_APP_ID)),
    phone: phone && {
      status: field(phone, "status"),
      isOnBizApp: project(phone("is_on_biz_app"), bool),
      platformType: field(phone, "platform_type"),
      codeVerificationStatus: field(phone, "code_verification_status"),
      nameStatus: field(phone, "name_status"),
      accountMode: field(phone, "account_mode"),
      qualityRating: field(phone, "quality_rating"),
      messagingLimitTier: field(phone, "messaging_limit_tier"),
      health: project(phone("health_status"), (value) => healthOf(value, cfg.META_APP_ID)),
    },
    send: { state: input.sendState, blockCode: input.sendBlockCode, recentErrors, lastDeliveredAt },
    coexistence: {
      onboardingType: coexistence.onboardingType,
      verifiedOnboardingType: coexistence.verifiedOnboardingType,
      status: coexistence.status,
      deadlineAt: coexistence.deadlineAt,
      contacts: syncCode(coexistence.contactsStartedAt, coexistence.contactsRequestId),
      history: syncCode(coexistence.historyStartedAt, coexistence.historyRequestId),
    },
  };
}
