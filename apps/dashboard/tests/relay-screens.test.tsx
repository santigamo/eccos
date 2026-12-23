import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { InboundRow, OutboundRow, StorageModeView } from "../src/server/gateway";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * What each screen says while the workspace is relay-only, and that none of it shows otherwise.
 * The routes are imported under their own specifier (`?relay`), so they read this file's loader
 * data whichever test file loaded the plain ones first.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

let loaderData: unknown;
let searchParams: Record<string, unknown> = {};
let rootData: unknown;

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  useRouterState: () => false,
  createFileRoute: () => (opts: unknown) => ({
    ...(opts as object),
    useLoaderData: () => loaderData,
    useSearch: () => searchParams,
    useNavigate: () => () => {},
  }),
  Link: (props: { to: string; hash?: string; children: ReactNode }) => (
    <a href={props.hash ? `${props.to}#${props.hash}` : props.to}>{props.children}</a>
  ),
  useLoaderData: () => rootData,
  useRouter: () => ({ invalidate: async () => {}, state: { matches: [] } }),
}));

const { StorageModeContext } = await import("../src/lib/storage-mode");
const { LocaleProvider } = await import("../src/i18n/context");
const { settings } = await import("../src/messages/settings");
const { MessageDetail } = await import("../src/components/logs/message-sheet");
const { EventDetail } = await import("../src/components/logs/event-sheet");
const { RetryFailedFields } = await import("../src/components/logs/retry-failed-sheet");
const { ForwardingTargetPanel } = await import("../src/components/dashboard/forwarding-target");
const { SendCheck } = await import("../src/components/numbers/test-sending-sheet");
const routes = {
  conversations: await import("../src/routes/conversations?relay"),
  events: await import("../src/routes/events?relay"),
  messages: await import("../src/routes/messages?relay"),
  deliveries: await import("../src/routes/deliveries?relay"),
  scheduled: await import("../src/routes/scheduled?relay"),
  broadcasts: await import("../src/routes/broadcasts?relay"),
  newBroadcast: await import("../src/routes/broadcasts_.new?relay"),
  broadcast: await import("../src/routes/broadcasts_.$broadcastId?relay"),
  status: await import("../src/routes/index?relay"),
};

const RELAY: StorageModeView = { mode: "relay", purge: "done", canChange: true };
const FULL: StorageModeView = { mode: "full", purge: "done", canChange: true };
const m = settings.en.relay;
const LINK = 'href="/settings#message-storage"';

const page = { items: [], nextCursor: null };
const counts = { pending: 0, sending: 0, sent: 0, failed: 0, unknown: 0, cancelled: 0 };
const send = {
  phone_number_id: "PN1",
  recipient: "",
  request: "{}",
  status: "sent",
  error: null,
  created_at: 1,
  trail: [],
};
const batch = {
  id: 7,
  phone_number_id: "PN1",
  payload: "",
  status: "failed",
  attempts: 6,
  next_attempt_at: 1,
  created_at: 1,
  finished_at: 2,
  last_error: "subscriber returned 500",
};

function render(route: keyof typeof routes, storage: StorageModeView | null, data: unknown, locale: "en" | "es" | "it" | "pt" = "en"): string {
  loaderData = data;
  searchParams = { wabaId: "waba-a" };
  rootData = {
    ok: true,
    hasForwardingTarget: false,
    deployment: { supportEmail: null, contentRetentionDays: 30 },
    data: {
      stage: "ready",
      canAdminister: true,
      canOperate: true,
      role: "owner",
      status: {
        name: "eccos",
        version: "1",
        health: "healthy",
        connection: { wabaId: "waba-a", phoneNumberId: "PN1", displayPhone: "+34600000000", connectedAt: null },
        counts: { inbound: 0, inboundByType: {}, outbound: {}, deliveries: { pending: 2 } },
      },
      scope: {
        accountId: "account-a",
        selectedWabaId: "waba-a",
        resources: {
          account: null,
          wabas: [{ wabaId: "waba-a", phones: [{ phoneNumberId: "PN1", displayPhoneNumber: "+34600000000" }] }],
        },
      },
    },
  };
  const { component: Screen } = routes[route].Route as unknown as { component: () => ReactNode };
  const html = renderToStaticMarkup(
    <LocaleProvider initial={locale}>
      <StorageModeContext.Provider value={storage}>
        <Screen />
      </StorageModeContext.Provider>
    </LocaleProvider>,
  );
  return html.replaceAll("&#x27;", "'");
}

/** Each screen with nothing on it: its reason, and what it says when the workspace keeps conversations. */
const SCREENS = [
  ["conversations", { conversations: { ok: true, data: page }, canSend: true }, m.screens.conversations, "NO CONVERSATIONS YET"],
  ["events", { ok: true, data: [] }, m.screens.events, "Search by phone number"],
  ["messages", { ok: true, data: [] }, m.screens.messages, "Search by phone number"],
  ["deliveries", { ok: true, data: [] }, m.screens.deliveries, "NO BATCHES YET"],
  ["scheduled", { list: { ok: true, data: { ...page, counts } }, origin: null }, m.screens.scheduled, "Schedule a send"],
  ["broadcasts", { list: { ok: true, data: page }, origin: null }, m.screens.broadcasts, "New broadcast"],
  ["broadcast", { ok: true, data: null }, m.screens.broadcasts, null],
] as const;

describe("each screen in a relay-only workspace", () => {
  test.each(SCREENS)("/%s says why it has no content, with the way to the setting", (route, data, reason) => {
    const html = render(route, RELAY, data);
    expect(html).toContain(reason);
    expect(html).toContain(LINK);
  });

  test.each(SCREENS)("/%s points nobody but the owner to the setting", (route, data, reason) => {
    const html = render(route, { ...RELAY, canChange: false }, data);
    expect(html).toContain(reason);
    expect(html).not.toContain(LINK);
  });

  test.each(SCREENS)("/%s is as it was while conversations are kept, or the mode could not be read", (route, data, reason, usual) => {
    const html = render(route, FULL, data);
    expect(html).not.toContain(reason);
    expect(html).not.toContain(LINK);
    if (usual) expect(html).toContain(usual);
    expect(render(route, null, data)).toBe(html);
  });

  test.each(["es", "it", "pt"] as const)("in %s too", (locale) => {
    for (const [route, data] of SCREENS) {
      const key = route === "broadcast" ? "broadcasts" : route;
      expect(render(route, RELAY, data, locale)).toContain(settings[locale].relay.screens[key]);
    }
  });

  test("nothing is offered that the gateway would refuse", () => {
    expect(render("conversations", RELAY, SCREENS[0][1])).not.toContain("<button");
    expect(render("scheduled", RELAY, SCREENS[4][1])).not.toContain("Schedule a send");
    expect(render("broadcasts", RELAY, SCREENS[5][1])).not.toContain("New broadcast");
    const compose = render("newBroadcast", RELAY, { templates: { ok: true, data: { ok: true, data: [] } }, preflight: { ok: true, data: {} } });
    expect(compose).toContain(m.screens.broadcasts);
    expect(compose).not.toContain("<form");
  });

  test("sends still being deleted stay listed under the reason, with no way to add one", () => {
    const row = {
      key: "appt-1",
      status: "pending",
      phoneNumberId: "PN1",
      to: "34600000001",
      template: { name: "reminder", language: "es" },
      sendAt: 1,
      expiresAt: 2,
      attempts: 0,
      messageId: null,
      failureReason: null,
      error: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const html = render("scheduled", { ...RELAY, purge: "pending" }, {
      list: { ok: true, data: { items: [row], nextCursor: null, counts: { ...counts, pending: 1 } } },
      origin: null,
    });
    expect(html).toContain(m.screens.scheduled);
    expect(html).toContain("appt-1");
    expect(html).not.toContain("Schedule a send");
  });
});

describe("rows without content", () => {
  test("a message with no recipient shows a dash, not an empty cell", () => {
    const html = render("messages", RELAY, { ok: true, data: [{ ...send, id: 1, transport_message_id: "wamid.A" }] });
    expect(html).toMatch(/<td[^>]*>—<\/td>/);
    expect(html).toContain("#1 · message");
  });

  test("a send Meta refused reads its code in words, though Meta's own sentence is not kept", () => {
    const refused = (code: number) => ({
      ...send,
      id: 2,
      transport_message_id: null,
      status: "failed",
      error: JSON.stringify({ error: { code, fbtrace_id: "Atrace" } }),
    });
    const known = render("messages", RELAY, { ok: true, data: [refused(131026)] });
    expect(known).toContain(">Recipient cannot receive messages<");
    expect(known).not.toContain("fbtrace_id");
    expect(render("messages", RELAY, { ok: true, data: [refused(999999)] })).toContain(">999999<");

    const sheet = renderToStaticMarkup(<MessageDetail row={refused(131026) as unknown as OutboundRow} hasForwardingTarget />);
    expect(sheet).toContain(">131026<");
    expect(sheet).toContain("Recipient cannot receive messages.");
  });

  test("an emptied batch reads as not kept, and is not offered for a retry that cannot work", () => {
    const relay = render("deliveries", RELAY, { ok: true, data: [batch] });
    expect(relay).toContain("content not kept");
    expect(relay).not.toContain("content expired");
    expect(relay).not.toContain("Retry batch 7");
    expect(render("deliveries", RELAY, { ok: true, data: [{ ...batch, payload: '{"events":[{"type":"reply"}]}' }] })).toContain("Retry batch 7");

    const full = render("deliveries", FULL, { ok: true, data: [batch] });
    expect(full).toContain("content expired");
    expect(full).toContain("Retry batch 7");
  });

  // Not wrapped in the mode: these rows stay cut after it is turned off.
  test("a cut message says its content was not kept, never that it expired or what went to Meta", () => {
    const row = { ...send, id: 1, transport_message_id: "wamid.A" } as unknown as OutboundRow;
    const html = renderToStaticMarkup(<MessageDetail row={row} hasForwardingTarget />);
    expect(html).toContain("Eccos did not keep the recipient or the content of this message.");
    expect(html).not.toContain("retention window");
    expect(html).not.toContain("exactly as sent to Meta");
    expect(html).toContain("wamid.A");
  });

  const event = (over: Partial<InboundRow>) =>
    ({ id: 3, phone_number_id: "PN1", received_at: 1, transport_message_id: null, message_id: null, ...over }) as InboundRow;
  const reply = event({
    type: "reply",
    message_id: "wamid.B",
    payload: JSON.stringify({ type: "reply", at: 1, messageId: "wamid.B", phoneNumberId: "PN1" }),
  });
  const failed = event({
    type: "failed",
    transport_message_id: "wamid.A",
    payload: JSON.stringify({ type: "failed", at: 1, transportMessageId: "wamid.A", errorCode: "131026" }),
  });

  test("a cut event never claims to be what the server got", () => {
    const html = renderToStaticMarkup(<EventDetail row={reply} hasForwardingTarget />);
    expect(html).toContain("Eccos did not keep what this event said.");
    expect(html).toContain("What Eccos keeps of this event");
    expect(html).not.toContain("your server got");
  });

  test("a failure keeps its code, and in this mode makes no claim either", () => {
    const html = renderToStaticMarkup(
      <StorageModeContext.Provider value={RELAY}>
        <EventDetail row={failed} hasForwardingTarget />
      </StorageModeContext.Provider>,
    );
    expect(html).toContain("131026");
    expect(html).toContain("What Eccos keeps of this event");
    expect(html).not.toContain("your server got");
    expect(renderToStaticMarkup(<EventDetail row={failed} hasForwardingTarget />)).toContain("exactly what your server got");
  });
});

describe("deadlines and neighbours", () => {
  const status = (storage: StorageModeView) => render("status", storage, undefined);

  test("held events are said to go 3 days after they arrive, not at the deployment's window", () => {
    for (const html of [status(RELAY), render("events", RELAY, { ok: true, data: [] }), render("deliveries", RELAY, { ok: true, data: [] })]) {
      expect(html).toContain("deleted 3 days after it arrived");
      expect(html).not.toContain("30 days");
    }
    expect(status(FULL)).toContain("deleted 30 days after it arrived");
  });

  test("Webhooks does not say the inbox works without a target", () => {
    const panel = (storage: StorageModeView) =>
      renderToStaticMarkup(
        <StorageModeContext.Provider value={storage}>
          <ForwardingTargetPanel config={{ url: null, hasSecret: false }} retentionDays={3} />
        </StorageModeContext.Provider>,
      );
    expect(panel(RELAY)).toContain("without a target messages are kept nowhere else");
    expect(panel(RELAY)).not.toContain("Conversations works without it");
    expect(panel(FULL)).toContain("Conversations works without it");
  });

  test("Test sending says it cannot see the message, instead of waiting for it", () => {
    const waba = { wabaId: "waba-a", status: "active", readiness: {}, capabilities: { send: { status: "unverified" } } };
    const check = (storage: StorageModeView) =>
      renderToStaticMarkup(
        <StorageModeContext.Provider value={storage}>
          <SendCheck waba={waba as never} phone={{ phoneNumberId: "PN1", displayPhoneNumber: "+34600000000" }} onDone={() => {}} />
        </StorageModeContext.Provider>,
      );
    expect(check(RELAY)).toContain(m.screens.test);
    expect(check(RELAY)).not.toContain("Eccos test ");
    expect(check(FULL)).toContain("Eccos test ");
    expect(check(FULL)).not.toContain(m.screens.test);
  });

  test("Retry failed says which deliveries it can no longer send", () => {
    const fields = (storage: StorageModeView) =>
      renderToStaticMarkup(
        <StorageModeContext.Provider value={storage}>
          <RetryFailedFields from="" to="" onFromChange={() => {}} onToChange={() => {}} submitting={false} notice={null} onSubmit={() => {}} />
        </StorageModeContext.Provider>,
      );
    expect(fields(RELAY)).toContain("keeps undelivered content for about 72 hours");
    expect(fields(FULL)).not.toContain("72 hours");
  });
});

test("the confirmation's counts agree in number, zero included", () => {
  expect(settings.pt.storage.on.stops(0, 0)).toBe("0 envios agendados pendentes são cancelados e 0 transmissões em andamento param.");
  expect(settings.pt.storage.on.stops(1, 1)).toBe("1 envio agendado pendente é cancelado e 1 transmissão em andamento para.");
});

test.each(["en", "es", "it", "pt"] as const)("no %s text claims that Eccos stores nothing at all", (locale) => {
  const { storage, relay } = settings[locale];
  const words = JSON.stringify([storage, relay, settings[locale].retention, storage.on.stops(2, 1)]);
  expect(words).not.toMatch(
    /no data|nothing is (stored|kept)|zero.retention|ningún dato|no se guarda nada|retención cero|nessun dato|non conserva nulla|nenhum dado|não guarda nada|retenção zero/i,
  );
  expect(words).not.toMatch(/[—–]/);
});
