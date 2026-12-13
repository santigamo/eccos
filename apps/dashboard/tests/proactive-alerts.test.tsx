import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";

/** The proactive alert banners (eccos-vocc.14): what each says in each language, where it leads, and dismissing it. */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; search?: Record<string, string>; className?: string; children: ReactNode }) => (
    <a href={`${props.to}?${new URLSearchParams(props.search ?? {})}`}>{props.children}</a>
  ),
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ProactiveAlerts } = await import("../src/components/dashboard/proactive-alerts");
const { LocaleProvider } = await import("../src/i18n/context");
const { alertLink, alertPlaybook, COPILOT_EVENT, validateAlertRef } = await import("../src/lib/proactive-alerts");
const { PLAYBOOKS } = await import("@eccos/copilot-playbooks");

const T = Date.UTC(2026, 11, 1, 9);
const alert = (overrides: Partial<ProactiveAlert>): ProactiveAlert => ({
  category: "send_blocked",
  wabaId: "1001",
  phoneNumberId: "2002",
  displayPhoneNumber: "+34 612 345 678",
  code: "10",
  raisedAt: T,
  ...overrides,
});

const ALL: ProactiveAlert[] = [
  alert({}),
  alert({ category: "access_denied", code: "131005" }),
  alert({ category: "webhook_failing", code: null }),
  alert({ category: "waba_disconnected", code: "partner_removed" }),
  alert({ category: "connect_failed", wabaId: null, phoneNumberId: null, displayPhoneNumber: null, code: "3441067" }),
];

let unmount: (() => void) | null = null;

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

async function mount(
  alerts: ProactiveAlert[],
  { copilot = false, locale = "en", dismiss = async () => true }: { copilot?: boolean; locale?: "en" | "es" | "it" | "pt"; dismiss?: (a: ProactiveAlert) => Promise<boolean> } = {},
) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <LocaleProvider initial={locale}>
        <ProactiveAlerts alerts={alerts} copilot={copilot} dismiss={dismiss} />
      </LocaleProvider>,
    ),
  );
  unmount = () => root.unmount();
  return host;
}

const titles = (host: HTMLElement) => [...host.querySelectorAll("[data-alert] p.font-semibold")].map((p) => p.textContent);

describe("the banner", () => {
  test.each([
    ["en", "Meta is refusing messages from +34 612 345 678", "Your tool is not receiving messages", "How to fix it"],
    ["es", "Meta rechaza los mensajes de +34 612 345 678", "Tu herramienta no recibe los mensajes", "Cómo arreglarlo"],
    ["it", "Meta rifiuta i messaggi di +34 612 345 678", "Il tuo strumento non riceve i messaggi", "Come risolvere"],
    ["pt", "A Meta está recusando as mensagens de +34 612 345 678", "Sua ferramenta não está recebendo as mensagens", "Como resolver"],
  ] as const)("speaks %s", async (locale, blocked, webhook, action) => {
    const host = await mount(ALL, { locale });
    expect(titles(host)).toHaveLength(5);
    expect(titles(host)[0]).toBe(blocked);
    expect(titles(host)[2]).toBe(webhook);
    expect(host.querySelector("a")?.textContent).toBe(action);
    expect(host.querySelector("button[aria-label]")?.getAttribute("aria-label")).not.toBe("");
  });

  test("a send block reads Meta's reason and leads to the number's fix", async () => {
    const host = await mount([alert({ code: "131042" })]);
    expect(host.textContent).toContain("Meta found a problem with this account's payment method. (#131042)");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/numbers?wabaId=1001&test=2002");
  });

  test("each alert leads to its fix or its evidence", () => {
    expect(ALL.map((a) => alertLink(a))).toEqual([
      { to: "/numbers", search: { wabaId: "1001", test: "2002" } },
      { to: "/messages", search: { wabaId: "1001", status: "failed" } },
      { to: "/deliveries", search: { wabaId: "1001", status: "failed" } },
      { to: "/numbers", search: { wabaId: "1001" } },
      { to: "/numbers", search: {} },
    ]);
  });

  test("an alert without a number names none", async () => {
    const host = await mount([alert({ category: "waba_disconnected", displayPhoneNumber: null })], { locale: "es" });
    expect(titles(host)).toEqual(["tu número está desconectado"]);
  });
});

describe("the copilot", () => {
  test("is offered only while it is on, and only where a playbook entry fits", async () => {
    expect((await mount(ALL)).textContent).not.toContain("Ask the copilot");
    act(() => unmount?.());
    const host = await mount(ALL, { copilot: true });
    const offered = [...host.querySelectorAll("[data-alert]")].filter((el) => el.textContent?.includes("Ask the copilot"));
    expect(offered.map((el) => el.getAttribute("data-alert"))).toEqual(["send_blocked", "access_denied", "connect_failed"]);
  });

  test("opens on the alert's playbook entry", async () => {
    const host = await mount([alert({ code: "368" })], { copilot: true });
    const asked: unknown[] = [];
    window.addEventListener(COPILOT_EVENT, (event) => asked.push((event as CustomEvent).detail));
    const button = [...host.querySelectorAll("button")].find((b) => b.textContent === "Ask the copilot") as HTMLButtonElement;
    await act(async () => button.click());
    expect(asked).toEqual([{ playbook: "restricted" }]);
  });

  test("every playbook an alert names exists", () => {
    const ids = new Set(PLAYBOOKS.map((entry) => entry.id));
    const named = [...ALL, alert({ code: "131042" }), alert({ code: "2593184" }), alert({ code: "131031" })].map(alertPlaybook);
    for (const id of named) if (id) expect(ids.has(id)).toBe(true);
  });
});

describe("dismissing", () => {
  const close = (host: HTMLElement) => host.querySelector("button[aria-label='Dismiss']") as HTMLButtonElement;

  test("hides the alert and tells the gateway which raise", async () => {
    const dismissed: ProactiveAlert[] = [];
    const host = await mount(ALL.slice(0, 2), {
      dismiss: async (a) => {
        dismissed.push(a);
        return true;
      },
    });
    await act(async () => close(host).click());
    expect(dismissed).toEqual([ALL[0]]);
    expect(titles(host)).toEqual(["Meta denies access to +34 612 345 678"]);
  });

  test("a dismiss that did not reach the gateway shows the alert again", async () => {
    const host = await mount([ALL[0]], { dismiss: async () => false });
    await act(async () => close(host).click());
    expect(titles(host)).toHaveLength(1);
    act(() => unmount?.());
    const failing = await mount([ALL[0]], { dismiss: () => Promise.reject(new Error("down")) });
    await act(async () => close(failing).click());
    expect(titles(failing)).toHaveLength(1);
  });

  test("the server takes only a well-formed reference", () => {
    expect(validateAlertRef({ category: "send_blocked", wabaId: "1001", raisedAt: T })).toEqual({
      category: "send_blocked",
      wabaId: "1001",
      raisedAt: T,
    });
    expect(validateAlertRef({ category: "connect_failed", wabaId: null, raisedAt: T }).wabaId).toBeNull();
    expect(() => validateAlertRef({ category: "spam", wabaId: "1001", raisedAt: T })).toThrow("invalid category");
    expect(() => validateAlertRef({ category: "send_blocked", wabaId: "1001", raisedAt: "soon" })).toThrow("invalid raisedAt");
    expect(() => validateAlertRef({ category: "send_blocked", raisedAt: T })).toThrow("invalid wabaId");
  });
});
