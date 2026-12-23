import { afterEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/react";
import { scrubUrls, sentryOptions } from "../src/lib/sentry";

const PHONE = "34600000000";

/** No phone, query string or fragment in a URL reaches Sentry: on /connect the fragment is the connection-link token. */
describe("Sentry scrubbing", () => {
  test("a navigation breadcrumb loses its fragments", () => {
    expect(
      scrubUrls({
        category: "navigation",
        data: { from: "/connect#sel.secret", to: "/connect", note: "#kept, not a URL" },
      }),
    ).toEqual({ category: "navigation", data: { from: "/connect", to: "/connect", note: "#kept, not a URL" } });
    expect(scrubUrls({ data: { url: "https://app.test/connect?x=1#sel.secret" } }).data).toEqual({
      url: "https://app.test/connect",
    });
  });

  test("a transaction loses them from its name, its spans and its contexts", () => {
    const transaction = scrubUrls({
      type: "transaction",
      transaction: "GET /connect#sel.secret",
      request: { url: "https://app.test/connect#sel.secret", query_string: `waId=${PHONE}` },
      contexts: { trace: { data: { "url.full": "https://app.test/connect#sel.secret", "url.fragment": "sel.secret" } } },
      spans: [
        {
          description: "navigation /connect#sel.secret",
          data: { "http.url": "/connect#sel.secret", "http.fragment": "sel.secret", "http.query": `waId=${PHONE}`, "url.query": `waId=${PHONE}` },
        },
      ],
      breadcrumbs: [{ data: { from: "/connect#sel.secret", to: "/numbers" } }],
    });
    expect(JSON.stringify(transaction)).not.toContain("sel.secret");
    expect(JSON.stringify(transaction)).not.toContain(PHONE);
    expect(transaction.transaction).toBe("GET /connect");
    expect(transaction.spans[0]?.description).toBe("navigation /connect");
  });

  test.each([
    [`/conversations?waId=${PHONE}`, "/conversations"],
    [`https://app.test/conversations?waId=${PHONE}`, "https://app.test/conversations"],
    [`Failed to load /conversations?waId=${PHONE} twice`, "Failed to load /conversations twice"],
    [`?waId=${PHONE}`, ""],
    [`/chats/${PHONE}/media`, "/chats/[redacted]/media"],
    [`/chats/+${PHONE}`, "/chats/+[redacted]"],
    [`/chats/%2B${PHONE}`, "/chats/%2B[redacted]"],
    [`/chats/%252B${PHONE}`, "/chats/%252B[redacted]"],
    [`/broadcasts/cita-${PHONE}`, "/broadcasts/cita-[redacted]"],
    [`/chats/${PHONE}/${PHONE}`, "/chats/[redacted]/[redacted]"],
  ])("%s leaves as %s", (text, expected) => {
    expect(scrubUrls(text)).toBe(expected);
  });

  test.each([
    "/numbers/1234567",
    "/numbers/1234567890123456",
    "/assets/index-a34600000000.js",
    "What now? Retry in 5 s",
  ])("%s is kept", (text) => {
    expect(scrubUrls(text)).toBe(text);
  });

  test("stack frames keep their path and lose only the query string and the fragment", () => {
    const image = { code_file: "https://app.test/assets/index-12345678.js?v=2" };
    const frame = { filename: "https://app.test/assets/index-12345678.js?v=2#x", lineno: 3, function: "load" };
    expect(scrubUrls({ stacktrace: { frames: [frame] }, debug_meta: { images: [image] } })).toEqual({
      stacktrace: { frames: [{ ...frame, filename: "https://app.test/assets/index-12345678.js" }] },
      debug_meta: { images: [{ code_file: "https://app.test/assets/index-12345678.js" }] },
    });
  });

  test("the app's own objects in a console breadcrumb are not edited", () => {
    const link = Object.freeze({ href: `/conversations?waId=${PHONE}` });
    expect(scrubUrls({ data: { arguments: [link] } }).data.arguments[0]).toEqual({ href: "/conversations" });
    expect(link.href).toBe(`/conversations?waId=${PHONE}`);
  });
});

/** The real SDK with the options the browser and the Worker share, and a transport that keeps what it would send. */
describe("Sentry in the console", () => {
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

  test("an error leaves with its stack and no phone, query string, IP or user", async () => {
    start({ dsn: DSN });
    const cyclic: Record<string, unknown> = { href: `/conversations?waId=${PHONE}` };
    for (let i = 0; i < 20; i++) cyclic[`self${i}`] = cyclic;
    Sentry.addBreadcrumb({ category: "console", data: { arguments: [cyclic] } });
    Sentry.addBreadcrumb({ category: "navigation", data: { from: "/", to: `/conversations?waId=${PHONE}` } });
    Sentry.captureException(new Error(`GET /conversations?waId=${PHONE} failed`), (scope) =>
      scope.addEventProcessor((event) => ({
        ...event,
        request: { url: `https://app.test/conversations?waId=${PHONE}`, query_string: `waId=${PHONE}` },
      })),
    );
    await Sentry.flush();
    const events = sent.filter((item) => item.type === "event");
    expect(events).toHaveLength(1);
    const { payload, raw } = events[0]!;
    expect(raw).not.toContain(PHONE);
    expect(raw).not.toContain("waId");
    expect(payload.request).toEqual({ url: "https://app.test/conversations" });
    expect(payload.breadcrumbs[1].data).toEqual({ from: "/", to: "/conversations" });
    expect(payload.user).toBeUndefined();
    expect(payload.sdk.settings.infer_ip).toBe("never");
    const [exception] = payload.exception.values;
    expect(exception.value).toBe("GET /conversations failed");
    expect(exception.stacktrace.frames.at(-1).filename).toEndWith("tests/sentry.test.ts");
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
