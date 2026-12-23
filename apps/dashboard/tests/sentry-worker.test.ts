import { expect, test } from "bun:test";
import * as Sentry from "@sentry/cloudflare";
import { sentryOptions } from "../src/lib/sentry";

const PHONE = "34600000000";

/** The options `src/server.ts` hands to the Worker's SDK, which reads the request on its own. */
test("an error in the console's Worker leaves without the request's content or a console line", async () => {
  const sent: string[] = [];
  let collection: unknown;
  const transport = () => ({
    send: async (envelope: any) => {
      sent.push(JSON.stringify(envelope));
      return {};
    },
    flush: async () => true,
  });
  const worker = Sentry.withSentry(
    () => ({ ...sentryOptions, dsn: "https://public@sentry.test/1", transport, cacheClient: false }),
    {
      fetch: async () => {
        collection = Sentry.getClient()?.getDataCollectionOptions();
        console.debug("Message from Ana");
        throw new Error(`No chat with ${PHONE}`);
      },
    } as ExportedHandler<object>,
  );
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (promise: Promise<unknown>) => pending.push(promise), passThroughOnException() {}, props: {} };
  const request = new Request(`https://app.test/conversations?waId=${PHONE}`, {
    method: "POST",
    body: "Hello from Ana",
    headers: { "cf-connecting-ip": "203.0.113.7", "user-agent": "test-agent", cookie: "eccos-locale=es" },
  });
  await (worker.fetch as any)(request, {}, ctx).catch(() => {});
  for (let i = 0; i < pending.length; i++) await pending[i];

  expect(collection).toMatchObject({ userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false, databaseQueryData: false, queues: false });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("No chat with [redacted]");
  expect(sent[0]).toContain('"url":"https://app.test/conversations"');
  for (const text of [PHONE, "waId", "Ana", "eccos-locale", "test-agent", '"user":']) expect(sent[0]).not.toContain(text);
});
