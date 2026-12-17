import { describe, expect, test } from "bun:test";
import type { ConnectSessionExchange, ConnectSessionGrant } from "@eccos/gateway-contract";
import { sessionState } from "../src/lib/connect-link/api";
import { type ConnectSessionDeps, handleConnectSession } from "../src/server/connect-session-api";

/**
 * The connect page's API for a platform's connect session: the OAuth state is the only
 * credential, and what comes back is the page's view and where the browser goes next.
 */

const STATE = "6d1f2c3b-0000-4000-8000-000000000001";
const BACK = "https://platform.example/done?session=cs_1";
const GRANT: ConnectSessionGrant = {
  accountId: "acc_platform",
  organizationId: "org_platform",
  canAddNumber: true,
  back: `${BACK}&connectError=denied`,
};
const SIGNUP = { appId: "app", configId: "cfg", graphVersion: "v25.0" };
const CONNECTED: ConnectSessionExchange = {
  result: {
    ok: true,
    waba_id: "WABA_1",
    phone_number_id: "PN_1",
    display_phone_number: "+52 442 000 0000",
    connected: [{ waba_id: "WABA_1", phone_number_id: "PN_1", display_phone_number: "+52 442 000 0000" }],
    status: "active",
  },
  back: BACK,
};

function harness(over: { grant?: ConnectSessionGrant | null; exchange?: ConnectSessionExchange | null | Error; blocked?: boolean } = {}) {
  const calls: unknown[][] = [];
  const strikes: string[] = [];
  const strike = (key: string) => {
    strikes.push(key);
    return over.blocked ?? false;
  };
  const deps: ConnectSessionDeps = {
    gateway: {
      resolveConnectSession: async (state) => {
        calls.push(["resolve", state]);
        return over.grant === undefined ? GRANT : over.grant;
      },
      exchangeConnectSessionCode: async (state, code) => {
        calls.push(["exchange", state, code]);
        const answer = over.exchange === undefined ? CONNECTED : over.exchange;
        if (answer instanceof Error) throw answer;
        return answer;
      },
      recordConnectFailure: async (...args) => void calls.push(["failure", ...args]),
    },
    workspace: async (organizationId) => (organizationId === "org_platform" ? "Neuromia" : null),
    failures: { strike: async (key) => strike(`failures:${key}`) },
    events: { strike: async (key) => strike(`events:${key}`) },
    signup: SIGNUP,
    client: { browser: "in-app", os: "android", mobile: true },
  };
  const call = async (action: string, body: unknown) => {
    const res = await handleConnectSession(action, body, "203.0.113.9", deps);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { call, calls, strikes };
}

describe("the session's page token", () => {
  test("is told apart from a connection link's token", () => {
    expect(sessionState(`session=${STATE}`)).toBe(STATE);
    expect(sessionState("0123456789abcdef.secret")).toBeNull();
    expect(sessionState("session=")).toBeNull();
    expect(sessionState("session=%E0%A4%A")).toBeNull();
  });
});

describe("handleConnectSession", () => {
  test("view: the workspace, both paths and the way back, with no ids", async () => {
    const { call } = harness();
    const { status, body } = await call("view", { state: STATE });
    expect(status).toBe(200);
    expect(body).toEqual({
      status: "ready",
      workspace: "Neuromia",
      inviter: "Neuromia",
      closed: false,
      signup: SIGNUP,
      session: true,
      back: GRANT.back,
    });
    expect(JSON.stringify(body)).not.toContain("acc_platform");
    expect(JSON.stringify(body)).not.toContain("org_platform");
  });

  test("view: a dead state is gone, and counted against the caller", async () => {
    const { call, strikes } = harness({ grant: null });
    expect((await call("view", { state: STATE })).body).toEqual({ status: "gone", inviter: null });
    expect(strikes).toEqual(["failures:203.0.113.9"]);
    expect((await harness({ grant: null, blocked: true }).call("view", { state: STATE })).status).toBe(429);
  });

  test("view: a workspace that can add no numbers is closed", async () => {
    const { call } = harness({ grant: { ...GRANT, canAddNumber: false } });
    expect((await call("view", { state: STATE })).body).toMatchObject({ closed: true });
  });

  test("exchange: the outcome and where the browser goes", async () => {
    const { call, calls } = harness();
    expect((await call("exchange", { state: STATE, code: "sdk-code" })).body).toEqual({
      outcome: "connected",
      phone: "+52 442 000 0000",
      back: BACK,
    });
    expect(calls).toContainEqual(["exchange", STATE, "sdk-code"]);
  });

  test("exchange: a failure goes back with its code; a dead exchange is unknown, not failed", async () => {
    const failed = harness({
      exchange: { result: { ok: false, error: "x", code: "no_waba" }, back: `${BACK}&connectError=no_waba` },
    });
    expect((await failed.call("exchange", { state: STATE, code: "c" })).body).toEqual({
      outcome: "no_waba",
      back: `${BACK}&connectError=no_waba`,
    });
    expect((await harness({ exchange: new Error("lost") }).call("exchange", { state: STATE, code: "c" })).body).toEqual({
      outcome: "unknown",
    });
    expect((await harness({ exchange: null }).call("exchange", { state: STATE, code: "c" })).body).toEqual({ outcome: "gone" });
  });

  test("exchange and event: an unknown state is counted against the caller", async () => {
    const dead = harness({ grant: null, exchange: null });
    await dead.call("exchange", { state: STATE, code: "c" });
    await dead.call("event", { state: STATE, event: { event: "ERROR", errorCode: "3441072" } });
    expect(dead.strikes).toEqual(["failures:203.0.113.9", "failures:203.0.113.9"]);
    const blocked = harness({ grant: null, exchange: null, blocked: true });
    expect((await blocked.call("exchange", { state: STATE, code: "c" })).status).toBe(429);
    expect((await blocked.call("event", { state: STATE, event: { event: "CANCEL" } })).status).toBe(429);
  });

  test("event: Meta's error counts towards the account's alerts", async () => {
    const { call, calls } = harness();
    const event = { event: "ERROR", errorCode: "3441072", sessionId: "01a276b8" };
    expect((await call("event", { state: STATE, event })).status).toBe(200);
    expect(calls).toContainEqual(["failure", "acc_platform", "3441072", "01a276b8"]);
  });

  test("event: a closed Meta window is audited with what the page saw and the caller's browser", async () => {
    const logged: string[] = [];
    const info = console.info;
    console.info = (line: string) => void logged.push(String(line));
    try {
      await harness().call("event", { state: STATE, event: { event: "POPUP_CLOSED", closedAfterMs: 2400, focused: false, sdkStatus: "unknown", popupObserved: true, metaEvents: 0 } });
    } finally {
      console.info = info;
    }
    const audit = JSON.parse(logged.find((line) => line.includes('"action":"connect_session_event"')) ?? "{}");
    expect(audit.resource).toMatchObject({ via: "connect_session", ...{ event: "POPUP_CLOSED", closedAfterMs: 2400, focused: false, sdkStatus: "unknown", popupObserved: true, metaEvents: 0 }, browser: "in-app", os: "android", mobile: true });
  });

  test("event: malformed close facts are a bad request", async () => {
    const { call } = harness();
    expect((await call("event", { state: STATE, event: { event: "POPUP_CLOSED", focused: "no" } })).status).toBe(400);
    expect((await call("event", { state: STATE, event: { event: "POPUP_CLOSED", lastFocusMs: -1 } })).status).toBe(400);
    expect(
      (
        await call("event", {
          state: STATE,
          event: { event: "POPUP_CLOSED", messages: [{ origin: "evil.test", shape: "string", source: "other", count: 1, firstAtMs: 10, lastAtMs: 10, parsed: false }] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call("event", {
          state: STATE,
          event: {
            event: "META_MESSAGES",
            messages: [{ origin: "www.facebook.com", shape: "json", source: "popup", count: 1, firstAtMs: 100, lastAtMs: 100, parsed: false, type: "UNKNOWN_TYPE" }],
          },
        })
      ).status,
    ).toBe(400);
  });

  test("event: observed Meta messages and focus timing are audited on connect sessions too", async () => {
    const logged: string[] = [];
    const info = console.info;
    console.info = (line: string) => void logged.push(String(line));
    const messages = [{ origin: "staticxx.facebook.com", shape: "string", source: "other", count: 2, firstAtMs: 100, lastAtMs: 250, parsed: false }];
    try {
      expect(
        (
          await harness().call("event", {
            state: STATE,
            event: { event: "POPUP_CLOSED", closedAfterMs: 35_000, focused: true, lastBlurMs: 120, lastFocusMs: 34_800, metaEvents: 0, messages },
          })
        ).status,
      ).toBe(200);
    } finally {
      console.info = info;
    }
    const audit = JSON.parse(logged.find((line) => line.includes('"action":"connect_session_event"')) ?? "{}");
    expect(audit.resource).toMatchObject({ via: "connect_session", event: "POPUP_CLOSED", lastBlurMs: 120, lastFocusMs: 34_800, messages });
  });

  test("refuses a request with no state, an empty code or an unknown action", async () => {
    const { call } = harness();
    expect((await call("view", {})).status).toBe(400);
    expect((await call("exchange", { state: STATE, code: "" })).status).toBe(400);
    expect((await call("start", { state: STATE })).status).toBe(400);
  });
});
