import { describe, expect, test } from "bun:test";
import {
  HANDLED_SIGNUP_ERROR_CODES,
  MAX_OBSERVED_MESSAGES,
  SESSION_EVENT_TYPE,
  createMessageCollector,
  isFinishEvent,
  isMetaOrigin,
  isMetaRelatedHost,
  loginOptions,
  lostWindow,
  metaRelatedHost,
  observeMetaMessage,
  parseSessionEvent,
  sessionEventResource,
  validateSessionEvent,
} from "../src/lib/embedded-signup";
import { SIGNUP_ERRORS } from "../src/lib/connect-result";
import { BY_CODE } from "../src/lib/connect-trouble";

/**
 * Session logging — the `message` listener Meta's coexistence requirements call
 * a "must", and the only source of the screen a customer abandoned on and the
 * error code they reported.
 *
 * The parser is pure so this half can be tested properly. The browser half —
 * loading sdk.js, `FB.login`, the listener actually firing — is NOT covered
 * here: these tests run under `bun test` with no DOM, and a test that mocked
 * `window.FB` would prove only that the mock was called.
 */
describe("origin checking is stricter than Meta's own sample", () => {
  test("accepts facebook.com and its subdomains over https", () => {
    expect(isMetaOrigin("https://facebook.com")).toBe(true);
    expect(isMetaOrigin("https://www.facebook.com")).toBe(true);
    expect(isMetaOrigin("https://web.facebook.com")).toBe(true);
  });

  /**
   * Meta's published snippet is `event.origin.endsWith('facebook.com')`, which
   * accepts every one of these. This payload reaches the audit log, so the
   * bug is not worth copying.
   */
  test("rejects the lookalikes a suffix check would let through", () => {
    expect(isMetaOrigin("https://notfacebook.com")).toBe(false);
    expect(isMetaOrigin("https://evil-facebook.com")).toBe(false);
    expect(isMetaOrigin("https://facebook.com.attacker.test")).toBe(false);
  });

  test("rejects plaintext and anything unparseable", () => {
    expect(isMetaOrigin("http://www.facebook.com")).toBe(false);
    expect(isMetaOrigin("null")).toBe(false);
    expect(isMetaOrigin("")).toBe(false);
  });
});

describe("parsing an Embedded Signup session event", () => {
  const ORIGIN = "https://www.facebook.com";

  test("reads the abandonment event, which nothing else reports", () => {
    const parsed = parseSessionEvent(
      ORIGIN,
      JSON.stringify({
        type: SESSION_EVENT_TYPE,
        event: "CANCEL",
        data: { current_step: "PHONE_NUMBER_SETUP" },
      }),
    );
    expect(parsed).toEqual({ event: "CANCEL", currentStep: "PHONE_NUMBER_SETUP" });
  });

  test("reads a customer-reported error, including the id Meta support asks for", () => {
    const parsed = parseSessionEvent(
      ORIGIN,
      JSON.stringify({
        type: SESSION_EVENT_TYPE,
        event: "CANCEL",
        data: {
          error_message: "Your verified name violates WhatsApp guidelines.",
          error_code: "524126",
          session_id: "f34b51dab5e0498",
          timestamp: "1746041036",
        },
      }),
    );
    expect(parsed).toEqual({
      event: "CANCEL",
      errorCode: "524126",
      sessionId: "f34b51dab5e0498",
    });
    // The human-readable message is Meta's copy shown to the customer; the code
    // and session id are what a support ticket needs, and the audit log takes
    // identifiers rather than prose.
    expect(JSON.stringify(parsed)).not.toContain("violates");
  });

  test("reads today's ERROR event, and the older error_id field", () => {
    const data = { error_message: "x", session_id: "f34b51d", timestamp: "1" };
    const post = (extra: object) =>
      parseSessionEvent(ORIGIN, { type: SESSION_EVENT_TYPE, event: "ERROR", data: { ...data, ...extra } });
    expect(post({ error_code: "524126" })).toEqual({ event: "ERROR", errorCode: "524126", sessionId: "f34b51d" });
    expect(post({ error_id: "524126" })).toEqual({ event: "ERROR", errorCode: "524126", sessionId: "f34b51d" });
  });

  test("reads the coexistence completion, which carries only a WABA id", () => {
    const parsed = parseSessionEvent(ORIGIN, {
      type: SESSION_EVENT_TYPE,
      event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
      data: { waba_id: "WABA_1" },
      version: 3,
    });
    expect(parsed).toEqual({
      event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
      wabaId: "WABA_1",
    });
  });

  test("reads a full completion, and never the authorization code", () => {
    const parsed = parseSessionEvent(ORIGIN, {
      type: SESSION_EVENT_TYPE,
      event: "FINISH",
      // A `code` here would be Meta changing the contract; the parser has no
      // field for it either way, so it cannot reach the audit log.
      data: { waba_id: "WABA_1", phone_number_id: "PN_1", code: "AQB-secret" },
    });
    expect(parsed).toEqual({ event: "FINISH", wabaId: "WABA_1", phoneNumberId: "PN_1" });
    expect(JSON.stringify(parsed)).not.toContain("AQB-secret");
  });

  test("stays silent for everything that is not an Embedded Signup message", () => {
    // Another window on the page, a browser extension, a dev-tools bridge.
    expect(parseSessionEvent(ORIGIN, { type: "webpack/ok" })).toBeNull();
    expect(parseSessionEvent(ORIGIN, "not json at all")).toBeNull();
    expect(parseSessionEvent(ORIGIN, { type: SESSION_EVENT_TYPE })).toBeNull();
    expect(parseSessionEvent("https://evil.test", { type: SESSION_EVENT_TYPE, event: "FINISH" })).toBeNull();
  });

  test("treats every FINISH variant as completion, CANCEL as not", () => {
    expect(isFinishEvent("FINISH")).toBe(true);
    expect(isFinishEvent("FINISH_ONLY_WABA")).toBe(true);
    expect(isFinishEvent("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING")).toBe(true);
    expect(isFinishEvent("CANCEL")).toBe(false);
  });
});

/**
 * The `FB.login` options.
 *
 * THESE TESTS USED TO ASSERT THE OPPOSITE. One was called "carries none of the
 * v2 extras — those are the configuration's job now" and pinned an empty
 * `extras: { setup: {} }`, on the documented reading that `config_id` carries
 * everything under v4. That reading was wrong and the test defended it: with an
 * empty extras Meta serves the ordinary Cloud API onboarding, so coexistence
 * was unreachable and no test failed.
 *
 * What is asserted now is not another reading of the docs. It is what Meta's
 * OWN generator builds for this app and this v4 configuration (App Dashboard >
 * WhatsApp > Embedded Signup creator), decoded from the landing URL it emits:
 *
 *   {"featureType":"whatsapp_business_app_onboarding","sessionInfoVersion":"3","version":"v4"}
 *
 * If a future v4 revision changes that shape, the place to re-read is the same
 * generator — not the prose.
 */
describe("the v4 FB.login options", () => {
  test("asks for a code the server can exchange, not a client token", () => {
    expect(loginOptions("CONFIG_1", "new-number")).toMatchObject({
      config_id: "CONFIG_1",
      response_type: "code",
      override_default_response_type: true,
    });
  });

  test("the WhatsApp Business app path sends Meta's featureType", () => {
    expect(loginOptions("CONFIG_1", "business-app")).toEqual({
      config_id: "CONFIG_1",
      response_type: "code",
      override_default_response_type: true,
      extras: {
        featureType: "whatsapp_business_app_onboarding",
        sessionInfoVersion: "3",
        version: "v4",
      },
    });
  });

  test("the new-number path sends the same extras WITHOUT featureType", () => {
    expect(loginOptions("CONFIG_1", "new-number")).toEqual({
      config_id: "CONFIG_1",
      response_type: "code",
      override_default_response_type: true,
      extras: { sessionInfoVersion: "3", version: "v4" },
    });
  });

  /**
   * The regression that shipped once and was invisible: an empty extras is not
   * a neutral default, it silently selects the other onboarding. A number on
   * the WhatsApp Business app would be taken off it.
   */
  test("featureType is what separates the two paths, and nothing else is", () => {
    const app = loginOptions("CONFIG_1", "business-app");
    const fresh = loginOptions("CONFIG_1", "new-number");
    expect(JSON.stringify(app)).toContain("whatsapp_business_app_onboarding");
    expect(JSON.stringify(fresh)).not.toContain("whatsapp_business_app_onboarding");
    expect({ ...app, extras: null }).toEqual({ ...fresh, extras: null });
    expect(app.extras.sessionInfoVersion).toBe(fresh.extras.sessionInfoVersion);
    expect(app.extras.version).toBe(fresh.extras.version);
  });
});

describe("a page's record of Meta's window closing", () => {
  const close = { event: "POPUP_CLOSED", closedAfterMs: 2400, focused: false, sdkStatus: "unknown", popupObserved: true, metaEvents: 0 };

  test("is kept as sent, and audited with nulls only for Meta's own fields", () => {
    expect(validateSessionEvent(close)).toEqual(close);
    expect(sessionEventResource(validateSessionEvent(close))).toEqual({
      ...close,
      currentStep: null,
      errorCode: null,
      sessionId: null,
      wabaId: null,
    });
    expect(sessionEventResource({ event: "CANCEL" })).toEqual({ event: "CANCEL", currentStep: null, errorCode: null, sessionId: null, wabaId: null });
  });

  test("refuses facts of the wrong type", () => {
    for (const bad of [
      { closedAfterMs: -1 },
      { closedAfterMs: 1.5 },
      { closedAfterMs: "2400" },
      { metaEvents: -1 },
      { metaEvents: null },
      { focused: "false" },
      { popupObserved: 1 },
      { sdkStatus: 42 },
    ]) {
      expect(() => validateSessionEvent({ event: "POPUP_CLOSED", ...bad })).toThrow();
    }
  });
});

describe("lostWindow: Eccos lost Meta's window rather than the customer cancelling", () => {
  test("no Meta message and a close under 10 s, or one that left this page without focus", () => {
    expect(lostWindow({ closedAfterMs: 2_400, focused: true }, 0)).toBe(true);
    expect(lostWindow({ closedAfterMs: 45_000, focused: false }, 0)).toBe(true);
  });

  test("any Meta message, or a slow close that handed focus back, is a cancel", () => {
    expect(lostWindow({ closedAfterMs: 2_400, focused: false }, 1)).toBe(false);
    expect(lostWindow({ closedAfterMs: 10_000, focused: true }, 0)).toBe(false);
  });
});

describe("observing every message Meta's window posts, including dropped ones", () => {
  test("HANDLED_SIGNUP_ERROR_CODES matches the exact union of SIGNUP_ERRORS and BY_CODE", () => {
    const expected = new Set([...Object.keys(SIGNUP_ERRORS), ...Object.keys(BY_CODE)]);
    expect([...HANDLED_SIGNUP_ERROR_CODES].sort()).toEqual([...expected].sort());
  });

  test("recognizes Meta-owned hosts while rejecting lookalikes and plaintext", () => {
    for (const origin of [
      "https://www.facebook.com",
      "https://staticxx.facebook.com",
      "https://business.meta.com",
      "https://meta.com",
      "https://business.whatsapp.com",
      "https://connect.facebook.net",
      "https://fb.com",
    ]) {
      expect(metaRelatedHost(origin)).toBe(new URL(origin).hostname);
      expect(isMetaRelatedHost(new URL(origin).hostname)).toBe(true);
    }
    for (const bad of [
      "https://notfacebook.com",
      "https://evil-meta.com",
      "https://facebook.com.attacker.test",
      "http://www.facebook.com",
      "https://app.eccos.chat",
      "null",
      "",
    ]) {
      expect(metaRelatedHost(bad)).toBeNull();
    }
    expect(isMetaRelatedHost("WWW.FACEBOOK.COM")).toBe(false);
    expect(isMetaRelatedHost("www.facebook.com:443")).toBe(false);
  });

  test("records coarse facts for parsed and dropped Meta messages without leaking payload values", () => {
    const parsed = observeMetaMessage(
      "https://www.facebook.com",
      JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "QR", extra: "secret" } }),
      { source: "popup", atMs: 1200, parsed: true },
    );
    expect(parsed).toEqual({
      origin: "www.facebook.com",
      shape: "json",
      source: "popup",
      atMs: 1200,
      parsed: true,
      type: "WA_EMBEDDED_SIGNUP",
      event: "CANCEL",
      keys: ["data.current_step", "data.extra", "event", "type"],
    });
    expect(JSON.stringify(parsed)).not.toContain("secret");

    // Non-JSON FB SDK xd_arbiter query string carrying an authorization code: shape only, never the string.
    const sdkString = observeMetaMessage(
      "https://staticxx.facebook.com",
      "cb=f123&domain=app.eccos.chat&code=AQB-super-secret-code",
      { source: "other", atMs: 310, parsed: false },
    );
    expect(sdkString).toEqual({
      origin: "staticxx.facebook.com",
      shape: "string",
      source: "other",
      atMs: 310,
      parsed: false,
    });
    expect(JSON.stringify(sdkString)).not.toContain("AQB-super-secret-code");

    // Dropped message from business.meta.com with a handled error code and prose error_message.
    const metaHost = observeMetaMessage(
      "https://business.meta.com",
      { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "4563004", error_message: "Private prose", session_id: "sess-1" } },
      { source: "popup", atMs: 42_000, parsed: false },
    );
    expect(metaHost).toEqual({
      origin: "business.meta.com",
      shape: "object",
      source: "popup",
      atMs: 42_000,
      parsed: false,
      type: "WA_EMBEDDED_SIGNUP",
      event: "ERROR",
      keys: ["data.error_code", "data.error_message", "data.session_id", "event", "type"],
      errorCode: "4563004",
    });
    expect(JSON.stringify(metaHost)).not.toContain("Private prose");
    expect(JSON.stringify(metaHost)).not.toContain("sess-1");

    // Adversarial values in type/event/error_code/keys are collapsed to "other" or omitted.
    const adversarial = observeMetaMessage(
      "https://www.facebook.com",
      {
        type: "EAAGm0PX4ZCpsSecretToken1234",
        event: "Your name violates guidelines",
        error_code: "9999999",
        "34612345678": "phone-as-key",
        "AQB3x9K2mN8pQ1234": "code-as-key",
      },
      { source: "none", atMs: 500, parsed: false },
    );
    expect(adversarial).toEqual({
      origin: "www.facebook.com",
      shape: "object",
      source: "none",
      atMs: 500,
      parsed: false,
      type: "other",
      event: "other",
      keys: ["error_code", "event", "other", "type"],
    });
    expect(JSON.stringify(adversarial)).not.toContain("EAAG");
    expect(JSON.stringify(adversarial)).not.toContain("9999999");
    expect(JSON.stringify(adversarial)).not.toContain("34612345678");
    expect(JSON.stringify(adversarial)).not.toContain("AQB3x9");
  });

  test("records a non-Meta origin only when it came from the attempt's popup (as 'other'), never from unrelated windows", () => {
    expect(observeMetaMessage("https://app.eccos.chat", { type: "react-devtools" }, { source: "other", atMs: 10, parsed: false })).toBeNull();
    expect(observeMetaMessage("https://evil.test", "hi", { source: "none", atMs: 10, parsed: false })).toBeNull();
    expect(observeMetaMessage("https://accounts.instagram.com", { type: "LOGIN" }, { source: "popup", atMs: 100, parsed: false })).toEqual({
      origin: "other",
      shape: "object",
      source: "popup",
      atMs: 100,
      parsed: false,
      type: "LOGIN",
      keys: ["type"],
    });
  });

  test("collects per attempt up to MAX_OBSERVED_MESSAGES and counts any overflow", () => {
    const collector = createMessageCollector(Date.now());
    for (let i = 0; i < MAX_OBSERVED_MESSAGES + 3; i++) {
      collector.record("https://staticxx.facebook.com", `cb=${i}`, "other", false);
    }
    const summary = collector.take();
    expect(summary.messages).toHaveLength(MAX_OBSERVED_MESSAGES);
    expect(summary.messagesDropped).toBe(3);
    expect(collector.take()).toEqual({});
  });

  test("server-side validation accepts valid observed messages and rejects tampered ones", () => {
    const msg = {
      origin: "business.meta.com",
      shape: "json" as const,
      source: "popup" as const,
      atMs: 35_000,
      parsed: false,
      type: "WA_EMBEDDED_SIGNUP",
      event: "ERROR",
      keys: ["data.error_code", "event", "type"],
      errorCode: "3441067",
    };
    const validated = validateSessionEvent({ event: "POPUP_CLOSED", messages: [msg], messagesDropped: 2 });
    expect(validated).toEqual({ event: "POPUP_CLOSED", messages: [msg], messagesDropped: 2 });
    expect(sessionEventResource(validated)).toMatchObject({
      event: "POPUP_CLOSED",
      messages: [msg],
      messagesDropped: 2,
    });

    for (const bad of [
      { messages: "not-array" },
      { messages: Array.from({ length: MAX_OBSERVED_MESSAGES + 1 }, () => msg) },
      { messages: [{ ...msg, origin: "evil.test" }] },
      { messages: [{ ...msg, origin: "https://www.facebook.com" }] },
      { messages: [{ ...msg, shape: "xml" }] },
      { messages: [{ ...msg, source: "iframe" }] },
      { messages: [{ ...msg, atMs: -1 }] },
      { messages: [{ ...msg, atMs: 99_999_999 }] },
      { messages: [{ ...msg, parsed: "no" }] },
      { messages: [{ ...msg, type: "EAAGm0PX4ZCpsSecret" }] },
      { messages: [{ ...msg, event: "prose with spaces" }] },
      { messages: [{ ...msg, errorCode: "9999999" }] },
      { messages: [{ ...msg, keys: ["34612345678"] }] },
      { messages: [{ ...msg, keys: Array.from({ length: 21 }, (_, i) => `k_${i}`) }] },
      { messages: [{ ...msg, extraField: "smuggled" }] },
      { messagesDropped: -1 },
      { messagesDropped: 100_000 },
    ]) {
      expect(() => validateSessionEvent({ event: "POPUP_CLOSED", ...bad })).toThrow();
    }
  });
});
