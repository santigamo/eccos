/**
 * Meta Embedded Signup session logging, parsed safely.
 *
 * Meta's "Onboard WhatsApp Business app users" requirements list ends with
 * *"You must use Embedded Signup with session logging"* — the `message` event
 * listener on the page that spawned the flow. It is the only source of two
 * things nothing else reports: **which screen a customer abandoned on**, and
 * the **error code and session id** when they use the flow's own error
 * reporter. The asset ids it also carries are already obtained server-side from
 * the token exchange, so this listener is telemetry, not a data path.
 *
 * ── ORIGIN CHECKING ─────────────────────────────────────────────────────────
 * Meta's published sample gates on `event.origin.endsWith('facebook.com')`,
 * which also accepts `https://notfacebook.com` and `https://evil-facebook.com`.
 * Since this payload is forwarded to the audit log, we do not copy that bug:
 * `isMetaOrigin` parses the origin and requires https plus a hostname that is
 * exactly `facebook.com` or a subdomain of it. Anything else is dropped.
 *
 * Nothing here ever touches the authorization code. That arrives through
 * `FB.login`'s response callback, has a 30-second TTL, and goes straight to the
 * server — it is deliberately not part of this shape, so no future change to
 * the audit payload can start logging it.
 */

/** The `type` Meta stamps on every Embedded Signup session message. */
export const SESSION_EVENT_TYPE = "WA_EMBEDDED_SIGNUP";

/** Meta-owned domains observed for diagnostic message facts (never widened for `parseSessionEvent` without evidence). */
export const META_RELATED_DOMAINS = ["facebook.com", "meta.com", "whatsapp.com", "facebook.net", "fb.com"] as const;

/** Known Meta `type` and `event` values; everything else is collapsed to `"other"`. */
const OBSERVED_TYPES: ReadonlySet<string> = new Set([SESSION_EVENT_TYPE]);
const OBSERVED_EVENTS: ReadonlySet<string> = new Set([
  "FINISH",
  "FINISH_ONLY_WABA",
  "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
  "CANCEL",
  "ERROR",
]);

/** Meta error codes are 6-7 digits (not personal data); accepting any discovers new codes. 8+ digits could be a phone number. */
const META_ERROR_CODE = /^\d{6,7}$/;
/** Strict lower-snake key without dots or digits: discovers new Meta keys while excluding tokens, IDs, phone numbers, and emails. */
const SAFE_KEY = /^[a-z][a-z_]{0,31}$/;

export const MAX_OBSERVED_MESSAGES = 20;
export const MAX_OBSERVED_KEYS = 20;
export const MAX_LATE_MESSAGE_SENDS = 2;
const MAX_OBSERVED_AT_MS = 86_400_000;
const MAX_OBSERVED_COUNT = 10_000;
const MAX_OBSERVED_DROPPED = 10_000;

const MESSAGE_SHAPES = ["json", "object", "string", "other"] as const;
const MESSAGE_SOURCES = ["popup", "other", "none"] as const;
export type ObservedMessageShape = (typeof MESSAGE_SHAPES)[number];
export type ObservedMessageSource = (typeof MESSAGE_SOURCES)[number];

/**
 * Deduplicated coarse structural facts for `message` events from a Meta-owned origin (or the attempt's popup)
 * while an Embedded Signup attempt is live, including ones `parseSessionEvent` drops.
 * Never carries raw payloads, prose, tokens, authorization codes, or phone numbers.
 */
export interface ObservedMetaMessage {
  /** Meta-owned hostname (e.g. `www.facebook.com`, `business.meta.com`), or `"other"` when from the popup on a non-Meta host. */
  origin: string;
  shape: ObservedMessageShape;
  source: ObservedMessageSource;
  count: number;
  firstAtMs: number;
  lastAtMs: number;
  parsed: boolean;
  type?: string;
  event?: string;
  keys?: string[];
  errorCode?: string;
}

export interface ObservedSummary {
  messages?: ObservedMetaMessage[];
  messagesDropped?: number;
}

/**
 * A parsed session event, reduced to fields that are safe to record: the flow
 * outcome, the screen a customer stopped on, Meta's support references, and the
 * asset ids (which are non-secret identifiers the operator already sees).
 */
export interface SessionEvent {
  /** `FINISH`, `FINISH_ONLY_WABA`, `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`, `CANCEL`, `ERROR`… */
  event: string;
  /** Screen the customer was on when they abandoned the flow. */
  currentStep?: string;
  /** Meta's error code, when the customer reported an error from inside the flow. */
  errorCode?: string;
  /** Meta's session id — the one thing support asks for. */
  sessionId?: string;
  wabaId?: string;
  phoneNumberId?: string;
  /** The page's own `POPUP_CLOSED`, to tell a window the browser cut off from a real cancel. */
  closedAfterMs?: number;
  /** Whether this page had focus when the SDK said the window closed: a closed window hands it back. */
  focused?: boolean;
  /** When this page last lost and last regained focus relative to opening, if it did. */
  lastBlurMs?: number;
  lastFocusMs?: number;
  /** The SDK response's `status`. */
  sdkStatus?: string;
  /** Whether `window.open` returned a window this page could watch. */
  popupObserved?: boolean;
  /** How many Meta messages reached this page for the attempt. */
  metaEvents?: number;
  /** Coarse facts of Meta-origin messages observed during the attempt, including dropped ones. */
  messages?: ObservedMetaMessage[];
  /** How many observed messages were dropped after hitting `MAX_OBSERVED_MESSAGES`. */
  messagesDropped?: number;
}

/** https, and `facebook.com` or a subdomain of it. Deliberately stricter than Meta's sample. */
export function isMetaOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return host === "facebook.com" || host.endsWith(".facebook.com");
}

const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

/** Lowercase hostname under a Meta-owned domain (`facebook.com`, `meta.com`, `whatsapp.com`, `facebook.net`, `fb.com`). */
export function isMetaRelatedHost(host: string): boolean {
  if (!HOST_PATTERN.test(host) || host.length > 128) return false;
  return META_RELATED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** Lowercase Meta-owned hostname for an `https:` origin, or null for anything else. */
export function metaRelatedHost(origin: string): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  return isMetaRelatedHost(host) ? host : null;
}

/** Safe lower-snake JSON key name without dots or digits. */
export function isSafeKeyName(key: string): boolean {
  return SAFE_KEY.test(key);
}

/**
 * Reduce one `message` event to coarse, non-sensitive facts if it came from a Meta-owned
 * origin or the attempt's own popup window; null for everything else.
 */
export function observeMetaMessage(
  origin: string,
  data: unknown,
  context: { source: ObservedMessageSource; atMs: number; parsed: boolean },
): ObservedMetaMessage | null {
  const host = metaRelatedHost(origin);
  if (!host && context.source !== "popup") return null;

  let shape: ObservedMessageShape;
  let record: Record<string, unknown> | null = null;
  if (typeof data === "string") {
    try {
      const parsedJson: unknown = JSON.parse(data);
      const asObj = asRecord(parsedJson);
      if (asObj) {
        shape = "json";
        record = asObj;
      } else {
        shape = "string";
      }
    } catch {
      shape = "string";
    }
  } else {
    const asObj = asRecord(data);
    if (asObj) {
      shape = "object";
      record = asObj;
    } else {
      shape = "other";
    }
  }

  let type: string | undefined;
  let event: string | undefined;
  let keys: string[] | undefined;
  let errorCode: string | undefined;

  if (record) {
    if (record.type !== undefined && record.type !== null) {
      const raw = str(record.type);
      type = raw && OBSERVED_TYPES.has(raw) ? raw : "other";
    }
    if (record.event !== undefined && record.event !== null) {
      const raw = str(record.event);
      event = raw && OBSERVED_EVENTS.has(raw) ? raw : "other";
    }
    const keySet = new Set<string>();
    const inner = asRecord(record.data);
    for (const key of Object.keys(record)) {
      keySet.add(isSafeKeyName(key) ? key : "other");
    }
    if (inner) {
      for (const innerKey of Object.keys(inner)) {
        keySet.add(isSafeKeyName(innerKey) ? innerKey : "other");
      }
    }
    if (keySet.size > 0) keys = [...keySet].sort().slice(0, MAX_OBSERVED_KEYS);
    const rawCode = str(inner?.error_code ?? inner?.error_id ?? record.error_code ?? record.error_id);
    if (rawCode && META_ERROR_CODE.test(rawCode)) errorCode = rawCode;
  }

  const atMs = Math.min(MAX_OBSERVED_AT_MS, Math.max(0, Math.round(context.atMs)));
  return {
    origin: host ?? "other",
    shape,
    source: context.source,
    count: 1,
    firstAtMs: atMs,
    lastAtMs: atMs,
    parsed: context.parsed,
    ...(type ? { type } : {}),
    ...(event ? { event } : {}),
    ...(keys ? { keys } : {}),
    ...(errorCode ? { errorCode } : {}),
  };
}

function dedupeKey(m: ObservedMetaMessage): string {
  return JSON.stringify([m.origin, m.source, m.shape, m.parsed, m.type ?? "", m.event ?? "", m.errorCode ?? "", m.keys ?? []]);
}

/** Per-attempt bounded, deduplicating aggregator for coarse Meta message facts, including late post-close flushes. */
export interface MessageCollector {
  record(origin: string, data: unknown, source: ObservedMessageSource, parsed: boolean): ObservedMetaMessage | null;
  /** Drain the current summary and open the post-close late-flush window (unless already closed). */
  take(): ObservedSummary;
  /** Debounce a post-close flush, capped at `MAX_LATE_MESSAGE_SENDS` per attempt. */
  late(send: (summary: ObservedSummary) => void, delayMs: number, isCurrent: () => boolean): void;
  /** End this attempt: cancel any pending late flush, disable future ones, and optionally flush one final baseline. */
  close(send?: (summary: ObservedSummary) => void): void;
}

export function createMessageCollector(openedAt: number): MessageCollector {
  let items: ObservedMetaMessage[] = [];
  let byKey = new Map<string, ObservedMetaMessage>();
  let dropped = 0;
  let flushed = false;
  let closed = false;
  let lateSends = 0;
  let lateTimer: ReturnType<typeof setTimeout> | undefined;

  const drain = (): ObservedSummary => {
    const result: ObservedSummary = {
      ...(items.length > 0 ? { messages: items } : {}),
      ...(dropped > 0 ? { messagesDropped: dropped } : {}),
    };
    items = [];
    byKey = new Map();
    dropped = 0;
    return result;
  };

  return {
    record(origin, data, source, parsed) {
      const observed = observeMetaMessage(origin, data, { source, atMs: Date.now() - openedAt, parsed });
      if (!observed) return null;
      const key = dedupeKey(observed);
      const existing = byKey.get(key);
      if (existing) {
        if (existing.count < MAX_OBSERVED_COUNT) existing.count += 1;
        if (observed.firstAtMs < existing.firstAtMs) existing.firstAtMs = observed.firstAtMs;
        if (observed.lastAtMs > existing.lastAtMs) existing.lastAtMs = observed.lastAtMs;
        return existing;
      }
      if (items.length < MAX_OBSERVED_MESSAGES) {
        items.push(observed);
        byKey.set(key, observed);
      } else if (dropped < MAX_OBSERVED_DROPPED) {
        dropped += 1;
      }
      return observed;
    },
    take() {
      if (!closed) flushed = true;
      return drain();
    },
    late(send, delayMs, isCurrent) {
      if (!flushed || closed || lateSends >= MAX_LATE_MESSAGE_SENDS || lateTimer || !isCurrent()) return;
      lateTimer = setTimeout(() => {
        lateTimer = undefined;
        if (closed || lateSends >= MAX_LATE_MESSAGE_SENDS || !isCurrent()) return;
        const summary = drain();
        if (!summary.messages?.length) return;
        lateSends += 1;
        send(summary);
      }, delayMs);
    },
    close(send) {
      if (closed) return;
      closed = true;
      if (lateTimer) {
        clearTimeout(lateTimer);
        lateTimer = undefined;
      }
      if (send) send(drain());
    },
  };
}

/** Per-attempt tracker of when this page last lost and last regained focus relative to opening. */
export interface FocusTracker {
  read(): { lastBlurMs?: number; lastFocusMs?: number };
  stop(): void;
}

export function trackAttemptFocus(openedAt: number): FocusTracker {
  let lastBlurMs: number | undefined;
  let lastFocusMs: number | undefined;
  const elapsed = () => Math.min(MAX_OBSERVED_AT_MS, Math.max(0, Math.round(Date.now() - openedAt)));
  const onBlur = () => {
    lastBlurMs = elapsed();
  };
  const onFocus = () => {
    lastFocusMs = elapsed();
  };
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  return {
    read: () => ({
      ...(lastBlurMs !== undefined ? { lastBlurMs } : {}),
      ...(lastFocusMs !== undefined ? { lastFocusMs } : {}),
    }),
    stop: () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    },
  };
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Parse one `message` event into a recordable session event, or null.
 *
 * Null for: an origin that is not Meta's, a payload that is not JSON, and
 * anything that is not a `WA_EMBEDDED_SIGNUP` message — the Embedded Signup
 * popup is not the only thing that can post to this window, so silence is the
 * correct response to everything else, not an error.
 */
export function parseSessionEvent(origin: string, data: unknown): SessionEvent | null {
  if (!isMetaOrigin(origin)) return null;
  let payload: unknown = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  const record = asRecord(payload);
  if (!record || record.type !== SESSION_EVENT_TYPE) return null;
  const event = str(record.event);
  if (!event) return null;
  const inner = asRecord(record.data) ?? {};
  return {
    event,
    ...(str(inner.current_step) ? { currentStep: str(inner.current_step) } : {}),
    // `error_code` is today's documented field; older flows sent `error_id`.
    ...(str(inner.error_code ?? inner.error_id) ? { errorCode: str(inner.error_code ?? inner.error_id) } : {}),
    ...(str(inner.session_id) ? { sessionId: str(inner.session_id) } : {}),
    ...(str(inner.waba_id) ? { wabaId: str(inner.waba_id) } : {}),
    ...(str(inner.phone_number_id) ? { phoneNumberId: str(inner.phone_number_id) } : {}),
  };
}

/**
 * Did the customer finish? Every `FINISH*` variant counts, including
 * `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` (coexistence) and `FINISH_ONLY_WABA`
 * (no phone number). Meta also treats closing the popup on the final screen as
 * success, so a `CANCEL` after a `FINISH` is not a retraction.
 */
export function isFinishEvent(event: string): boolean {
  return event.startsWith("FINISH");
}

/**
 * Which onboarding a customer picked, before Meta's popup opens.
 *
 * This is a CHOICE THE CUSTOMER MAKES, not a mode the code detects, and it has
 * to be made first: `featureType` travels in `FB.login`'s `extras`, so it is
 * fixed at the moment the popup is spawned and cannot be decided later.
 *
 *  - `business-app` — coexistence. The number stays on the WhatsApp Business
 *    app and the customer keeps answering there; Eccos syncs contacts and
 *    history.
 *  - `new-number`   — the ordinary Cloud API onboarding. Meta asks for a number
 *    and verifies it, and that number is then served by the API alone.
 */
export type ConnectPath = "business-app" | "new-number";

/** Meta's value for the WhatsApp Business app (coexistence) flow. */
export const COEXISTENCE_FEATURE_TYPE = "whatsapp_business_app_onboarding" as const;

/**
 * The `FB.login` options for Embedded Signup v4.
 *
 * ── WHY `extras` IS NOT EMPTY, AND HOW WE LEARNED IT ─────────────────────────
 * This function used to send `extras: { setup: {} }`, on the documented
 * reading that v4's extras object is "purposely empty" and that `featureType`,
 * `sessionInfoVersion` and `version` were the v2/v3 mechanism replaced by
 * `config_id`. That reading is wrong, and it cost us the coexistence flow
 * entirely: with an empty extras, Meta serves the ordinary Cloud API
 * onboarding and a customer whose number is on the WhatsApp Business app has
 * no way to reach it.
 *
 * The correction did not come from the docs. It came from Meta's OWN generator
 * — App Dashboard > WhatsApp > Embedded Signup creator > "Cuadro de diálogo de
 * registro insertado" — which, for THIS app and THIS v4 configuration, builds
 * its landing URL with, verbatim after decoding:
 *
 *   {"featureType":"whatsapp_business_app_onboarding",
 *    "sessionInfoVersion":"3",
 *    "version":"v4"}
 *
 * All three keys, on v4, in extras. The panel exposes the first as an optional
 * "Tipo de función" selector with exactly two values — none, and WhatsApp
 * Business app onboarding — which is the whole feature: coexistence was never
 * something Meta had to enable for us, it is a per-launch parameter we were
 * not sending. `setup` is dropped because Meta's generator does not emit it;
 * it was always `{}` here, and it is where prefilled data would go if we ever
 * prefilled any.
 *
 * ── WHY THIS ONLY WORKS ON THE SDK PATH ─────────────────────────────────────
 * `extras` is an `FB.login()` option and a parameter of Meta's hosted landing
 * page. It is NOT a parameter of `dialog/oauth`, and we proved on 2026-09-01
 * that Meta silently ignores it there (eccos-e3q). That is not a gap to close:
 * Meta's own requirements list for coexistence ends with "you must use
 * Embedded Signup with session logging", which exists only in the SDK. So
 * **coexistence is SDK-only by construction**, and the server-side redirect
 * fallback must refuse it rather than quietly serve the other flow — see
 * `use-embedded-signup.ts`.
 *
 * Two things below are load-bearing for reasons unrelated to any of the above:
 * `response_type: "code"` with `override_default_response_type: true` is what
 * returns an exchangeable code instead of a client token (a client token would
 * be useless — the exchange needs the app secret and must happen server-side),
 * and `config_id` still carries the products and permissions.
 */
export interface EmbeddedSignupLoginOptions {
  config_id: string;
  response_type: "code";
  override_default_response_type: true;
  extras: {
    sessionInfoVersion: "3";
    version: "v4";
    featureType?: typeof COEXISTENCE_FEATURE_TYPE;
  };
}

export function loginOptions(configId: string, path: ConnectPath): EmbeddedSignupLoginOptions {
  return {
    config_id: configId,
    response_type: "code",
    override_default_response_type: true,
    extras: {
      sessionInfoVersion: "3",
      version: "v4",
      ...(path === "business-app" ? { featureType: COEXISTENCE_FEATURE_TYPE } : {}),
    },
  };
}

const OBSERVED_SHAPES: ReadonlySet<string> = new Set(MESSAGE_SHAPES);
const OBSERVED_SOURCES: ReadonlySet<string> = new Set(MESSAGE_SOURCES);
const OBSERVED_FIELDS: ReadonlySet<string> = new Set([
  "origin",
  "shape",
  "source",
  "count",
  "firstAtMs",
  "lastAtMs",
  "parsed",
  "type",
  "event",
  "keys",
  "errorCode",
]);

function validateObservedMessage(input: unknown): ObservedMetaMessage {
  const item = asRecord(input);
  if (!item) throw new Error("message entry must be an object");
  for (const key of Object.keys(item)) {
    if (!OBSERVED_FIELDS.has(key)) throw new Error(`unexpected message field: ${key}`);
  }
  const { origin, shape, source, count, firstAtMs, lastAtMs, parsed, type, event, keys, errorCode } = item;
  if (typeof origin !== "string" || (origin !== "other" && !isMetaRelatedHost(origin))) {
    throw new Error("message origin must be a Meta host or other");
  }
  if (typeof shape !== "string" || !OBSERVED_SHAPES.has(shape)) {
    throw new Error("message shape is invalid");
  }
  if (typeof source !== "string" || !OBSERVED_SOURCES.has(source)) {
    throw new Error("message source is invalid");
  }
  if (!Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > MAX_OBSERVED_COUNT) {
    throw new Error("message count must be a bounded positive integer");
  }
  if (!Number.isSafeInteger(firstAtMs) || (firstAtMs as number) < 0 || (firstAtMs as number) > MAX_OBSERVED_AT_MS) {
    throw new Error("message firstAtMs must be a bounded non-negative integer");
  }
  if (!Number.isSafeInteger(lastAtMs) || (lastAtMs as number) < (firstAtMs as number) || (lastAtMs as number) > MAX_OBSERVED_AT_MS) {
    throw new Error("message lastAtMs must be a bounded integer >= firstAtMs");
  }
  if (typeof parsed !== "boolean") throw new Error("message parsed must be a boolean");
  if (type !== undefined && (typeof type !== "string" || (type !== "other" && !OBSERVED_TYPES.has(type)))) {
    throw new Error("message type is not allowed");
  }
  if (event !== undefined && (typeof event !== "string" || (event !== "other" && !OBSERVED_EVENTS.has(event)))) {
    throw new Error("message event is not allowed");
  }
  let validKeys: string[] | undefined;
  if (keys !== undefined) {
    if (!Array.isArray(keys) || keys.length > MAX_OBSERVED_KEYS) {
      throw new Error("message keys must be a bounded array");
    }
    validKeys = [];
    for (const k of keys) {
      if (typeof k !== "string" || (k !== "other" && !isSafeKeyName(k))) {
        throw new Error("message key is invalid");
      }
      validKeys.push(k);
    }
  }
  if (errorCode !== undefined && (typeof errorCode !== "string" || !META_ERROR_CODE.test(errorCode))) {
    throw new Error("message errorCode must be a 6-7 digit Meta code");
  }
  return {
    origin,
    shape: shape as ObservedMessageShape,
    source: source as ObservedMessageSource,
    count: count as number,
    firstAtMs: firstAtMs as number,
    lastAtMs: lastAtMs as number,
    parsed,
    ...(type ? { type } : {}),
    ...(event ? { event } : {}),
    ...(validKeys?.length ? { keys: validKeys } : {}),
    ...(errorCode ? { errorCode } : {}),
  };
}

/** A session event as a server accepts it: it came from another window's `postMessage`, so it is re-checked. */
export function validateSessionEvent(input: unknown): SessionEvent {
  const record = (input !== null && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const event = record.event;
  if (typeof event !== "string" || event.trim() === "" || event.length > 128) {
    throw new Error("event must be a non-empty string");
  }
  const field = (
    key: "currentStep" | "errorCode" | "sessionId" | "wabaId" | "phoneNumberId" | "sdkStatus",
  ): string | undefined => {
    const value = record[key];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string" || value.length > 256) throw new Error(`${key} must be a string`);
    return value.trim() || undefined;
  };
  const currentStep = field("currentStep");
  const errorCode = field("errorCode");
  const sessionId = field("sessionId");
  const wabaId = field("wabaId");
  const phoneNumberId = field("phoneNumberId");
  const sdkStatus = field("sdkStatus");
  const count = (
    key: "closedAfterMs" | "lastBlurMs" | "lastFocusMs" | "metaEvents" | "messagesDropped",
    max?: number,
  ): number | undefined => {
    const value = record[key];
    if (value === undefined) return undefined;
    if (!Number.isSafeInteger(value) || (value as number) < 0 || (max !== undefined && (value as number) > max)) {
      throw new Error(`${key} must be a non-negative integer`);
    }
    return value as number;
  };
  const flag = (key: "focused" | "popupObserved"): boolean | undefined => {
    const value = record[key];
    if (value === undefined) return undefined;
    if (typeof value !== "boolean") throw new Error(`${key} must be a boolean`);
    return value;
  };
  const closedAfterMs = count("closedAfterMs");
  const lastBlurMs = count("lastBlurMs", MAX_OBSERVED_AT_MS);
  const lastFocusMs = count("lastFocusMs", MAX_OBSERVED_AT_MS);
  const metaEvents = count("metaEvents");
  const messagesDropped = count("messagesDropped", MAX_OBSERVED_DROPPED);
  const focused = flag("focused");
  const popupObserved = flag("popupObserved");
  let messages: ObservedMetaMessage[] | undefined;
  if (record.messages !== undefined) {
    if (!Array.isArray(record.messages) || record.messages.length > MAX_OBSERVED_MESSAGES) {
      throw new Error("messages must be a bounded array");
    }
    const validated = record.messages.map(validateObservedMessage);
    if (validated.length > 0) messages = validated;
  }
  return {
    event: event.trim(),
    ...(currentStep ? { currentStep } : {}),
    ...(errorCode ? { errorCode } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(wabaId ? { wabaId } : {}),
    ...(phoneNumberId ? { phoneNumberId } : {}),
    ...(closedAfterMs !== undefined ? { closedAfterMs } : {}),
    ...(focused !== undefined ? { focused } : {}),
    ...(lastBlurMs !== undefined ? { lastBlurMs } : {}),
    ...(lastFocusMs !== undefined ? { lastFocusMs } : {}),
    ...(sdkStatus ? { sdkStatus } : {}),
    ...(popupObserved !== undefined ? { popupObserved } : {}),
    ...(metaEvents !== undefined ? { metaEvents } : {}),
    ...(messages ? { messages } : {}),
    ...(messagesDropped !== undefined ? { messagesDropped } : {}),
  };
}

/** What a page can tell when the SDK says Meta's window closed, measured at that callback. */
export function closeFacts(
  openedAt: number,
  sdkStatus: string | undefined,
  popupObserved: boolean,
  focus?: { lastBlurMs?: number; lastFocusMs?: number },
) {
  return {
    closedAfterMs: Math.max(0, Date.now() - openedAt),
    // A window that really closed hands focus back; one the browser cut off from this page keeps it.
    focused: document.hasFocus(),
    ...(focus?.lastBlurMs !== undefined ? { lastBlurMs: focus.lastBlurMs } : {}),
    ...(focus?.lastFocusMs !== undefined ? { lastFocusMs: focus.lastFocusMs } : {}),
    ...(sdkStatus ? { sdkStatus } : {}),
    popupObserved,
  };
}

/** Real cancels took 20 s and more: a quicker close with no Meta message never reached a Meta screen. */
export const LOST_WINDOW_MS = 10_000;

/**
 * The SDK said Meta's window closed, yet Meta posted nothing and the close was too quick or left
 * this page without focus: the browser most likely cut this page off from a window still open.
 */
export function lostWindow({ closedAfterMs, focused }: { closedAfterMs: number; focused: boolean }, metaEvents: number): boolean {
  return metaEvents === 0 && (closedAfterMs < LOST_WINDOW_MS || !focused);
}

type SessionResourceValue =
  | string
  | number
  | boolean
  | null
  | readonly Record<string, string | number | boolean | null | readonly string[]>[];

/** A validated session event as an audit line's resource: the close facts only when the page sent them. */
export function sessionEventResource(e: SessionEvent): Record<string, SessionResourceValue> {
  return {
    event: e.event,
    currentStep: e.currentStep ?? null,
    errorCode: e.errorCode ?? null,
    sessionId: e.sessionId ?? null,
    wabaId: e.wabaId ?? null,
    ...(e.closedAfterMs !== undefined ? { closedAfterMs: e.closedAfterMs } : {}),
    ...(e.focused !== undefined ? { focused: e.focused } : {}),
    ...(e.lastBlurMs !== undefined ? { lastBlurMs: e.lastBlurMs } : {}),
    ...(e.lastFocusMs !== undefined ? { lastFocusMs: e.lastFocusMs } : {}),
    ...(e.sdkStatus ? { sdkStatus: e.sdkStatus } : {}),
    ...(e.popupObserved !== undefined ? { popupObserved: e.popupObserved } : {}),
    ...(e.metaEvents !== undefined ? { metaEvents: e.metaEvents } : {}),
    ...(e.messages?.length ? { messages: e.messages.map((m) => ({ ...m })) } : {}),
    ...(e.messagesDropped ? { messagesDropped: e.messagesDropped } : {}),
  };
}

/** The public Meta identifiers the SDK page needs. Neither is a credential. */
export interface EmbeddedSignupConfig {
  appId: string;
  configId: string;
  graphVersion: string;
}

/** Null when the SDK path is not configured on this deployment. */
export function embeddedSignupConfig(vars: {
  META_APP_ID?: string;
  META_ES_CONFIG_ID?: string;
  META_GRAPH_VERSION?: string;
}): EmbeddedSignupConfig | null {
  const appId = vars.META_APP_ID?.trim();
  const configId = vars.META_ES_CONFIG_ID?.trim();
  if (!appId || !configId) return null;
  // Must match the gateway's; the SDK only uses it for the API version it would
  // call with, which this flow never does.
  return { appId, configId, graphVersion: vars.META_GRAPH_VERSION?.trim() || "v25.0" };
}

/** An Embedded Signup code and the state it was started with, within the lengths a server accepts. */
export function validateCodeAndState(record: Record<string, unknown>): { code: string; state: string } {
  const { code, state } = record;
  if (typeof code !== "string" || code.trim() === "" || code.length > 4096) {
    throw new Error("code must be a non-empty string");
  }
  if (typeof state !== "string" || state.trim() === "" || state.length > 512) {
    throw new Error("state must be a non-empty string");
  }
  return { code: code.trim(), state: state.trim() };
}
