import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The proactive alert banners (eccos-vocc.14): what each says in each language, where it leads, and dismissing it. */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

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
const { alertLink, alertPlaybook, validateAlertRef } = await import("../src/lib/proactive-alerts");
const { PLAYBOOKS } = await import("@eccos/copilot-playbooks");
const { resetCopilotModule, startCopilot } = await import("../src/lib/copilot");
const { copilot } = await import("../src/messages/copilot");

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
  resetCopilotModule();
  delete window.Avisso;
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

async function mount(
  alerts: ProactiveAlert[],
  {
    locale = "en",
    dismiss = async () => true,
  }: { locale?: "en" | "es" | "it" | "pt"; dismiss?: ((a: ProactiveAlert) => Promise<boolean>) | null } = {},
) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <LocaleProvider initial={locale}>
        <ProactiveAlerts alerts={alerts} dismiss={dismiss} />
      </LocaleProvider>,
    ),
  );
  unmount = () => root.unmount();
  return host;
}

const titles = (host: HTMLElement) => [...host.querySelectorAll("[data-alert] p.font-semibold")].map((p) => p.textContent);

describe("the banner", () => {
  test.each([
    ["en", "Meta is refusing messages from +34 612 345 678", "Your tool is not receiving messages", "How to fix it", "Alerts"],
    ["es", "Meta rechaza los mensajes de +34 612 345 678", "Tu herramienta no recibe los mensajes", "Cómo arreglarlo", "Avisos"],
    ["it", "Meta rifiuta i messaggi di +34 612 345 678", "Il tuo strumento non riceve i messaggi", "Come risolvere", "Avvisi"],
    ["pt", "A Meta está recusando as mensagens de +34 612 345 678", "Sua ferramenta não está recebendo as mensagens", "Como resolver", "Alertas"],
  ] as const)("speaks %s, as one labelled region", async (locale, blocked, webhook, action, label) => {
    const host = await mount(ALL, { locale });
    expect(titles(host)).toHaveLength(5);
    expect(titles(host)[0]).toBe(blocked);
    expect(titles(host)[2]).toBe(webhook);
    expect(host.querySelector("a")?.textContent).toBe(action);
    expect(host.querySelector("section")?.getAttribute("aria-label")).toBe(label);
    expect(host.querySelector("[role='status']")).toBeNull();
  });

  test("a failed connection points to Numbers and says what it shows there", async () => {
    const host = await mount([ALL[4] as ProactiveAlert]);
    expect(host.textContent).toContain("Try again from Numbers: if Meta shows the error, Eccos shows how to fix it.");
    expect(host.querySelector("a")?.textContent).toBe("Open Numbers");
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

  test("a billing alert names the portfolio that owns the account, once Meta has said; a restriction never does", async () => {
    const ownerBusiness = { id: "900100200", name: "Example Group" };
    const denied = await mount([alert({ category: "access_denied", code: "131005", ownerBusiness })], { locale: "es" });
    expect(denied.textContent).toContain(
      "Arregla la facturación en el portfolio Example Group (ID 900100200), el propietario de esta cuenta de WhatsApp.",
    );
    unmount?.();
    const unnamed = await mount([alert({ code: "10", ownerBusiness: { id: "900100200", name: null } })]);
    expect(unnamed.textContent).toContain("Fix the billing in the portfolio with ID 900100200, the one that owns this WhatsApp account.");
    unmount?.();
    const unknown = await mount([alert({ code: "10" }), alert({ code: "131031", ownerBusiness, raisedAt: 2 })]);
    expect(unknown.textContent).not.toContain("portfolio");
  });

  test("an alert without a number names none", async () => {
    const host = await mount([alert({ category: "waba_disconnected", displayPhoneNumber: null })], { locale: "es" });
    expect(titles(host)).toEqual(["tu número está desconectado"]);
  });

  test.each([
    ["en", "Open the WhatsApp Business app or reconnect the number to resume.", "Open the WhatsApp Business app or reconnect the number in Eccos to resume."],
    ["es", "Abre la app WhatsApp Business o vuelve a conectar el número para seguir.", "Abre la app WhatsApp Business o vuelve a conectar el número en Eccos para seguir."],
    ["it", "Apri l'app WhatsApp Business o ricollega il numero per riprendere.", "Apri l'app WhatsApp Business o ricollega il numero in Eccos per riprendere."],
    ["pt", "Abra o app WhatsApp Business ou reconecte o número para continuar.", "Abra o app WhatsApp Business ou reconecte o número no Eccos para continuar."],
  ] as const)("coexistence_lapsed differentiates banner and mail copy in %s", async (locale, bannerLine, mailLine) => {
    const { mail } = await import("../src/messages/mail");
    const host = await mount([alert({ category: "waba_disconnected", code: "coexistence_lapsed" })], { locale });
    expect(host.textContent).toContain(bannerLine);
    expect(mail[locale].funnel.alert.situation.waba_disconnected("+34 612 345 678", "coexistence_lapsed")).toContain(mailLine);
    expect(mail[locale].funnel.alert.situation.waba_disconnected("+34 612 345 678", "partner_removed")).not.toContain("WhatsApp Business");
  });
});

/** The Avisso loader as E4's tests fake it: the script loads, then `onReady` says whether the copilot can open. */
function loadCopilot(ready: boolean) {
  const avisso = { identify: mock(), copilot: mock(), open: mock(), reset: mock() };
  const appended: Node[] = [];
  const append = document.head.appendChild;
  document.head.appendChild = ((node: Node) => {
    appended.push(node);
    return node;
  }) as typeof document.head.appendChild;
  try {
    startCopilot({ scriptUrl: "https://widget.avisso.test/widget.js", websiteToken: "wt_test", identify: { id: "user_1", hash: "h" } }, "en", "org-shown");
  } finally {
    document.head.appendChild = append;
  }
  window.Avisso = avisso as unknown as typeof window.Avisso;
  act(() => void appended[0]?.dispatchEvent(new Event("load")));
  const options = avisso.copilot.mock.calls.at(-1)?.[0] as { onReady: (state: { copilot: boolean }) => void };
  act(() => options.onReady({ copilot: ready }));
  return avisso;
}

describe("the copilot", () => {
  const ask = (host: HTMLElement) => [...host.querySelectorAll("button")].find((b) => b.textContent === copilot.en.ask);

  test("sits beside each alert's action once its widget is ready, and opens it", async () => {
    const avisso = loadCopilot(true);
    const host = await mount(ALL.slice(0, 2));
    const asks = [...host.querySelectorAll("[data-alert] button")].filter((b) => b.textContent === copilot.en.ask);
    expect(asks).toHaveLength(2);
    expect(asks[0]?.previousElementSibling?.tagName).toBe("A");
    await act(async () => (asks[0] as HTMLButtonElement).click());
    expect(avisso.open.mock.calls).toEqual([[{ copilot: true }]]);
  });

  test("is not there without the copilot", async () => {
    expect(ask(await mount(ALL))).toBeUndefined();
    act(() => unmount?.());
    loadCopilot(false);
    expect(ask(await mount(ALL))).toBeUndefined();
  });
});

describe("the copilot's playbook", () => {
  test("every entry an alert names exists", () => {
    const ids = new Set(PLAYBOOKS.map((entry) => entry.id));
    const named = [...ALL, alert({ code: "131042" }), alert({ code: "2593184" }), alert({ code: "131031" })].map(alertPlaybook);
    for (const id of named) if (id) expect(ids.has(id)).toBe(true);
  });
});

describe("dismissing", () => {
  const close = (host: HTMLElement) => host.querySelector("button[aria-label='Dismiss']") as HTMLButtonElement;

  test("is not offered to a member who may not operate", async () => {
    const host = await mount(ALL, { dismiss: null });
    expect(host.querySelector("button")).toBeNull();
    expect(titles(host)).toHaveLength(5);
  });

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
