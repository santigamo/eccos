import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The admin's side of a connection link: its dialog on /numbers. */

GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ConnectLinkPanel } = await import("../src/components/dashboard/connect-link-dialog");
const { LocaleProvider } = await import("../src/i18n/context");
const { registerStepUpPrompt, settleStepUp } = await import("../src/lib/step-up");
import type { Locale } from "../src/i18n/locales";

type Load = NonNullable<Parameters<typeof ConnectLinkPanel>[0]["load"]>;
const URL_1 = "http://localhost:3000/connect#0123456789abcdef.first";
const URL_2 = "http://localhost:3000/connect#0123456789abcdef.second";
const pending = { state: "pending" as const, expiresAt: 1, connectedPhone: null, creatorUserId: "user-1" };

let unmount: (() => void) | null = null;
let unregisterStepUp: (() => void) | null = null;

afterEach(() => {
  unregisterStepUp?.();
  unregisterStepUp = null;
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));

async function mount(
  load: (fresh: boolean) => unknown,
  options?: { onConnectSelf?: () => void; locale?: Locale },
) {
  const asked: boolean[] = [];
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const seam = (async ({ data }: { data: { fresh: boolean } }) => {
    asked.push(data.fresh);
    return load(data.fresh);
  }) as unknown as Load;
  const panel = <ConnectLinkPanel load={seam} onConnectSelf={options?.onConnectSelf} />;
  await act(async () =>
    root.render(options?.locale ? <LocaleProvider initial={options.locale}>{panel}</LocaleProvider> : panel),
  );
  unmount = () => root.unmount();
  await settle();
  return asked;
}

function captureClipboard() {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
  return copied;
}

function mockStepUp(answer: () => boolean) {
  const shown: string[] = [];
  unregisterStepUp = registerStepUpPrompt((reason) => {
    if (!reason) return;
    shown.push(reason);
    queueMicrotask(() => settleStepUp(answer()));
  });
  return shown;
}

const button = (label: string) =>
  [...document.body.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement;

describe("ConnectLinkPanel", () => {
  test("shows a fresh link ready to copy, with its status", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    const asked = await mount(() => ({ ok: true, data: { link: pending, url: URL_1 } }));
    expect(asked).toEqual([false]);
    expect(document.body.textContent).toContain(URL_1);
    expect(document.body.textContent).toContain("Not opened yet");
    await act(async () => button("Copy link").click());
    await settle();
    expect(copied).toEqual([URL_1]);
    expect(button("Copied")).toBeDefined();
  });

  test("an existing link shows its status but cannot be copied again", async () => {
    await mount(() => ({ ok: true, data: { link: { ...pending, state: "opened" }, url: null } }));
    expect(document.body.textContent).toContain("Opened, not finished");
    expect(document.body.textContent).toContain(
      "This link was sent already. Make a new one to get its address again; the old one stops working.",
    );
    // No dead Copy button: making a new link is the one thing left, so it is the primary action.
    expect(button("Copy link")).toBeUndefined();
    expect(button("New link").className).toContain("bg-primary");
  });

  test("a second click while a request is out does not ask twice", async () => {
    let release: (value: unknown) => void = () => {};
    const asked = await mount((fresh) =>
      fresh
        ? new Promise((resolve) => {
            release = resolve;
          })
        : { ok: true, data: { link: pending, url: URL_1 } },
    );
    await act(async () => {
      button("New link").click();
      button("New link").click();
    });
    await act(async () => release({ ok: true, data: { link: pending, url: URL_2 } }));
    await settle();
    expect(asked).toEqual([false, true]);
  });

  test("a used link reads as connected, with the number", async () => {
    await mount(() => ({
      ok: true,
      data: { link: { state: "connected", expiresAt: 1, connectedPhone: "+34 600 000 222" }, url: null },
    }));
    expect(document.body.textContent).toContain("Connected +34 600 000 222");
  });

  test("New link asks for a replacement and shows the new address", async () => {
    const asked = await mount((fresh) => ({ ok: true, data: { link: pending, url: fresh ? URL_2 : URL_1 } }));
    await act(async () => button("New link").click());
    await settle();
    expect(asked).toEqual([false, true]);
    expect(document.body.textContent).toContain(URL_2);
    expect(document.body.textContent).not.toContain(URL_1);
  });

  test("a role that may not connect gets the refusal, and nothing to copy", async () => {
    await mount(() => ({ ok: false, kind: "forbidden", reason: "missing-permission", error: "no" }));
    expect(document.body.querySelector('[role="alert"]')).not.toBeNull();
    expect(button("Copy link")).toBeUndefined();
  });

  test("without two-factor enrolled, explains it is only for someone else before opening setup", async () => {
    const copied = captureClipboard();
    let answer = false;
    const shown = mockStepUp(() => answer);
    let selfClicks = 0;
    let calls = 0;
    const asked = await mount(
      () =>
        ++calls === 1
          ? { ok: false, kind: "forbidden", reason: "totp-required", error: "totp" }
          : { ok: true, data: { link: pending, url: URL_1 } },
      {
        onConnectSelf: () => {
          selfClicks += 1;
        },
      },
    );

    // Opening the dialog never ambushes the customer with the two-factor sheet or an error banner.
    expect(asked).toEqual([false]);
    expect(shown).toEqual([]);
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
    expect(document.body.textContent).toContain("Connecting your own number?");
    expect(document.body.textContent).toContain("You do not need two-factor authentication for that.");
    expect(document.body.textContent).not.toContain("—");

    // Direct way out: continue here, or copy the console address (not a bearer token) for another device.
    await act(async () => button("Connect here").click());
    expect(selfClicks).toBe(1);

    await act(async () => button("Copy page address").click());
    await settle();
    expect(copied).toEqual(["http://localhost:3000/numbers"]);
    expect(button("Copied")).toBeDefined();

    // Declining two-factor setup keeps the calm screen and does not retry.
    await act(async () => button("Set up two-factor").click());
    await settle();
    expect(shown).toEqual(["totp-required"]);
    expect(asked).toEqual([false]);
    expect(document.body.querySelector('[role="alert"]')).toBeNull();

    // Completing two-factor setup retries and shows the masked bearer link.
    answer = true;
    await act(async () => button("Set up two-factor").click());
    await settle();
    expect(shown).toEqual(["totp-required", "totp-required"]);
    expect(asked).toEqual([false, false]);
    expect(document.body.textContent).toContain(URL_1);
    expect(document.body.querySelector("[data-avisso-mask]")?.textContent).toContain(URL_1);
  });

  test("with stale two-factor, asks for a code only when the operator chooses to proceed", async () => {
    const shown = mockStepUp(() => true);
    let calls = 0;
    const asked = await mount(() =>
      ++calls === 1
        ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "reauth" }
        : { ok: true, data: { link: pending, url: URL_1 } },
    );

    expect(shown).toEqual([]);
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
    expect(document.body.textContent).toContain("You do not need a two-factor code for that.");
    expect(document.body.textContent).toContain("needs your two-factor code again");

    await act(async () => button("Confirm with code").click());
    await settle();
    expect(shown).toEqual(["reauth-required"]);
    expect(asked).toEqual([false, false]);
    expect(document.body.textContent).toContain(URL_1);
  });

  test("New link with stale two-factor asks for the code at once and keeps the current link on screen", async () => {
    let answer = false;
    const shown = mockStepUp(() => answer);
    let freshCalls = 0;
    const asked = await mount((fresh) => {
      if (!fresh) return { ok: true, data: { link: { ...pending, state: "opened" }, url: null } };
      return ++freshCalls < 3
        ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "reauth" }
        : { ok: true, data: { link: pending, url: URL_2 } };
    });

    await act(async () => button("New link").click());
    await settle();
    expect(shown).toEqual(["reauth-required"]);
    expect(document.body.textContent).not.toContain("Connecting your own number?");
    expect(document.body.textContent).toContain("Opened");

    answer = true;
    await act(async () => button("New link").click());
    await settle();
    expect(shown).toEqual(["reauth-required", "reauth-required"]);
    expect(asked).toEqual([false, true, true, true]);
    expect(document.body.textContent).toContain(URL_2);
  });

  test("renders the Italian step-up copy and localized Copy feedback", async () => {
    const copied = captureClipboard();
    await mount(() => ({ ok: false, kind: "forbidden", reason: "totp-required", error: "totp" }), {
      onConnectSelf: () => {},
      locale: "it",
    });

    expect(document.body.textContent).toContain("Stai collegando il tuo numero?");
    expect(button("Collega qui")).toBeDefined();
    expect(button("Configura verifica in due passaggi")).toBeDefined();

    await act(async () => button("Copia indirizzo della pagina").click());
    await settle();
    expect(copied).toEqual(["http://localhost:3000/numbers"]);
    expect(button("Copiato")).toBeDefined();
  });
});
