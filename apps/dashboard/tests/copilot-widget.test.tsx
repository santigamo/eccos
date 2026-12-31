import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The Avisso widget in the console: off unless COPILOT_ENABLED and Avisso's settings say so,
 * identified by the user id and a server-side HMAC, handed host tokens, reset with the principal,
 * and opened from where a Meta blocker stops the user. The server function with a real session
 * is in copilot.test.ts.
 */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ON = {
  BETTER_AUTH_URL: "http://localhost:3000",
  COPILOT_ENABLED: "true",
  COPILOT_TOKEN_SECRET: "copilot-test-secret-0123456789abcdef",
  AVISSO_ORIGIN: "https://widget.avisso.test/",
  AVISSO_WEBSITE_TOKEN: "wt_test",
  AVISSO_HMAC_SECRET: "avisso-test-hmac-secret",
};
installServerFnMocks({ env: { ...ON, COPILOT_ENABLED: "false" } });

const organizations = await import("../src/organizations");
let selectOrganization = organizations.selectOrganization as (input: unknown) => Promise<unknown>;
const realSelect = selectOrganization;
mock.module("../src/organizations", () => ({
  ...organizations,
  selectOrganization: (input: unknown) => selectOrganization(input),
}));

const { avissoConfig, avissoOrigin, copilotWidgetFor, getCopilotWidget, identifyHash } = await import("../src/server/copilot-widget");
const { CopilotTokenError, copilotReady, getHostToken, resetCopilotModule, startCopilot } = await import("../src/lib/copilot");
const { leaveScope, resetClientState } = await import("../src/hooks/client-state");
const { copilot } = await import("../src/messages/copilot");
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { StuckStep } = await import("../src/components/connect-wizard/stuck-step");
const { TroubleStep } = await import("../src/components/connect-wizard/trouble-step");
const { BlockedResult } = await import("../src/components/numbers/check-result");
const { OpenWorkspace } = await import("../src/components/dashboard/open-workspace");
const { WORKSPACE_KEY, showRoot } = await import("../src/lib/shown-workspace");
const { resetOnSignedOutReload } = await import("../src/lib/signed-out-reload");
const { createMemoryHistory, createRootRoute, createRoute, createRouter, redirect } = await import("@tanstack/react-router");

const env = (over: Record<string, string | undefined> = {}) => ({ ...ON, ...over }) as unknown as Cloudflare.Env;
const ORIGIN = "https://widget.avisso.test";
const HASH = "927afd021de3f412131f7bdaa2d77fdda296a50986dd2eef9567c5517f76a017";

type FakeAvisso = Record<keyof NonNullable<Window["Avisso"]>, ReturnType<typeof mock>>;
let avisso: FakeAvisso;
let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement;

beforeEach(() => {
  resetCopilotModule();
  avisso = { identify: mock(), copilot: mock(), open: mock(), reset: mock() };
  delete window.Avisso;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});

afterAll(() => {
  selectOrganization = realSelect;
  resetCopilotModule();
  // The loader API planted here must not outlive the file: a later DOM test would offer the copilot.
  delete window.Avisso;
  return GlobalRegistrator.unregister();
});

/** Runs `fn` with `document.head.appendChild` recording instead of attaching, and returns what it got. */
function appendedBy(fn: () => void): HTMLScriptElement[] {
  const appended: HTMLScriptElement[] = [];
  const append = document.head.appendChild;
  document.head.appendChild = ((node: HTMLScriptElement) => {
    appended.push(node);
    return node;
  }) as unknown as typeof document.head.appendChild;
  try {
    fn();
  } finally {
    document.head.appendChild = append;
  }
  return appended;
}

const WIDGET = { scriptUrl: `${ORIGIN}/widget.js`, websiteToken: "wt_test", identify: { id: "user_3f9a2c", hash: HASH } };

/** Loads the widget as a browser would: the loader script arrives and fires `load`; `copilot` is what `onReady` reports, if anything. */
function loadWidget(locale: "en" | "es" | "pt" = "en", copilot: boolean | null = true) {
  const appended = appendedBy(() => startCopilot(WIDGET, locale, "org-shown"));
  window.Avisso = avisso;
  act(() => void appended[0]?.dispatchEvent(new Event("load")));
  if (copilot !== null) reportReady(copilot);
  return appended;
}

/** The loader's `onReady`, as the last `Avisso.copilot` call registered it. */
function reportReady(copilot: boolean) {
  const options = avisso.copilot.mock.calls.at(-1)?.[0] as { onReady: (state: { copilot: boolean }) => void };
  act(() => options.onReady({ copilot }));
}

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(node));
}
const askButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent === copilot.en.ask);

describe("flag off: nothing from Avisso", () => {
  test("no config, and so no widget, unless the copilot is on and Avisso is fully set", () => {
    expect(avissoConfig(env({ COPILOT_ENABLED: "false" }))).toBeNull();
    expect(avissoConfig(env({ COPILOT_ENABLED: "1" }))).toBeNull();
    expect(avissoConfig(env({ COPILOT_TOKEN_SECRET: undefined }))).toBeNull();
    expect(avissoConfig(env({ AVISSO_ORIGIN: undefined }))).toBeNull();
    expect(avissoConfig(env({ AVISSO_WEBSITE_TOKEN: " " }))).toBeNull();
    expect(avissoConfig(env({ AVISSO_HMAC_SECRET: undefined }))).toBeNull();
  });

  test("the server function answers null without reading a session", async () => {
    expect(await getCopilotWidget()).toBeNull();
  });
});

describe("flag on: config and identify", () => {
  test("the origin is https, or http on localhost, without a path", () => {
    expect(avissoConfig(env())).toEqual({ origin: ORIGIN, websiteToken: "wt_test", hmacSecret: "avisso-test-hmac-secret" });
    expect(avissoOrigin("http://localhost:8787")).toBe("http://localhost:8787");
    expect(avissoOrigin("http://widget.avisso.test")).toBeNull();
    expect(avissoOrigin("javascript:alert(1)")).toBeNull();
    expect(avissoOrigin("not a url")).toBeNull();
  });

  test("the HMAC is Avisso's: SHA-256 of the user id, hex (vector from openssl)", async () => {
    // printf '%s' user_3f9a2c | openssl dgst -sha256 -hmac avisso-test-hmac-secret
    expect(await identifyHash("avisso-test-hmac-secret", "user_3f9a2c")).toBe(HASH);
  });

  test("the widget carries the user id and its hash only: no email, no name, no secret", async () => {
    const config = avissoConfig(env());
    if (!config) throw new Error("config expected");
    const widget = await copilotWidgetFor(config, "user_3f9a2c");
    expect(widget).toEqual({ scriptUrl: `${ORIGIN}/widget.js`, websiteToken: "wt_test", identify: { id: "user_3f9a2c", hash: HASH } });
    expect(JSON.stringify(widget)).not.toContain("avisso-test-hmac-secret");
  });
});

describe("getHostToken", () => {
  const answering = (status: number, body: unknown) => {
    const calls: [string, RequestInit | undefined][] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status });
    }) as unknown as typeof fetch;
    return { calls, fetcher };
  };
  const code = (fetcher: typeof fetch) =>
    getHostToken("org-shown", fetcher).then(
      () => "resolved",
      (error: unknown) => (error instanceof CopilotTokenError ? error.code : "other"),
    );

  test("POSTs to the console's mint for this session and returns the token, without logging it", async () => {
    const logged: unknown[] = [];
    const restores = (["log", "info", "warn", "error"] as const).map((level) => {
      const original = console[level];
      console[level] = (...args: unknown[]) => logged.push(args);
      return () => {
        console[level] = original;
      };
    });
    const { calls, fetcher } = answering(200, { token: "eyJ.host.token", expiresAt: 1 });
    try {
      expect(await getHostToken("org-shown", fetcher)).toBe("eyJ.host.token");
    } finally {
      for (const restore of restores) restore();
    }
    expect(calls).toEqual([["/api/copilot/token", { method: "POST", credentials: "same-origin", headers: { accept: "application/json", "x-eccos-workspace": "org-shown" } }]]);
    expect(logged).toEqual([]);
  });

  test("a refusal rejects with the loader's code; a network failure or anything unreadable is failed", async () => {
    expect(await code(answering(429, { error: "quota_exceeded" }).fetcher)).toBe("quota_exceeded");
    expect(await code(answering(403, { error: "no_account" }).fetcher)).toBe("no_account");
    expect(await code(answering(403, { error: "forbidden" }).fetcher)).toBe("forbidden");
    expect(await code(answering(403, { error: "not_a_member" }).fetcher)).toBe("forbidden");
    expect(await code(answering(429, { error: "too_many" }).fetcher)).toBe("failed");
    expect(await code(answering(401, { error: "unauthorized" }).fetcher)).toBe("failed");
    expect(await code(answering(406, "Not Acceptable").fetcher)).toBe("failed");
    expect(await code(answering(200, { expiresAt: 1 }).fetcher)).toBe("failed");
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await code(offline)).toBe("failed");
  });
});

const entryPoints: [string, () => ReactNode][] = [
  ["the connect wizard's stuck step", () => <StuckStep onPick={() => {}} onReopen={() => {}} onOtherNumber={() => {}} />],
  [
    "a connect fix card",
    () => <TroubleStep trouble="page" feedback={null} onRetry={() => {}} onOtherNumber={() => {}} onPick={() => {}} onShow={() => {}} />,
  ],
  [
    "Meta's report of a code with no card",
    () => <TroubleStep trouble="meta" feedback={null} onRetry={() => {}} onOtherNumber={() => {}} onPick={() => {}} onShow={() => {}} />,
  ],
  ["the blocked number notice", () => <BlockedResult code="131042" onRetest={() => {}} />],
];

describe("the widget in the page", () => {
  test("loads the loader once, sets the copilot's options, then identifies with the server's hash", async () => {
    const appended = loadWidget("es", null);
    expect(appended.length).toBe(1);
    const script = appended[0] as HTMLScriptElement;
    expect([script.src, script.async, script.dataset.websiteToken]).toEqual([`${ORIGIN}/widget.js`, true, "wt_test"]);
    expect(avisso.identify.mock.calls).toEqual([[{ id: "user_3f9a2c", hash: HASH }]]);
    expect(avisso.copilot.mock.calls[0]?.[0]).toMatchObject({ locale: "es-ES" });
    expect(avisso.copilot.mock.invocationCallOrder[0]).toBeLessThan(avisso.identify.mock.invocationCallOrder[0] ?? 0);
    expect(copilotReady()).toBe(false);

    expect(appendedBy(() => startCopilot(WIDGET, "pt", "org-shown"))).toEqual([]);
    expect(avisso.copilot.mock.calls[1]?.[0]).toMatchObject({ locale: "pt-BR" });

    const options = avisso.copilot.mock.calls[0]?.[0] as { getHostToken: () => Promise<string> };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => Response.json({ error: "quota_exceeded" }, { status: 429 })) as unknown as typeof fetch;
    try {
      await expect(options.getHostToken()).rejects.toBeInstanceOf(CopilotTokenError);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("a reset while the loader downloads leaves it unidentified", () => {
    const [script] = appendedBy(() => startCopilot(WIDGET, "en", "org-shown"));
    window.Avisso = avisso;
    resetClientState();
    act(() => void script?.dispatchEvent(new Event("load")));
    expect([avisso.identify.mock.calls.length, avisso.copilot.mock.calls.length]).toEqual([0, 0]);
  });

  test.each(entryPoints)("%s offers no copilot before the widget is ready", (_name, node) => {
    render(node());
    expect(askButton()).toBeUndefined();
  });

  test.each(entryPoints)("%s opens straight into the copilot once onReady says it can", (_name, node) => {
    loadWidget();
    render(node());
    const button = askButton();
    expect(button?.className).toContain("cursor-pointer");
    act(() => button?.click());
    expect(avisso.open.mock.calls).toEqual([[{ copilot: true }]]);
  });

  test("entries follow onReady's last word; a loader that never calls it (before Avisso #11) shows none", () => {
    loadWidget("en", null);
    render(<StuckStep onPick={() => {}} onReopen={() => {}} onOtherNumber={() => {}} />);
    expect(askButton()).toBeUndefined();
    reportReady(true);
    expect(askButton()).toBeDefined();
    reportReady(false);
    expect(askButton()).toBeUndefined();
  });

  test("the stuck step's separator before the entry is hidden from screen readers", () => {
    loadWidget();
    render(<StuckStep onPick={() => {}} onReopen={() => {}} onOtherNumber={() => {}} />);
    expect(askButton()?.previousElementSibling?.getAttribute("aria-hidden")).toBe("true");
  });

  test("a reset forgets the contact and hides every entry point until a new document loads it", () => {
    loadWidget();
    render(<StuckStep onPick={() => {}} onReopen={() => {}} onOtherNumber={() => {}} />);
    expect(askButton()).toBeDefined();
    act(() => resetClientState());
    expect(avisso.reset).toHaveBeenCalledTimes(1);
    expect(copilotReady()).toBe(false);
    expect(askButton()).toBeUndefined();
  });

  test("leaving the scope (sign-out, an accepted invitation, a new workspace) resets Avisso before the load", () => {
    loadWidget();
    const order: string[] = [];
    avisso.reset.mockImplementation(() => order.push("reset"));
    const assign = window.location.assign;
    Object.defineProperty(window.location, "assign", { configurable: true, value: (href: string) => order.push(`assign ${href}`) });
    try {
      act(() => leaveScope("/signin"));
    } finally {
      Object.defineProperty(window.location, "assign", { configurable: true, value: assign });
    }
    expect(order).toEqual(["reset", "assign /signin"]);
  });

  test("a loader's sign-in redirect on an expired session resets Avisso before the router's full load", async () => {
    loadWidget();
    const order: string[] = [];
    avisso.reset.mockImplementation(() => order.push("reset"));
    const rootRoute = createRootRoute();
    const expired = createRoute({
      getParentRoute: () => rootRoute,
      path: "/invitations",
      loader: () => {
        throw redirect({ href: "/signin?redirect=%2Finvitations", reloadDocument: true });
      },
    });
    const moved = createRoute({
      getParentRoute: () => rootRoute,
      path: "/old",
      loader: () => {
        throw redirect({ href: "/numbers", reloadDocument: true });
      },
    });
    const away = createRoute({
      getParentRoute: () => rootRoute,
      path: "/away",
      loader: () => {
        throw redirect({ href: "https://other.example/signin", reloadDocument: true });
      },
    });
    const router = createRouter({ routeTree: rootRoute.addChildren([expired, moved, away]), history: createMemoryHistory({ initialEntries: ["/"] }) });
    resetOnSignedOutReload(router);
    const replace = window.location.replace;
    let loaded = () => {};
    Object.defineProperty(window.location, "replace", {
      configurable: true,
      value: (href: string) => {
        order.push(`load ${href}`);
        loaded();
      },
    });
    // The router never settles a navigation that ends in a full load, since the page is going away.
    const loadFrom = (to: string) =>
      new Promise<void>((resolve) => {
        loaded = resolve;
        void router.navigate({ to });
      });
    try {
      await loadFrom("/old");
      await loadFrom("/away");
      await loadFrom("/invitations");
      // Another tab switched: the same load is now into another workspace.
      showRoot({ user: { activeWorkspaceId: "org-a" } });
      localStorage.setItem(WORKSPACE_KEY, "org-b");
      await loadFrom("/old");
    } finally {
      showRoot({ user: { activeWorkspaceId: null } });
      localStorage.removeItem(WORKSPACE_KEY);
      Object.defineProperty(window.location, "replace", { configurable: true, value: replace });
    }
    // Another site's /signin is not this console's: no reset.
    expect(order).toEqual(["load /numbers", "load https://other.example/signin", "reset", "load /signin?redirect=%2Finvitations", "reset", "load /numbers"]);
  });

  test("a workspace switch resets Avisso before the reload", async () => {
    loadWidget();
    const order: string[] = [];
    avisso.reset.mockImplementation(() => order.push("reset"));
    selectOrganization = async () => ({ ok: true });
    const reload = window.location.reload;
    Object.defineProperty(window.location, "reload", { configurable: true, value: () => order.push("reload") });
    try {
      render(<OpenWorkspace workspace={{ id: "org_2", name: "Other" }} />);
      await act(async () => container.querySelector("button")?.click());
      expect(order).toEqual(["reset", "reload"]);
    } finally {
      Object.defineProperty(window.location, "reload", { configurable: true, value: reload });
      selectOrganization = realSelect;
    }
  });
});

test("the entry's label is a button: four words at most, in every locale", () => {
  for (const [locale, copy] of Object.entries(copilot)) {
    expect([locale, copy.ask.split(/\s+/).filter(Boolean).length <= 4]).toEqual([locale, true]);
  }
});
