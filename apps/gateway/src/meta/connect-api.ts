import { graphBaseUrl, type CoreConfig } from "@eccos/core/config-schema";
import { GRAPH_CODE_OAUTH } from "@eccos/core/send";

type MetaAppConfig = Pick<CoreConfig, "META_GRAPH_VERSION" | "META_APP_SECRET" | "META_APP_ID">;
type MetaGraphConfig = Pick<CoreConfig, "META_GRAPH_VERSION">;
type MetaSubscriptionConfig = Pick<CoreConfig, "META_GRAPH_VERSION" | "META_WEBHOOK_VERIFY_TOKEN">;

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Unix ms; 0 means Meta says it never expires, null that it did not say. */
export interface TokenHealth {
  valid: boolean;
  expiresAt: number | null;
  dataAccessExpiresAt: number | null;
}

const ms = (seconds: unknown) =>
  typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;

/** The token's health from the `data` of a debug_token answer, or null when it carries no verdict. */
export function healthFromDebugData(data: Record<string, unknown> | null): TokenHealth | null {
  if (typeof data?.is_valid !== "boolean") return null;
  return { valid: data.is_valid, expiresAt: ms(data.expires_at), dataAccessExpiresAt: ms(data.data_access_expires_at) };
}

export class MetaGraphError extends Error {
  readonly status: number;
  /** Meta's `error.message` verbatim, or null when the body carried none.
   * `message` keeps the operation prefix for logs; this is the sentence a
   * console may show an operator on its own. */
  readonly graphMessage: string | null;
  /** Meta's numeric `error.code`, or null when the body carried none. */
  readonly code: number | null;
  /** Meta's numeric `error.error_subcode`, or null when the body carried none. */
  readonly subcode: number | null;
  /** Meta's `error.fbtrace_id`, which Meta support asks for, or null. */
  readonly fbtraceId: string | null;

  constructor(
    operation: string,
    status: number,
    message: string | null,
    code: number | null = null,
    subcode: number | null = null,
    fbtraceId: string | null = null,
  ) {
    super(`${operation} failed: ${status}${message ? `: ${message}` : ""}`);
    this.name = "MetaGraphError";
    this.status = status;
    this.graphMessage = message;
    this.code = code;
    this.subcode = subcode;
    this.fbtraceId = fbtraceId;
  }
}

export function graphError(prefix: string, res: Response, json: unknown): MetaGraphError {
  const error = asRecord(asRecord(json)?.error);
  const message = typeof error?.message === "string" ? error.message : null;
  const code = typeof error?.code === "number" ? error.code : null;
  const subcode = typeof error?.error_subcode === "number" ? error.error_subcode : null;
  const fbtraceId = typeof error?.fbtrace_id === "string" && error.fbtrace_id ? error.fbtrace_id : null;
  return new MetaGraphError(prefix, res.status, message, code, subcode, fbtraceId);
}

/** code -> Business Integration System User access token (60 days). */
export async function exchangeCodeForToken(
  cfg: MetaAppConfig,
  code: string,
  redirectUri?: string,
): Promise<string> {
  const query = [
    `client_id=${encodeURIComponent(cfg.META_APP_ID ?? "")}`,
    `client_secret=${encodeURIComponent(cfg.META_APP_SECRET)}`,
    `code=${encodeURIComponent(code)}`,
  ];
  if (redirectUri) query.push(`redirect_uri=${encodeURIComponent(redirectUri)}`);
  const url = `${graphBaseUrl(cfg)}/oauth/access_token?${query.join("&")}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const json = (await res.json().catch(() => null)) as { access_token?: string } | null;
  if (!res.ok || !json?.access_token) throw graphError("exchange", res, json);
  return json.access_token;
}

export interface PhoneNumber {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
}

const MAX_PHONE_NUMBER_PAGES = 100;

/** Every page of GET /<waba_id>/phone_numbers`query`, following `paging.next` on Graph's own host. */
async function phoneNumberRecords(
  cfg: MetaGraphConfig,
  wabaId: string,
  token: string,
  query = "",
): Promise<Record<string, unknown>[]> {
  const graphOrigin = new URL(graphBaseUrl(cfg)).origin;
  let nextUrl: string | null = `${graphBaseUrl(cfg)}/${encodeURIComponent(wabaId)}/phone_numbers${query}`;
  const seenUrls = new Set<string>();
  const records: Record<string, unknown>[] = [];

  for (let page = 0; page < MAX_PHONE_NUMBER_PAGES && nextUrl; page++) {
    if (seenUrls.has(nextUrl)) throw new Error("phone_numbers pagination repeated a page");
    seenUrls.add(nextUrl);
    const res = await fetch(nextUrl, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: unknown;
      paging?: { next?: unknown };
    } | null;
    if (!res.ok) throw graphError("phone_numbers", res, json);
    if (Array.isArray(json?.data)) {
      for (const value of json.data) {
        const record = asRecord(value);
        if (typeof record?.id === "string" && record.id.trim() !== "") records.push(record);
      }
    }
    const rawNext = typeof json?.paging?.next === "string" ? json.paging.next : null;
    if (!rawNext) {
      nextUrl = null;
      break;
    }
    const parsedNext: URL = new URL(rawNext, nextUrl);
    if (parsedNext.origin !== graphOrigin) throw new Error("phone_numbers pagination returned an unexpected host");
    parsedNext.searchParams.delete("access_token");
    nextUrl = parsedNext.href;
  }

  if (nextUrl !== null && seenUrls.size >= MAX_PHONE_NUMBER_PAGES) {
    throw new Error("phone_numbers pagination exceeded the page limit");
  }
  return records;
}

/** GET /<waba_id>/phone_numbers with the business token. */
export async function listPhoneNumbers(
  cfg: MetaGraphConfig,
  wabaId: string,
  token: string,
): Promise<PhoneNumber[]> {
  return (await phoneNumberRecords(cfg, wabaId, token)).map((record) => ({
    id: record.id as string,
    ...(typeof record.display_phone_number === "string" ? { display_phone_number: record.display_phone_number } : {}),
    ...(typeof record.verified_name === "string" ? { verified_name: record.verified_name } : {}),
  }));
}

/**
 * What Meta says a business phone number actually is — the authoritative answer
 * to "was this really a WhatsApp Business app (coexistence) onboarding?".
 *
 * Source, verbatim from "Onboard WhatsApp Business app users" → *Check
 * onboarding status* (read 2026-09-01):
 *
 *     curl 'https://graph.facebook.com/v25.0/106540352242922?fields=is_on_biz_app,platform_type' \
 *     -H 'Authorization: Bearer EAAJB...'
 *
 *     {"is_on_biz_app": true, "platform_type": "CLOUD_API", "id": "106540352242922"}
 *
 * Meta labels the step "(optional)". It is not optional for Eccos: it is the
 * only thing standing between an assumption made at `/connect` and the
 * once-only `smb_app_data` sync that assumption authorises. A field Meta does
 * not return comes back as `null` rather than `false`, because the caller's
 * policy distinguishes "Meta says no" from "Meta did not say" — see
 * `verifiedOnboardingTypeFrom` in `src/coexistence.ts`.
 *
 * Throws `MetaGraphError` on a non-2xx. The caller must treat a throw as "not
 * known yet" and try again later; it must never treat it as a verdict.
 */
export interface PhoneNumberOnboarding {
  isOnBizApp: boolean | null;
  platformType: string | null;
}

export async function getPhoneNumberOnboarding(
  cfg: MetaGraphConfig,
  phoneNumberId: string,
  token: string,
): Promise<PhoneNumberOnboarding> {
  const url = `${graphBaseUrl(cfg)}/${encodeURIComponent(phoneNumberId)}?fields=is_on_biz_app%2Cplatform_type`;
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) throw graphError("phone_number onboarding", res, json);
  const record = asRecord(json);
  return {
    isOnBizApp: typeof record?.is_on_biz_app === "boolean" ? record.is_on_biz_app : null,
    platformType: typeof record?.platform_type === "string" ? record.platform_type : null,
  };
}

export function extractTokenTargetIds(payload: unknown): string[] {
  const data = asRecord(asRecord(payload)?.data);
  const granularScopes = Array.isArray(data?.granular_scopes) ? data.granular_scopes : [];
  const targetIds = new Set<string>();

  for (const granularScope of granularScopes) {
    const scope = asRecord(granularScope);
    if (!scope) continue;
    const name = scope?.scope;
    if (name !== "whatsapp_business_management" && name !== "whatsapp_business_messaging") continue;
    const ids = Array.isArray(scope.target_ids) ? scope.target_ids : [];
    for (const id of ids) {
      if (typeof id === "string" && id.trim() !== "") targetIds.add(id);
    }
  }

  return [...targetIds];
}

/**
 * What `debug_token` says about a token, as a verdict rather than an exception.
 *
 * The distinction this type exists for: `foreign_app` is a DEAD END and
 * `invalid_token` is a RETRY, and only Meta can tell them apart. Both look like
 * one 400 to a caller that only sees a thrown error, which is why the pasted-
 * token path needs a result here and cannot read the message text.
 *
 * `error` carries the Graph failure verbatim so the throwing wrapper below can
 * keep raising exactly what it always raised — the Embedded Signup path reports
 * a failure detail built from it, and this refactor must not reword it.
 */
export type TokenInspection =
  | { kind: "ok"; targetIds: string[]; health: TokenHealth | null }
  /**
   * The token was issued by a DIFFERENT Meta app than this deployment's.
   *
   * Meta only lets an app inspect its own tokens: `debug_token` needs an app
   * access token (or a developer's user token) belonging to the issuing app,
   * and answers anything else with OAuthException code 100, "The App_id in the
   * input_token did not match the Viewing App". So this is not "we could not
   * check" — it is Meta stating the token belongs elsewhere, and no amount of
   * retrying changes it.
   */
  | { kind: "foreign_app"; error: MetaGraphError | null }
  /** Own-app token, but expired or revoked (Graph 190, or `is_valid: false`). */
  | { kind: "invalid_token"; error: MetaGraphError | null };

/**
 * Ask Meta what a token is, using this deployment's own app credentials.
 *
 * The token rides in `input_token` (the documented shape, and the same one the
 * Embedded Signup path has always used); the app access token rides in the
 * Authorization header so it never lands in a URL.
 *
 * A field Meta does not return is not a verdict — the same rule
 * `getPhoneNumberOnboarding` states. So the 200-shaped checks below only fire
 * on values Meta actually sent: an ABSENT `app_id` is never read as a mismatch,
 * and only a literal `is_valid: false` counts as invalid. Anything else that
 * fails throws, and the caller reports it as an unclassified failure rather
 * than inventing one of these two verdicts.
 */
export async function inspectToken(cfg: MetaAppConfig, token: string): Promise<TokenInspection> {
  if (!cfg.META_APP_ID) throw new Error("META_APP_ID is required to inspect Embedded Signup token");
  const appAccessToken = `${cfg.META_APP_ID}|${cfg.META_APP_SECRET}`;
  const url =
    `${graphBaseUrl(cfg)}/debug_token` +
    `?input_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${appAccessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const error = graphError("debug_token", res, json);
    const code = asRecord(asRecord(json)?.error)?.code;
    if (code === 100) return { kind: "foreign_app", error };
    if (code === GRAPH_CODE_OAUTH) return { kind: "invalid_token", error };
    throw error;
  }
  const data = asRecord(asRecord(json)?.data);
  // The 200-shaped variant of the same fact: Meta answered, and named an issuer
  // that is not us. Treated identically to code 100 — the deployment's app is
  // the only issuer whose tokens it can introspect, and therefore trust.
  if (typeof data?.app_id === "string" && data.app_id !== cfg.META_APP_ID) {
    return { kind: "foreign_app", error: null };
  }
  if (data?.is_valid === false) return { kind: "invalid_token", error: null };
  return { kind: "ok", targetIds: extractTokenTargetIds(json), health: healthFromDebugData(data) };
}

/**
 * The Embedded Signup path's view of {@link inspectToken}: target ids or a
 * throw. It keeps that path's behaviour byte for byte — every non-`ok` verdict
 * was a thrown `MetaGraphError` before this seam existed, and still is.
 */
async function inspectOrThrow(cfg: MetaAppConfig, token: string) {
  const inspection = await inspectToken(cfg, token);
  if (inspection.kind === "ok") return inspection;
  throw inspection.error ?? new Error(`debug_token rejected the token: ${inspection.kind}`);
}

export async function findWabaPhoneNumbers(
  cfg: MetaAppConfig,
  token: string,
): Promise<{ wabaId: string; phones: PhoneNumber[] } | null> {
  const matches = await findWabaPhoneNumbersForToken(cfg, token);
  return matches[0] ?? null;
}

export async function findWabaPhoneNumbersForToken(
  cfg: MetaAppConfig,
  token: string,
): Promise<Array<{ wabaId: string; phones: PhoneNumber[] }>> {
  return (await discoverWabasForToken(cfg, token)).matches;
}

/** {@link findWabaPhoneNumbersForToken} plus what the same `debug_token` call said about the token's expiry. */
export async function discoverWabasForToken(cfg: MetaAppConfig, token: string) {
  const inspection = await inspectOrThrow(cfg, token);
  return { matches: await wabaMatchesForTargetIds(cfg, inspection.targetIds, token), health: inspection.health };
}

/**
 * The phone numbers behind a set of WABA ids the token already named.
 *
 * Split out of {@link findWabaPhoneNumbersForToken} so a caller that has
 * already inspected the token (the console's pasted-token path, which needs the
 * verdict itself) can discover phones without paying for a second
 * `debug_token` round-trip.
 *
 * A WABA with no phone numbers is not a match: there is nothing to register.
 * The first per-WABA error is re-thrown after the loop so one unreadable WABA
 * cannot silently shrink the answer to a subset.
 */
export async function wabaMatchesForTargetIds(
  cfg: MetaGraphConfig,
  targetIds: string[],
  token: string,
): Promise<Array<{ wabaId: string; phones: PhoneNumber[] }>> {
  const matches: Array<{ wabaId: string; phones: PhoneNumber[] }> = [];
  let firstError: unknown;
  for (const targetId of targetIds) {
    try {
      const phones = await listPhoneNumbers(cfg, targetId, token);
      if (phones.length > 0) matches.push({ wabaId: targetId, phones });
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError) throw firstError;
  return matches;
}

/**
 * Prove a token against ONE WhatsApp Business Account the operator named
 * (eccos-up9 follow-up): the console's pasted-token path when discovery has
 * nothing to go on.
 *
 * `debug_token`'s `target_ids` is issuance-time metadata Meta returns nullable
 * — measured absent on a System User token that could read the WABA fine —
 * so the operator's id seeds discovery instead, and Meta's live answer to
 * `GET /<waba_id>/phone_numbers` is the authorization check: it is the same
 * read every Cloud API operation on the WABA needs, and Meta refuses it for
 * an id the token cannot load.
 *
 * A 4xx is that refusal, as a verdict — a mistyped id and an unassigned asset
 * look the same to Graph ("does not exist, cannot be loaded due to missing
 * permissions"), so the caller words both remedies. Anything else (5xx, a
 * timeout, the pagination guards) is re-thrown: Meta failing is not Meta
 * refusing, and must not be reported as one. An empty phone list is a
 * readable WABA with no number, and is the caller's to judge.
 */
export type WabaProbe =
  | { kind: "ok"; phones: PhoneNumber[] }
  | { kind: "no_access"; error: MetaGraphError };

export async function probeWabaWithToken(
  cfg: MetaGraphConfig,
  wabaId: string,
  token: string,
): Promise<WabaProbe> {
  try {
    return { kind: "ok", phones: await listPhoneNumbers(cfg, wabaId, token) };
  } catch (error) {
    if (error instanceof MetaGraphError && error.status >= 400 && error.status < 500) {
      return { kind: "no_access", error };
    }
    throw error;
  }
}

/** POST /<waba_id>/subscribed_apps pointing the callback at this Worker. */
export async function subscribeApp(
  cfg: MetaSubscriptionConfig,
  wabaId: string,
  token: string,
  callbackUrl: string,
): Promise<void> {
  const body = new URLSearchParams();
  body.set("override_callback_uri", callbackUrl);
  body.set("verify_token", cfg.META_WEBHOOK_VERIFY_TOKEN);
  const res = await fetch(`${graphBaseUrl(cfg)}/${wabaId}/subscribed_apps`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw graphError("subscribed_apps", res, json);
}

/**
 * POST /<phone_number_id>/register: puts a verified number on the Cloud API. `pin` becomes its
 * two-step verification PIN, or must match the one it already has.
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration
 */
export async function registerPhone(cfg: MetaGraphConfig, phoneNumberId: string, token: string, pin: string): Promise<void> {
  const res = await fetch(`${graphBaseUrl(cfg)}/${encodeURIComponent(phoneNumberId)}/register`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", pin }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw graphError("register", res, json);
}

/** GET /<waba_id>?fields=id: the cheapest read that proves the WABA exists and the token may see it. */
export async function readWaba(cfg: MetaGraphConfig, wabaId: string, token: string): Promise<void> {
  const res = await fetch(`${graphBaseUrl(cfg)}/${wabaId}?fields=id`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw graphError("waba", res, json);
}

/**
 * GET /<waba_id>/phone_numbers?fields=id,quality_rating,whatsapp_business_manager_messaging_limit,status,platform_type,is_on_biz_app:
 * each number's quality rating, its portfolio's messaging limit tier, and its Cloud API status,
 * every page, so a RED or dropped number past the first is never missed; a failed page fails the read.
 * `id` stays first so callers matching `/phone_numbers?fields=id` keep working.
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits
 * (read 2026-12-12): `{"whatsapp_business_manager_messaging_limit": "TIER_250", "id": "..."}`.
 */
export async function readPhoneQuality(
  cfg: MetaGraphConfig,
  wabaId: string,
  token: string,
): Promise<
  {
    phoneNumberId: string;
    rating: string | null;
    limit: string | null;
    status: string | null;
    platformType: string | null;
    isOnBizApp: boolean | null;
  }[]
> {
  const records = await phoneNumberRecords(
    cfg,
    wabaId,
    token,
    "?fields=id,quality_rating,whatsapp_business_manager_messaging_limit,status,platform_type,is_on_biz_app&limit=100",
  );
  const enumOf = (value: unknown) => (typeof value === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(value) ? value : null);
  return records.map((phone) => ({
    phoneNumberId: phone.id as string,
    rating: enumOf(phone.quality_rating),
    limit: enumOf(phone.whatsapp_business_manager_messaging_limit),
    status: enumOf(phone.status),
    platformType: enumOf(phone.platform_type),
    isOnBizApp: typeof phone.is_on_biz_app === "boolean" ? phone.is_on_biz_app : null,
  }));
}

/** DELETE /<waba_id>/subscribed_apps: removes this app's subscription so the next POST re-creates it. */
export async function unsubscribeApp(cfg: MetaSubscriptionConfig, wabaId: string, token: string): Promise<void> {
  const res = await fetch(`${graphBaseUrl(cfg)}/${wabaId}/subscribed_apps`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw graphError("subscribed_apps", res, json);
}
