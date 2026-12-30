import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { type ReactNode, StrictMode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The connect wizard in a real DOM: start, the live map, connected, and every
 * route to a fix card (Meta's code, a close at the QR step, a quiet close).
 * Meta's SDK and the server functions are stubbed as in connect-dialog-dom.
 */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const gateway = await import("../src/server/gateway");
const real = {
  getEmbeddedSignupConfig: gateway.getEmbeddedSignupConfig as () => Promise<unknown>,
  startConnect: gateway.startConnect as (input?: unknown) => Promise<unknown>,
  exchangeConnectCode: gateway.exchangeConnectCode as (input: unknown) => Promise<unknown>,
  recordConnectSessionEvent: gateway.recordConnectSessionEvent as (input: unknown) => Promise<unknown>,
  getConnectReadiness: gateway.getConnectReadiness as () => Promise<unknown>,
  getAccountResources: gateway.getAccountResources as () => Promise<unknown>,
  sendTemplateTest: gateway.sendTemplateTest as (input: unknown) => Promise<unknown>,
  getOutboundMessage: gateway.getOutboundMessage as (input: unknown) => Promise<unknown>,
  listOutbound: gateway.listOutbound as (input: unknown) => Promise<unknown>,
};
let stubs = { ...real };
mock.module("../src/server/gateway", () => ({
  ...gateway,
  getEmbeddedSignupConfig: () => stubs.getEmbeddedSignupConfig(),
  startConnect: (input?: unknown) => stubs.startConnect(input),
  exchangeConnectCode: (input: unknown) => stubs.exchangeConnectCode(input),
  recordConnectSessionEvent: (input: unknown) => stubs.recordConnectSessionEvent(input),
  getConnectReadiness: () => stubs.getConnectReadiness(),
  getAccountResources: () => stubs.getAccountResources(),
  sendTemplateTest: (input: unknown) => stubs.sendTemplateTest(input),
  getOutboundMessage: (input: unknown) => stubs.getOutboundMessage(input),
  listOutbound: (input: unknown) => stubs.listOutbound(input),
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ConnectWizard } = await import("../src/components/connect-wizard/connect-wizard");
const { SelfTest } = await import("../src/components/connect-wizard/self-test");
const { resetConnectGuards } = await import("../src/components/dashboard/use-embedded-signup");
const { connectFlow } = await import("../src/messages/connect-flow");
const { LocaleProvider } = await import("../src/i18n/context");
type Locale = import("../src/i18n/locales").Locale;

type LoginCallback = (response: { authResponse?: { code?: string } | null }) => void;

const exchanged = (over: Record<string, unknown> = {}) => ({
  ok: true,
  data: {
    ok: true,
    waba_id: "100",
    phone_number_id: "200",
    display_phone_number: "+34 612 345 678",
    connected: [{ waba_id: "100", phone_number_id: "200", display_phone_number: "+34 612 345 678" }],
    status: "active",
    ...over,
  },
});

const resourcesWith = (suspect: boolean) => ({
  ok: true,
  data: { wabas: [{ wabaId: "100", phones: [{ phoneNumberId: "200" }], capabilities: { send: { suspect } } }] },
});

/** The test send as the outbound log reads it, with Meta's receipts so far. */
const outbound = (trail: Record<string, unknown>[], status = "sent", error: string | null = null) => ({
  id: 1,
  transport_message_id: "wamid.TEST",
  recipient: "34699000111",
  phone_number_id: "200",
  request: "{}",
  status,
  error,
  created_at: Date.now(),
  trail: trail.map((event) => ({ deliveryStatus: null, deliveryAttempts: null, ...event })),
});

let unmount: (() => void) | null = null;
let navigated: string[] = [];
let loginCallback: LoginCallback | null = null;
let loginCalls = 0;
let popup: { closed: boolean } | null = null;
const originalOpen = window.open;

let tracked: [string, unknown][] = [];

beforeEach(() => {
  resetConnectGuards();
  tracked = [];
  (window as unknown as { umami: unknown }).umami = { track: (name: string, data: unknown) => tracked.push([name, data]) };
  navigated = [];
  loginCallback = null;
  loginCalls = 0;
  popup = { closed: false };
  stubs = {
    ...real,
    getEmbeddedSignupConfig: async () => ({ ok: true, data: { appId: "app", configId: "cfg", graphVersion: "v25.0" } }),
    startConnect: async () => ({
      ok: true,
      data: { state: "state-1", url: "https://gateway.test/connect", expiresAt: Date.now() + 60_000 },
    }),
    exchangeConnectCode: async () => exchanged(),
    recordConnectSessionEvent: async () => ({ ok: true }),
    getConnectReadiness: async () => ({ ok: true, data: { ready: true } }),
    getAccountResources: async () => resourcesWith(false),
    sendTemplateTest: async () => ({ ok: true, data: { ok: true, messageId: "wamid.TEST" } }),
    getOutboundMessage: async () => ({ ok: true, data: outbound([{ type: "delivered", at: Date.now(), errorCode: null }]) }),
    listOutbound: async () => ({ ok: true, data: [] }),
  };
  window.open = (() => popup) as unknown as typeof window.open;
  (window as unknown as { FB: unknown }).FB = {
    init: () => {},
    login: (cb: LoginCallback) => {
      loginCalls += 1;
      loginCallback = cb;
      window.open("https://www.facebook.com/", "_blank");
    },
  };
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
  window.open = originalOpen;
  delete (window as unknown as { FB?: unknown }).FB;
  delete (window as unknown as { umami?: unknown }).umami;
});

afterAll(async () => {
  stubs = { ...real };
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  unmount = () => root.unmount();
  await settle();
  return host;
}

const wizard = ({ locale = "en", ...props }: Partial<Parameters<typeof ConnectWizard>[0]> & { locale?: Locale } = {}) =>
  mount(
    <LocaleProvider initial={locale}>
      <ConnectWizard navigate={(path) => navigated.push(path)} abandonDelayMs={10} popupWatchdogMs={3_000} {...props} />
    </LocaleProvider>,
  );

function control(host: HTMLElement, text: string): HTMLElement {
  const found = [...host.querySelectorAll<HTMLElement>("button, a, label")].find((el) => el.textContent?.includes(text));
  if (!found) throw new Error(`no control "${text}" in: ${host.textContent}`);
  return found;
}
const press = (host: HTMLElement, text: string) => act(async () => control(host, text).click());
async function type(host: HTMLElement, value: string) {
  const input = host.querySelector<HTMLInputElement>('input[type="tel"]');
  if (!input) throw new Error("no phone field");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const heading = (host: HTMLElement) => host.querySelector("h2")?.textContent ?? "";
const progress = (host: HTMLElement) => host.querySelector("p")?.textContent ?? "";

/** Post a session message as Meta's window. */
const post = (event: string, data: Record<string, unknown> = {}) =>
  act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://www.facebook.com",
        source: popup as unknown as MessageEventSource,
        data: JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", event, data }),
      }),
    );
  });

/** Pick a path on the start screen and open Meta. */
async function openMeta(host: HTMLElement, path: "business-app" | "new-number" = "business-app") {
  if (path === "new-number") await press(host, "It's a new number");
  await press(host, "Open Meta");
  await settle();
}

/** Meta's window reports `code`, then closes. */
async function reported(code: string, host?: HTMLElement) {
  const mounted = host ?? (await wizard());
  await openMeta(mounted);
  await post("ERROR", { error_code: code, session_id: "f34b51d" });
  await act(async () => loginCallback?.({ authResponse: null }));
  await settle();
  return mounted;
}

/** A customer's cancel: Meta posts CANCEL, then its window closes with no code. */
async function closedQuietly(step?: string) {
  const host = await wizard();
  await openMeta(host);
  await post("CANCEL", step ? { current_step: step } : {});
  await act(async () => loginCallback?.({ authResponse: null }));
  await settle();
  return host;
}

describe("start", () => {
  test("one screen: what to have, where the number is, Open Meta", async () => {
    const host = await wizard();
    expect(progress(host)).toBe("Step 1 of 4 · Start");
    expect(heading(host)).toBe("Connect your WhatsApp");
    expect(host.textContent).toContain("Your Facebook");
    expect(control(host, "In WhatsApp Business").getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).not.toContain("the app stops working");
    await press(host, "It's a new number");
    expect(host.textContent).toContain("If it's on WhatsApp, the app stops working.");
    expect(loginCalls).toBe(0);
  });

  test("on a phone it suggests a computer (hidden from sm up)", async () => {
    const host = await wizard();
    const row = [...host.querySelectorAll("div")].find((d) => d.textContent?.startsWith("Better on a computer"));
    expect(row?.className).toContain("sm:hidden");
    expect(host.textContent).toContain("Copy link");
  });

  test("regular WhatsApp opens its guide before Meta, and the fix opens Meta on the Business app path", async () => {
    const host = await wizard();
    await press(host, "It's a new number");
    await press(host, "I have regular WhatsApp");
    expect(heading(host)).toBe("Move to WhatsApp Business first");
    let options: unknown;
    (window as unknown as { FB: { login: unknown } }).FB.login = (cb: LoginCallback, opts: unknown) => {
      loginCallback = cb;
      options = opts;
    };
    act(() => control(host, "Done, open Meta").click());
    expect(JSON.stringify(options)).toContain("whatsapp_business_app_onboarding");
  });

  test("the regular-WhatsApp card cannot open Meta where the start screen could not", async () => {
    const host = await wizard({ closed: true });
    await press(host, "I have regular WhatsApp");
    await press(host, "Done, open Meta");
    expect(loginCalls).toBe(0);
    expect(progress(host)).toBe("Step 1 of 4 · Start");
  });

  test("a closed workspace cannot open Meta, and a role that may not connect is told so", async () => {
    const shut = await wizard({ closed: true });
    expect((control(shut, "Open Meta") as HTMLButtonElement).disabled).toBe(true);
    act(() => unmount?.());
    const member = await wizard({ blocked: "missing-permission" });
    expect(member.textContent).toContain("Your role in this workspace does not allow this");
    expect((control(member, "Open Meta") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the checklist before Meta", () => {
  const checks = (host: HTMLElement) => [...host.querySelectorAll('[role="radiogroup"]')];
  const answer = (host: HTMLElement, row: number, value: string) =>
    act(async () => checks(host)[row]?.querySelector<HTMLInputElement>(`input[value="${value}"]`)?.click());

  test("five checks on the Business app path, none on a new number, and Open Meta never waits for them", async () => {
    const host = await wizard();
    const groups = checks(host);
    expect(groups.map((group) => document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent)).toEqual([
      "My Facebook is admin of the business portfolio",
      "WhatsApp Business is up to date",
      "Meta Business Agent is off in the app",
      "The number is not linked to a Facebook Page",
      "The number is not with another provider",
    ]);
    expect(groups.every((group) => group.querySelectorAll('input[type="radio"]').length === 3)).toBe(true);
    expect((control(host, "Open Meta") as HTMLButtonElement).disabled).toBe(false);
    await press(host, "It's a new number");
    expect(checks(host)).toHaveLength(0);
  });

  const sent = () => tracked.filter(([name]) => name === "es_checklist");

  test("the answers go out as one event when Meta opens, unanswered ones as skipped", async () => {
    const host = await wizard();
    await answer(host, 0, "yes");
    await answer(host, 2, "no");
    await answer(host, 3, "unsure");
    await openMeta(host);
    expect(sent()).toEqual([["es_checklist", { admin: "yes", app: "skipped", "meta-ai": "no", page: "unsure", provider: "skipped" }]]);
  });

  test("reopening Meta from the stuck screen or a fix card sends no second event", async () => {
    const quiet = await closedQuietly();
    await press(quiet, "Open Meta again");
    expect(sent()).toHaveLength(1);
    act(() => unmount?.());
    tracked = [];
    resetConnectGuards();
    const host = await reported("3441060");
    await press(host, "Done, open Meta");
    expect(sent()).toHaveLength(1);
  });

  test("the new-number path never sends it, even when it ends on the Business app path", async () => {
    const host = await wizard();
    await openMeta(host, "new-number");
    act(() => unmount?.());
    resetConnectGuards();
    const regular = await wizard();
    await press(regular, "It's a new number");
    await press(regular, "I have regular WhatsApp");
    await press(regular, "Done, open Meta");
    expect(loginCalls).toBe(2);
    expect(sent()).toEqual([]);
  });

  test("while Meta's script loads, the click sends nothing; the click that opens Meta does", async () => {
    stubs.getEmbeddedSignupConfig = async () => {
      throw new Error("offline");
    };
    const host = await wizard();
    stubs.getEmbeddedSignupConfig = async () => ({ ok: true, data: { appId: "app", configId: "cfg", graphVersion: "v25.0" } });
    await openMeta(host);
    expect(host.textContent).toContain("Ready. Click again to open Meta.");
    expect(loginCalls).toBe(0);
    expect(sent()).toEqual([]);
    await openMeta(host);
    expect(loginCalls).toBe(1);
    expect(sent()).toHaveLength(1);
  });

  test("How do I check? opens the blocker's card, which only explains: Back returns with the answers kept", async () => {
    const host = await wizard();
    await answer(host, 2, "unsure");
    const how = [...host.querySelectorAll("button")].filter((el) => el.textContent === "How do I check?");
    expect(how).toHaveLength(2);
    await act(async () => how[0]?.click());
    expect(heading(host)).toBe("Disconnect Meta's AI");
    expect(host.textContent).not.toContain("Done, open Meta");
    await press(host, "Back");
    expect(checks(host)[2]?.querySelector<HTMLInputElement>('input[value="unsure"]')?.checked).toBe(true);
    expect(loginCalls).toBe(0);
  });

  test("the other checks explain themselves in place, closed until asked", async () => {
    const host = await wizard();
    const details = [...host.querySelectorAll("details")];
    expect(details.map((el) => el.querySelector("summary")?.textContent)).toEqual(["How do I check?", "How do I check?", "How do I check?"]);
    expect(details.every((el) => !el.open)).toBe(true);
    expect(details[0]?.querySelector("a")?.textContent).toBe("Open Business Settings");
    expect(details[2]?.textContent).toContain("chatbot, CRM, agency");
    await act(async () => control(host, "Get it released").click());
    expect(heading(host)).toBe("Another provider has your number");
    expect(host.textContent).not.toContain("Done, open Meta");
  });

  test("every locale asks the same five", async () => {
    for (const locale of ["es", "it", "pt"] as const) {
      const host = await wizard({ locale });
      expect(checks(host)).toHaveLength(5);
      expect(host.textContent).toContain(connectFlow[locale].start.check.items["meta-ai"].line);
      act(() => unmount?.());
      unmount = null;
    }
  });
});

describe("while Meta's window is open", () => {
  test("a map of Meta's screens with no current step, and the two ways out Meta shows small", async () => {
    const host = await wizard();
    await openMeta(host);
    expect(progress(host)).toBe("Step 2 of 4 · Meta");
    expect(heading(host)).toBe("Keep going in Meta's window");
    expect(host.textContent).toContain("Scan the QR");
    expect(host.querySelector('[aria-current="step"]')).toBeNull();
    expect(host.textContent).toContain("Use an access code instead");
    expect(host.textContent).toContain("Add a new phone number");
  });

  test("the new-number path shows its own screens and no QR tip", async () => {
    const host = await wizard();
    await openMeta(host, "new-number");
    expect(host.textContent).toContain("Enter the code");
    expect(host.textContent).not.toContain("Scan the QR");
    expect(host.textContent).not.toContain("Use an access code instead");
  });

  test("a window behind this one says so; Cancel goes back to start", async () => {
    const host = await wizard({ popupWatchdogMs: 10 });
    document.hasFocus = () => true;
    await openMeta(host);
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 40))));
    expect(host.textContent).toContain("Don't see the window? Look behind this one.");
    await press(host, "Cancel");
    expect(heading(host)).toBe("Connect your WhatsApp");
  });
});

describe("connected", () => {
  test("Meta's code is exchanged, the number shown, and Continue goes on", async () => {
    const onContinue = mock(() => {});
    const host = await wizard({ onContinue });
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(heading(host)).toBe("Your number is connected");
    expect(host.textContent).toContain("+34 612 345 678");
    expect(navigated).toEqual([]);
    await press(host, "Continue");
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  test("with no onContinue it loads /setup; anything short of a clean connect lands on /numbers", async () => {
    const host = await wizard();
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    await press(host, "Continue");
    expect(navigated).toEqual(["/setup"]);
    act(() => unmount?.());
    resetConnectGuards();
    navigated = [];
    stubs.exchangeConnectCode = async () => exchanged({ status: "failed" });
    const failed = await wizard();
    await openMeta(failed);
    await act(async () => loginCallback?.({ authResponse: { code: "code-2" } }));
    await settle();
    expect(navigated).toEqual(["/numbers"]);
  });
});

describe("connected, and Meta may refuse its sends", () => {
  test("a number whose history import Meta refused with #10 says to send a test first", async () => {
    stubs.getAccountResources = async () => resourcesWith(true);
    const host = await wizard();
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(host.textContent).toContain("Meta refused the history import. Send a test before relying on it.");
    expect(host.textContent).toContain("Send me a test WhatsApp");
    await press(host, "Continue");
    expect(navigated).toEqual(["/setup"]);
  });
});

describe("connected: a test WhatsApp to the customer's own mobile", () => {
  async function connected() {
    const host = await wizard();
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    return host;
  }
  const outcomes = () => tracked.filter(([name]) => name === "connect_test_outcome").map(([, data]) => data);

  test("sends Meta's sample to that number, and its delivered receipt says the number works", async () => {
    const sent: unknown[] = [];
    stubs.sendTemplateTest = async (input) => {
      sent.push((input as { data: unknown }).data);
      return { ok: true, data: { ok: true, messageId: "wamid.TEST" } };
    };
    const host = await connected();
    expect(control(host, "Your personal mobile").getAttribute("for")).toBe(host.querySelector('input[type="tel"]')?.id ?? "");
    expect(control(host, "Continue").className).toContain("underline");
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(sent).toEqual([
      expect.objectContaining({ wabaId: "100", phoneNumberId: "200", to: "34699000111", templateName: "hello_world", languageCode: "en_US" }),
    ]);
    expect(host.textContent).toContain("Delivered. Your number works.");
    expect(outcomes()).toEqual([{ result: "delivered" }]);
    expect(host.textContent).not.toContain("Send the test");
    expect(control(host, "Continue").className).not.toContain("underline");
    await press(host, "Continue");
    expect(navigated).toEqual(["/setup"]);
  });

  test("waits for Meta's receipt after the send is accepted", async () => {
    stubs.getOutboundMessage = async () => ({ ok: true, data: outbound([{ type: "sent", at: Date.now(), errorCode: null }]) });
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("Sent. Waiting for it to reach your phone.");
    expect(host.querySelector<HTMLInputElement>('input[type="tel"]')?.disabled).toBe(true);
    expect(outcomes()).toEqual([]);
  });

  test("a number that is not one, or is the business number, is refused before anything is sent", async () => {
    let sends = 0;
    stubs.sendTemplateTest = async () => {
      sends += 1;
      return { ok: true, data: { ok: true, messageId: "wamid.TEST" } };
    };
    const host = await connected();
    await type(host, "12");
    await press(host, "Send the test");
    expect(host.textContent).toContain("Write it with its country code, starting with +.");
    expect(host.querySelector('input[type="tel"]')?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(host.querySelector('input[type="tel"]'));
    await type(host, "612 345 678");
    await press(host, "Send the test");
    expect(host.textContent).toContain("That is the number you just connected. Use your personal one.");
    expect(sends).toBe(0);
  });

  test("Meta's refusal reads in the console's words, never Meta's", async () => {
    stubs.getOutboundMessage = async () => ({
      ok: true,
      data: outbound([{ type: "failed", at: Date.now(), errorCode: "131026" }], "failed", "(#131026) Message undeliverable"),
    });
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("Meta did not deliver it: Recipient cannot receive messages. Check the number and try again.");
    expect(host.textContent).not.toContain("Message undeliverable");
    expect(outcomes()).toEqual([{ result: "undelivered" }]);
    expect(host.querySelector<HTMLInputElement>('input[type="tel"]')?.disabled).toBe(false);
  });

  test("a WABA without Meta's sample template says so and points on", async () => {
    stubs.sendTemplateTest = async () => ({ ok: true, data: { ok: false, code: "template_not_found", detail: "(#132001) Template name does not exist" } });
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("Meta's sample message is missing. Continue to test another way.");
    expect(host.textContent).not.toContain("132001");
    expect(outcomes()).toEqual([{ result: "template_not_found" }]);
  });

  test("a refusal Meta gave no reason for is read from the log: #10 is the credit line, with its fix", async () => {
    stubs.sendTemplateTest = async () => ({ ok: true, data: { ok: false, code: "graph", detail: "(#10) Application does not have permission" } });
    stubs.listOutbound = async () => ({
      ok: true,
      data: [{ ...outbound([], "failed", JSON.stringify({ error: { code: 10, message: "Application does not have permission" } })), transport_message_id: null }],
    });
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("Meta won't let this number send yet");
    expect(host.textContent).toContain("Meta error 10");
    expect(host.textContent).not.toContain("Application does not have permission");
    expect(outcomes()).toEqual([{ result: "graph" }]);
    expect(host.querySelector('input[type="tel"]')).toBeNull();
    expect(host.textContent).not.toContain("Send the test");
    expect((document.activeElement as HTMLElement | null)?.textContent).toContain("Meta won't let this number send yet");
    await press(host, "I fixed it, test again");
    expect(host.textContent).not.toContain("Meta won't let this number send yet");
    const field = host.querySelector<HTMLInputElement>('input[type="tel"]');
    expect(field?.value).toBe("+34 699 000 111");
    expect(document.activeElement).toBe(field);
  });

  test("one press sends once, however fast the second comes", async () => {
    let sends = 0;
    let answer: (value: unknown) => void = () => {};
    stubs.sendTemplateTest = () => {
      sends += 1;
      return new Promise((resolve) => {
        answer = resolve;
      });
    };
    const host = await connected();
    await type(host, "+34 699 000 111");
    const form = host.querySelector("form")!;
    await act(async () => {
      form.requestSubmit();
      form.requestSubmit();
    });
    expect(sends).toBe(1);
    await act(async () => answer({ ok: true, data: { ok: true, messageId: "wamid.TEST" } }));
    await settle();
    expect(host.textContent).toContain("Delivered. Your number works.");
  });

  test("after a refusal the same number can be sent again", async () => {
    let sends = 0;
    stubs.sendTemplateTest = async () => {
      sends += 1;
      return sends === 1 ? { ok: true, data: { ok: false, code: "rate_limited", detail: null } } : { ok: true, data: { ok: true, messageId: "wamid.TEST" } };
    };
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("The workspace has reached its send limit");
    await press(host, "Send the test");
    await settle();
    expect(sends).toBe(2);
    expect(host.textContent).toContain("Delivered. Your number works.");
    expect(host.textContent).not.toContain("send limit");
  });

  test("a receipt that never comes opens the form again to correct the number", async () => {
    stubs.getOutboundMessage = async () => ({ ok: true, data: outbound([]) });
    let sends = 0;
    stubs.sendTemplateTest = async () => {
      sends += 1;
      return { ok: true, data: { ok: true, messageId: `wamid.T${sends}` } };
    };
    const host = await mount(selfTest({ waitMs: 20 }));
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.querySelector<HTMLInputElement>('input[type="tel"]')?.disabled).toBe(true);
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 40))));
    expect(host.textContent).toContain("Meta hasn't confirmed it yet. Check the number and send again.");
    expect(host.querySelector<HTMLInputElement>('input[type="tel"]')?.disabled).toBe(false);
    await type(host, "+34 699 000 112");
    await press(host, "Send the test");
    expect(sends).toBe(2);
  });

  const selfTest = (props: { waitMs?: number; onDelivered?: () => void } = {}) => (
    <LocaleProvider initial="en">
      <SelfTest wabaId="100" phoneNumberId="200" business="+34 612 345 678" onDelivered={props.onDelivered ?? (() => {})} waitMs={props.waitMs} />
    </LocaleProvider>
  );

  test("completes a send under StrictMode's double effects", async () => {
    const delivered = mock(() => {});
    const host = await mount(<StrictMode>{selfTest({ onDelivered: delivered })}</StrictMode>);
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("Delivered. Your number works.");
    expect(delivered).toHaveBeenCalledTimes(1);
  });

  test("a late answer about an earlier send never changes the one awaited now", async () => {
    let answerFirst: (value: unknown) => void = () => {};
    stubs.getOutboundMessage = (input) =>
      (input as { data: { messageId: string } }).data.messageId === "wamid.T1"
        ? new Promise((resolve) => {
            answerFirst = resolve;
          })
        : Promise.resolve({ ok: true, data: outbound([]) });
    let sends = 0;
    stubs.sendTemplateTest = async () => {
      sends += 1;
      return { ok: true, data: { ok: true, messageId: `wamid.T${sends}` } };
    };
    const delivered = mock(() => {});
    const host = await mount(selfTest({ waitMs: 60, onDelivered: delivered }));
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 90))));
    expect(host.textContent).toContain("Meta hasn't confirmed it yet.");
    await press(host, "Send the test");
    await settle();
    await act(async () => answerFirst({ ok: true, data: outbound([{ type: "delivered", at: Date.now(), errorCode: null }]) }));
    await settle();
    expect(host.textContent).toContain("Sent. Waiting for it to reach your phone.");
    expect(delivered).not.toHaveBeenCalled();
    expect(outcomes()).toEqual([]);
  });

  test("the gateway's send limit uses the console's wording", async () => {
    stubs.sendTemplateTest = async () => ({ ok: true, data: { ok: false, code: "rate_limited", detail: null } });
    const host = await connected();
    await type(host, "+34 699 000 111");
    await press(host, "Send the test");
    await settle();
    expect(host.textContent).toContain("The workspace has reached its send limit");
    expect(outcomes()).toEqual([{ result: "rate_limited" }]);
  });

  test("speaks the console's language", async () => {
    const host = await wizard({ locale: "es" });
    await press(host, "Abrir Meta");
    await settle();
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(host.textContent).toContain(connectFlow.es.connected.selfTest.title);
    expect(host.querySelector('input[type="tel"]')?.getAttribute("placeholder")).toBe(connectFlow.es.connected.selfTest.phone.sample);
  });
});

describe("a code Meta reported opens its fix card", () => {
  test.each([
    ["3441060", "Disconnect Meta's AI", "Disconnect AI"],
    ["2655123", "Unlink the Facebook Page", "Remove WhatsApp"],
    ["2655082", "Unlink the Facebook Page", "Remove WhatsApp"],
    ["3441067", "Another provider has your number", "Copy a message"],
    ["2655122", "Unlink the unverified copy", "Linked WhatsApp accounts"],
    ["4563004", "Use a code instead of the QR", "Use an access code instead"],
    ["3441075", "Meta asks for the six-digit PIN", "Two-step verification"],
    ["3441069", "Move to WhatsApp Business first", "See step by step"],
    ["1690114", "Choose the business portfolio you already have", "See step by step"],
  ])("%s", async (code, title, shown) => {
    const host = await reported(code);
    expect(heading(host)).toBe(title);
    expect(document.activeElement?.textContent).toBe(title);
    expect(host.textContent).toContain(shown);
    expect(host.textContent).toContain(`Meta error ${code} · session f34b51d`);
  });

  test("the fix opens Meta again inside the click", async () => {
    const host = await reported("3441060");
    act(() => control(host, "Done, open Meta").click());
    expect(loginCalls).toBe(2);
  });

  test("the AI card: Android by default, iPhone's labels on the toggle, the detail behind one disclosure", async () => {
    const host = await reported("3441060");
    expect(host.textContent).toContain("Response settings");
    expect(host.textContent).not.toContain("Delete your AI agent");
    await press(host, "iPhone");
    expect(host.textContent).toContain("Delete your AI agent");
    const details = host.querySelectorAll("details");
    expect(details).toHaveLength(1);
    expect(details[0]?.open).toBe(false);
    expect(details[0]?.querySelector("summary")?.textContent).toBe("See step by step");
  });

  test("a blocker card links the other ties, and Back returns", async () => {
    const host = await reported("3441060");
    await press(host, "Facebook Page");
    expect(heading(host)).toBe("Unlink the Facebook Page");
    // Meta's references belong to the card Meta's code opened, not to the one linked from it.
    expect(host.textContent).not.toContain("Meta error 3441060");
    await press(host, "Back");
    expect(heading(host)).toBe("Disconnect Meta's AI");
  });

  test("the provider card copies a message to send them", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    });
    const host = await reported("3441067");
    await press(host, "Copy a message");
    await settle();
    expect(copied[0]).toContain("Please release it");
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  test("a code with no card is Meta's report, with a way out", async () => {
    const host = await reported("2655145");
    expect(heading(host)).toBe("Meta has restricted your Facebook account");
    await press(host, "Use another number");
    expect(heading(host)).toBe("Connect your WhatsApp");
  });
});

describe("Meta's window closed without a code", () => {
  test("at the QR step: the access-code card", async () => {
    const host = await closedQuietly("WHATSAPP_BUSINESS_APP_ONBOARDING_QR_CODE");
    expect(heading(host)).toBe("Use a code instead of the QR");
    expect(host.textContent).toContain("Keep WhatsApp Business open on your phone.");
    expect(host.textContent).toContain("Open Meta again");
  });

  test("anywhere else: where did you get stuck, three tiles and the green button", async () => {
    const host = await closedQuietly("ASSET_SELECTION");
    expect(heading(host)).toBe("Where did you get stuck?");
    for (const tile of ["Logging in to Facebook", "The QR code", "Meta refused my number"]) expect(host.textContent).toContain(tile);
    act(() => control(host, "Open Meta again").click());
    expect(loginCalls).toBe(2);
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "reopen" }]);
  });

  test("Meta refused my number asks what Meta said, and each answer opens its card", async () => {
    const host = await closedQuietly();
    await press(host, "Meta refused my number");
    expect(heading(host)).toBe("What did Meta say?");
    expect(host.textContent).toContain("#3441060");
    await press(host, "Number greyed out / Not eligible");
    expect(heading(host)).toBe("Unlink the unverified copy");
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "refused" }]);
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "unverified" }]);
    await press(host, "Back");
    await press(host, "Back");
    expect(heading(host)).toBe("Where did you get stuck?");
  });

  test("the login and QR tiles open their cards", async () => {
    const host = await closedQuietly();
    await press(host, "Logging in to Facebook");
    expect(heading(host)).toBe("Log in to Facebook first");
    expect(host.querySelector('a[href="https://www.facebook.com/"]')).not.toBeNull();
    await press(host, "Back");
    await press(host, "The QR code");
    expect(heading(host)).toBe("Use a code instead of the QR");
  });

  test("something else goes to the founder, saying where", async () => {
    const host = await closedQuietly();
    await press(host, "Something else");
    expect(heading(host)).toBe("Write to me, we'll fix it");
    expect(host.textContent).toContain("Last screen: stuck");
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "other" }]);
    const send = control(host, "Send to Santi") as HTMLAnchorElement;
    expect(send.getAttribute("href")).toStartWith("mailto:santi@eccos.chat?");
  });
});

describe("Eccos lost Meta's window", () => {
  const LOST = "Eccos lost contact with Meta's window";
  const TOLD = connectFlow.en.lost.told;
  const realNow = Date.now;
  const realFocus = document.hasFocus;
  afterEach(() => {
    Date.now = realNow;
    document.hasFocus = realFocus;
  });

  /** Meta's window is reported closed `after` ms after opening, with this page's focus as given and no Meta message. */
  async function lost({ after = 0, focused = true, locale = "en" as Locale } = {}) {
    const host = await wizard({ locale });
    const opened = realNow();
    Date.now = () => opened;
    await press(host, connectFlow[locale].start.open.action);
    await settle();
    Date.now = () => opened + after;
    document.hasFocus = () => focused;
    await act(async () => loginCallback?.({ authResponse: null }));
    Date.now = realNow;
    await settle();
    return host;
  }

  test("a quick close with no Meta message: the window may still be open, did they finish there?", async () => {
    const host = await lost();
    expect(heading(host)).toBe(LOST);
    expect(host.textContent).toContain("It may still be open. If so, you can finish there.");
    expect(host.textContent).toContain("Did you finish in Meta?");
    expect(host.textContent).not.toContain("Nothing changed");
    expect(host.textContent).toContain("Use another number");
  });

  test("Yes, I finished is recorded and gives the next step: repeat it in another browser", async () => {
    const recorded: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input) => {
      recorded.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const copied: string[] = [];
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => void copied.push(text) } });
    try {
      const host = await lost({ after: 2_400 });
      await press(host, "Yes, I finished");
      const title = host.querySelector("h2");
      expect(title?.textContent).toBe(TOLD.title);
      expect(document.activeElement).toBe(title);
      expect(host.textContent).toContain(TOLD.line);
      expect(host.textContent).toContain(TOLD.detail);
      expect(recorded).toContainEqual({ event: "LOST_WINDOW_FINISHED", organizationId: null });
      expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "finished" }]);
      // Its own line to the founder stands in for the one under every other screen.
      expect(host.textContent).not.toContain("Stuck? Write to Santi");
      const copy = control(host, TOLD.copy.action);
      await act(async () => copy.click());
      await settle();
      expect(copied).toEqual([`${window.location.origin}${window.location.pathname}`]);
      expect(copy.textContent).toBe("Copied");
      await press(host, TOLD.back.action);
      expect(heading(host)).toBe(LOST);
      expect(document.activeElement).toBe(host.querySelector("h2"));
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });

  test("if it happens again, the line to Santi carries how soon the window was lost", async () => {
    const host = await lost({ after: 2_400 });
    await press(host, "Yes, I finished");
    await press(host, TOLD.write.action);
    expect(heading(host)).toBe("Write to me, we'll fix it");
    expect(host.textContent).toContain("Lost Meta's window 2.4 s after opening, no Meta message");
    expect(host.textContent).toContain("Last screen: lost-finished");
    await press(host, "Back");
    expect(heading(host)).toBe(TOLD.title);
  });

  test("No, open Meta again opens it inside the click", async () => {
    const host = await lost();
    act(() => control(host, "No, open Meta again").click());
    expect(loginCalls).toBe(2);
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "reopen" }]);
  });

  test("a slow close that left this page without focus is lost too; one that handed focus back is a cancel", async () => {
    const host = await lost({ after: 45_000, focused: false });
    expect(heading(host)).toBe(LOST);
    await press(host, "Yes, I finished");
    await press(host, TOLD.write.action);
    expect(host.textContent).toContain("Lost Meta's window 45.0 s after opening, no Meta message, page without focus");
    act(() => unmount?.());
    resetConnectGuards();
    expect(heading(await lost({ after: 45_000, focused: true }))).toBe("Where did you get stuck?");
  });

  test("a slow focused silent close (Marco's case) offers the lost-window escape hatch and records it", async () => {
    const recorded: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input) => {
      recorded.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const host = await lost({ after: 45_000, focused: true });
    expect(heading(host)).toBe("Where did you get stuck?");
    expect(host.textContent).toContain(connectFlow.en.stuck.stillOpen.line);
    await press(host, connectFlow.en.stuck.stillOpen.action);
    expect(heading(host)).toBe(LOST);
    expect(recorded).toContainEqual({ event: "LOST_WINDOW_REPORTED", organizationId: null });
    expect(tracked).toContainEqual(["es_blocker_picked", { blocker: "lost" }]);
    // Back returns to StuckStep, and Yes, I finished leads through to the other-browser screen + Santi context.
    await press(host, "Back");
    expect(heading(host)).toBe("Where did you get stuck?");
    await press(host, connectFlow.en.stuck.stillOpen.action);
    await press(host, "Yes, I finished");
    expect(heading(host)).toBe(TOLD.title);
    expect(recorded).toContainEqual({ event: "LOST_WINDOW_FINISHED", organizationId: null });
    await press(host, TOLD.write.action);
    expect(host.textContent).toContain("Closed 45.0 s after opening, no Meta message");
  });

  test("a confirmed Meta CANCEL hides the still-in-Meta escape hatch", async () => {
    const host = await closedQuietly();
    expect(heading(host)).toBe("Where did you get stuck?");
    expect(host.textContent).not.toContain(connectFlow.en.stuck.stillOpen.line);
  });

  test("a FINISH arriving after a slow focused close skips Did you finish?, records LOST_WINDOW_FINISHED, and updates the help line", async () => {
    const recorded: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input) => {
      recorded.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const host = await lost({ after: 45_000, focused: true });
    expect(heading(host)).toBe("Where did you get stuck?");
    await post("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING");
    expect(heading(host)).toBe(TOLD.title);
    expect(recorded.filter((e) => (e as { event?: string }).event === "LOST_WINDOW_FINISHED")).toHaveLength(1);
    await post("CANCEL");
    expect(heading(host)).toBe(TOLD.title);
    await press(host, TOLD.write.action);
    expect(host.textContent).toContain("Lost Meta's window 45.0 s after opening, Meta sent FINISH after close");
    expect(host.textContent).not.toContain("no Meta message");
  });

  test("a quick close after Meta posted a step is the ordinary cancel", async () => {
    const host = await wizard();
    await openMeta(host);
    await post("STEP", { current_step: "ASSET_SELECTION" });
    await act(async () => loginCallback?.({ authResponse: null }));
    await settle();
    expect(heading(host)).toBe("Where did you get stuck?");
  });

  test("Meta's CANCEL landing just after the close turns it back into the ordinary cancel", async () => {
    const host = await lost();
    expect(heading(host)).toBe(LOST);
    await post("CANCEL", { current_step: "ASSET_SELECTION" });
    expect(heading(host)).toBe("Where did you get stuck?");
  });

  test("a step after the close shows the window alive: it stays lost", async () => {
    const host = await lost();
    await post("STEP", { current_step: "ASSET_SELECTION" });
    expect(heading(host)).toBe(LOST);
  });

  test("a late FINISH on the lost screen skips Did you finish? straight to lost-finished, and CANCEL after FINISH keeps it there", async () => {
    const recorded: unknown[] = [];
    stubs.recordConnectSessionEvent = async (input) => {
      recorded.push((input as { data: unknown }).data);
      return { ok: true };
    };
    const host = await lost();
    await post("FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING");
    expect(heading(host)).toBe(TOLD.title);
    expect(recorded.filter((e) => (e as { event?: string }).event === "LOST_WINDOW_FINISHED")).toHaveLength(1);
    await post("CANCEL");
    expect(heading(host)).toBe(TOLD.title);
  });

  test("Meta's error landing just after the close replaces it", async () => {
    const host = await lost();
    await post("ERROR", { error_code: "3441067", session_id: "f34b51d" });
    expect(heading(host)).not.toBe(LOST);
    expect(host.textContent).toContain("f34b51d");
  });

  test("a late CANCEL while writing to Santi leaves focus in the message", async () => {
    const host = await lost();
    await press(host, "Yes, I finished");
    await press(host, TOLD.write.action);
    const message = host.querySelector("textarea");
    act(() => message?.focus());
    await post("CANCEL");
    expect(document.activeElement).toBe(message);
  });

  test.each(["es", "pt"] as const)("speaks the console's language: %s", async (locale) => {
    const host = await lost({ locale });
    expect(heading(host)).toBe(connectFlow[locale].lost.title);
    expect(host.textContent).toContain(connectFlow[locale].lost.finished.action);
    await press(host, connectFlow[locale].lost.finished.action);
    expect(heading(host)).toBe(connectFlow[locale].lost.told.title);
    expect(host.textContent).toContain(connectFlow[locale].lost.told.detail);
  });
});

describe("other outcomes", () => {
  test("the browser blocked the window: the popup card, and Open Meta again", async () => {
    window.open = (() => null) as unknown as typeof window.open;
    const host = await wizard();
    await openMeta(host);
    expect(heading(host)).toBe("Your browser blocked Meta");
    window.open = (() => popup) as unknown as typeof window.open;
    act(() => control(host, "Open Meta again").click());
    expect(loginCalls).toBe(2);
    await settle();
    expect(heading(host)).toBe("Keep going in Meta's window");
  });

  test("a failed exchange is shown in the console's words", async () => {
    stubs.exchangeConnectCode = async () => ({ ok: true, data: { ok: false, code: "owned", error: "raw" } });
    const host = await wizard();
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(heading(host)).toBe("The connection did not finish");
    expect(host.textContent).toContain("already connected to another Eccos workspace");
    expect(host.textContent).not.toContain("raw");
  });

  test("a number already in the user's other workspace names it and opens it", async () => {
    stubs.exchangeConnectCode = async () => ({
      ok: true,
      data: { ok: false, code: "owned", error: "raw", ownerWorkspace: { id: "org-first", name: "Raggio di Sole" } },
    });
    const host = await wizard();
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(heading(host)).toBe("This number is in your other workspace");
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Open Raggio di Sole")).toBe(true);
  });

  test("the founder line is on every screen", async () => {
    const host = await reported("3441067");
    expect(host.textContent).toContain("Stuck? Write to Santi");
  });
});

describe("languages", () => {
  test("starts in the console's language, and the switcher changes every screen", async () => {
    const host = await wizard({ locale: "es" });
    expect(heading(host)).toBe(connectFlow.es.start.title);
    expect(host.querySelector("[lang]")?.getAttribute("lang")).toBe("es");
    await act(async () => (host.querySelector('button[lang="it"]') as HTMLElement).click());
    expect(heading(host)).toBe(connectFlow.it.start.title);
    expect(host.querySelector('button[lang="it"]')?.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("in the add-number dialog", () => {
  test("no progress, and a clean connect reloads /numbers", async () => {
    const host = await wizard({ inDialog: true });
    expect(heading(host)).toBe("Connect your WhatsApp");
    expect(host.textContent).not.toContain("Step 1 of 4");
    await openMeta(host);
    await act(async () => loginCallback?.({ authResponse: { code: "code-1" } }));
    await settle();
    expect(navigated).toEqual(["/numbers"]);
  });

  test("a refusal opens the same card as on first run", async () => {
    const host = await reported("3441060", await wizard({ inDialog: true }));
    expect(heading(host)).toBe("Disconnect Meta's AI");
  });
});
