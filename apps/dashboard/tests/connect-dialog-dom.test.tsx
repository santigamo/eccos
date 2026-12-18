import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The add-number dialog (the connect wizard with `inDialog`) driven through a
 * real DOM: what the customer is told, and whether they are sent to /numbers,
 * for every outcome Embedded Signup can end in. Meta's SDK and the server
 * functions are stubbed; navigation and the popup watchdog are the wizard's own seams.
 */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const gateway = await import("../src/server/gateway");
const real = {
  getEmbeddedSignupConfig: gateway.getEmbeddedSignupConfig as () => Promise<unknown>,
  startConnect: gateway.startConnect as () => Promise<unknown>,
  exchangeConnectCode: gateway.exchangeConnectCode as (input: unknown) => Promise<unknown>,
  recordConnectSessionEvent: gateway.recordConnectSessionEvent as (input: unknown) => Promise<unknown>,
  getConnectReadiness: gateway.getConnectReadiness as () => Promise<unknown>,
};
// Delegating, as send-gate-dom does: after this file the real functions answer
// again for whichever file imports the module next.
let stubs = { ...real };
mock.module("../src/server/gateway", () => ({
  ...gateway,
  getEmbeddedSignupConfig: () => stubs.getEmbeddedSignupConfig(),
  startConnect: () => stubs.startConnect(),
  exchangeConnectCode: (input: unknown) => stubs.exchangeConnectCode(input),
  recordConnectSessionEvent: (input: unknown) => stubs.recordConnectSessionEvent(input),
  getConnectReadiness: () => stubs.getConnectReadiness(),
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ConnectWizard } = await import("../src/components/connect-wizard/connect-wizard");
const { resetConnectGuards } = await import("../src/components/dashboard/use-embedded-signup");

type LoginCallback = (response: { authResponse?: { code?: string } | null; status?: string }) => void;

const phone = { waba_id: "100", phone_number_id: "200", display_phone_number: "+1 555 0100" };
const exchanged = (over: Record<string, unknown> = {}) => ({
  ok: true,
  data: {
    ok: true,
    waba_id: "100",
    phone_number_id: "200",
    display_phone_number: "+1 555 0100",
    connected: [phone],
    status: "active",
    ...over,
  },
});

let unmount: (() => void) | null = null;
let navigated: string[] = [];
let loginCallback: LoginCallback | null = null;
let loginCalls = 0;
let handoffs = 0;
let order: string[] = [];
let exchanges: { code: string; state: string }[] = [];

beforeEach(() => {
  resetConnectGuards();
  navigated = [];
  loginCallback = null;
  loginCalls = 0;
  handoffs = 0;
  order = [];
  exchanges = [];
  stubs = {
    ...real,
    getEmbeddedSignupConfig: async () => ({
      ok: true,
      data: { appId: "app", configId: "cfg", graphVersion: "v25.0" },
    }),
    startConnect: async () => {
      handoffs += 1;
      order.push("start");
      return {
        ok: true,
        data: { state: `state-${handoffs}`, url: "https://gateway.test/connect", expiresAt: Date.now() + 30 * 60_000 },
      };
    },
    exchangeConnectCode: async (input: unknown) => {
      exchanges.push((input as { data: { code: string; state: string } }).data);
      return exchanged();
    },
    recordConnectSessionEvent: async () => ({ ok: true }),
    getConnectReadiness: async () => ({ ok: true, data: { ready: true } }),
  };
  (window as unknown as { FB: unknown }).FB = {
    init: () => {},
    login: (cb: LoginCallback) => {
      loginCalls += 1;
      order.push("login");
      loginCallback = cb;
    },
  };
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
  delete (window as unknown as { FB?: unknown }).FB;
});

afterAll(async () => {
  stubs = { ...real };
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));
const wait = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  unmount = () => root.unmount();
  await settle();
  return host;
}

type Props = Partial<Parameters<typeof ConnectWizard>[0]>;

const mountDialog = (popupWatchdogMs = 3_000, props: Props = {}) =>
  mount(
    <ConnectWizard
      inDialog
      navigate={(path) => navigated.push(path)}
      popupWatchdogMs={popupWatchdogMs}
      abandonDelayMs={10}
      {...props}
    />,
  );

const NEW = "It's a new number";
const APP = "In WhatsApp Business";
const BRIEF = "Connect your WhatsApp";
const SLOW = "Don't see the window? Look behind this one.";
const PICKER = "Where did you get stuck?";
const LOST = "Eccos lost contact with Meta's window";
const FAILED = "The connection did not finish";

/** A button whose text is exactly `label`, or a path card whose text starts with it. */
function button(host: HTMLElement, label: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find(
    (b) => b.textContent === label || ([NEW, APP].includes(label) && b.textContent?.includes(label)),
  );
  if (!found) throw new Error(`no button "${label}" in: ${host.textContent}`);
  return found;
}
const has = (host: HTMLElement, label: string) => [...host.querySelectorAll("button")].some((b) => b.textContent === label);
const text = (host: HTMLElement) => host.textContent ?? "";
const heading = (host: HTMLElement) => host.querySelector("h2")?.textContent ?? "";
/** Meta's window is out and the dialog shows its live status. */
const isLive = (host: HTMLElement) => heading(host) === "Keep going in Meta's window";
/** The rail around a status headline: its tone is in the class. */
const statusRail = (host: HTMLElement) => host.querySelector("h2")?.parentElement?.className ?? "";

const choose = (host: HTMLElement, path = NEW) => act(async () => button(host, path).click());
/** "Open Meta" on the brief, synchronously: the click's task is where FB.login must run. */
const openMeta = (host: HTMLElement) => act(() => button(host, "Open Meta").click());
/** The same click in an async act, so what it starts settles inside act: React's scheduler may belong to an earlier test file's DOM. */
async function launch(host: HTMLElement, path = NEW) {
  await choose(host, path);
  await act(async () => button(host, "Open Meta").click());
}

/** Meta's CANCEL from a window this page could not match: it counts for the current attempt. */
const metaCancels = () =>
  act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://www.facebook.com",
        data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: {} }),
      }),
    );
  });

/** A customer's cancel: Meta posts CANCEL, then its window closes with no code. */
async function cancelFlow(host: HTMLElement) {
  await launch(host);
  await settle();
  await metaCancels();
  await act(async () => loginCallback?.({ authResponse: null }));
  await settle();
}

/** Open Meta for a new number, then have Meta's window report `response`. */
async function runFlow(host: HTMLElement, response: Parameters<LoginCallback>[0]) {
  await launch(host);
  await settle();
  expect(loginCalls).toBe(1);
  await act(async () => loginCallback?.(response));
  await settle();
}

const FINISHED = { authResponse: { code: "code-1" } };

describe("what stands before Meta's window", () => {
  // Meta's window opens from the click itself and the state is asked for only
  // after it, so a refused start is found with the window already open.
  test("a start refused after the click says so at once and exchanges nothing", async () => {
    stubs.startConnect = async () => ({ ok: false, kind: "forbidden", reason: "missing-permission", error: "x" });
    const host = await mountDialog();
    await launch(host);
    await settle();
    expect(loginCalls).toBe(1);
    expect(heading(host)).toBe(FAILED);
    expect(text(host)).toContain("Close Meta's window");

    // A code from the window that was left open buys nothing: no state was issued.
    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(navigated).toEqual([]);
  });

  test("a role that may not connect is told so on the brief, and Meta cannot be opened", async () => {
    const host = await mountDialog(3_000, { blocked: "missing-permission" });
    await choose(host);
    expect(button(host, "Open Meta").disabled).toBe(true);
    expect(text(host)).toContain("Your role in this workspace does not allow this");
    expect(text(host)).not.toContain("two-factor");
  });

  test("the Business app path is preselected; the new-number path warns before Meta opens", async () => {
    const host = await mountDialog();
    expect(button(host, APP).getAttribute("aria-pressed")).toBe("true");
    expect(text(host)).not.toContain("the app stops working");
    await choose(host, NEW);
    expect(text(host)).toContain("If it's on WhatsApp, the app stops working.");
  });
});

describe("the add-number dialog in a real DOM", () => {
  test("it starts at the start screen, with no progress of its own", async () => {
    const host = await mountDialog();
    expect(heading(host)).toBe(BRIEF);
    expect(text(host)).not.toContain("Step 1 of 4");
  });

  test("a connected number goes to /numbers", async () => {
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
    expect(text(host)).not.toContain("Not connected");
  });

  test("pending provisioning goes to /numbers too", async () => {
    stubs.exchangeConnectCode = async () => exchanged({ status: "pending" });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
  });

  test("failed provisioning goes to /numbers with no retry message", async () => {
    stubs.exchangeConnectCode = async () => exchanged({ status: "failed" });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
    expect(text(host)).not.toContain(FAILED);
  });

  test("no phone number goes to /numbers, where it is explained", async () => {
    stubs.exchangeConnectCode = async () => exchanged({ connected: [], phone_number_id: "" });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
  });

  test("skipped accounts are carried to /numbers", async () => {
    stubs.exchangeConnectCode = async () => exchanged({ warnings: ["x"] });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers?connectSkipped=1"]);
  });

  for (const code of ["owned", "denied", "state", "no_waba", "failed"]) {
    test(`a ${code} failure stays here with a message and a live retry`, async () => {
      stubs.exchangeConnectCode = async () => ({ ok: true, data: { ok: false, code, error: "raw" } });
      const host = await mountDialog();
      await runFlow(host, FINISHED);
      expect(navigated).toEqual([]);
      expect(heading(host)).toBe(FAILED);
      expect(host.querySelector("h2")?.nextElementSibling?.textContent?.length ?? 0).toBeGreaterThan(20);
      expect(text(host)).not.toContain("raw");
      expect(button(host, "Open Meta again").disabled).toBe(false);
    });
  }

  test("an owned failure in the user's other workspace offers to open it", async () => {
    stubs.exchangeConnectCode = async () => ({
      ok: true,
      data: { ok: false, code: "owned", error: "raw", ownerWorkspace: { id: "org-first", name: "First" } },
    });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(text(host)).toContain('already connected to your workspace "First"');
    expect(has(host, "Open First")).toBe(true);
    // Neutral: nothing broke, the number is just elsewhere.
    expect(statusRail(host)).not.toContain("border-l-destructive");
  });

  test("closing Meta's window is a neutral question, not a navigation", async () => {
    const host = await mountDialog();
    await cancelFlow(host);
    expect(navigated).toEqual([]);
    expect(heading(host)).toBe(PICKER);
    expect(text(host)).toContain("Nothing changed");
    expect(text(host)).not.toContain("Not connected");
    expect(statusRail(host)).not.toContain("border-l-destructive");
    expect(button(host, "Open Meta again").disabled).toBe(false);
  });

  test("a thrown exchange is an unknown outcome: /numbers, no raw text, no retry", async () => {
    stubs.exchangeConnectCode = async () => {
      throw new Error("Failed to fetch");
    };
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
    expect(text(host)).not.toContain("Failed to fetch");
    expect(text(host)).not.toContain(FAILED);
  });

  test("an unreachable result after the state was spent is unknown too", async () => {
    stubs.exchangeConnectCode = async () => ({ ok: false, kind: "unreachable", error: "boom" });
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual(["/numbers"]);
    expect(text(host)).not.toContain("boom");
  });

  test("mounting loads nothing from the gateway and starts nothing", async () => {
    await mountDialog();
    expect(handoffs).toBe(0);
    expect(loginCalls).toBe(0);
  });

  test("the click calls FB.login in its own task, with nothing left to await", async () => {
    const host = await mountDialog();
    await choose(host);
    // A synchronous act: no microtask or timer may run between click and login.
    openMeta(host);
    expect(loginCalls).toBe(1);
    // The handoff is requested only after the window exists, in parallel with it.
    expect(handoffs).toBe(1);
    expect(order).toEqual(["login", "start"]);
  });

  test("the SDK is invoked before the click handler returns, even if the config is slow later", async () => {
    const host = await mountDialog();
    await choose(host);
    stubs.getEmbeddedSignupConfig = () => new Promise(() => {});
    stubs.startConnect = () => new Promise(() => {});
    openMeta(host);
    expect(loginCalls).toBe(1);
  });

  test("a click before the SDK loaded says Meta is ready, and the next Open Meta logs in synchronously", async () => {
    stubs.getEmbeddedSignupConfig = async () => {
      throw new Error("offline");
    };
    const busy: boolean[] = [];
    const host = await mountDialog(3_000, { onBusyChange: (b) => busy.push(b) });
    stubs.getEmbeddedSignupConfig = async () => ({ ok: true, data: { appId: "app", configId: "cfg", graphVersion: "v25.0" } });
    await choose(host);
    await act(async () => button(host, "Open Meta").click());
    await settle();
    expect(loginCalls).toBe(0);
    expect(handoffs).toBe(0);
    expect(heading(host)).toBe(BRIEF);
    expect(text(host)).toContain("Ready. Click again to open Meta.");
    // Waiting for the click that opens Meta is not a flow in flight: Escape still works.
    expect(busy.at(-1)).toBe(false);

    openMeta(host);
    expect(loginCalls).toBe(1);
    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(exchanges).toEqual([{ code: "code-1", state: "state-1" }]);
  });

  test("a click during a mount load that rejects retries instead of reusing the rejection", async () => {
    let calls = 0;
    let rejectFirst: (e: Error) => void = () => {};
    stubs.getEmbeddedSignupConfig = () => {
      calls += 1;
      if (calls === 1)
        return new Promise((_, reject) => {
          rejectFirst = reject;
        });
      return Promise.resolve({ ok: true, data: { appId: "app", configId: "cfg", graphVersion: "v25.0" } });
    };
    const host = await mountDialog();
    await choose(host);
    await act(async () => button(host, "Open Meta").click());
    await act(async () => rejectFirst(new Error("offline")));
    await settle();
    expect(heading(host)).toBe(BRIEF);
    expect(text(host)).not.toContain("offline");
    expect(text(host)).toContain("Ready. Click again to open Meta.");
  });

  test("a failed handoff is shown at once, while Meta's window is open, with what to do", async () => {
    const host = await mountDialog();
    stubs.startConnect = async () => ({ ok: false, kind: "unreachable", error: "down" });
    await launch(host);
    await settle();
    expect(text(host)).toContain("down");
    expect(text(host)).toContain("Close Meta's window and try again");
    expect(button(host, "Open Meta again").disabled).toBe(false);
    // The window's later result changes nothing and exchanges nothing.
    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(exchanges).toEqual([]);
    expect(text(host)).toContain("down");
  });

  test("a handoff that fails after its attempt was replaced is not lost when its code arrives", async () => {
    let rejectStart: (v: unknown) => void = () => {};
    stubs.startConnect = () =>
      new Promise((resolve) => {
        rejectStart = resolve;
      });
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    const first = loginCallback;
    await wait(60);
    await act(async () => button(host, "Cancel").click());
    await act(async () => rejectStart({ ok: false, kind: "unreachable", error: "down" }));
    await settle();
    expect(heading(host)).toBe(BRIEF);
    expect(text(host)).not.toContain("down");
    await act(async () => first?.(FINISHED));
    await settle();
    expect(text(host)).toContain("could not be prepared");
    expect(exchanges).toEqual([]);
  });

  test("a readiness answer that arrives after a flow started changes nothing", async () => {
    let answer: (v: unknown) => void = () => {};
    stubs.getConnectReadiness = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const host = await mountDialog(5_000);
    await launch(host);
    await settle();
    await act(async () => answer({ ok: true, data: { ready: false, reason: "no-public-origin" } }));
    expect(text(host)).not.toContain("it has no public address");
    expect(isLive(host)).toBe(true);
    await metaCancels();
    await act(async () => loginCallback?.({ authResponse: null }));
    expect(heading(host)).toBe(PICKER);
    expect(button(host, "Open Meta again").disabled).toBe(false);
  });

  test("a callback inside FB.login with no code creates no handoff and arms no watchdog", async () => {
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      loginCalls += 1;
      cb({ authResponse: null });
    };
    const host = await mountDialog(20);
    await launch(host);
    await wait(60);
    expect(handoffs).toBe(0);
    // An instant close with no word from Meta: Eccos lost the window.
    expect(heading(host)).toBe(LOST);
    expect(text(host)).not.toContain(SLOW);
  });

  test("a gateway that cannot connect disables Open Meta with the reason, without creating a state", async () => {
    stubs.getConnectReadiness = async () => ({ ok: true, data: { ready: false, reason: "no-public-origin" } });
    const host = await mountDialog();
    await choose(host);
    expect(text(host)).toContain("it has no public address");
    expect(button(host, "Open Meta").disabled).toBe(true);
    expect(handoffs).toBe(0);
  });

  test("an unreachable readiness check leaves Open Meta to the click", async () => {
    stubs.getConnectReadiness = async () => ({ ok: false, kind: "unreachable", error: "down" });
    const host = await mountDialog();
    await choose(host);
    expect(text(host)).not.toContain("down");
    expect(button(host, "Open Meta").disabled).toBe(false);
  });

  test("a workspace that cannot add a number says so before Meta opens, and still opens Meta", async () => {
    stubs.getConnectReadiness = async () => ({ ok: true, data: { ready: true, notice: "subscription-required" } });
    const host = await mountDialog();
    expect(text(host)).toContain("New numbers need a subscription");
    expect(text(host)).toContain("A number already in this workspace can still be reconnected.");
    expect(host.querySelector<HTMLAnchorElement>('a[href="/billing"]')?.textContent).toBe("Open billing");
    expect(button(host, "Open Meta").disabled).toBe(false);
    await launch(host);
    await settle();
    expect(loginCalls).toBe(1);
    expect(isLive(host)).toBe(true);
  });

  test("a workspace that can add a number gets no subscription notice", async () => {
    const host = await mountDialog();
    expect(text(host)).not.toContain("New numbers need a subscription");
    expect(host.querySelector('a[href="/billing"]')).toBeNull();
  });

  test("a member who cannot manage billing gets the notice without the billing link", async () => {
    stubs.getConnectReadiness = async () => ({ ok: true, data: { ready: true, notice: "subscription-required" } });
    const host = await mountDialog(3_000, { canManageBilling: false });
    expect(text(host)).toContain("New numbers need a subscription");
    expect(host.querySelector('a[href="/billing"]')).toBeNull();
  });

  test("a callback delivered inside window.open for a refused window is ignored", async () => {
    const original = window.open;
    window.open = () => null;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      loginCalls += 1;
      window.open("https://www.facebook.com/", "_blank");
      cb({ authResponse: null });
    };
    try {
      const host = await mountDialog();
      await launch(host);
      expect(heading(host)).toBe("Your browser blocked Meta");
      expect(text(host)).not.toContain(PICKER);
    } finally {
      window.open = original;
    }
  });

  test("a window the browser refused is blocked at once, with the host and a way out", async () => {
    const original = window.open;
    window.open = () => null;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      loginCalls += 1;
      loginCallback = cb;
      window.open("https://www.facebook.com/", "_blank");
    };
    try {
      const host = await mountDialog();
      await launch(host);
      expect(heading(host)).toBe("Your browser blocked Meta");
      expect(text(host)).toContain(window.location.host);
      expect(button(host, "Open Meta again").disabled).toBe(false);
      // Nothing was requested from the gateway for a window that never opened.
      expect(handoffs).toBe(0);
      // A late callback from the refused attempt is not a cancel.
      await act(async () => loginCallback?.({ authResponse: null }));
      expect(heading(host)).toBe("Your browser blocked Meta");
    } finally {
      window.open = original;
    }
  });

  test("a window that did open gets only a neutral hint, however long it takes", async () => {
    const original = window.open;
    window.open = (() => ({ closed: false })) as unknown as typeof window.open;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      loginCalls += 1;
      loginCallback = cb;
      window.open("https://www.facebook.com/", "_blank");
    };
    try {
      const host = await mountDialog(20);
      await launch(host);
      await wait(60);
      expect(isLive(host)).toBe(true);
      expect(text(host)).toContain(SLOW);
      expect(has(host, "Cancel")).toBe(true);
    } finally {
      window.open = original;
    }
  });

  test("closing the window with no Meta message records where we know it stopped: nowhere", async () => {
    const events: unknown[] = [];
    const tracked: [string, unknown][] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    (window as unknown as { umami: unknown }).umami = { track: (n: string, d: unknown) => tracked.push([n, d]) };
    const host = await mountDialog();
    await runFlow(host, { authResponse: null, status: "unknown" });
    await wait(40);
    expect(events).toEqual([
      { event: "POPUP_CLOSED", closedAfterMs: expect.any(Number), focused: expect.any(Boolean), sdkStatus: "unknown", popupObserved: false, metaEvents: 0 },
    ]);
    expect(tracked.find(([n]) => n === "es_abandon")?.[1]).toEqual({ step: "none", events: 0, after: "<10s" });
    delete (window as unknown as { umami?: unknown }).umami;
  });

  test("the close is timed at the SDK's callback, not after the wait for a racing CANCEL", async () => {
    const events: { closedAfterMs?: number }[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: { closedAfterMs?: number } }).data);
      return { ok: true };
    };
    const host = await mountDialog(3_000, { abandonDelayMs: 300 });
    await runFlow(host, { authResponse: null });
    await wait(350);
    expect(events).toHaveLength(1);
    expect(events[0]?.closedAfterMs).toBeLessThan(300);
  });

  test("Meta's messages count for the current attempt when its window could not be observed", async () => {
    const events: unknown[] = [];
    const tracked: [string, unknown][] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    (window as unknown as { umami: unknown }).umami = { track: (n: string, d: unknown) => tracked.push([n, d]) };
    const host = await mountDialog();
    await launch(host);
    await settle();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }),
        }),
      );
    });
    await act(async () => loginCallback?.({ authResponse: null }));
    await wait(40);
    expect(events).toContainEqual(
      expect.objectContaining({ event: "POPUP_CLOSED", currentStep: "PHONE_NUMBER_SETUP", popupObserved: false, metaEvents: 1 }),
    );
    expect(tracked.find(([n]) => n === "es_abandon")?.[1]).toMatchObject({ step: "PHONE_NUMBER_SETUP", events: 1 });
    delete (window as unknown as { umami?: unknown }).umami;
  });

  test("a message from another window does not count toward an attempt whose window is observed", async () => {
    const events: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    await openObserved();
    await settle();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }),
        }),
      );
    });
    await act(async () => loginCallback?.({ authResponse: null }));
    await wait(40);
    expect(events).toContainEqual(expect.objectContaining({ event: "POPUP_CLOSED", popupObserved: true, metaEvents: 0 }));
    expect(events).not.toContainEqual(expect.objectContaining({ event: "POPUP_CLOSED", currentStep: "PHONE_NUMBER_SETUP" }));
  });

  test("a message Meta posts from a frame inside its window counts toward that window's attempt", async () => {
    const events: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const { popup } = await openObserved();
    await settle();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          source: { top: popup } as unknown as MessageEventSource,
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }),
        }),
      );
    });
    await act(async () => loginCallback?.({ authResponse: null }));
    await wait(40);
    expect(events).toContainEqual(
      expect.objectContaining({ event: "POPUP_CLOSED", currentStep: "PHONE_NUMBER_SETUP", popupObserved: true, metaEvents: 1 }),
    );
  });

  test("an answer inside login still counts the CANCEL its window posts just after", async () => {
    const events: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const popup = { closed: false };
    const original = window.open;
    window.open = (() => popup) as unknown as typeof window.open;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      window.open("https://www.facebook.com/", "_blank");
      cb({ authResponse: null });
    };
    const host = await mountDialog(undefined, { abandonDelayMs: 100 });
    await launch(host, APP);
    window.open = original;
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          source: popup as unknown as MessageEventSource,
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }),
        }),
      );
    });
    await wait(150);
    expect(events).toContainEqual(
      expect.objectContaining({ event: "POPUP_CLOSED", currentStep: "PHONE_NUMBER_SETUP", popupObserved: true, metaEvents: 1 }),
    );
  });

  test("closing the window after Meta reported a step records that step", async () => {
    const events: unknown[] = [];
    const tracked: [string, unknown][] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    (window as unknown as { umami: unknown }).umami = { track: (n: string, d: unknown) => tracked.push([n, d]) };
    const { post } = await openObserved();
    await settle();
    await post("CANCEL", { current_step: "PHONE_NUMBER_SETUP" });
    await act(async () => loginCallback?.({ authResponse: null }));
    await wait(40);
    expect(events).toContainEqual({ event: "CANCEL", currentStep: "PHONE_NUMBER_SETUP" });
    expect(events).toContainEqual(
      expect.objectContaining({ event: "POPUP_CLOSED", currentStep: "PHONE_NUMBER_SETUP", popupObserved: true, metaEvents: 1 }),
    );
    expect(tracked.find(([n]) => n === "es_abandon")?.[1]).toMatchObject({ step: "PHONE_NUMBER_SETUP", events: 1 });
    delete (window as unknown as { umami?: unknown }).umami;
  });

  test("an error Meta reports before startConnect answered is recorded after it, so the gateway can charge it to that attempt", async () => {
    const events: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    let answerStart: () => void = () => {};
    stubs.startConnect = () =>
      new Promise((resolve) => {
        answerStart = () => resolve({ ok: true, data: { state: "state-slow", url: "https://gateway.test/connect", expiresAt: Date.now() + 60_000 } });
      });
    const { post } = await openObserved();
    await post("ERROR", { error_code: "3441067", session_id: "f34b51d" });
    expect(events).toEqual([]);
    await act(async () => answerStart());
    await settle();
    expect(events).toMatchObject([{ event: "ERROR", errorCode: "3441067", sessionId: "f34b51d" }]);
  });

  test("records deduped Meta messages on POPUP_CLOSED and caps post-close META_MESSAGES at 2", async () => {
    const events: Record<string, unknown>[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: Record<string, unknown> }).data);
      return { ok: true };
    };
    const { popup } = await openObserved();
    await settle();
    await act(async () => {
      // Unrelated same-origin noise: ignored.
      window.dispatchEvent(new MessageEvent("message", { origin: "https://app.eccos.chat", data: { type: "devtools" } }));
      // FB SDK xd_arbiter strings with a code: deduped to count: 2, code never kept.
      window.dispatchEvent(new MessageEvent("message", { origin: "https://staticxx.facebook.com", data: "cb=f1&code=AQB-secret" }));
      window.dispatchEvent(new MessageEvent("message", { origin: "https://staticxx.facebook.com", data: "cb=f2&code=AQB-secret" }));
      // Dropped message from business.meta.com on the popup with a Meta error code.
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://business.meta.com",
          source: popup as unknown as MessageEventSource,
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441067", error_message: "secret" } }),
        }),
      );
    });
    await act(async () => loginCallback?.({ authResponse: null, status: "unknown" }));
    await wait(40);
    expect(events).toEqual([
      expect.objectContaining({
        event: "POPUP_CLOSED",
        metaEvents: 0,
        messages: [
          {
            origin: "staticxx.facebook.com",
            shape: "string",
            source: "none",
            count: 2,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: false,
          },
          {
            origin: "business.meta.com",
            shape: "json",
            source: "popup",
            count: 1,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: false,
            type: "WA_EMBEDDED_SIGNUP",
            event: "ERROR",
            keys: ["data", "error_code", "error_message", "event", "type"],
            errorCode: "3441067",
          },
        ],
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain("AQB-secret");
    expect(JSON.stringify(events)).not.toContain("secret");

    // Three separate post-close batches: debounced and capped at 2 META_MESSAGES sends.
    for (const code of ["4563004", "3441067", "9876543"]) {
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.facebook.com",
            source: popup as unknown as MessageEventSource,
            data: { type: "WA_REPORT_ERROR", error_code: code },
          }),
        );
      });
      await wait(40);
    }
    expect(events).toHaveLength(3);
    expect(events[1]).toEqual({
      event: "META_MESSAGES",
      messages: [
        {
          origin: "www.facebook.com",
          shape: "object",
          source: "popup",
          count: 1,
          firstAtMs: expect.any(Number),
          lastAtMs: expect.any(Number),
          parsed: false,
          type: "other",
          keys: ["error_code", "type"],
          errorCode: "4563004",
        },
      ],
    });
    expect(events[2]).toMatchObject({ event: "META_MESSAGES", messages: [expect.objectContaining({ errorCode: "3441067" })] });
  });

  test("success sends one META_MESSAGES healthy baseline and ignores late drops afterward", async () => {
    const events: Record<string, unknown>[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: Record<string, unknown> }).data);
      return { ok: true };
    };
    const { popup } = await openObserved();
    await settle();
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { origin: "https://staticxx.facebook.com", data: "cb=ok" }));
    });
    await act(async () => {
      loginCallback?.({ authResponse: { code: "code-1" }, status: "connected" });
      loginCallback?.({ authResponse: { code: "code-1" }, status: "connected" });
    });
    await settle();
    expect(events).toEqual([
      expect.objectContaining({
        event: "META_MESSAGES",
        sdkStatus: "connected",
        popupObserved: true,
        metaEvents: 0,
        closedAfterMs: expect.any(Number),
        messages: [
          {
            origin: "staticxx.facebook.com",
            shape: "string",
            source: "none",
            count: 1,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: false,
          },
        ],
      }),
    ]);

    // Late dropped Meta messages after success never trigger another META_MESSAGES send.
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://business.meta.com",
          source: popup as unknown as MessageEventSource,
          data: { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "4563004" } },
        }),
      );
    });
    await wait(40);
    expect(events).toHaveLength(1);
  });

  test("records lastBlurMs and lastFocusMs relative to opening on POPUP_CLOSED", async () => {
    const events: Record<string, unknown>[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: Record<string, unknown> }).data);
      return { ok: true };
    };
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      await openObserved();
      await settle();
      now += 400;
      window.dispatchEvent(new Event("blur"));
      now += 29_500;
      window.dispatchEvent(new Event("focus"));
      now += 100;
      await act(async () => loginCallback?.({ authResponse: null, status: "unknown" }));
      // Blur/focus after the callback must not overwrite the recorded timing.
      now += 5_000;
      window.dispatchEvent(new Event("blur"));
      Date.now = realNow;
      await wait(40);
      expect(events).toEqual([
        expect.objectContaining({
          event: "POPUP_CLOSED",
          closedAfterMs: 30_000,
          lastBlurMs: 400,
          lastFocusMs: 29_900,
        }),
      ]);

      // Severed popup pattern: opener blurred when popup opened, never regained focus before callback.
      events.length = 0;
      act(() => unmount?.());
      document.body.innerHTML = "";
      now = realNow();
      Date.now = () => now;
      await openObserved();
      await settle();
      now += 300;
      window.dispatchEvent(new Event("blur"));
      now += 29_700;
      await act(async () => loginCallback?.({ authResponse: null, status: "unknown" }));
      Date.now = realNow;
      await wait(40);
      expect(events).toEqual([
        expect.objectContaining({
          event: "POPUP_CLOSED",
          closedAfterMs: 30_000,
          lastBlurMs: 300,
        }),
      ]);
      expect(events[0]?.lastFocusMs).toBeUndefined();
    } finally {
      Date.now = realNow;
    }
  });

  /** Open an observable Meta window on the Business app path; returns the window and a way to post as it. */
  async function openObserved(popupWatchdogMs?: number) {
    const popup = { closed: false };
    const original = window.open;
    window.open = (() => popup) as unknown as typeof window.open;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback) => {
      loginCalls += 1;
      loginCallback = cb;
      window.open("https://www.facebook.com/", "_blank");
    };
    const host = await mountDialog(popupWatchdogMs);
    await launch(host, APP);
    window.open = original;
    const post = (event: string, data: Record<string, unknown>) =>
      act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.facebook.com",
            source: popup as unknown as MessageEventSource,
            data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data }),
          }),
        );
      });
    return { host, post, popup };
  }

  const QR = { current_step: "WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE" };

  test("a window closed at the QR step says so, and what to do about a number without activity", async () => {
    const { host, post } = await openObserved();
    await post("CANCEL", QR);
    await act(async () => loginCallback?.({ authResponse: null }));
    expect(heading(host)).toBe("Use a code instead of the QR");
    expect(text(host)).toContain("Use an access code instead");
    expect(text(host)).toContain("for about a week");
    expect(text(host)).not.toContain("Meta error");
  });

  const REPORTED = { error_message: "x", error_code: "524126", session_id: "f34b51d", timestamp: "1" };

  test("a CANCEL that lands after the window closed keeps Meta's error and its references", async () => {
    const { host, post } = await openObserved();
    await post("ERROR", REPORTED);
    await act(async () => loginCallback?.({ authResponse: null }));
    expect(text(host)).toContain("Meta didn't connect the number");
    expect(text(host)).toContain("Open Meta again, or write to us.");
    await post("CANCEL", QR);
    expect(text(host)).toContain("Meta didn't connect the number");
    expect(text(host)).toContain("Meta error 524126 · session f34b51d");
  });

  test("an error the customer got past is not quoted on a later cancel", async () => {
    const { host, post } = await openObserved();
    await post("ERROR", REPORTED);
    await post("FINISH_ONLY_WABA", { waba_id: "100" });
    await act(async () => loginCallback?.({ authResponse: null }));
    expect(heading(host)).toBe(PICKER);
    expect(text(host)).toContain("Nothing changed");
    expect(text(host)).not.toContain("Meta error");
    expect(text(host)).not.toContain("Not connected");
  });

  test("a known Meta error opens its guide, with Meta's references and a retry", async () => {
    const { host, post } = await openObserved();
    await post("ERROR", { ...REPORTED, error_code: "3441067" });
    await act(async () => loginCallback?.({ authResponse: null }));
    expect(heading(host)).toBe("Another provider has your number");
    expect(text(host)).toContain("Ask them to release it");
    expect(text(host)).toContain("Meta error 3441067 · session f34b51d");
    expect(text(host)).not.toContain("The Meta window was closed");
    expect(button(host, "Done, open Meta").disabled).toBe(false);
  });

  test("Copy puts Meta's references on the clipboard, from the keyboard too", async () => {
    const copied: string[] = [];
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    try {
      const { host, post } = await openObserved();
      await post("ERROR", { ...REPORTED, error_code: "3441067" });
      await act(async () => loginCallback?.({ authResponse: null }));
      const copy = button(host, "Copy");
      // A native button: focusable, and Enter or Space activates it.
      expect(copy.tagName).toBe("BUTTON");
      expect(copy.getAttribute("type")).toBe("button");
      await act(async () => copy.click());
      await settle();
      expect(copied).toEqual(["Meta error 3441067 · session f34b51d"]);
      expect(copy.textContent).toBe("Copied");
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });

  test("a late CANCEL from an older window does not rewrite a newer attempt", async () => {
    const { host, post } = await openObserved();
    await post("CANCEL", {});
    await act(async () => loginCallback?.({ authResponse: null }));
    await act(async () => button(host, "Open Meta again").click());
    await post("CANCEL", QR);
    expect(isLive(host)).toBe(true);
    expect(text(host)).not.toContain("QR code step");
  });

  test("the first Meta message clears the behind-this-window hint", async () => {
    const { host, post } = await openObserved(20);
    await wait(60);
    expect(text(host)).toContain(SLOW);
    await post("START", {});
    expect(text(host)).not.toContain(SLOW);
  });

  test("a Meta message before the watchdog fires means no hint at all", async () => {
    const { host, post } = await openObserved(20);
    await post("START", {});
    await wait(60);
    expect(text(host)).not.toContain(SLOW);
  });

  test("losing focus after the hint keeps it and its way out: allowing pop-ups takes focus too", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await wait(60);
    await act(async () => void window.dispatchEvent(new Event("blur")));
    expect(text(host)).toContain(SLOW);
    expect(has(host, "Cancel")).toBe(true);
  });

  test("a message from an older attempt's window does not clear a newer attempt's hint", async () => {
    const { host, post } = await openObserved(20);
    await post("CANCEL", {});
    await act(async () => loginCallback?.({ authResponse: null }));
    const original = window.open;
    window.open = (() => ({ closed: false })) as unknown as typeof window.open;
    try {
      await act(async () => button(host, "Open Meta again").click());
      await wait(60);
      await post("CANCEL", QR);
      expect(text(host)).toContain(SLOW);
      expect(has(host, "Cancel")).toBe(true);
    } finally {
      window.open = original;
    }
  });

  test("a retry after a cancel logs in again and exchanges with its own handoff", async () => {
    const host = await mountDialog();
    await cancelFlow(host);
    expect(handoffs).toBe(1);

    act(() => button(host, "Open Meta again").click());
    expect(loginCalls).toBe(2);
    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(handoffs).toBe(2);
    expect(exchanges).toEqual([{ code: "code-1", state: "state-2" }]);
  });

  test("a window that cannot be observed gets a neutral note that claims nothing, and a way out", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);
    expect(text(host)).toContain(SLOW);
    expect(text(host)).not.toContain("should be open");
    expect(has(host, "Cancel")).toBe(true);
    // Message only: the dialog stays on the live status until the customer resets.
    expect(isLive(host)).toBe(true);
    expect(navigated).toEqual([]);
  });

  test("a behind-this-window note followed by a completed callback still exchanges and navigates", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);
    expect(text(host)).toContain(SLOW);

    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(exchanges).toEqual([{ code: "code-1", state: "state-1" }]);
    expect(navigated).toEqual(["/numbers"]);
  });

  test("only one exchange runs at a time", async () => {
    let release: (value: unknown) => void = () => {};
    stubs.exchangeConnectCode = (input: unknown) => {
      exchanges.push((input as { data: { code: string; state: string } }).data);
      return new Promise((resolve) => {
        release = resolve;
      });
    };
    const host = await mountDialog();
    await launch(host);
    await settle();
    await act(async () => {
      loginCallback?.(FINISHED);
      loginCallback?.(FINISHED);
    });
    expect(exchanges.length).toBe(1);
    await act(async () => release(exchanged()));
    await settle();
    expect(navigated).toEqual(["/numbers"]);
  });

  test("Cancel and go back resets the view so the customer can open Meta again", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);

    await act(async () => button(host, "Cancel").click());
    expect(heading(host)).toBe(BRIEF);
    expect(text(host)).not.toContain(SLOW);
    expect(button(host, "Open Meta").disabled).toBe(false);
  });

  test("a window that took focus is not a blocked popup", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    window.dispatchEvent(new Event("blur"));
    await wait(60);
    expect(text(host)).not.toContain(SLOW);
    expect(isLive(host)).toBe(true);
  });

  test("a page hidden by a popup opening as a tab is not a blocked popup either", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await wait(60);
    expect(text(host)).not.toContain(SLOW);
  });

  test("once the page is leaving, a second window's code is not exchanged", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);
    await act(async () => loginCallback?.(FINISHED));
    await settle();
    expect(navigated).toEqual(["/numbers"]);

    await act(async () => loginCallback?.({ authResponse: { code: "code-2" } }));
    await settle();
    expect(exchanges).toEqual([{ code: "code-1", state: "state-1" }]);
  });

  test("a retry after a failed result exchanges again", async () => {
    let calls = 0;
    stubs.exchangeConnectCode = async (input: unknown) => {
      exchanges.push((input as { data: { code: string; state: string } }).data);
      calls += 1;
      return calls === 1 ? { ok: true, data: { ok: false, code: "failed", error: "x" } } : exchanged();
    };
    const host = await mountDialog();
    await runFlow(host, FINISHED);
    expect(navigated).toEqual([]);

    await act(async () => button(host, "Open Meta again").click());
    await settle();
    await act(async () => loginCallback?.({ authResponse: { code: "code-2" } }));
    await settle();
    expect(exchanges.map((e) => e.code)).toEqual(["code-1", "code-2"]);
    expect(navigated).toEqual(["/numbers"]);
  });

  test("a code arriving clears the behind-this-window note", async () => {
    let release: (value: unknown) => void = () => {};
    stubs.exchangeConnectCode = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);
    expect(text(host)).toContain(SLOW);

    await act(async () => loginCallback?.(FINISHED));
    expect(text(host)).not.toContain(SLOW);
    await act(async () => release(exchanged()));
    await settle();
  });

  test("once Meta answered, the exchange in flight cannot be cancelled", async () => {
    let release: (value: unknown) => void = () => {};
    stubs.exchangeConnectCode = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    await wait(60);
    await act(async () => loginCallback?.(FINISHED));
    expect(has(host, "Cancel")).toBe(false);
    expect(isLive(host)).toBe(true);
    await act(async () => release(exchanged()));
    await settle();
  });

  async function slowThenCancel(host: HTMLElement) {
    await launch(host);
    await settle();
    const staleCallback = loginCallback;
    await wait(60);
    await act(async () => button(host, "Cancel").click());
    return staleCallback;
  }

  test("an old window's cancel after Cancel and go back changes nothing on screen but is still recorded", async () => {
    const events: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input: unknown) => {
      events.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const host = await mountDialog(20);
    const stale = await slowThenCancel(host);
    await act(async () => stale?.({ authResponse: null }));
    await wait(40);
    expect(heading(host)).toBe(BRIEF);
    expect(events).toEqual([expect.objectContaining({ event: "POPUP_CLOSED" })]);
  });

  test("an old window's cancel does not stop the watchdog of the newer attempt", async () => {
    const host = await mountDialog(60);
    await launch(host);
    await settle();
    const stale = loginCallback;
    await wait(100);
    // Reset by hand, then open a second window and let the first one report a cancel.
    await act(async () => button(host, "Cancel").click());
    openMeta(host);
    await settle();
    await act(async () => stale?.({ authResponse: null }));
    await wait(100);
    expect(text(host)).toContain(SLOW);
  });

  test("an old window's cancel does not end a newer attempt", async () => {
    const host = await mountDialog(20);
    const stale = await slowThenCancel(host);
    openMeta(host);
    await settle();
    await act(async () => stale?.({ authResponse: null }));
    expect(isLive(host)).toBe(true);
    expect(text(host)).not.toContain(PICKER);
  });

  test("a visibilitychange while the page is still visible does not stop the watchdog", async () => {
    const host = await mountDialog(20);
    await launch(host);
    await settle();
    document.dispatchEvent(new Event("visibilitychange"));
    await wait(60);
    expect(text(host)).toContain(SLOW);
  });

  test("a remounted dialog cannot exchange a second code while the first is in flight", async () => {
    let release: (value: unknown) => void = () => {};
    stubs.exchangeConnectCode = (input: unknown) => {
      exchanges.push((input as { data: { code: string; state: string } }).data);
      return new Promise((resolve) => {
        release = resolve;
      });
    };
    const first = await mountDialog();
    await launch(first);
    await settle();
    const firstCallback = loginCallback;

    // The dialog is closed with X mid-flow and opened again.
    act(() => unmount?.());
    document.body.innerHTML = "";
    const second = await mountDialog();
    await launch(second);
    await settle();
    const secondCallback = loginCallback;

    await act(async () => {
      firstCallback?.(FINISHED);
      secondCallback?.({ authResponse: { code: "code-2" } });
    });
    expect(exchanges).toEqual([{ code: "code-1", state: "state-1" }]);
    await act(async () => release(exchanged()));
    await settle();
    await act(async () => secondCallback?.({ authResponse: { code: "code-3" } }));
    await settle();
    expect(exchanges.length).toBe(1);
  });
});
