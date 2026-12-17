import { describe, expect, test } from "bun:test";
import {
  MAX_LATE_MESSAGE_SENDS,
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
  const close = {
    event: "POPUP_CLOSED",
    closedAfterMs: 2400,
    focused: false,
    lastBlurMs: 120,
    lastFocusMs: 2350,
    sdkStatus: "unknown",
    popupObserved: true,
    metaEvents: 0,
  };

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
      { lastBlurMs: -1 },
      { lastBlurMs: 1.5 },
      { lastBlurMs: "120" },
      { lastBlurMs: 99_999_999 },
      { lastFocusMs: -1 },
      { lastFocusMs: null },
      { lastFocusMs: 99_999_999 },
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

  test("records coarse facts using literal type/event allowlists, lower-snake keys, and 6-7 digit error codes", () => {
    const parsed = observeMetaMessage(
      "https://www.facebook.com",
      JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "QR", extra: "secret" } }),
      { source: "popup", atMs: 1200, parsed: true },
    );
    expect(parsed).toEqual({
      origin: "www.facebook.com",
      shape: "json",
      source: "popup",
      count: 1,
      firstAtMs: 1200,
      lastAtMs: 1200,
      parsed: true,
      type: "WA_EMBEDDED_SIGNUP",
      event: "CANCEL",
      keys: ["current_step", "data", "event", "extra", "type"],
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
      count: 1,
      firstAtMs: 310,
      lastAtMs: 310,
      parsed: false,
    });
    expect(JSON.stringify(sdkString)).not.toContain("AQB-super-secret-code");

    // Dropped message from business.meta.com with an unhandled 7-digit Meta error code (discovered) and prose.
    const metaHost = observeMetaMessage(
      "https://business.meta.com",
      { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "9876543", error_message: "Private prose", session_id: "sess-1" } },
      { source: "popup", atMs: 42_000, parsed: false },
    );
    expect(metaHost).toEqual({
      origin: "business.meta.com",
      shape: "object",
      source: "popup",
      count: 1,
      firstAtMs: 42_000,
      lastAtMs: 42_000,
      parsed: false,
      type: "WA_EMBEDDED_SIGNUP",
      event: "ERROR",
      keys: ["data", "error_code", "error_message", "event", "session_id", "type"],
      errorCode: "9876543",
    });
    expect(JSON.stringify(metaHost)).not.toContain("Private prose");
    expect(JSON.stringify(metaHost)).not.toContain("sess-1");

    // Unknown types/events (even enum-shaped), non-lower-snake/dotted keys, and non-6-7-digit codes are collapsed/omitted.
    const adversarial = observeMetaMessage(
      "https://www.facebook.com",
      {
        type: "WA_CUSTOM_INTERNAL",
        event: "UNKNOWN_STEP",
        error_code: "34612345", // 8 digits, could be a local phone number: omitted
        "john.doe": "dotted",
        "camelKey": "camel",
        "34612345678": "phone-as-key",
        "AQB3x9K2mN8pQ1234": "code-as-key",
      },
      { source: "none", atMs: 500, parsed: false },
    );
    expect(adversarial).toEqual({
      origin: "www.facebook.com",
      shape: "object",
      source: "none",
      count: 1,
      firstAtMs: 500,
      lastAtMs: 500,
      parsed: false,
      type: "other",
      event: "other",
      keys: ["error_code", "event", "other", "type"],
    });
    expect(JSON.stringify(adversarial)).not.toContain("WA_CUSTOM_INTERNAL");
    expect(JSON.stringify(adversarial)).not.toContain("UNKNOWN_STEP");
    expect(JSON.stringify(adversarial)).not.toContain("34612345678");
    expect(JSON.stringify(adversarial)).not.toContain("john.doe");
    expect(JSON.stringify(adversarial)).not.toContain("camelKey");
    expect(JSON.stringify(adversarial)).not.toContain("AQB3x9");
  });

  test("records a non-Meta origin only when it came from the attempt's popup (as 'other'), never from unrelated windows", () => {
    expect(observeMetaMessage("https://app.eccos.chat", { type: "react-devtools" }, { source: "other", atMs: 10, parsed: false })).toBeNull();
    expect(observeMetaMessage("https://evil.test", "hi", { source: "none", atMs: 10, parsed: false })).toBeNull();
    expect(observeMetaMessage("https://accounts.instagram.com", { type: "LOGIN" }, { source: "popup", atMs: 100, parsed: false })).toEqual({
      origin: "other",
      shape: "object",
      source: "popup",
      count: 1,
      firstAtMs: 100,
      lastAtMs: 100,
      parsed: false,
      type: "other",
      keys: ["type"],
    });
  });

  test("deduplicates repeated chatter with count and firstAtMs/lastAtMs so late CANCEL/ERROR are preserved", () => {
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    try {
      const collector = createMessageCollector(now);
      for (let i = 0; i < MAX_OBSERVED_MESSAGES + 5; i++) {
        now = 1_000_000 + (i + 1) * 100;
        collector.record("https://staticxx.facebook.com", `cb=${i}`, "other", false);
      }
      now = 1_000_000 + 30_000;
      collector.record("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441067" } }, "popup", true);
      now = 1_000_000 + 31_000;
      collector.record("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "4563004" } }, "popup", true);
      now = 1_000_000 + 32_000;
      collector.record("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "QR" } }, "popup", true);

      const summary = collector.take();
      expect(summary.messagesDropped).toBeUndefined();
      expect(summary.messages).toEqual([
        { origin: "staticxx.facebook.com", shape: "string", source: "other", count: MAX_OBSERVED_MESSAGES + 5, firstAtMs: 100, lastAtMs: (MAX_OBSERVED_MESSAGES + 5) * 100, parsed: false },
        { origin: "www.facebook.com", shape: "object", source: "popup", count: 1, firstAtMs: 30_000, lastAtMs: 30_000, parsed: true, type: "WA_EMBEDDED_SIGNUP", event: "ERROR", keys: ["data", "error_code", "event", "type"], errorCode: "3441067" },
        { origin: "www.facebook.com", shape: "object", source: "popup", count: 1, firstAtMs: 31_000, lastAtMs: 31_000, parsed: true, type: "WA_EMBEDDED_SIGNUP", event: "ERROR", keys: ["data", "error_code", "event", "type"], errorCode: "4563004" },
        { origin: "www.facebook.com", shape: "object", source: "popup", count: 1, firstAtMs: 32_000, lastAtMs: 32_000, parsed: true, type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", keys: ["current_step", "data", "event", "type"] },
      ]);
      expect(collector.take()).toEqual({});
    } finally {
      Date.now = realNow;
    }
  });

  test("caps distinct buckets at MAX_OBSERVED_MESSAGES while still counting duplicates of kept buckets", () => {
    const collector = createMessageCollector(Date.now());
    for (let i = 0; i < MAX_OBSERVED_MESSAGES + 3; i++) {
      collector.record("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: String(100_000 + i) } }, "popup", false);
    }
    // Repeating an existing bucket increments its count rather than dropping.
    collector.record("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "100000" } }, "popup", false);
    const summary = collector.take();
    expect(summary.messages).toHaveLength(MAX_OBSERVED_MESSAGES);
    expect(summary.messages?.[0]?.count).toBe(2);
    expect(summary.messagesDropped).toBe(3);
  });

  test("late flushes debounce, cap at MAX_LATE_MESSAGE_SENDS, respect isCurrent, and stop after close", async () => {
    const collector = createMessageCollector(Date.now());
    const sent: unknown[] = [];
    const send = (summary: unknown) => void sent.push(summary);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    // Before take(): late() is a no-op.
    collector.record("https://staticxx.facebook.com", "before", "other", false);
    collector.late(send, 5, () => true);
    await wait(20);
    expect(sent).toEqual([]);

    // Drain initial batch, opening the post-close late window.
    expect(collector.take().messages).toHaveLength(1);

    // Two messages within delayMs debounce into one send.
    collector.record("https://staticxx.facebook.com", "a", "other", false);
    collector.late(send, 10, () => true);
    collector.record("https://staticxx.facebook.com", "b", "other", false);
    collector.late(send, 10, () => true);
    await wait(25);
    expect(sent).toHaveLength(1);

    // Second late send succeeds; third is dropped by MAX_LATE_MESSAGE_SENDS (2).
    for (let i = 0; i < MAX_LATE_MESSAGE_SENDS; i++) {
      collector.record("https://business.meta.com", `late-${i}`, "popup", false);
      collector.late(send, 5, () => true);
      await wait(20);
    }
    expect(sent).toHaveLength(MAX_LATE_MESSAGE_SENDS);

    // isCurrent returning false suppresses send, and close() sends baseline once and blocks further late sends.
    const baseline: unknown[] = [];
    const second = createMessageCollector(Date.now());
    second.take();
    second.record("https://staticxx.facebook.com", "stale", "other", false);
    second.late((s) => void baseline.push(s), 5, () => false);
    await wait(20);
    expect(baseline).toEqual([]);
    second.close((s) => void baseline.push(s));
    second.close((s) => void baseline.push(s));
    expect(baseline).toHaveLength(1);
    second.record("https://staticxx.facebook.com", "after-close", "other", false);
    second.late((s) => void baseline.push(s), 5, () => true);
    await wait(20);
    expect(baseline).toHaveLength(1);
  });

  test("server-side validation accepts valid observed messages and rejects tampered ones", () => {
    const msg = {
      origin: "business.meta.com",
      shape: "json" as const,
      source: "popup" as const,
      count: 3,
      firstAtMs: 1200,
      lastAtMs: 35_000,
      parsed: false,
      type: "WA_EMBEDDED_SIGNUP",
      event: "ERROR",
      keys: ["data", "error_code", "event", "type"],
      errorCode: "9876543",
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
      { messages: [{ ...msg, count: 0 }] },
      { messages: [{ ...msg, count: -1 }] },
      { messages: [{ ...msg, count: 1.5 }] },
      { messages: [{ ...msg, count: 100_000 }] },
      { messages: [{ ...msg, firstAtMs: -1 }] },
      { messages: [{ ...msg, firstAtMs: 99_999_999 }] },
      { messages: [{ ...msg, firstAtMs: 2000, lastAtMs: 1000 }] },
      { messages: [{ ...msg, lastAtMs: 99_999_999 }] },
      { messages: [{ ...msg, parsed: "no" }] },
      { messages: [{ ...msg, type: "WA_REPORT_ERROR" }] },
      { messages: [{ ...msg, type: "EAAGm0PX4ZCpsSecret" }] },
      { messages: [{ ...msg, event: "UNKNOWN_EVENT" }] },
      { messages: [{ ...msg, event: "prose with spaces" }] },
      { messages: [{ ...msg, errorCode: "12345" }] },
      { messages: [{ ...msg, errorCode: "34612345678" }] },
      { messages: [{ ...msg, errorCode: "abc123" }] },
      { messages: [{ ...msg, keys: ["data.error_code"] }] },
      { messages: [{ ...msg, keys: ["camelCase"] }] },
      { messages: [{ ...msg, keys: ["34612345678"] }] },
      { messages: [{ ...msg, keys: Array.from({ length: 21 }, (_, i) => `k_${"a".repeat(i + 1)}`) }] },
      { messages: [{ ...msg, extraField: "smuggled" }] },
      { messagesDropped: -1 },
      { messagesDropped: 100_000 },
    ]) {
      expect(() => validateSessionEvent({ event: "POPUP_CLOSED", ...bad })).toThrow();
    }
  });
});
