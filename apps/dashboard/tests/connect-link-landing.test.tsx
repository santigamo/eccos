import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { LinkOutcome, LinkStart, LinkView } from "../src/lib/connect-link/api";

/**
 * The connection link's landing page through a real DOM: what its reader is
 * told in each state, and what reaches the server, and when.
 */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { renderToString } = await import("react-dom/server");
const { ConnectLinkLanding } = await import("../src/components/connect-link/landing");
const { en } = await import("../src/messages/connect-link/en");
const { es } = await import("../src/messages/connect-link/es");
const { it: italian } = await import("../src/messages/connect-link/it");
const { pt } = await import("../src/messages/connect-link/pt");
const { LocaleProvider, useMessages } = await import("../src/i18n/context");
const { connectLink } = await import("../src/messages/connect-link");
const { COEXISTENCE_FEATURE_TYPE } = await import("../src/lib/embedded-signup");

type LoginCallback = (response: { authResponse?: { code?: string } | null; status?: string }) => void;
type Api = Parameters<typeof ConnectLinkLanding>[0]["api"];

const READY: LinkView = {
  status: "ready",
  workspace: "NACEX 2801",
  inviter: "Rubén",
  closed: false,
  signup: { appId: "app", configId: "cfg", graphVersion: "v25.0" },
};

let calls: string[];
let view: LinkView | "limited" | "unreachable";
let start: LinkStart;
let outcome: LinkOutcome | "unreachable";
/** Answers the exchange gives before `outcome`, in order. */
let earlier: LinkOutcome[];
let login: { callback: LoginCallback; options: { extras?: { featureType?: string } } } | null;
let events: unknown[];
let forgotten: boolean[];
let navigated: string[];
let unmount: (() => void) | null = null;

const api = {
  view: async () => {
    calls.push("view");
    return view;
  },
  start: async () => {
    calls.push("start");
    return start;
  },
  exchange: async (_token: string, code: string, state: string) => {
    calls.push(`exchange:${code}:${state}`);
    return earlier.shift() ?? outcome;
  },
  event: (_token: string, event: unknown) => void events.push(event),
} as NonNullable<Api>;

const sdk = {
  init: () => {},
  login: (callback: LoginCallback, options: object) => {
    calls.push("login");
    login = { callback, options };
  },
};

beforeEach(() => {
  calls = [];
  events = [];
  forgotten = [];
  navigated = [];
  login = null;
  view = READY;
  start = { ok: true, state: "state-1" };
  outcome = { outcome: "connected", phone: "+34 600 000 222" };
  earlier = [];
  window.open = (() => ({ closed: false })) as unknown as typeof window.open;
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));

async function mount(copy = en, token: string | null = "tok"): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <ConnectLinkLanding
        copy={copy}
        api={api}
        readToken={() => token}
        forgetToken={() => void forgotten.push(true)}
        loadSdk={async () => sdk}
        busyRetryMs={1}
        abandonDelayMs={1}
        navigate={(url) => void navigated.push(url)}
      />,
    ),
  );
  unmount = () => root.unmount();
  await settle();
  return host;
}

/** The connect button: the last one, after a Copy that Meta's error may bring. */
const button = (host: HTMLElement) =>
  ([...host.querySelectorAll("button")].filter((b) => !b.closest("fieldset")).at(-1) ?? null) as HTMLButtonElement | null;

async function click(host: HTMLElement) {
  await act(async () => button(host)?.click());
  await settle();
}

async function answer(response: Parameters<LoginCallback>[0]) {
  await act(async () => login?.callback(response));
  await settle();
}

/** Meta posts `event` to the page, as its window (`source`, when given) does. */
const metaPosts = (event: string, data: Record<string, unknown> = {}, source?: object) =>
  act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://www.facebook.com",
        ...(source ? { source: source as MessageEventSource } : {}),
        data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data }),
      }),
    );
  });

/** A customer's cancel: Meta posts CANCEL, then its window closes with no code. */
async function cancel() {
  await metaPosts("CANCEL");
  await answer({ authResponse: null });
}

describe("a platform's connect session", () => {
  const SESSION: LinkView = { ...READY, workspace: "Neuromia", inviter: "Neuromia", session: true, back: "https://platform.example/done?session=cs_1&connectError=denied" };
  const byText = (host: HTMLElement, text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;

  beforeEach(() => {
    view = SESSION;
  });

  test("names the workspace, offers a new number too, and the way back to the platform", async () => {
    const host = await mount(es);
    expect(host.textContent).toContain("Conecta a Neuromia el número de tu app WhatsApp Business.");
    expect(host.textContent).not.toContain("te pide");
    expect(byText(host, es.button)).toBeDefined();
    expect(byText(host, es.newNumber.action)).toBeDefined();
    expect(host.querySelector("a")?.getAttribute("href")).toBe(SESSION.status === "ready" ? SESSION.back : null);
  });

  test("runs the WhatsApp Business app flow by default, and the ordinary one for a new number", async () => {
    const host = await mount();
    await act(async () => byText(host, en.button)?.click());
    await settle();
    expect(login?.options.extras?.featureType).toBe(COEXISTENCE_FEATURE_TYPE);

    await cancel();
    await act(async () => byText(host, en.newNumber.action)?.click());
    await settle();
    expect(login?.options.extras?.featureType).toBeUndefined();
  });

  test("a new number that is on the app points back to the Business app button", async () => {
    const host = await mount(es);
    await act(async () => byText(host, es.newNumber.action)?.click());
    await settle();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441072", session_id: "f34b51d" } }),
        }),
      );
    });
    await answer({ authResponse: null });
    const said = host.querySelector("output")?.textContent ?? "";
    expect(said).toContain(es.newNumber.onApp.title);
    expect(said).not.toContain(es.signupErrors["3441072"].title);
  });

  test("once exchanged, goes back to the platform with the outcome, whatever it was", async () => {
    outcome = { outcome: "owned", back: "https://platform.example/done?session=cs_1&connectError=owned" } as LinkOutcome;
    const host = await mount();
    await act(async () => byText(host, en.button)?.click());
    await settle();
    await answer({ authResponse: { code: "meta-code" } });
    expect(navigated).toEqual(["https://platform.example/done?session=cs_1&connectError=owned"]);
    expect(forgotten).toEqual([true]);
    expect(host.textContent).toContain(en.returning);
  });
});

describe("the landing", () => {
  test("rendering the page calls nothing: a link preview has no side effect", () => {
    const html = renderToString(<ConnectLinkLanding copy={es} api={api} readToken={() => "tok"} />);
    expect(html).toContain(es.loading);
    expect(html).toContain('lang="es"');
    expect(calls).toEqual([]);
  });

  test("names the inviter and the workspace in the intro, in the page's language", async () => {
    const host = await mount(es);
    expect(host.textContent).toContain(
      "Rubén te pide conectar a NACEX 2801 el número de tu app WhatsApp Business. La app seguirá funcionando igual.",
    );
    expect(host.querySelectorAll("strong")[0]?.textContent).toBe("Rubén");
    expect(host.querySelectorAll("li")).toHaveLength(2);
    expect(button(host)?.textContent).toBe("Conectar con Meta");
    expect(host.textContent).toContain(es.ownership);
    expect(calls).toEqual(["view"]);
  });

  test("opens Meta on the Business app path, and only then asks for a state", async () => {
    const host = await mount();
    await click(host);
    expect(calls).toEqual(["view", "login", "start"]);
    expect(login?.options.extras?.featureType).toBe(COEXISTENCE_FEATURE_TYPE);
    expect(button(host)?.disabled).toBe(true);
  });

  test("a finished flow exchanges the code and says the number is connected", async () => {
    const host = await mount();
    await click(host);
    await answer({ authResponse: { code: "meta-code" } });
    expect(calls.at(-1)).toBe("exchange:meta-code:state-1");
    expect(host.textContent).toContain("Connected.");
    expect(host.textContent).toContain("+34 600 000 222 now works with NACEX 2801");
    expect(button(host)).toBeNull();
  });

  test("closing Meta's window connects nothing and leaves the link usable", async () => {
    const host = await mount();
    await click(host);
    await cancel();
    expect(host.textContent).toContain(en.cancelled);
    expect(host.textContent).not.toContain(en.notConnected);
    expect(host.textContent).toContain(en.release.lead);
    expect(calls).not.toContain("exchange");
    expect(button(host)?.disabled).toBe(false);
  });

  test("closing Meta's window records what the page saw: how soon, focus, the SDK's status and Meta's messages", async () => {
    const login = sdk.login;
    let popup: Window | null = null;
    sdk.login = (callback, options) => {
      login(callback, options);
      popup = window.open("https://www.facebook.com/", "_blank");
    };
    const host = await mount();
    await click(host);
    sdk.login = login;
    const post = (source: Window | null) =>
      act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.facebook.com",
            ...(source ? { source: source as unknown as MessageEventSource } : {}),
            data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "QR" } }),
          }),
        );
      });
    await post(popup);
    // A window from an earlier attempt does not count toward this one.
    await post(null);
    await answer({ authResponse: null, status: "unknown" });
    expect(events).toEqual([
      { event: "CANCEL", currentStep: "QR" },
      { event: "CANCEL", currentStep: "QR" },
      {
        event: "POPUP_CLOSED",
        currentStep: "QR",
        closedAfterMs: expect.any(Number),
        focused: expect.any(Boolean),
        sdkStatus: "unknown",
        popupObserved: true,
        metaEvents: 1,
        messages: [
          {
            origin: "www.facebook.com",
            shape: "json",
            source: "popup",
            count: 1,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: true,
            type: "WA_EMBEDDED_SIGNUP",
            event: "CANCEL",
            keys: ["current_step", "data", "event", "type"],
          },
          {
            origin: "www.facebook.com",
            shape: "json",
            source: "none",
            count: 1,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: true,
            type: "WA_EMBEDDED_SIGNUP",
            event: "CANCEL",
            keys: ["current_step", "data", "event", "type"],
          },
        ],
      },
    ]);
  });

  describe("Eccos lost Meta's window", () => {
    const realNow = Date.now;
    const realFocus = document.hasFocus;
    const realLogin = sdk.login;
    afterEach(() => {
      Date.now = realNow;
      document.hasFocus = realFocus;
      sdk.login = realLogin;
    });
    const byText = (host: HTMLElement, text: string) =>
      [...host.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;

    let openedAt = 0;
    /** Opens Meta with the clock frozen, so the close is timed from the click exactly; `label` presses that button instead. */
    async function opens(host: HTMLElement, label?: string) {
      openedAt = realNow();
      Date.now = () => openedAt;
      if (label) act(() => byText(host, label)?.click());
      else await act(async () => button(host)?.click());
      await settle();
    }

    /** Meta's window is reported closed `after` ms after it opened, with this page's focus as given. */
    async function closes({ after = 0, focused = true } = {}) {
      Date.now = () => openedAt + after;
      document.hasFocus = () => focused;
      await answer({ authResponse: null });
      Date.now = realNow;
    }

    async function lost(copy = en) {
      const host = await mount(copy);
      await opens(host);
      await closes();
      return host;
    }

    test("a quick close with no Meta message: it may still be open, did they finish there?", async () => {
      const host = await lost(es);
      expect(host.textContent).toContain(es.lost.title);
      expect(host.textContent).toContain(es.lost.line);
      expect(host.textContent).toContain(es.lost.question);
      expect(host.textContent).not.toContain(es.cancelled);
      expect(host.textContent).not.toContain(es.release.lead);
      const title = host.querySelector("h2");
      expect(document.activeElement).toBe(title);
      expect(title?.textContent).toBe(es.lost.title);
      expect(document.getElementById(title?.getAttribute("aria-describedby") ?? "")?.textContent).toBe(es.lost.line);
    });

    /** Presses "Yes, I finished" with the clipboard captured; `run` gets what was copied. */
    async function withClipboard(run: (copied: string[]) => Promise<void>) {
      const copied: string[] = [];
      const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async (text: string) => void copied.push(text) },
      });
      try {
        await run(copied);
      } finally {
        if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
        else delete (navigator as { clipboard?: unknown }).clipboard;
      }
    }

    test("Yes, I finished is recorded and gives the next step: repeat it in another browser; a way back undoes a click too soon", async () => {
      const host = await lost(es);
      await act(async () => byText(host, es.lost.finished)?.click());
      const told = es.lost.told;
      const title = host.querySelector("h2");
      expect(title?.textContent).toBe(told.title);
      expect(document.activeElement).toBe(title);
      const described = (title?.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
      expect(described).toEqual([told.line, told.detail]);
      expect(host.textContent).toContain(told.again("Rubén"));
      // Nothing promises that anyone can finish it from Eccos's side.
      expect(host.querySelector("blockquote")).toBeNull();
      expect(host.textContent).not.toContain(es.connectedTitle);
      expect(host.querySelector("a")).toBeNull();
      expect(events.at(-1)).toEqual({ event: "LOST_WINDOW_FINISHED" });
      expect(calls).not.toContain("exchange");
      await act(async () => byText(host, told.notFinished)?.click());
      expect(host.textContent).toContain(es.lost.question);
      expect(document.activeElement?.textContent).toBe(es.lost.title);
    });

    test("Copy link copies this page's link as it was issued, token included, for the other browser", async () => {
      await withClipboard(async (copied) => {
        const host = await lost(pt);
        await act(async () => byText(host, pt.lost.finished)?.click());
        const copy = byText(host, pt.lost.told.copy.action);
        await act(async () => copy?.click());
        await settle();
        expect(copied).toEqual([`${window.location.origin}/connect#tok`]);
        expect(copy?.textContent).toBe(pt.copyLabels.copied);
        // The token stays out of the page itself.
        expect(host.innerHTML).not.toContain("#tok");
      });
    });

    test("a platform's session copies its own link, names the platform and keeps both ways back", async () => {
      view = { ...READY, inviter: "Neuromia", session: true, back: "https://platform.example/done?session=cs_1&connectError=denied" };
      await withClipboard(async (copied) => {
        const host = await mount(en, "session=st%2F1");
        await opens(host);
        await closes();
        await act(async () => byText(host, en.lost.finished)?.click());
        expect(host.querySelector("h2")?.textContent).toBe(en.lost.told.title);
        expect(host.textContent).toContain(en.lost.told.again("Neuromia"));
        expect(host.querySelector("a")?.getAttribute("href")).toBe("https://platform.example/done?session=cs_1&connectError=denied");
        expect(host.querySelector("a")?.textContent).toBe(en.back);
        expect(navigated).toEqual([]);
        await act(async () => byText(host, en.lost.told.copy.action)?.click());
        await settle();
        expect(copied).toEqual([`${window.location.origin}/connect#session=st%2F1`]);
        await act(async () => byText(host, en.lost.told.notFinished)?.click());
        expect(host.textContent).toContain(en.lost.question);
      });
    });

    test("No, open Meta again opens it inside the click", async () => {
      const host = await lost(pt);
      act(() => byText(host, pt.lost.reopen)?.click());
      expect(calls.filter((c) => c === "login")).toHaveLength(2);
    });

    test("a platform's session keeps its way back on the lost screen", async () => {
      view = { ...READY, session: true, back: "https://platform.example/done?session=cs_1&connectError=denied" };
      const host = await lost();
      expect(host.textContent).toContain(en.lost.title);
      expect(host.querySelector("a")?.getAttribute("href")).toBe("https://platform.example/done?session=cs_1&connectError=denied");
      expect(host.querySelector("a")?.textContent).toBe(en.back);
    });

    test("a slow close that left this page without focus is lost too; one that handed focus back is a cancel", async () => {
      const host = await mount();
      await opens(host);
      await closes({ after: 45_000, focused: false });
      expect(host.textContent).toContain(en.lost.title);
      act(() => unmount?.());
      const again = await mount();
      await opens(again);
      await closes({ after: 45_000, focused: true });
      expect(again.textContent).toContain(en.cancelled);
      expect(again.textContent).toContain(en.lost.stillOpen.line);
    });

    test("a slow focused silent close offers the lost-window escape hatch without block markup inside output; a confirmed CANCEL hides it", async () => {
      const host = await mount(es);
      await opens(host);
      await closes({ after: 45_000, focused: true });
      expect(host.textContent).toContain(es.lost.stillOpen.line);
      expect(host.querySelector("output p")).toBeNull();
      await act(async () => byText(host, es.lost.stillOpen.action)?.click());
      expect(host.textContent).toContain(es.lost.title);
      expect(events).toContainEqual({ event: "LOST_WINDOW_REPORTED" });
      await act(async () => byText(host, es.lost.finished)?.click());
      expect(host.textContent).toContain(es.lost.told.title);

      // A confirmed CANCEL hides the escape hatch.
      act(() => unmount?.());
      const confirmed = await mount(en);
      await opens(confirmed);
      await closes({ after: 45_000, focused: true });
      expect(confirmed.textContent).toContain(en.lost.stillOpen.line);
      await metaPosts("CANCEL");
      expect(confirmed.textContent).not.toContain(en.lost.stillOpen.line);
    });

    test("a FINISH arriving after a slow focused close skips Did you finish? straight to told and records LOST_WINDOW_FINISHED", async () => {
      const host = await mount();
      await opens(host);
      await closes({ after: 45_000, focused: true });
      expect(host.textContent).toContain(en.cancelled);
      await metaPosts("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING");
      expect(host.textContent).toContain(en.lost.told.title);
      expect(host.textContent).not.toContain(en.lost.question);
      expect(events.filter((e) => (e as { event?: string }).event === "LOST_WINDOW_FINISHED")).toHaveLength(1);
      await metaPosts("CANCEL");
      expect(host.textContent).toContain(en.lost.told.title);
    });

    test("dropped Meta messages are recorded on POPUP_CLOSED, post-close drops cap at 2 META_MESSAGES, and focus timing is captured", async () => {
      const host = await mount();
      await opens(host);
      Date.now = () => openedAt + 350;
      window.dispatchEvent(new Event("blur"));
      Date.now = () => openedAt + 44_900;
      window.dispatchEvent(new Event("focus"));
      await act(async () => {
        window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.test", data: { type: "NOISE" } }));
        window.dispatchEvent(new MessageEvent("message", { origin: "https://connect.facebook.net", data: "cb=1&code=AQB-secret" }));
        window.dispatchEvent(new MessageEvent("message", { origin: "https://connect.facebook.net", data: "cb=2&code=AQB-secret" }));
      });
      await closes({ after: 45_000, focused: true });
      await act(async () => void (await new Promise((r) => setTimeout(r, 25))));
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "POPUP_CLOSED",
          lastBlurMs: 350,
          lastFocusMs: 44_900,
          metaEvents: 0,
          messages: [
            {
              origin: "connect.facebook.net",
              shape: "string",
              source: "none",
              count: 2,
              firstAtMs: expect.any(Number),
              lastAtMs: expect.any(Number),
              parsed: false,
            },
          ],
        }),
      );
      expect(JSON.stringify(events)).not.toContain("AQB-secret");
      for (const code of ["4563004", "3441067", "9876543"]) {
        await act(async () => {
          window.dispatchEvent(
            new MessageEvent("message", {
              origin: "https://business.meta.com",
              data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: code } }),
            }),
          );
        });
        await act(async () => void (await new Promise((r) => setTimeout(r, 25))));
      }
      const late = events.filter((e) => (e as { event?: string }).event === "META_MESSAGES");
      expect(late).toHaveLength(2);
      expect(late[0]).toEqual({
        event: "META_MESSAGES",
        messages: [
          {
            origin: "business.meta.com",
            shape: "json",
            source: "none",
            count: 1,
            firstAtMs: expect.any(Number),
            lastAtMs: expect.any(Number),
            parsed: false,
            type: "WA_EMBEDDED_SIGNUP",
            event: "ERROR",
            keys: ["data", "error_code", "event", "type"],
            errorCode: "4563004",
          },
        ],
      });
    });

    test("success sends one META_MESSAGES baseline (even with 0 messages) and ignores late drops afterward", async () => {
      const host = await mount();
      await opens(host);
      Date.now = () => openedAt + 12_000;
      await answer({ authResponse: { code: "c-ok" }, status: "connected" });
      Date.now = realNow;
      expect(events).toEqual([
        expect.objectContaining({
          event: "META_MESSAGES",
          sdkStatus: "connected",
          popupObserved: false,
          metaEvents: 0,
          closedAfterMs: 12_000,
        }),
      ]);
      await act(async () => {
        window.dispatchEvent(new MessageEvent("message", { origin: "https://connect.facebook.net", data: "cb=late" }));
      });
      await act(async () => void (await new Promise((r) => setTimeout(r, 25))));
      expect(events).toHaveLength(1);
    });

    test("dropped messages from an earlier attempt's popup are excluded from the new attempt's collector", async () => {
      const popups: object[] = [];
      sdk.login = (callback, options) => {
        realLogin(callback, options);
        popups.push(window.open("https://www.facebook.com/", "_blank") as object);
      };
      const host = await mount();
      await opens(host);
      await closes();
      await act(async () => void (await new Promise((r) => setTimeout(r, 25))));
      events = [];
      await opens(host, en.lost.reopen);
      expect(popups).toHaveLength(2);
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://business.meta.com",
            source: popups[0] as unknown as MessageEventSource,
            data: { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441067" } },
          }),
        );
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://business.meta.com",
            source: popups[1] as unknown as MessageEventSource,
            data: { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "4563004" } },
          }),
        );
      });
      await closes();
      await act(async () => void (await new Promise((r) => setTimeout(r, 25))));
      const closed = events.find((e) => (e as { event?: string }).event === "POPUP_CLOSED") as { messages?: Array<{ errorCode?: string }> };
      expect(closed?.messages?.map((m) => m.errorCode)).toEqual(["4563004"]);
    });

    test("a quick close after Meta posted a step is the ordinary cancel", async () => {
      const host = await mount();
      await opens(host);
      await metaPosts("STEP", { current_step: "ASSET_SELECTION" });
      await closes();
      expect(host.textContent).toContain(en.cancelled);
      expect(host.textContent).not.toContain(en.lost.title);
    });

    test("Meta's CANCEL landing just after the close turns it back into the ordinary cancel", async () => {
      const host = await lost();
      expect(host.textContent).toContain(en.lost.title);
      await metaPosts("CANCEL");
      expect(host.textContent).toContain(en.cancelled);
      expect(host.textContent).not.toContain(en.lost.title);
    });

    test("a step after the close shows the window alive: it stays lost", async () => {
      const host = await lost();
      await metaPosts("STEP", { current_step: "ASSET_SELECTION" });
      expect(host.textContent).toContain(en.lost.title);
      expect(host.textContent).not.toContain(en.cancelled);
    });

    test("a late FINISH on the lost screen skips Did you finish? straight to told, and CANCEL after FINISH keeps it there", async () => {
      const host = await lost();
      await metaPosts("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING");
      expect(host.textContent).toContain(en.lost.told.title);
      expect(events.filter((e) => (e as { event?: string }).event === "LOST_WINDOW_FINISHED")).toHaveLength(1);
      await metaPosts("CANCEL");
      expect(host.textContent).toContain(en.lost.told.title);
      expect(host.textContent).not.toContain(en.cancelled);
      await act(async () => byText(host, en.lost.told.notFinished)?.click());
      expect(host.textContent).toContain(en.lost.title);
    });

    test("Meta's error landing just after the close replaces it", async () => {
      const host = await lost();
      await metaPosts("ERROR", { error_code: "3441067", session_id: "f34b51d" });
      expect(host.textContent).not.toContain(en.lost.title);
      expect(host.textContent).toContain(en.notConnected);
    });

    test("an earlier attempt's window posting while the next one is lost leaves it lost", async () => {
      const popups: object[] = [];
      sdk.login = (callback, options) => {
        realLogin(callback, options);
        popups.push(window.open("https://www.facebook.com/", "_blank") as object);
      };
      const host = await lost();
      await opens(host, en.lost.reopen);
      await closes();
      expect(popups).toHaveLength(2);
      await metaPosts("CANCEL", {}, popups[0]);
      await metaPosts("ERROR", { error_code: "3441067" }, popups[0]);
      expect(host.textContent).toContain(en.lost.title);
    });
  });

  test("a window the page could not observe is recorded as such, with no Meta message", async () => {
    const host = await mount();
    await click(host);
    await answer({ authResponse: null });
    expect(events).toEqual([expect.objectContaining({ event: "POPUP_CLOSED", popupObserved: false, metaEvents: 0 })]);
  });

  const reportError = (code: string) =>
    act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: code, session_id: "f34b51d" } }),
        }),
      );
    });

  test("an error Meta reports just after its window closed still replaces the cancel note", async () => {
    const host = await mount(es);
    await click(host);
    await cancel();
    expect(host.querySelector("output")?.textContent).toContain(es.cancelled);
    await reportError("3441067");
    const said = host.querySelector("output")?.textContent ?? "";
    expect(said).toContain("Otro portfolio comercial tiene este número");
    expect(said).toContain("Error de Meta 3441067 · sesión f34b51d");
  });

  test("an error Meta reported explains itself in the page's language, with Meta's references", async () => {
    const host = await mount(es);
    await click(host);
    await reportError("3441067");
    await answer({ authResponse: null });
    const said = host.querySelector("output")?.textContent ?? "";
    expect(said).toContain("No conectado");
    expect(said).toContain("Otro portfolio comercial tiene este número");
    expect(said).toContain("Suele ser tu proveedor de WhatsApp anterior. Pide que libere el número y vuelve a este mismo enlace.");
    expect(said).toContain("Error de Meta 3441067 · sesión f34b51d");
    // The error replaces the intro, the list and the heads-up; the button stays.
    expect(host.textContent).not.toContain(es.release.lead);
    expect(host.textContent).not.toContain(es.beforeTitle);
    expect(host.textContent).not.toContain(es.intro[1]);
    expect(button(host)?.textContent).toBe(es.button);
    expect(button(host)?.disabled).toBe(false);
  });

  test("an unknown error gets the generic title, the cancel note and Meta's references", async () => {
    const host = await mount();
    await click(host);
    await reportError("524126");
    await answer({ authResponse: null });
    const said = host.querySelector("output")?.textContent ?? "";
    expect(said).toContain(en.unknownError);
    expect(said).toContain(en.cancelled);
    expect(said).toContain("Meta error 524126 · session f34b51d");
  });

  test("Copy puts Meta's references on the clipboard, in the page's language", async () => {
    const copied: string[] = [];
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    try {
      const host = await mount(es);
      await click(host);
      await reportError("3441067");
      await answer({ authResponse: null });
      const copy = [...host.querySelectorAll("button")].find((b) => b.textContent === "Copiar");
      if (!copy) throw new Error("no Copiar button");
      await act(async () => copy.click());
      await settle();
      expect(copied).toEqual(["Error de Meta 3441067 · sesión f34b51d"]);
      expect(copy.textContent).toBe("Copiado");
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });

  test("reads in Italian and in Portuguese, with a switcher named in the page's language", async () => {
    for (const [copy, intro, cta, label] of [
      [italian, "Rubén ti chiede di collegare a NACEX 2801 il numero della tua app WhatsApp Business.", "Collega con Meta", "Lingua"],
      [pt, "Rubén pede que você conecte a NACEX 2801 o número do seu app WhatsApp Business.", "Conectar com a Meta", "Idioma"],
    ] as const) {
      expect(renderToString(<ConnectLinkLanding copy={copy} api={api} readToken={() => "tok"} />)).toContain(`lang="${copy.lang}"`);
      const host = await mount(copy);
      expect(host.textContent).toContain(intro);
      expect(button(host)?.textContent).toBe(cta);
      expect(host.querySelector(`fieldset[aria-label="${label}"]`)?.querySelectorAll("button")).toHaveLength(4);
      expect(host.textContent).toContain(`${copy.release.lead} ${copy.release.rest}`);
      act(() => unmount?.());
    }
  });

  test("switching language mid-flow rewrites the page in place: no refetch, state and Meta's messages kept", async () => {
    // Stable seams, as in production: a new function each render would re-run the lookup by itself.
    const readToken = () => "tok";
    const loadSdk = async () => sdk;
    function Page() {
      return <ConnectLinkLanding copy={useMessages(connectLink)} api={api} readToken={readToken} loadSdk={loadSdk} busyRetryMs={1} abandonDelayMs={1} />;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <LocaleProvider initial="en">
          <Page />
        </LocaleProvider>,
      ),
    );
    unmount = () => root.unmount();
    await settle();
    await click(host);
    await cancel();
    expect(host.querySelector("output")?.textContent).toContain(en.cancelled);
    expect(host.querySelector("[lang]")?.getAttribute("lang")).toBe("en");

    const switcher = host.querySelector("fieldset");
    await act(async () => [...(switcher?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "it")?.click());
    await settle();
    expect(calls.filter((c) => c === "view")).toHaveLength(1);
    expect(host.querySelector("output")?.textContent).toContain(italian.cancelled);
    expect(button(host)?.textContent).toBe(italian.button);
    expect(host.querySelector(`[lang="it"]`)).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441067", session_id: "f34b51d" } }),
        }),
      );
    });
    const said = host.querySelector("output")?.textContent ?? "";
    expect(said).toContain("Un altro portfolio aziendale ha questo numero");
    expect(said).toContain("Errore di Meta 3441067 · sessione f34b51d");
    expect(calls.filter((c) => c === "view")).toHaveLength(1);
  });

  test("says to release a number another provider holds, before Meta opens", async () => {
    expect((await mount(es)).textContent).toContain(`${es.release.lead} ${es.release.rest}`);
    act(() => unmount?.());
    expect((await mount()).textContent).toContain(`${en.release.lead} ${en.release.rest}`);
  });

  test("each refusal reads in its own words and keeps the button", async () => {
    const said: Array<[LinkOutcome, string]> = [
      [{ outcome: "owned" }, en.owned("Rubén")],
      [{ outcome: "no_waba" }, en.noWaba],
      [{ outcome: "subscription_required" }, en.closed("Rubén")],
      [{ outcome: "state" }, en.attemptExpired],
      [{ outcome: "failed" }, en.failed],
    ];
    for (const [result, text] of said) {
      outcome = result;
      const host = await mount();
      await click(host);
      await answer({ authResponse: { code: "c" } });
      expect(host.textContent).toContain(text);
      expect(button(host)?.disabled).toBe(false);
      act(() => unmount?.());
    }
  });

  test("a registration whose number is not ready hands over to the inviter", async () => {
    outcome = { outcome: "pending" };
    const host = await mount();
    await click(host);
    await answer({ authResponse: { code: "c" } });
    expect(host.textContent).toContain(en.pending("Rubén"));
    expect(button(host)).toBeNull();
  });

  test("an exchange with no known result is being checked: no button, no 'start again'", async () => {
    for (const result of [{ outcome: "unknown" } as const, "unreachable" as const]) {
      outcome = result;
      const host = await mount();
      await click(host);
      await answer({ authResponse: { code: "c" } });
      expect(host.textContent).toContain(en.unknown("Rubén"));
      expect(button(host)).toBeNull();
      act(() => unmount?.());
    }
  });

  test("a link held by another exchange is retried with the same code, then says it is busy", async () => {
    earlier = [{ outcome: "busy" }];
    const retried = await mount();
    await click(retried);
    await answer({ authResponse: { code: "c" } });
    await settle();
    expect(calls.filter((call) => call === "exchange:c:state-1")).toHaveLength(2);
    expect(retried.textContent).toContain("Connected.");
    act(() => unmount?.());

    outcome = { outcome: "busy" };
    const held = await mount();
    await click(held);
    await answer({ authResponse: { code: "c" } });
    await settle();
    expect(held.textContent).toContain(en.busy);
    expect(held.textContent).not.toContain(en.gone("Rubén"));
    expect(button(held)?.disabled).toBe(false);
  });

  test("Meta answering inside login, before a state exists, never leaves the page connecting", async () => {
    const eager = { ...sdk, login: (callback: LoginCallback) => callback({ authResponse: { code: "early" } }) };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<ConnectLinkLanding copy={en} api={api} readToken={() => "tok"} loadSdk={async () => eager} />),
    );
    unmount = () => root.unmount();
    await settle();
    await click(host);
    expect(host.textContent).toContain(en.notPrepared);
    expect(button(host)?.disabled).toBe(false);
    expect(button(host)?.textContent).toBe(en.button);
    expect(calls).toEqual(["view"]);
  });

  test("a closed workspace says so and never offers Meta", async () => {
    view = { ...READY, closed: true };
    const host = await mount();
    expect(host.textContent).toContain("This workspace cannot add numbers right now. Tell Rubén.");
    expect(button(host)).toBeNull();
    expect(calls).toEqual(["view"]);
  });

  test("numbers left out are said after the connected line", async () => {
    outcome = { outcome: "connected", phone: "+34 600 000 222", leftOut: true };
    const host = await mount();
    await click(host);
    await answer({ authResponse: { code: "c" } });
    expect(host.textContent).toContain("+34 600 000 222 now works with NACEX 2801");
    expect(host.textContent).toContain(en.leftOut("Rubén"));
  });

  test("a link that asks too often for a state is told to wait", async () => {
    const limitedStart = { ...api, start: async () => "limited" as const };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<ConnectLinkLanding copy={en} api={limitedStart} readToken={() => "tok"} forgetToken={() => {}} loadSdk={async () => sdk} />),
    );
    unmount = () => root.unmount();
    await settle();
    await click(host);
    expect(host.textContent).toContain(en.limited);
    expect(button(host)?.disabled).toBe(false);
  });

  test("a spent, expired or unknown link says who to ask", async () => {
    view = { status: "gone", inviter: "Rubén" };
    expect((await mount()).textContent).toContain("This link no longer works. Ask Rubén for a new one.");
    // And the stored token goes with it, so a reload does not present it again.
    expect(forgotten.length).toBeGreaterThan(0);
    act(() => unmount?.());
    view = { status: "gone", inviter: null };
    expect((await mount()).textContent).toContain(en.gone(en.sender));
    act(() => unmount?.());
    calls = [];
    expect((await mount(en, null)).textContent).toContain(en.gone(en.sender));
    expect(calls).toEqual([]);
  });

  test("a link that dies mid-flow replaces the page with the same message", async () => {
    start = { ok: false, code: "gone" };
    const host = await mount();
    await click(host);
    expect(host.textContent).toContain(en.gone("Rubén"));
    await answer({ authResponse: { code: "late" } });
    expect(calls).not.toContain("exchange:late:state-1");
  });

  test("a blocked pop-up mints no state", async () => {
    window.open = (() => null) as unknown as typeof window.open;
    const opening = { ...sdk, login: () => void window.open("https://facebook.com") };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<ConnectLinkLanding copy={en} api={api} readToken={() => "tok"} loadSdk={async () => opening} />),
    );
    unmount = () => root.unmount();
    await settle();
    await click(host);
    expect(host.textContent).toContain("Your browser blocked Meta's window");
    expect(calls).toEqual(["view"]);
  });

  test("too many attempts and a dead connection each say what to do", async () => {
    view = "limited";
    expect((await mount()).textContent).toContain(en.limited);
    act(() => unmount?.());
    view = "unreachable";
    expect((await mount()).textContent).toContain(en.unreachable);
  });

  test("an error Meta reports before the start answered is recorded after it, so the gateway can charge it to that attempt", async () => {
    let answerStart: (value: LinkStart) => void = () => {};
    const slowStart = {
      ...api,
      start: () => {
        calls.push("start");
        return new Promise<LinkStart>((resolve) => {
          answerStart = resolve;
        });
      },
    };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<ConnectLinkLanding copy={en} api={slowStart} readToken={() => "tok"} forgetToken={() => {}} loadSdk={async () => sdk} />),
    );
    unmount = () => root.unmount();
    await settle();
    await click(host);
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_code: "3441067", session_id: "f34b51d" } }),
        }),
      );
    });
    expect(events).toEqual([]);
    await act(async () => answerStart(start));
    await settle();
    expect(events).toMatchObject([{ event: "ERROR", errorCode: "3441067", sessionId: "f34b51d" }]);
  });

  test("Meta's session events are recorded; anything else posted to the page is not", async () => {
    await mount();
    const post = (origin: string) =>
      act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin,
            data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "QR" } }),
          }),
        );
      });
    await post("https://evil-facebook.com");
    await post("https://www.facebook.com");
    expect(events).toEqual([{ event: "CANCEL", currentStep: "QR" }]);
  });
});
