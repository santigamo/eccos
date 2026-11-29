import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { readinessOf } from "./helpers/capabilities";

/** The Test sending sheet's body in a DOM, with the three reads and the send stubbed. */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const gateway = await import("../src/server/gateway");
type Stub = (input?: unknown) => Promise<unknown>;
// The module mock outlives this file in the shared test run, so it falls back to the real functions.
const real = {
  listConversations: gateway.listConversations as Stub,
  getConversation: gateway.getConversation as Stub,
  sendText: gateway.sendText as Stub,
  listOutbound: gateway.listOutbound as Stub,
};
let stubs: Record<keyof typeof real, Stub> = { ...real };
mock.module("../src/server/gateway", () => ({
  ...gateway,
  listConversations: (input: unknown) => stubs.listConversations(input),
  getConversation: (input: unknown) => stubs.getConversation(input),
  sendText: (input: unknown) => stubs.sendText(input),
  listOutbound: (input: unknown) => stubs.listOutbound(input),
}));
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: React.ReactNode }) => <a href={props.to}>{props.children}</a>,
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { SendCheck } = await import("../src/components/numbers/test-sending-sheet");

const realRandom = Math.random;
const CODE = "Eccos test PPPP";
const sent: unknown[] = [];
let outboundRows: unknown[] = [];
let unmount: (() => void) | null = null;

const conversation = (text: string, direction = "in") => ({
  waId: "34699000210",
  name: null,
  messageCount: 1,
  unreadCount: 1,
  markedUnread: false,
  lastMessage: { type: "text", text, direction, at: Date.now() },
});
const row = (trail: unknown[], over: Record<string, unknown> = {}) => ({
  id: 1,
  transport_message_id: "wamid.T",
  recipient: "34699000210",
  phone_number_id: "200",
  request: "{}",
  status: "sent",
  error: null,
  created_at: Date.now(),
  trail,
  ...over,
});
const event = (type: string, errorCode: string | null = null) => ({ type, at: Date.now(), errorCode, deliveryStatus: null, deliveryAttempts: null });

beforeEach(() => {
  Math.random = () => 0.42;
  sent.length = 0;
  outboundRows = [row([event("sent")])];
  stubs = {
    listConversations: async () => ({ ok: true, data: { items: [conversation(CODE)], nextCursor: null } }),
    getConversation: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
    sendText: async (input) => {
      sent.push(input);
      return { ok: true, data: { ok: true, messageId: "wamid.T", sendState: "unverified" } };
    },
    listOutbound: async () => ({ ok: true, data: outboundRows }),
  };
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
  Math.random = realRandom;
});

afterAll(async () => {
  stubs = { ...real };
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));

async function mount(send: Parameters<typeof readinessOf>[1] = { status: "unverified" }) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onSettled = mock(() => {});
  await act(async () =>
    root.render(
      <SendCheck
        waba={{ wabaId: "100", status: "active", ...readinessOf("active", send) }}
        phone={{ phoneNumberId: "200", displayPhoneNumber: "+34 622 940 513" }}
        onDone={() => {}}
        onSettled={onSettled}
      />,
    ),
  );
  unmount = () => root.unmount();
  await settle();
  return { host, onSettled };
}

const press = async (host: HTMLElement, text: string) => {
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  if (!button) throw new Error(`no "${text}" in: ${host.textContent}`);
  await act(async () => button.click());
  await settle();
};

describe("Test sending in a DOM", () => {
  test("the coded message arrives, one click replies to its sender, and sent keeps waiting", async () => {
    const { host, onSettled } = await mount();
    expect(host.textContent).toContain("Received from +34699000210");
    await press(host, "Send reply");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ data: { wabaId: "100", phoneNumberId: "200", to: "34699000210" } });
    expect(host.textContent).toContain("Waiting for Meta's delivered receipt.");
    expect(onSettled).not.toHaveBeenCalled();
  });

  test("a message without the code is never answered", async () => {
    stubs.listConversations = async () => ({ ok: true, data: { items: [conversation("Hola, ¿abrís mañana?")], nextCursor: null } });
    const { host } = await mount();
    expect(host.textContent).toContain("Waiting for your message.");
    expect(host.textContent).not.toContain("Send reply");
  });

  test("the code is found in the thread when an away message came after it", async () => {
    stubs.listConversations = async () => ({ ok: true, data: { items: [conversation("We are closed", "echo")], nextCursor: null } });
    stubs.getConversation = async () => ({
      ok: true,
      data: { items: [{ id: "m1", waId: "34699000210", direction: "in", text: CODE, at: Date.now() }], nextCursor: null },
    });
    const { host } = await mount();
    expect(host.textContent).toContain("Received from +34699000210");
  });

  test("delivered verifies and re-reads the number", async () => {
    outboundRows = [row([event("sent"), event("delivered")])];
    const { host, onSettled } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain("Sending verified");
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  test("a send Meta refuses at once with #10 opens the fix, and test again starts a new run", async () => {
    stubs.sendText = async () => ({ ok: true, data: { ok: false, code: "graph", detail: "permission" } });
    outboundRows = [row([], { transport_message_id: null, status: "failed", error: JSON.stringify({ error: { code: 10, message: "x" } }) })];
    const { host } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain("Send blocked");
    expect(host.textContent).toContain("Meta error 10");
    await press(host, "I fixed it, test again");
    expect(host.textContent).toContain("Received from +34699000210");
  });

  test("a delivery that fails for another reason offers to send it again under a new key", async () => {
    outboundRows = [row([event("failed", "131047")])];
    const keys: unknown[] = [];
    stubs.sendText = async (input) => {
      keys.push((input as { data: { idempotencyKey: string } }).data.idempotencyKey);
      return { ok: true, data: { ok: true, messageId: "wamid.T" } };
    };
    const { host } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain("Meta did not deliver the reply: Outside the 24-hour window.");
    await press(host, "Send it again");
    await press(host, "Send reply");
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });
});
