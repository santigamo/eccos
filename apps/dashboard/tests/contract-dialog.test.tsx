import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { type ComponentType, createContext, type ReactNode, useContext, useEffect } from "react";
import type { ContractView } from "../src/server/contract";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The contract dialog in a real DOM: when it opens, when it can be closed, and the ways out it always leaves. */

GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fakeEnv = { BETTER_AUTH_URL: "http://localhost:3000" };
installServerFnMocks({ env: fakeEnv });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: ({ to, className, children }: { to: string; className?: string; children: ReactNode }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

// Base UI opens no portal when an earlier file loaded it without a DOM, so the dialog and the menu are plain
// here. The dialog keeps the part of Base UI's contract the component answers: why it asks to close, and `cancel`.
type Details = { reason: string; cancel: () => void };
type DialogProps = { onOpenChange?: (open: boolean, details: Details) => void; disablePointerDismissal?: boolean; children?: ReactNode };
const DialogParts = createContext<(reason: string) => void>(() => {});
function PlainDialog({ onOpenChange, disablePointerDismissal, children }: DialogProps) {
  const ask = (reason: string) => onOpenChange?.(false, { reason, cancel: () => {} });
  useEffect(() => {
    const key = (event: KeyboardEvent) => void (event.key === "Escape" && ask("escape-key"));
    const outside = (event: Event) => void (event.target === document.body && !disablePointerDismissal && ask("outside-press"));
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  });
  return <DialogParts.Provider value={ask}>{children}</DialogParts.Provider>;
}
function PlainContent({ showCloseButton = true, children }: { showCloseButton?: boolean; children?: ReactNode }) {
  const ask = useContext(DialogParts);
  return (
    <section data-dialog>
      {children}
      {showCloseButton ? (
        <button type="button" onClick={() => ask("close-press")}>
          Close
        </button>
      ) : null}
    </section>
  );
}

// Mocks are process-global: later files get the real parts back.
let plain = true;
function stand<P extends object>(Real: unknown, Plain: ComponentType<P>) {
  const Part = Real as ComponentType<P>;
  return (props: P) => (plain ? <Plain {...props} /> : <Part {...props} />);
}
type Box = { children?: ReactNode };
const ui = { ...(await import("../src/components/ui/dialog")) };
mock.module("../src/components/ui/dialog", () => ({
  ...ui,
  Dialog: stand(ui.Dialog, PlainDialog),
  DialogContent: stand(ui.DialogContent, PlainContent),
  DialogTitle: stand<Box>(ui.DialogTitle, ({ children }) => <h2>{children}</h2>),
  DialogDescription: stand<Box>(ui.DialogDescription, ({ children }) => <p>{children}</p>),
}));
const menu = { ...(await import("../src/components/ui/dropdown-menu")) };
mock.module("../src/components/ui/dropdown-menu", () => ({
  ...menu,
  DropdownMenu: stand<Box>(menu.DropdownMenu, ({ children }) => <div>{children}</div>),
  DropdownMenuTrigger: stand<Box>(menu.DropdownMenuTrigger, ({ children }) => <button type="button">{children}</button>),
  DropdownMenuContent: stand<Box>(menu.DropdownMenuContent, ({ children }) => <div role="menu" tabIndex={-1}>{children}</div>),
  DropdownMenuItem: stand<Box>(menu.DropdownMenuItem, ({ children }) => <div role="menuitem" tabIndex={-1}>{children}</div>),
}));

const organizations = { ...(await import("../src/organizations")) };
const created: unknown[] = [];
mock.module("../src/organizations", () => ({
  ...organizations,
  createOrganization: (input: Parameters<typeof organizations.createOrganization>[0]) => {
    if (!plain) return organizations.createOrganization(input);
    created.push(input);
    return Promise.resolve({ ok: false, code: "retry" });
  },
}));

const sent: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push(new Request(input, init).url);
  return Response.json({ success: true });
}) as typeof fetch;

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ContractDialog } = await import("../src/components/dashboard/contract-dialog");
const { LocaleProvider } = await import("../src/i18n/context");
const { Route } = await import("../src/routes/__root");
const { ContractContext } = await import("../src/components/dashboard/contract-notice");
const { OnboardingView } = await import("../src/components/blocks/auth-13/onboarding-view");
const { OAuthWorkspaceView } = await import("../src/components/blocks/auth-13/oauth-workspace-view");
// Its own copy of the route module: an earlier file may have stubbed `createFileRoute`, whose stub holds the options itself.
const { Route: NewWorkspace } = (await import("../src/routes/workspaces.new?contract" as string)) as {
  Route: { component?: ComponentType; options?: { component: ComponentType } };
};
const NewWorkspacePage = (NewWorkspace.options?.component ?? NewWorkspace.component) as ComponentType;

const SHOP = { id: "o1", name: "Shop" };
const view = (over: Partial<ContractView> = {}, inForce = false): ContractView => ({
  version: "2026-12",
  urls: { en: "https://example.com/contract", es: "https://example.com/es/contrato" },
  appliesFrom: Date.UTC(2027, 1, 1),
  pending: { workspace: SHOP, inForce },
  ...over,
});

type Props = Parameters<typeof ContractDialog>[0];
let render: (props?: Partial<Props>, locale?: "en" | "es" | "it" | "pt") => Promise<void>;
let unmount: (() => void) | null = null;
let assigned: string[] = [];

beforeEach(() => {
  assigned = [];
  sent.length = 0;
  window.sessionStorage.clear();
  window.requestIdleCallback = ((run: () => void) => {
    run();
    return 1;
  }) as typeof window.requestIdleCallback;
  window.location.assign = ((url: string) => void assigned.push(url)) as typeof window.location.assign;
  loadConsole();
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});

afterAll(async () => {
  plain = false;
  globalThis.fetch = realFetch;
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

/** A new load of the console: component state is gone, the tab's session storage stays. */
function loadConsole() {
  act(() => unmount?.());
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => root.unmount();
  render = (props = {}, locale = "en") =>
    act(async () =>
      root.render(
        <LocaleProvider key={locale} initial={locale}>
          <ContractDialog contract={view()} pathname="/" workspaces={[SHOP]} refresh={async () => {}} {...props}>
            <p>activation</p>
          </ContractDialog>
        </LocaleProvider>,
      ),
    );
}

const dialog = () => document.querySelector<HTMLElement>("[data-dialog]");
const waiting = () => !document.body.textContent?.includes("activation");
function button(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
  if (!found) throw new Error(`no button "${label}"`);
  return found;
}
const press = (label: string) => act(async () => button(label).click());
const pressEscape = () =>
  act(async () => {
    (dialog() ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
const pressOutside = () => act(async () => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));

describe("who is asked", () => {
  test("nobody while it is off, or with nothing pending: what waits behind it opens", async () => {
    for (const contract of [null, view({ pending: null })]) {
      await render({ contract });
      expect(dialog()).toBeNull();
      expect(waiting()).toBe(false);
    }
  });

  test("an owner, with the workspace, the date and the link; the other dialog waits", async () => {
    await render();
    expect(dialog()?.textContent).toContain("A new contract applies from 1 Feb 2027");
    expect(dialog()?.textContent).toContain("Shop");
    expect(dialog()?.querySelector("a[href='https://example.com/contract']")?.textContent).toBe("Read the contract");
    expect(waiting()).toBe(true);
  });

  test.each([
    ["es", "https://example.com/es/contrato", "Leer el contrato"],
    ["it", "https://example.com/contract", "Leggi il contratto (in inglese)"],
    ["pt", "https://example.com/contract", "Ler o contrato (em inglês)"],
  ] as const)("in %s, linking to %s", async (locale, href, label) => {
    await render({}, locale);
    expect(dialog()?.querySelector(`a[href='${href}']`)?.textContent).toBe(label);
  });

  test.each(["/api-keys", "/billing", "/agents/approve", "/invitations", "/reset-password"])("not on %s, even in force", async (pathname) => {
    await render({ contract: view({}, true), pathname });
    expect(dialog()).toBeNull();
    await render({ contract: view({}, true), pathname: "/numbers" });
    expect(dialog()).not.toBeNull();
  });
});

describe("before it applies", () => {
  test("closing it lasts for the visit, page after page; a later visit asks again", async () => {
    await render();
    await press("Close");
    expect(dialog()).toBeNull();
    expect(waiting()).toBe(false);
    await render({ pathname: "/billing" });
    await render({ pathname: "/numbers" });
    expect(dialog()).toBeNull();

    loadConsole();
    await render();
    expect(dialog()).toBeNull();

    window.sessionStorage.clear();
    loadConsole();
    await render();
    expect(dialog()).not.toBeNull();
  });

  test("closing one asks again for a new version, for another workspace and once it applies", async () => {
    for (const next of [
      view({ version: "2027-06" }),
      view({ pending: { workspace: { id: "o2", name: "Bar" }, inForce: false } }),
      view({}, true),
    ]) {
      window.sessionStorage.clear();
      loadConsole();
      await render();
      await pressEscape();
      expect(dialog()).toBeNull();
      await render({ contract: next });
      expect(dialog()).not.toBeNull();
    }
  });

  test("while accepting, only the close button closes it", async () => {
    await render({ accept: (() => new Promise(() => {})) as unknown as Props["accept"] });
    await press("Accept the contract");
    await pressEscape();
    await pressOutside();
    expect(dialog()).not.toBeNull();
    await press("Close");
    expect(dialog()).toBeNull();
  });

  test("blocked session storage does not ask on every page", async () => {
    const storage = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get: () => {
        throw new Error("blocked");
      },
    });
    try {
      await render();
      await press("Close");
      await render({ pathname: "/numbers" });
      expect(dialog()).toBeNull();
    } finally {
      if (storage) Object.defineProperty(window, "sessionStorage", storage);
      else delete (window as { sessionStorage?: Storage }).sessionStorage;
    }
  });
});

describe("from the day it applies", () => {
  test("it has no close button, and neither Escape nor a press outside closes it", async () => {
    await render({ contract: view({}, true) });
    expect(dialog()?.textContent).toContain("Accept the contract to continue");
    expect([...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Close")).toBe(false);
    await pressEscape();
    await pressOutside();
    expect(dialog()).not.toBeNull();
  });

  test("it leaves the way to the data, to billing and out", async () => {
    await render({ contract: view({}, true) });
    const hrefs = [...(dialog()?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/api-keys");
    expect(hrefs).toContain("/billing");
    expect(hrefs).toContain("https://docs.eccos.chat/data-endpoints#data-endpoints");
    await press("Sign out");
    expect(sent.some((url) => url.endsWith("/sign-out"))).toBe(true);
    expect(assigned).toEqual(["/signin"]);
  });

  test("someone with other workspaces can switch to them; with one there is nothing to switch to", async () => {
    await render({ contract: view({}, true) });
    expect(dialog()?.textContent).not.toContain("Switch workspace");
    await render({ contract: view({}, true), workspaces: [SHOP, { id: "o2", name: "Bar" }] });
    await press("Switch workspace");
    const items = [...document.querySelectorAll("[role='menuitem']")].map((item) => item.textContent);
    expect(items).toHaveLength(1);
    expect(items[0]).toContain("Bar");
  });
});

describe("accepting", () => {
  const accepting = (result: unknown) => mock(async () => result) as unknown as Props["accept"] & ReturnType<typeof mock>;

  test("sends the workspace and the version it showed, then closes and reloads the root", async () => {
    const accept = accepting({ ok: true, data: { recorded: true } });
    const refresh = mock(async () => {});
    await render({ contract: view({}, true), accept, refresh });
    await press("Accept the contract");
    expect(accept.mock.calls).toEqual([[{ data: { organizationId: "o1", version: "2026-12" } }]]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });

  test("a version that changed meanwhile stays open, says so and reloads the root", async () => {
    const refresh = mock(async () => {});
    await render({ accept: accepting({ ok: true, data: { recorded: false } }), refresh });
    await press("Accept the contract");
    expect(dialog()?.textContent).toContain("The contract changed while this page was open");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("after a workspace switch in another tab it asks for a reload and leaves the root alone", async () => {
    const refresh = mock(async () => {});
    const accept = accepting({ ok: false, kind: "forbidden", reason: "workspace-changed", error: "moved" });
    await render({ contract: view({}, true), accept, refresh });
    await press("Accept the contract");
    expect(dialog()?.textContent).toContain("Reload this page");
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a failure stays open with a retry, without the server's own words", async () => {
    await render({ accept: accepting({ ok: false, kind: "unreachable", error: "D1_ERROR: no such table" }) });
    await press("Accept the contract");
    expect(dialog()?.textContent).toContain("Could not record the acceptance right now");
    expect(dialog()?.textContent).not.toContain("D1_ERROR");
    expect(button("Accept the contract").disabled).toBe(false);
  });
});

describe("creating a workspace sends back the version its form showed", () => {
  const screens: [string, () => ReactNode][] = [
    ["/onboarding", () => <OnboardingView />],
    ["/oauth/workspace", () => <OAuthWorkspaceView workspaces={[]} />],
    ["/workspaces/new", () => <NewWorkspacePage />],
  ];
  test.each(screens)("%s", async (_, screen) => {
    created.length = 0;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<ContractContext.Provider value={view()}>{screen()}</ContractContext.Provider>));
    try {
      expect(host.textContent).toContain("By creating the workspace you accept the Eccos contract");
      const input = host.querySelector("input") as HTMLInputElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Shop");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => void host.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
      expect(created).toEqual([{ data: { name: "Shop", contractVersion: "2026-12" } }]);
    } finally {
      act(() => root.unmount());
    }
  });
});

test("the root loads without a contract when its read throws", async () => {
  Object.defineProperty(fakeEnv, "CONTRACT_VERSION", {
    configurable: true,
    get: () => {
      throw new Error("no bindings");
    },
  });
  try {
    const loader = Route.options.loader as unknown as (ctx: unknown) => Promise<Record<string, unknown>>;
    const loaded = await loader({
      deps: {},
      context: { bootstrap: { take: async () => ({ ok: false, kind: "unreachable", error: "down" }) } },
      location: { pathname: "/" },
    });
    expect(loaded).toMatchObject({ ok: false, contract: null });
  } finally {
    delete (fakeEnv as { CONTRACT_VERSION?: string }).CONTRACT_VERSION;
  }
});
