import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";

/**
 * Refresh and live mode on /events and /messages (eccos-8dsv).
 *
 * No DOM here (see `tests/masthead-breadcrumb.test.tsx`), so the hook's effects
 * never run. What is pinned instead: the pieces the hook is built from (the
 * poller, the single-flight reload, the stored choice), that a reload does not
 * light the route rail, the controls' two states and their toggle, and that
 * both pages carry them. Their status rows are rendered here too: the router
 * mock is process-global, so another file could not mock it differently.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

// The DOM is registered for the `useAlwaysLive` case only, and removed after this file.
GlobalRegistrator.register({ url: "http://localhost:3000/events" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let loaderData: unknown;
let rootData: unknown;
let searchData: Record<string, unknown> = {};
let invalidations = 0;

// SPREAD, not replaced — see tests/templates-screen.test.tsx.
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  // A log page asks the router whether it is turning a page (`usePageTurning`); here it never is.
  useRouterState: () => false,
  createFileRoute: () => (opts: unknown) => ({
    ...(opts as object),
    useLoaderData: () => loaderData,
    useSearch: () => searchData,
    useNavigate: () => () => {},
  }),
  Link: (props: { to: string; children: ReactNode; className?: string }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
  useLoaderData: () => rootData,
  useRouter: () => ({
    invalidate: () => {
      invalidations++;
      return Promise.resolve();
    },
  }),
}));

const {
  pollWhileVisible,
  singleFlight,
  readLiveChoice,
  writeLive,
  useAlwaysLive,
  useLiveRefresh,
  LIVE_INTERVAL_MS,
} = await import("../src/hooks/use-live-refresh");
const { createRoot } = await import("react-dom/client");
const { act } = await import("react");
const { isNavigating } = await import("../src/components/dashboard/route-progress");
const { loaderFailure } = await import("../src/lib/failure");
const { RefreshControls, refreshControlsView } = await import("../src/components/logs/refresh-controls");
const { en: logsEn } = await import("../src/messages/logs/en");
const { Route: EventsRoute } = await import("../src/routes/events");
const { Route: MessagesRoute } = await import("../src/routes/messages");
const { NumberSearch, numberNoMatches } = await import("../src/components/logs/number-search");
const { logs } = await import("../src/messages/logs");
const { StorageModeContext } = await import("../src/lib/storage-mode");

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeDocument(visibilityState: DocumentVisibilityState) {
  const listeners = new Set<() => void>();
  return {
    visibilityState,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    listeners,
    set(state: DocumentVisibilityState) {
      this.visibilityState = state;
      for (const listener of listeners) listener();
    },
  };
}

describe("pollWhileVisible", () => {
  test("ticks on the interval while the tab is visible", async () => {
    let ticks = 0;
    const doc = fakeDocument("visible");
    const stop = pollWhileVisible(() => ticks++, 10, doc as unknown as Document);
    await wait(55);
    stop();
    expect(ticks).toBeGreaterThanOrEqual(3);
  });

  test("a hidden tab polls nothing, and coming back ticks at once", async () => {
    let ticks = 0;
    const doc = fakeDocument("hidden");
    const stop = pollWhileVisible(() => ticks++, 10, doc as unknown as Document);
    await wait(40);
    expect(ticks).toBe(0);

    doc.set("visible");
    expect(ticks).toBe(1);
    await wait(35);
    expect(ticks).toBeGreaterThan(1);

    doc.set("hidden");
    const atHide = ticks;
    await wait(40);
    expect(ticks).toBe(atHide);
    stop();
  });

  test("cleanup stops the interval and drops the listener", async () => {
    let ticks = 0;
    const doc = fakeDocument("visible");
    const stop = pollWhileVisible(() => ticks++, 10, doc as unknown as Document);
    stop();
    await wait(40);
    expect(ticks).toBe(0);
    expect(doc.listeners.size).toBe(0);
  });
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

describe("useAlwaysLive", () => {
  test("re-reads the page every interval while visible, with nothing to press", async () => {
    // The interval is captured instead of waited for: the hook's own tick is what is pinned.
    const realSetInterval = globalThis.setInterval;
    const intervals: { tick: () => void; ms: number }[] = [];
    globalThis.setInterval = ((tick: () => void, ms: number) => {
      intervals.push({ tick, ms });
      return 0;
    }) as unknown as typeof setInterval;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    invalidations = 0;
    try {
      const Probe = () => {
        useAlwaysLive();
        return null;
      };
      await act(async () => root.render(<Probe />));
      expect(intervals.map((i) => i.ms)).toEqual([LIVE_INTERVAL_MS]);
      expect(invalidations).toBe(0);

      intervals[0]!.tick();
      expect(invalidations).toBe(1);
      expect(host.innerHTML).toBe("");
    } finally {
      await act(async () => root.unmount());
      globalThis.setInterval = realSetInterval;
      host.remove();
    }
  });
});

test("/conversations stops polling while the workspace is relay-only", async () => {
  const { Route } = await import("../src/routes/conversations?live");
  const Screen = (Route as unknown as { component: () => ReactElement }).component;
  const realSetInterval = globalThis.setInterval;
  let intervals = 0;
  globalThis.setInterval = (() => ++intervals) as unknown as typeof setInterval;
  const before = [loaderData, rootData, searchData] as const;
  loaderData = { conversations: { ok: false, kind: "unreachable", error: "down" }, canSend: false };
  rootData = { ok: false, kind: "unreachable", error: "down" };
  searchData = {};
  const pollsIn = async (mode: "full" | "relay") => {
    intervals = 0;
    const root = createRoot(document.createElement("div"));
    await act(async () =>
      root.render(
        <StorageModeContext.Provider value={{ mode, purge: "done", canChange: true }}>
          <Screen />
        </StorageModeContext.Provider>,
      ),
    );
    await act(async () => root.unmount());
    return intervals;
  };
  try {
    expect(await pollsIn("full")).toBe(1);
    expect(await pollsIn("relay")).toBe(0);
  } finally {
    globalThis.setInterval = realSetInterval;
    [loaderData, rootData, searchData] = before;
  }
});

describe("useLiveRefresh auto", () => {
  // What is still polling once the stored choice has been read after mount.
  async function pollsFor(stored: string | null, auto: boolean) {
    const realSetInterval = globalThis.setInterval;
    const realClearInterval = globalThis.clearInterval;
    const active = new Map<number, number>();
    let nextId = 1;
    globalThis.setInterval = ((_tick: () => void, ms: number) => {
      active.set(nextId, ms);
      return nextId++;
    }) as unknown as typeof setInterval;
    globalThis.clearInterval = ((id: number) => void active.delete(id)) as typeof clearInterval;
    if (stored === null) localStorage.removeItem("eccos.live.auto-probe");
    else localStorage.setItem("eccos.live.auto-probe", stored);
    const root = createRoot(document.createElement("div"));
    let live: boolean | undefined;
    try {
      const Probe = () => {
        live = useLiveRefresh("auto-probe", auto).live;
        return null;
      };
      await act(async () => root.render(<Probe />));
      return { intervals: [...active.values()], live };
    } finally {
      await act(async () => root.unmount());
      globalThis.setInterval = realSetInterval;
      globalThis.clearInterval = realClearInterval;
      localStorage.removeItem("eccos.live.auto-probe");
    }
  }

  test("polls with no stored choice and shows Live on, so one click stops it", async () => {
    expect(await pollsFor(null, true)).toEqual({ intervals: [LIVE_INTERVAL_MS], live: true });
  });

  test("a stored off wins over auto", async () => {
    expect((await pollsFor("0", true)).intervals).toEqual([]);
  });

  test("nothing to wait for polls nothing", async () => {
    expect((await pollsFor(null, false)).intervals).toEqual([]);
  });
});

describe("singleFlight", () => {
  test("a call while a reload is in flight joins it instead of stacking", async () => {
    let calls = 0;
    let finish!: () => void;
    const busy: boolean[] = [];
    const refresh = singleFlight(
      () => {
        calls++;
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
      (next) => busy.push(next),
    );
    const first = refresh();
    expect(refresh()).toBe(first);
    expect(calls).toBe(1);
    finish();
    await first;
    expect(busy).toEqual([true, false]);

    void refresh();
    expect(calls).toBe(2);
  });

  test("a rejected reload resets busy and resolves", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    const busy: boolean[] = [];
    const refresh = singleFlight(() => Promise.reject(new Error("down")), (next) => busy.push(next));
    await expect(refresh()).resolves.toBeUndefined();
    await wait(0);
    process.off("unhandledRejection", onUnhandled);
    expect(busy).toEqual([true, false]);
    expect(unhandled).toEqual([]);
  });
});

describe("live choice", () => {
  function withStorage(storage: Partial<Storage>, run: () => void) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
    try {
      run();
    } finally {
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }

  test("is remembered per page", () => {
    const store = new Map<string, string>();
    withStorage(
      {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => void store.set(key, value),
      },
      () => {
        expect(readLiveChoice("events")).toBeNull();
        writeLive("events", true);
        expect(readLiveChoice("events")).toBe(true);
        expect(readLiveChoice("messages")).toBeNull();
        writeLive("events", false);
        expect(readLiveChoice("events")).toBe(false);
      },
    );
    expect(store.get("eccos.live.events")).toBe("0");
  });

  test("blocked storage reads as off and never throws", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    withStorage({ getItem: blocked, setItem: blocked }, () => {
      expect(readLiveChoice("events")).toBeNull();
      expect(() => writeLive("events", true)).not.toThrow();
    });
  });
});

describe("route rail", () => {
  const at = (href: string) => ({ href }) as never;

  test("a reload of the current page does not light it", () => {
    expect(
      isNavigating({ isLoading: true, location: at("/events"), resolvedLocation: at("/events") }),
    ).toBe(false);
  });

  test("a navigation does", () => {
    expect(
      isNavigating({ isLoading: true, location: at("/messages"), resolvedLocation: at("/events") }),
    ).toBe(true);
    expect(isNavigating({ isLoading: true, location: at("/"), resolvedLocation: undefined })).toBe(
      true,
    );
    expect(
      isNavigating({ isLoading: false, location: at("/messages"), resolvedLocation: at("/events") }),
    ).toBe(false);
  });
});

describe("loaderFailure", () => {
  test("a thrown loader becomes the in-page failure", () => {
    expect(loaderFailure(new Error("fetch failed"))).toEqual({
      ok: false,
      kind: "unreachable",
      error: "fetch failed",
    });
  });

  test("router redirects pass through", () => {
    const redirect = routerModule.redirect({ to: "/signin" });
    expect(() => loaderFailure(redirect)).toThrow();
  });
});

const idle = { live: false, setLive: () => {}, refreshing: false, refresh: async () => {} };

describe("RefreshControls", () => {
  test("live is off by default and says so", () => {
    const html = renderToStaticMarkup(<RefreshControls {...idle} />);
    expect(html).toContain("Refresh");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Live off");
  });

  test("live on reads as on", () => {
    const html = renderToStaticMarkup(<RefreshControls {...idle} live />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Live on");
  });

  test("a refresh in flight is visible", () => {
    const html = renderToStaticMarkup(<RefreshControls {...idle} refreshing />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("animate-spin");
  });

  test("the toggle flips the current state", () => {
    const calls: boolean[] = [];
    for (const live of [false, true]) {
      const tree = refreshControlsView({ ...idle, live, setLive: (next) => calls.push(next) }, logsEn.refresh);
      const [, toggle] = (tree.props as { children: ReactElement<{ onClick: () => void }>[] })
        .children;
      toggle.props.onClick();
    }
    expect(calls).toEqual([true, false]);
  });

  test("square corners, no em dash in the copy", () => {
    const html = renderToStaticMarkup(<RefreshControls {...idle} live refreshing />);
    expect(html).not.toMatch(/\brounded-(?!none)/);
    expect(html).not.toContain("—");
  });
});

describe("log pages", () => {
  const root = {
    ok: true,
    hasForwardingTarget: false,
    deployment: { supportEmail: null, contentRetentionDays: 30 },
    data: {
      stage: "ready",
      status: { counts: { inbound: 0, inboundByType: {}, outbound: {}, deliveries: {} } },
      scope: { selectedWabaId: "waba-a", resources: { wabas: [] } },
    },
  };

  for (const [name, Route] of [
    ["events", EventsRoute],
    ["messages", MessagesRoute],
  ] as const) {
    test(`/${name} carries Refresh and the live toggle`, () => {
      loaderData = { ok: true, data: [] };
      rootData = root;
      const html = renderToStaticMarkup(<Route.component />);
      expect(html).toContain("Refresh");
      expect(html).toContain("Live off");
    });

    test(`/${name} keeps Refresh when the gateway failed`, () => {
      loaderData = { ok: false, kind: "unreachable", error: "down" };
      rootData = root;
      expect(renderToStaticMarkup(<Route.component />)).toContain("Refresh");
    });
  }

  const failedStatus = (id: number, wamid: string, errorCode: string, errorMessage: string) => ({
    id,
    type: "failed",
    transport_message_id: wamid,
    message_id: null,
    phone_number_id: "PN1",
    payload: JSON.stringify({ type: "failed", transportMessageId: wamid, at: 1, errorCode, errorMessage }),
    received_at: 1,
  });

  test("/events names the recipient of a status and words its failure", () => {
    loaderData = {
      ok: true,
      data: [
        {
          ...failedStatus(2, "wamid.SENT", "131026", "Message Undeliverable."),
          outbound_id: 270,
          outbound_request: JSON.stringify({ type: "template", template: { name: "recordatorio_cita" } }),
          outbound_recipient: "+34600111222",
        },
        {
          ...failedStatus(1, "wamid.FROMAPP0000001", "131030", "Recipient phone number not in allowed list"),
          outbound_recipient: "34600333444",
        },
      ],
    };
    rootData = root;
    const html = renderToStaticMarkup(<EventsRoute.component />);
    expect(html).toContain("+34600111222");
    expect(html).not.toContain("++34");
    expect(html).toContain("#270");
    expect(html).toContain("flex flex-col items-start");
    expect(html).toContain(">Recipient cannot receive messages<");
    expect(html).toContain('title="131026 · Message Undeliverable."');
    // No send row (a Business app send): the recipient still shows, over the wamid tail.
    expect(html).toContain("+34600333444");
    expect(html).toContain("…OMAPP0000001");
    expect(html).toContain(">Recipient phone number not in allowed list<");
  });

  test("/messages words a later failure without its code, keeping Meta's sentence", () => {
    loaderData = {
      ok: true,
      data: [
        {
          id: 270,
          transport_message_id: "wamid.SENT",
          recipient: "34600111222",
          phone_number_id: "PN1",
          request: JSON.stringify({ type: "template", template: { name: "recordatorio_cita" } }),
          status: "sent",
          error: null,
          created_at: 1,
          trail: [
            {
              type: "failed",
              at: 2,
              errorCode: "131030",
              errorMessage: "Recipient phone number not in allowed list",
              deliveryStatus: null,
              deliveryAttempts: null,
            },
          ],
        },
      ],
    };
    rootData = root;
    const html = renderToStaticMarkup(<MessagesRoute.component />);
    expect(html).not.toContain("failed 131030");
    expect(html).not.toContain(">Failed<");
    expect(html).toContain(">Recipient phone number not in allowed list<");
    expect(html).toMatch(/title="131030 · [^"]*Recipient phone number not in allowed list"/);
  });

  test("/messages reads a guessed or mixed URL as the undelivered view alone", () => {
    const read = (search: Record<string, unknown>) => MessagesRoute.validateSearch(search);
    expect(read({ status: "undelivered" })).toMatchObject({ outcome: "undelivered", status: undefined });
    expect(read({ status: "failed", outcome: "undelivered" })).toMatchObject({ outcome: "undelivered", status: undefined });
    expect(read({ status: "failed" })).toMatchObject({ outcome: undefined, status: "failed" });
  });

  test("/messages in the undelivered view leads with when each send failed", () => {
    searchData = { outcome: "undelivered" };
    loaderData = {
      ok: true,
      data: [
        {
          id: 270,
          transport_message_id: "wamid.SENT",
          recipient: "34600111222",
          phone_number_id: "PN1",
          request: JSON.stringify({ type: "template", template: { name: "recordatorio_cita" } }),
          status: "sent",
          error: null,
          created_at: 1,
          failed_event_id: 9,
          trail: [{ type: "failed", at: 2, errorCode: "131026", deliveryStatus: null, deliveryAttempts: null }],
        },
      ],
    };
    rootData = {
      ...root,
      data: { ...root.data, status: { counts: { ...root.data.status.counts, outbound: { sent: 1 }, undelivered: 1 } } },
    };
    try {
      const html = renderToStaticMarkup(<MessagesRoute.component />);
      const failedAt = html.indexOf(">Failed<");
      expect(failedAt).toBeGreaterThan(-1);
      expect(failedAt).toBeLessThan(html.indexOf(">Created<"));
      expect(html).toContain("not delivered");
      expect(html).toContain(">Recipient cannot receive messages<");
    } finally {
      searchData = {};
    }
  });


  test("a log narrowed by a number says so, links to the conversations, and loads rather than claim it is empty", () => {
    searchData = { to: "34600111222" };
    rootData = root;
    try {
      for (const Route of [EventsRoute, MessagesRoute]) {
        loaderData = { ok: true, data: [] };
        const html = renderToStaticMarkup(<Route.component />);
        expect(html).toContain("Numbers containing");
        expect(html).toContain('<span class="font-mono text-foreground text-xs">34600111222</span>');
        expect(html).toContain('href="/conversations"');
        // The search is read by the page; until it lands the grid is busy, never "no matches".
        expect(html).toContain('aria-busy="true"');
        expect(html).not.toContain("No stored number contains these digits.");
      }
    } finally {
      searchData = {};
    }
  });

  test("an empty search says what it found nothing of: digits, or one BSUID", () => {
    expect(numberNoMatches(logs.en, "346")).toBe("No stored number contains these digits.");
    expect(numberNoMatches(logs.en, "US.13491208655302741918")).toBe("Nothing for this BSUID in the stored history.");
  });

  test("the number box searches as you type from 3 digits, says why only on Enter or leaving it, and an empty box widens the log", async () => {
    const searched: (string | undefined)[] = [];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const box = (to?: string) => <NumberSearch to={to} onSearch={(next) => searched.push(next)} />;
    await act(async () => root.render(box()));
    const input = host.querySelector("input") as HTMLInputElement;
    input.focus();

    await typeInto(input, "34");
    await settle();
    expect(searched).toEqual([]);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    await act(async () => input.blur());
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector("[role=alert]")?.textContent).toContain("3 digits");
    input.focus();

    // Keystrokes inside the pause are one search.
    await typeInto(input, "+34 600");
    await typeInto(input, "+34 600 111");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    await settle();
    expect(searched).toEqual(["34600111"]);
    await act(async () => root.render(box("34600111")));

    // Enter sends at once.
    await typeInto(input, "hola");
    await enter(input);
    expect(searched).toEqual(["34600111", undefined]);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    await act(async () => root.render(box()));
    expect(input.value).toBe("hola");

    await typeInto(input, "");
    await settle();
    expect(searched).toEqual(["34600111", undefined]);
    await act(async () => root.unmount());
    host.remove();
  });

  test("the number box keeps up with its own searches in flight, yields to a number chosen elsewhere, and stays on its screen", async () => {
    const searched: (string | undefined)[] = [];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const box = (to?: string) => <NumberSearch to={to} onSearch={(next) => searched.push(next)} />;
    await act(async () => root.render(box()));
    const input = host.querySelector("input") as HTMLInputElement;
    input.focus();

    // Cleared while its search is still loading: the clear is sent, and the late echoes change nothing.
    await typeInto(input, "346");
    await settle();
    await typeInto(input, "");
    await settle();
    await typeInto(input, "600");
    await act(async () => root.render(box("346")));
    expect(input.value).toBe("600");
    await act(async () => root.render(box()));
    expect(input.value).toBe("600");
    await settle();
    expect(searched).toEqual(["346", undefined, "600"]);
    await act(async () => root.render(box("600")));

    // Two searches in flight: the older echo does not take back what was typed since.
    await typeInto(input, "6001");
    await settle();
    await typeInto(input, "60012");
    await act(async () => root.render(box("6001")));
    expect(input.value).toBe("60012");

    // A number chosen elsewhere (focus has left the box) replaces it and drops the search about to be sent.
    input.blur();
    await act(async () => root.render(box("34600333444")));
    expect(input.value).toBe("34600333444");
    await settle();
    expect(searched).toEqual(["346", undefined, "600", "6001"]);
    await act(async () => root.render(box()));
    expect(input.value).toBe("");

    // Back or Forward while typing: the pending search is dropped and the box follows the history.
    input.focus();
    await typeInto(input, "777");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await act(async () => root.render(box("34600111222")));
    expect(input.value).toBe("34600111222");
    await settle();
    expect(searched).toEqual(["346", undefined, "600", "6001"]);

    // Back or Forward to an entry with the same number: the box shows it, without the too-short hint.
    input.focus();
    await typeInto(input, "34");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(input.value).toBe("34600111222");
    expect(input.hasAttribute("aria-invalid")).toBe(false);

    // Too short, and the box left before the widened log lands: what was typed, and why, stay.
    input.focus();
    await typeInto(input, "34");
    await act(async () => input.blur());
    await settle();
    expect(searched).toEqual(["346", undefined, "600", "6001", undefined]);
    await act(async () => root.render(box()));
    expect(input.value).toBe("34");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    searched.pop();

    // A pause that ends on another screen sends nothing.
    input.focus();
    const home = window.location.pathname;
    await typeInto(input, "999");
    window.history.pushState({}, "", "/messages-elsewhere");
    await settle();
    window.history.pushState({}, "", home);
    expect(searched).toEqual(["346", undefined, "600", "6001"]);
    await act(async () => root.unmount());
    host.remove();
  });

  test("a bare number in the URL still narrows both logs", () => {
    expect(EventsRoute.validateSearch({ to: 34600111222 }).to).toBe("34600111222");
    expect(MessagesRoute.validateSearch({ to: 34600111222 }).to).toBe("34600111222");
  });

  test("a row's number is the one Meta knows, and a malformed one is not a door", () => {
    const send = { phone_number_id: "PN1", request: "{}", error: null, created_at: 1, trail: [] };
    loaderData = {
      ok: true,
      data: [
        { ...send, id: 2, transport_message_id: "wamid.MX", recipient: "+52 55 1234 5678", recipient_wa_id: "5215512345678", status: "sent" },
        { ...send, id: 1, transport_message_id: null, recipient: "123", status: "failed" },
      ],
    };
    rootData = root;
    const html = renderToStaticMarkup(<MessagesRoute.component />);
    expect(html).toContain("+5215512345678");
    expect(html).toContain('<span class="font-mono text-xs">123</span>');
  });

});

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function enter(input: HTMLInputElement) {
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

/** Past the number box's pause. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
}
