import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ComponentType, ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The notices switch on /webhooks, on the page itself: what it shows to whom, and what moving it sends. */

GlobalRegistrator.register({ url: "http://localhost:3000/webhooks" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

let loaderData: unknown;
let rootData: unknown;
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  createFileRoute: () => (opts: unknown) => ({ ...(opts as object), useLoaderData: () => loaderData, useSearch: () => ({}) }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useLoaderData: () => rootData,
  useRouter: () => ({ invalidate: async () => {}, state: { matches: [] } }),
}));

type Fn = (input?: unknown) => Promise<unknown>;
const gateway = await import("../src/server/gateway");
// Mocks are process-global: later files get the real function back.
const real = gateway.setAccountNotices as unknown as Fn;
let write: Fn = real;
mock.module("../src/server/gateway", () => ({ ...gateway, setAccountNotices: (input?: unknown) => write(input) }));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { Route } = await import("../src/routes/webhooks?notices" as "../src/routes/webhooks");
const Page = (Route as unknown as { component: ComponentType }).component;

let sent: unknown[] = [];
let unmount: (() => void) | null = null;

beforeEach(() => {
  sent = [];
  write = async (input) => {
    sent.push(input);
    return { ok: true, data: true };
  };
});
afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});
afterAll(async () => {
  write = real;
  mock.module("@tanstack/react-router", () => routerModule);
  await GlobalRegistrator.unregister();
});

type Setup = { notices?: boolean; platform?: unknown; canAdminister?: boolean };

async function page({ notices, platform = { ok: true, data: null }, canAdminister = true }: Setup): Promise<HTMLElement> {
  loaderData = {
    account: { ok: true, data: { url: "https://hooks.example.com/eccos", hasSecret: true, ...(notices === undefined ? {} : { notices }) } },
    waba: { ok: true, data: null },
    platform,
    readAt: 1,
  };
  rootData = {
    ok: true,
    deployment: { supportEmail: null, contentRetentionDays: 30 },
    data: { stage: "account-ready", resources: { account: null, wabas: [], phones: [] }, canAdminister, canOperate: true, role: "x" },
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Page />));
  unmount = () => root.unmount();
  return host;
}

const control = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="switch"]');
const state = (host: HTMLElement) => control(host)?.getAttribute("aria-checked");
const readOnly = (host: HTMLElement) => control(host)?.getAttribute("aria-readonly") === "true";
const press = (host: HTMLElement) => act(async () => control(host)?.click());

describe("the notices switch", () => {
  test.each([true, false])("shows the stored preference (%p), named and described, and sends only the other one", async (notices) => {
    const host = await page({ notices });
    expect(state(host)).toBe(String(notices));
    expect(readOnly(host)).toBe(false);
    expect(document.getElementById(control(host)?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Template and number notices");
    expect(document.getElementById(control(host)?.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "A rejected template, a disconnected number…",
    );
    expect(control(host)?.closest("form")).toBeNull();
    expect(host.textContent).toContain("Besides messages, send");
    expect([...host.querySelectorAll("a")].find((a) => a.textContent === "See what arrives")?.getAttribute("href")).toBe(
      "https://docs.eccos.chat/webhooks#notices",
    );

    await press(host);
    expect(sent).toEqual([{ data: { enabled: !notices } }]);
    expect(state(host)).toBe(String(!notices));
  });

  test("is on for a platform whatever is stored, says why, and cannot be moved", async () => {
    const host = await page({ notices: false, platform: { ok: true, data: { returnOrigin: null } } });
    expect([state(host), readOnly(host)]).toEqual(["true", true]);
    expect(host.textContent).toContain("Always on for a platform.");
    await press(host);
    expect(sent).toEqual([]);
    expect(state(host)).toBe("true");
  });

  test("is read-only for a role that cannot change the webhook", async () => {
    const host = await page({ notices: true, canAdminister: false });
    expect([state(host), readOnly(host)]).toEqual(["true", true]);
    expect(host.textContent).toContain("Only owners and admins can change it.");
    await press(host);
    expect(sent).toEqual([]);
  });

  test.each([
    ["refused", async () => ({ ok: false, kind: "forbidden", reason: "missing-permission", error: "raw" })],
    [
      "lost",
      async () => {
        throw new Error("network down");
      },
    ],
  ] as [string, Fn][])("goes back to what is stored when the write is %s, and says so", async (_name, answer) => {
    write = answer;
    const host = await page({ notices: true });
    await press(host);
    expect(state(host)).toBe("true");
    expect([...host.querySelectorAll("output")].some((box) => box.className.includes("destructive") && box.textContent)).toBe(true);
  });

  test.each([
    ["on a gateway without the setting", {}],
    ["when whether it is a platform was not read", { notices: false, platform: { ok: false, kind: "unreachable", error: "down" } }],
  ])("is not shown %s", async (_name, setup) => {
    const host = await page(setup);
    expect(host.textContent).toContain("Forwarding URL");
    expect(control(host)).toBeNull();
    expect(host.textContent).not.toContain("Besides messages, send");
  });
});
