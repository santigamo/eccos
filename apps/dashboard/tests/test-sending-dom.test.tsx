import { GlobalRegistrator } from "@happy-dom/global-registrator";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { readinessOf } from "./helpers/capabilities";

/** The Test sending sheet's body in a DOM, with the two reads and the send stubbed. */

GlobalRegistrator.register();
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const gateway = await import("../src/server/gateway");
type Stub = (input?: unknown) => Promise<unknown>;
// The module mock outlives this file in the shared test run, so it falls back to the real functions.
const real = {
  listInbound: gateway.listInbound as Stub,
  sendText: gateway.sendText as Stub,
  listOutbound: gateway.listOutbound as Stub,
  getOutboundMessage: gateway.getOutboundMessage as Stub,
};
let stubs: Record<keyof typeof real, Stub> = { ...real };
mock.module("../src/server/gateway", () => ({
  ...gateway,
  listInbound: (input: unknown) => stubs.listInbound(input),
  sendText: (input: unknown) => stubs.sendText(input),
  listOutbound: (input: unknown) => stubs.listOutbound(input),
  getOutboundMessage: (input: unknown) => stubs.getOutboundMessage(input),
}));
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: React.ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { SendCheck } = await import(
  "../src/components/numbers/test-sending-sheet"
);

const realRandom = Math.random;
const CODE = "Eccos test PPPP";
const sent: {
  data: { phoneNumberId: string; to: string; idempotencyKey: string };
}[] = [];
let outboundRows: unknown[] = [];
let unmount: (() => void) | null = null;

const inbound = (text: string, phone = "200", from = "34699000210") => ({
  id: 1,
  type: "message",
  transport_message_id: null,
  message_id: "wamid.in",
  phone_number_id: phone,
  payload: JSON.stringify({ from, text }),
  received_at: Date.now(),
  delivery_status: "pending",
  delivery_attempts: 0,
  delivery_last_error: null,
  delivery_finished_at: null,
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
const event = (type: string, errorCode: string | null = null) => ({
  type,
  at: Date.now(),
  errorCode,
  deliveryStatus: null,
  deliveryAttempts: null,
});

beforeEach(() => {
  Math.random = () => 0.42;
  sent.length = 0;
  outboundRows = [row([event("sent")])];
  stubs = {
    listInbound: async () => ({ ok: true, data: [inbound(CODE)] }),
    sendText: async (input) => {
      sent.push(input as (typeof sent)[number]);
      return {
        ok: true,
        data: { ok: true, messageId: "wamid.T", sendState: "unverified" },
      };
    },
    listOutbound: async () => ({ ok: true, data: outboundRows }),
    getOutboundMessage: async (input) => {
      const { messageId } = (input as { data: { messageId: string } }).data;
      return {
        ok: true,
        data:
          (outboundRows as { transport_message_id: string | null }[]).find(
            (r) => r.transport_message_id === messageId,
          ) ?? null,
      };
    },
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
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
    .IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const settle = (ms = 5) =>
  act(
    async () => void (await new Promise((resolve) => setTimeout(resolve, ms))),
  );

async function mount({
  send = { status: "unverified" },
  waits = { arrival: 60_000, delivery: 60_000 },
}: {
  send?: Parameters<typeof readinessOf>[1];
  waits?: { arrival: number; delivery: number };
} = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onSettled = mock(() => {});
  await act(async () =>
    root.render(
      <SendCheck
        waba={{
          wabaId: "100",
          status: "active",
          ...readinessOf("active", send),
        }}
        phone={{ phoneNumberId: "200", displayPhoneNumber: "+34 622 940 513" }}
        onDone={() => {}}
        onSettled={onSettled}
        waits={waits}
      />,
    ),
  );
  unmount = () => root.unmount();
  await settle();
  return { host, onSettled };
}

const press = async (host: HTMLElement, text: string) => {
  const button = [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(text),
  );
  if (!button) throw new Error(`no "${text}" in: ${host.textContent}`);
  await act(async () => button.click());
  await settle();
};

describe("Test sending in a DOM", () => {
  test("the coded message arrives, one click replies from the tested phone to its sender, and sent keeps waiting", async () => {
    const { host, onSettled } = await mount();
    expect(host.textContent).toContain("Received from +34699000210");
    await press(host, "Send reply");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.data).toMatchObject({
      wabaId: "100",
      phoneNumberId: "200",
      to: "34699000210",
    });
    expect(host.textContent).toContain("Waiting for Meta's delivered receipt.");
    expect(onSettled).not.toHaveBeenCalled();
  });

  test("a message without the code is never answered", async () => {
    stubs.listInbound = async () => ({
      ok: true,
      data: [inbound("Hola, ¿abrís mañana?")],
    });
    const { host } = await mount();
    expect(host.textContent).toContain("Waiting for your message.");
    expect(host.textContent).not.toContain("Send reply");
  });

  test("on a WABA with several phones, the code written to a sibling phone is not this test's", async () => {
    stubs.listInbound = async () => ({
      ok: true,
      data: [
        inbound(CODE, "201", "34611000000"),
        inbound(CODE, "200", "34699000210"),
      ],
    });
    const { host } = await mount();
    await press(host, "Send reply");
    expect(sent[0]?.data).toMatchObject({
      phoneNumberId: "200",
      to: "34699000210",
    });

    act(() => unmount?.());
    stubs.listInbound = async () => ({
      ok: true,
      data: [inbound(CODE, "201", "34611000000")],
    });
    const sibling = await mount();
    expect(sibling.host.textContent).not.toContain("Send reply");
  });

  test("delivered verifies and re-reads the number", async () => {
    outboundRows = [row([event("sent"), event("delivered")])];
    const { host, onSettled } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain("Sending verified");
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  test("the reply is read by its message id, so a sibling phone's broadcast cannot push it out of a page", async () => {
    const reads: unknown[] = [];
    outboundRows = [row([event("delivered")])];
    stubs.listOutbound = async () => ({ ok: true, data: [] });
    const byId = stubs.getOutboundMessage;
    stubs.getOutboundMessage = (input) => {
      reads.push(input);
      return byId(input);
    };
    const { host } = await mount();
    await press(host, "Send reply");
    expect(reads[0]).toEqual({ data: { wabaId: "100", messageId: "wamid.T" } });
    expect(host.textContent).toContain("Sending verified");
  });

  test("a send Meta refuses at once with #10 opens the fix, and test again starts a new run", async () => {
    stubs.sendText = async () => ({
      ok: true,
      data: { ok: false, code: "graph", detail: "permission" },
    });
    outboundRows = [
      row([], {
        transport_message_id: null,
        status: "failed",
        error: JSON.stringify({ error: { code: 10, message: "x" } }),
      }),
    ];
    const reads: unknown[] = [];
    stubs.listOutbound = async (input) => {
      reads.push(input);
      return { ok: true, data: outboundRows };
    };
    const { host } = await mount();
    await press(host, "Send reply");
    expect(reads[0]).toEqual({ data: { wabaId: "100", status: "failed" } });
    expect(host.textContent).toContain("Send blocked");
    expect(host.textContent).toContain("Meta error 10");
    await press(host, "I fixed it, test again");
    expect(host.textContent).toContain("Received from +34699000210");
  });

  test("a send Meta refuses at once with a code the console knows reads in the console's words, not Meta's", async () => {
    stubs.sendText = async () => ({
      ok: true,
      data: { ok: false, code: "graph", detail: "(#131005) Access denied" },
    });
    outboundRows = [
      row([], {
        transport_message_id: null,
        status: "failed",
        error: JSON.stringify({
          error: { code: 131005, message: "(#131005) Access denied" },
        }),
      }),
    ];
    const { host } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain("says the account is restricted");
    expect(host.textContent).not.toContain("Access denied");
  });

  test("a delivery that fails for another reason offers to try again under a new key", async () => {
    outboundRows = [row([event("failed", "131047")])];
    const { host } = await mount();
    await press(host, "Send reply");
    expect(host.textContent).toContain(
      "Meta did not deliver the reply: Outside the 24-hour window.",
    );
    await press(host, "Try again");
    await press(host, "Send reply");
    expect(sent).toHaveLength(2);
    expect(sent[0]?.data.idempotencyKey).not.toBe(sent[1]?.data.idempotencyKey);
  });
});

describe("Test sending stops waiting", () => {
  test("no coded message in time: it says so, and Try again starts over with a new code", async () => {
    stubs.listInbound = async () => ({ ok: true, data: [] });
    const { host } = await mount({ waits: { arrival: 30, delivery: 60_000 } });
    await settle(60);
    expect(host.textContent).toContain(
      "No message with the code has arrived yet.",
    );
    expect(host.textContent).not.toContain("Waiting for your message.");
    Math.random = () => 0.9;
    await press(host, "Try again");
    expect(host.textContent).toContain("Waiting for your message.");
    expect(host.textContent).toContain("Eccos test 6666");
  });

  test("arrivals are read from typed replies only, so a burst of receipts cannot push the code out", async () => {
    const reads: unknown[] = [];
    stubs.listInbound = async (input) => {
      reads.push(input);
      return { ok: true, data: [] };
    };
    await mount();
    expect(reads[0]).toEqual({
      data: { wabaId: "100", type: "reply", limit: 50 },
    });
  });

  test("a code that lands as the arrival wait runs out still leads to a delivery that verifies", async () => {
    stubs.listInbound = () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ ok: true, data: [inbound(CODE)] }), 60),
      );
    outboundRows = [row([event("delivered")])];
    const { host } = await mount({ waits: { arrival: 20, delivery: 60_000 } });
    await settle(100);
    expect(host.textContent).toContain("Received from +34699000210");
    expect(host.textContent).not.toContain("No message with the code");
    await press(host, "Send reply");
    expect(host.textContent).toContain("Sending verified");
  });

  test("no receipt in time: it says Meta has not confirmed, marks nothing, and Try again sends again", async () => {
    const { host, onSettled } = await mount({
      waits: { arrival: 60_000, delivery: 30 },
    });
    await press(host, "Send reply");
    await settle(60);
    expect(host.textContent).toContain("Meta hasn't confirmed delivery yet.");
    expect(host.textContent).not.toContain("Sending verified");
    expect(host.textContent).not.toContain("Send blocked");
    expect(onSettled).not.toHaveBeenCalled();
    await press(host, "Try again");
    await press(host, "Send reply");
    expect(sent).toHaveLength(2);
  });
});
