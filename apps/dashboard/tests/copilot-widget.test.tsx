import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The Avisso widget in the console: off unless COPILOT_ENABLED and Avisso's settings say so,
 * identified by the user id and a server-side HMAC, handed host tokens, reset with the principal,
 * and opened from where a Meta blocker stops the user.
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
const fakeEnv: Record<string, string | undefined> = { ...ON, COPILOT_ENABLED: "false" };
installServerFnMocks({ env: fakeEnv });

const organizations = await import("../src/organizations");
let selectOrganization = organizations.selectOrganization as (input: unknown) => Promise<unknown>;
const realSelect = selectOrganization;
mock.module("../src/organizations", () => ({
  ...organizations,
  selectOrganization: (input: unknown) => selectOrganization(input),
}));

const { avissoConfig, avissoOrigin, copilotWidgetFor, getCopilotWidget, identifyHash } = await import("../src/server/copilot-widget");
const { withCopilotHeaders } = await import("../src/server/copilot-headers");
const { CopilotTokenError, copilotReady, getHostToken, startCopilot } = await import("../src/lib/copilot");
const { resetClientState } = await import("../src/hooks/client-state");
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { StuckStep } = await import("../src/components/connect-wizard/stuck-step");
const { TroubleStep } = await import("../src/components/connect-wizard/trouble-step");
const { BlockedResult } = await import("../src/components/numbers/check-result");
const { OpenWorkspace } = await import("../src/components/dashboard/open-workspace");

const env = (over: Record<string, string | undefined> = {}) => ({ ...ON, ...over }) as unknown as Cloudflare.Env;
const ORIGIN = "https://widget.avisso.test";

afterAll(() => {
  selectOrganization = realSelect;
  // The loader API planted here must not outlive the file: a later DOM test would offer the copilot.
  delete window.Avisso;
  return GlobalRegistrator.unregister();
});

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

  test("page headers pass untouched", () => {
    const headers = new Headers({
      "content-security-policy": "default-src 'self'",
      "permissions-policy": "display-capture=()",
    });
    withCopilotHeaders(headers, avissoConfig(env({ COPILOT_ENABLED: "false" }))?.origin ?? null);
    expect([...headers]).toEqual([
      ["content-security-policy", "default-src 'self'"],
      ["permissions-policy", "display-capture=()"],
    ]);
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
    expect(await identifyHash("avisso-test-hmac-secret", "user_3f9a2c")).toBe(
      "927afd021de3f412131f7bdaa2d77fdda296a50986dd2eef9567c5517f76a017",
    );
  });

  test("the widget carries the user id and its hash only: no email, no name, no secret", async () => {
    const config = avissoConfig(env());
    if (!config) throw new Error("config expected");
    const widget = await copilotWidgetFor(config, "user_3f9a2c");
    expect(widget).toEqual({
      scriptUrl: `${ORIGIN}/widget.js`,
      websiteToken: "wt_test",
      identify: { id: "user_3f9a2c", hash: "927afd021de3f412131f7bdaa2d77fdda296a50986dd2eef9567c5517f76a017" },
    });
    expect(JSON.stringify(widget)).not.toContain("avisso-test-hmac-secret");
  });
});

describe("flag on: security headers", () => {
  const apply = (init: Record<string, string>) => {
    const headers = new Headers(init);
    withCopilotHeaders(headers, ORIGIN);
    return Object.fromEntries(headers);
  };

  test("the console sends neither header today, and the copilot adds none", () => {
    expect(apply({ "cache-control": "private, no-store" })).toEqual({ "cache-control": "private, no-store" });
  });

  test("an existing CSP lets the loader, its config fetch and its iframe through", () => {
    const csp = apply({
      "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'none'",
    })["content-security-policy"];
    expect(csp).toBe(
      `default-src 'self'; script-src 'self' 'unsafe-inline' ${ORIGIN}; img-src 'self' data:; frame-src ${ORIGIN}; connect-src 'self' ${ORIGIN}`,
    );
  });

  test("frame-src falls back to child-src, a wildcard is left alone, and no directive means no restriction", () => {
    expect(apply({ "content-security-policy": "child-src 'self'; connect-src *" })["content-security-policy"]).toBe(
      `child-src 'self'; connect-src *; frame-src 'self' ${ORIGIN}`,
    );
    expect(apply({ "content-security-policy": "upgrade-insecure-requests" })["content-security-policy"]).toBe("upgrade-insecure-requests");
  });

  test("a Permissions-Policy never drops display-capture or the microphone for the widget's iframe", () => {
    expect(
      apply({ "permissions-policy": "camera=(), display-capture=(), microphone=(self), geolocation=()" })["permissions-policy"],
    ).toBe(`camera=(), display-capture=("${ORIGIN}"), microphone=(self "${ORIGIN}"), geolocation=()`);
    expect(apply({ "permissions-policy": "display-capture=*, camera=()" })["permissions-policy"]).toBe("display-capture=*, camera=()");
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

  test("POSTs to the console's mint for this session and returns the token, without logging it", async () => {
    const logged: unknown[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map((level) => {
      const original = console[level];
      console[level] = (...args: unknown[]) => logged.push(args);
      return () => {
        console[level] = original;
      };
    });
    const { calls, fetcher } = answering(200, { token: "eyJ.host.token", expiresAt: 1 });
    try {
      expect(await getHostToken(fetcher)).toBe("eyJ.host.token");
    } finally {
      for (const restore of spies) restore();
    }
    expect(calls).toEqual([["/api/copilot/token", { method: "POST", credentials: "same-origin", headers: { accept: "application/json" } }]]);
    expect(logged).toEqual([]);
  });

  test("a refusal rejects with the console's code; anything unreadable is failed", async () => {
    const code = (status: number, body: unknown) =>
      getHostToken(answering(status, body).fetcher).then(
        () => "resolved",
        (error: unknown) => (error instanceof CopilotTokenError ? error.code : "other"),
      );
    expect(await code(429, { error: "quota_exceeded" })).toBe("quota_exceeded");
    expect(await code(403, { error: "no_account" })).toBe("no_account");
    expect(await code(406, "Not Acceptable")).toBe("failed");
    expect(await code(200, { expiresAt: 1 })).toBe("failed");
  });
});

interface FakeAvisso {
  identify: ReturnType<typeof mock>;
  copilot: ReturnType<typeof mock>;
  open: ReturnType<typeof mock>;
  reset: ReturnType<typeof mock>;
}
const fakeAvisso = (): FakeAvisso => ({ identify: mock(), copilot: mock(), open: mock(), reset: mock() });

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement;
function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(node));
}
const askButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Ask the copilot");
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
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
  let avisso: FakeAvisso;
  beforeEach(() => {
    avisso = fakeAvisso();
  });

  test.each(entryPoints)("%s offers no copilot before the widget is ready", (_name, node) => {
    render(node());
    expect(askButton()).toBeUndefined();
  });

  test("loads the loader once, then identifies with the server's hash and hands over host tokens", async () => {
    const widget = { scriptUrl: `${ORIGIN}/widget.js`, websiteToken: "wt_test", identify: { id: "user_3f9a2c", hash: "abc" } };
    const appended: HTMLScriptElement[] = [];
    const append = document.head.appendChild;
    document.head.appendChild = ((node: HTMLScriptElement) => {
      appended.push(node);
      return node;
    }) as unknown as typeof document.head.appendChild;
    try {
      startCopilot(widget, "es");
      startCopilot(widget, "es");
    } finally {
      document.head.appendChild = append;
    }
    expect(appended.length).toBe(1);
    const script = appended[0] as HTMLScriptElement;
    expect([script.src, script.async, script.dataset.websiteToken]).toEqual([`${ORIGIN}/widget.js`, true, "wt_test"]);
    expect(copilotReady()).toBe(false);

    window.Avisso = avisso;
    script.dispatchEvent(new Event("load"));
    expect(avisso.identify.mock.calls).toEqual([[{ id: "user_3f9a2c", hash: "abc" }]]);
    expect(avisso.copilot.mock.calls[0]?.[0]).toMatchObject({ locale: "es-ES" });
    expect(copilotReady()).toBe(true);

    startCopilot(widget, "pt");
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

  test.each(entryPoints)("%s opens the copilot once it is ready", (_name, node) => {
    window.Avisso = avisso;
    render(node());
    const button = askButton();
    expect(button).toBeDefined();
    act(() => button?.click());
    expect(avisso.open).toHaveBeenCalledTimes(1);
  });

  test("sign-out and any other principal change reset Avisso", () => {
    window.Avisso = avisso;
    resetClientState();
    expect(avisso.reset).toHaveBeenCalledTimes(1);
  });

  test("a workspace switch resets Avisso before the reload", async () => {
    window.Avisso = avisso;
    const order: string[] = [];
    avisso.reset.mockImplementation(() => order.push("reset"));
    selectOrganization = async () => ({ ok: true });
    const reload = window.location.reload;
    Object.defineProperty(window.location, "reload", { configurable: true, value: () => order.push("reload") });
    try {
      render(<OpenWorkspace workspace={{ id: "org_2", name: "Other" }} />);
      const button = container.querySelector("button");
      await act(async () => button?.click());
      expect(order).toEqual(["reset", "reload"]);
    } finally {
      Object.defineProperty(window.location, "reload", { configurable: true, value: reload });
      selectOrganization = realSelect;
    }
  });
});
