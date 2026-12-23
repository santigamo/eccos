import { describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/cloudflare";
import { sentryOptions } from "../src/sentry";

const DSN = "https://public@sentry.test/1";
const PHONE = "34600000000";

type Handler = () => Response;

/** Runs one request through the real SDK, as `src/worker.ts` wraps it, and returns what it would send. */
async function sentBy(handler: Handler, env: object, extra: Partial<Sentry.CloudflareOptions> = {}) {
  const sent: { type: string; payload: any; raw: string }[] = [];
  const transport = () => ({
    send: async (envelope: any) => {
      for (const [header, payload] of envelope[1]) {
        sent.push({ type: header.type, payload, raw: JSON.stringify(envelope) });
      }
      return {};
    },
    flush: async () => true,
  });
  // The SDK caches one client per isolate: without `cacheClient: false` every test would share the first one's.
  const worker = Sentry.withSentry((e: object) => ({ ...sentryOptions(e), ...extra, transport, cacheClient: false }), {
    fetch: async () => handler(),
  } as ExportedHandler<object>);
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (promise: Promise<unknown>) => pending.push(promise), passThroughOnException() {}, props: {} };
  const request = new Request(`https://gw.test/v1/x/${PHONE}?waId=${PHONE}`, {
    headers: { "cf-connecting-ip": "203.0.113.7", "user-agent": "test-agent", cookie: "session=abc" },
  });
  await (worker.fetch as any)(request, env, ctx).catch(() => {});
  for (let i = 0; i < pending.length; i++) await pending[i];
  return sent;
}

const fail: Handler = () => {
  throw new Error(`GET https://graph.test/${PHONE}/messages?to=${PHONE} failed`);
};

describe("Sentry in the gateway", () => {
  test("every data collection switch resolves to off", async () => {
    let resolved: unknown;
    await sentBy(
      () => {
        resolved = Sentry.getClient()?.getDataCollectionOptions();
        return new Response("ok");
      },
      { SENTRY_DSN: DSN },
    );
    // Whole object: a switch a future SDK adds shows up here with its default.
    expect(resolved).toEqual({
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
    const sent = await sentBy(
      () => {
        Sentry.addBreadcrumb({ message: `open /conversations?waId=${PHONE}`, data: { url: `/chats/%2B${PHONE}?waId=${PHONE}` } });
        return fail();
      },
      { SENTRY_DSN: DSN },
    );
    const events = sent.filter((item) => item.type === "event");
    expect(events).toHaveLength(1);
    const { payload, raw } = events[0]!;
    expect(raw).not.toContain(PHONE);
    expect(raw).not.toContain("waId");
    expect(raw).not.toContain("203.0.113.7");
    expect(payload.user).toBeUndefined();
    expect(payload.request.url).toBe("https://gw.test/v1/x/[redacted]");
    expect(payload.breadcrumbs[0]).toMatchObject({
      message: "open /conversations",
      data: { url: "/chats/%2B[redacted]" },
    });
    const [exception] = payload.exception.values;
    expect(exception.value).toBe("GET https://graph.test/[redacted]/messages failed");
    expect(exception.stacktrace.frames.at(-1).filename).toEndWith("tests/sentry.test.ts");
  });

  test("a transaction is cleaned too if tracing is ever turned on", async () => {
    const sent = await sentBy(() => new Response("ok"), { SENTRY_DSN: DSN }, { tracesSampleRate: 1 });
    const transactions = sent.filter((item) => item.type === "transaction");
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.payload.transaction).toBe("GET /v1/x/[redacted]");
    expect(transactions[0]!.raw).not.toContain(PHONE);
  });

  test("without a DSN nothing is sent", async () => {
    expect(await sentBy(fail, {})).toEqual([]);
  });
});
