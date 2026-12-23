import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/react";
import { sentryOptions } from "../src/lib/sentry";

// Before the SDK starts, which listens to the document it finds.
GlobalRegistrator.register({ url: "http://localhost:3000/" });
afterAll(() => GlobalRegistrator.unregister());

const PHONE = "34600000000";

/** The real browser SDK with the options it shares with the Worker, and a transport that keeps what it would send. */
describe("Sentry in the console's browser", () => {
  const sent: { type: string; payload: any; raw: string }[] = [];
  function start(options: Partial<Sentry.BrowserOptions>) {
    sent.length = 0;
    return Sentry.init({
      ...sentryOptions,
      ...options,
      transport: () => ({
        send: async (envelope: any) => {
          for (const [header, payload] of envelope[1]) {
            sent.push({ type: header.type, payload, raw: JSON.stringify(envelope) });
          }
          return {};
        },
        flush: async () => true,
      }),
    });
  }
  const DSN = "https://public@sentry.test/1";

  afterEach(async () => {
    await Sentry.close();
    Sentry.getCurrentScope().setClient(undefined);
    Sentry.getIsolationScope().clearBreadcrumbs();
  });

  test("every data collection switch resolves to off", () => {
    // Whole object: a switch a future SDK adds shows up here with its default.
    expect(start({ dsn: DSN })?.getDataCollectionOptions()).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 5,
    });
  });

  test("an error leaves with its stack and no phone, query string, user agent, click or console line", async () => {
    start({ dsn: DSN });
    console.debug("Message from Ana");
    const button = document.createElement("button");
    button.setAttribute("aria-label", "Open the chat with Ana");
    button.title = "ana@example.com";
    document.body.append(button);
    button.click();
    Sentry.addBreadcrumb({ category: "navigation", data: { from: "/", to: `/conversations?waId=${PHONE}` } });
    Sentry.captureException(new Error(`GET /conversations?waId=${PHONE} failed for ${PHONE}`), (scope) =>
      scope.addEventProcessor((event) => ({
        ...event,
        request: { ...event.request, url: `https://app.test/conversations?waId=${PHONE}`, query_string: `waId=${PHONE}` },
      })),
    );
    await Sentry.flush();
    const events = sent.filter((item) => item.type === "event");
    expect(events).toHaveLength(1);
    const { payload, raw } = events[0]!;
    expect(raw).not.toContain(PHONE);
    for (const text of ["waId", "Ana", "ana@example.com", navigator.userAgent]) expect(raw).not.toContain(text);
    expect(payload.request.url).toBe("https://app.test/conversations");
    expect(payload.breadcrumbs).toMatchObject([{ category: "navigation", data: { from: "/", to: "/conversations" } }]);
    expect(payload.user).toBeUndefined();
    expect(payload.sdk.settings.infer_ip).toBe("never");
    const [exception] = payload.exception.values;
    expect(exception.value).toBe("GET /conversations failed for [redacted]");
    expect(exception.stacktrace.frames.at(-1).filename).toEndWith("tests/sentry.test.ts");
  });

  test("uncaught errors are reported, without the arguments of the listener or timer that failed", () => {
    const client = start({ dsn: DSN });
    expect(client?.getIntegrationByName("GlobalHandlers")).toBeDefined();
    expect(client?.getIntegrationByName("BrowserApiErrors")).toBeUndefined();
  });

  test("a transaction is cleaned too if tracing is ever turned on", async () => {
    start({ dsn: DSN, tracesSampleRate: 1 });
    Sentry.startSpan({ name: `GET /chats/${PHONE}?waId=${PHONE}` }, () => {});
    await Sentry.flush();
    const transactions = sent.filter((item) => item.type === "transaction");
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.payload.transaction).toBe("GET /chats/[redacted]");
    expect(transactions[0]!.raw).not.toContain(PHONE);
  });

  test("without a DSN nothing is sent", async () => {
    start({ dsn: undefined });
    Sentry.captureException(new Error("boom"));
    await Sentry.flush();
    expect(sent).toEqual([]);
  });
});
