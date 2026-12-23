/** `status: "read"` on the messages endpoint: a read receipt, with or without Meta's typing indicator. */
import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset } from "cloudflare:test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const READ = { status: "read", message_id: "wamid.IN", typing_indicator: { type: "text" } };
const limiters = env as { SEND_RATE_LIMITER?: RateLimit };
let apiKey = "";

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await holdAlarms();
});

afterEach(async () => {
  delete limiters.SEND_RATE_LIMITER;
  vi.restoreAllMocks();
  await reset();
});

const post = (body: unknown) =>
  exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const mockMeta = (body: unknown = { success: true }, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(body), { status }));

it("reaches Meta as it came and is not kept as a message", async () => {
  const meta = mockMeta();
  const res = await post(READ);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, success: true });
  expect(res.headers.get("x-eccos-send-state")).toBeNull();
  const [url, init] = meta.mock.calls[0]!;
  expect(String(url)).toMatch(/\/PNID1\/messages$/);
  expect(JSON.parse(String(init?.body))).toEqual({ messaging_product: "whatsapp", ...READ });
  const rows = await new GatewayRPC(createExecutionContext(), env).listOutbound({ wabaId: TEST_WABA_ID }, TEST_ACCOUNT_ID);
  expect(rows).toEqual([]);
});

it("answers Meta's refusal as a send does, and logs its code without the message id", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const refusal = { error: { code: 131009, message: "Parameter value is not valid" } };
  mockMeta(refusal, 400);
  const res = await post(READ);
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ ok: false, error: refusal });
  const lines = log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes('"read_receipt"'));
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({ status: 502, ok: false, httpStatus: 400, errorCode: 131009 });
  expect(lines[0]).not.toContain("wamid.IN");
});

it("a 2xx from Meta that does not confirm it is a failure", async () => {
  mockMeta({});
  expect((await post(READ)).status).toBe(502);
});

it("has its own rate limit, so typing never uses up the sends", async () => {
  const limit = vi.fn(async (_: { key: string }) => ({ success: false }));
  limiters.SEND_RATE_LIMITER = { limit };
  const meta = mockMeta();
  expect((await post(READ)).status).toBe(429);
  expect((await post({ to: "34600000000", type: "text", text: { body: "Hi" } })).status).toBe(429);
  const [read, send] = limit.mock.calls.map(([options]) => options.key);
  expect(read).not.toBe(send);
  expect(meta).not.toHaveBeenCalled();
});

it.each([{ status: "read" }, { status: "read", message_id: "" }, { status: "read", message_id: 7 }])(
  "refuses %j, which names no message",
  async (body) => {
    const meta = mockMeta();
    expect((await post(body)).status).toBe(400);
    expect(meta).not.toHaveBeenCalled();
  },
);

it("a message without a recipient is still refused, never taken for a read receipt", async () => {
  const meta = mockMeta();
  for (const to of [null, undefined]) {
    const res = await post({ to, type: "text", text: { body: "Hi" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("invalid to") });
  }
  expect(meta).not.toHaveBeenCalled();
});
