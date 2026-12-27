/** Template writes with an account key: create, edit, delete and the header sample, against a fake Graph. */
import { env, exports } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { TemplateDefinitions } from "../../src/template-definitions";
import { bootstrapAccount, gatewayStub, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const FOREIGN = "WABA_FOREIGN";
const PATH = `/v1/wabas/${TEST_WABA_ID}`;
const limiters = env as { SEND_RATE_LIMITER?: RateLimit };
const appConfig = env as { META_APP_ID?: string };
const { META_APP_ID } = appConfig;
let apiKey = "";
let log: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await bootstrapAccount("other-account", FOREIGN, [{ phoneNumberId: "PN_FOREIGN" }]);
  await holdAlarms();
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  delete limiters.SEND_RATE_LIMITER;
  appConfig.META_APP_ID = META_APP_ID;
  vi.restoreAllMocks();
  await reset();
});

const QUICK_REPLIES = {
  name: "visit_reminder",
  language: "es",
  category: "UTILITY",
  parameter_format: "NAMED",
  components: [
    { type: "BODY", text: "Hola {{nombre}}", example: { body_text_named_params: [{ param_name: "nombre", example: "Ana" }] } },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Confirmar" }, { type: "QUICK_REPLY", text: "Cambiar" }] },
  ],
};
const FLOW = {
  name: "book_visit",
  language: "en_US",
  category: "MARKETING",
  allow_category_change: true,
  message_send_ttl_seconds: 43200,
  components: [
    { type: "BODY", text: "Book your visit" },
    { type: "BUTTONS", buttons: [{ type: "FLOW", text: "Book", flow_id: "123", flow_action: "navigate", navigate_screen: "WELCOME" }] },
  ],
};
const EDIT = { category: "MARKETING", components: [{ type: "BODY", text: "New text" }] };
const PNG = new Uint8Array([137, 80, 78, 71]);

const request = (method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}) =>
  exports.default.fetch(`http://example.com${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", ...headers },
    body,
  });
const create = (body: unknown = FLOW, waba = TEST_WABA_ID) => request("POST", `/v1/wabas/${waba}/templates`, JSON.stringify(body));
const edit = (id = "77", body: unknown = EDIT, waba = TEST_WABA_ID) =>
  request("POST", `/v1/wabas/${waba}/templates/${id}`, JSON.stringify(body));
const remove = (id = "77", waba = TEST_WABA_ID) => request("DELETE", `/v1/wabas/${waba}/templates/${id}`);
const upload = (bytes: BodyInit = PNG, type = "image/png", waba = TEST_WABA_ID) =>
  request("POST", `/v1/wabas/${waba}/template-samples`, bytes, { "content-type": type });

type Answer = () => Response | Promise<Response>;
interface Graph {
  /** `GET /{template id}`. */
  node?: Answer;
  /** `GET /{waba}/message_templates`. */
  list?: Answer;
  write?: Answer;
}

const refusal = (code: number, status = 400) => Response.json({ error: { code, message: "Secret text refused" } }, { status });

/** This WABA has template 77, `promo` in Spanish. */
function mockGraph({ node, list, write }: Graph = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { pathname } = new URL(String(input));
    if ((init?.method ?? "GET") !== "GET") {
      if (write) return write();
      if (pathname.endsWith("/uploads")) return Response.json({ id: "upload:S1?sig=abc" });
      if (pathname.includes("/upload:S1")) return Response.json({ h: "4::aW" });
      return Response.json({ success: true });
    }
    if (pathname.endsWith("/message_templates")) {
      return list?.() ?? Response.json({ data: [{ id: "76", name: "promo", language: "en" }, { id: "77", name: "promo", language: "es" }] });
    }
    return node?.() ?? Response.json({ id: "77", name: "promo", language: "es" });
  });
}

type Spy = ReturnType<typeof mockGraph>;
const writes = (spy: Spy) => spy.mock.calls.filter(([, init]) => (init?.method ?? "GET") !== "GET");
const sent = (spy: Spy) => {
  const [[url, init]] = writes(spy) as [Spy["mock"]["calls"][number]];
  return { method: init?.method, url: String(url), body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) };
};
const lines = () => log.mock.calls.map(([line]: unknown[]) => String(line)).filter((line: string) => line.includes('"template_'));

describe("create", () => {
  it.each([["quick replies", QUICK_REPLIES], ["a Flow button", FLOW]])("sends Meta's object for %s as it came", async (_, template) => {
    const answer = { id: "99", status: "PENDING", category: "MARKETING" };
    const graph = mockGraph({ write: () => Response.json(answer) });
    const res = await create(template);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(answer);
    expect(graph).toHaveBeenCalledTimes(1);
    const { method, url, body } = sent(graph);
    expect(method).toBe("POST");
    expect(url).toMatch(new RegExp(`/${TEST_WABA_ID}/message_templates$`));
    expect(body).toEqual(template);
    expect(new Headers(graph.mock.calls[0]![1]?.headers).get("authorization")).toBe("Bearer tenant-token");
  });

  it("names an unknown top-level field and does not call Meta", async () => {
    const graph = mockGraph();
    const res = await create({ ...FLOW, bodyText: "Hi" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.stringContaining('"bodyText"') });
    expect(graph).not.toHaveBeenCalled();
  });

  it.each(["{nope", "", "null", "[]", '"text"'])("refuses the body %j", async (body) => {
    const graph = mockGraph();
    const res = await request("POST", `${PATH}/templates`, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid body" });
    expect(graph).not.toHaveBeenCalled();
  });
});

describe("edit", () => {
  it("sends only the change, to the template's own id", async () => {
    const graph = mockGraph();
    const res = await edit();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(sent(graph)).toEqual({ method: "POST", url: expect.stringMatching(/\/77$/), body: EDIT });
  });

  it.each(["name", "language", "allow_category_change"])("refuses %s, which Meta's edit does not take", async (field) => {
    const graph = mockGraph();
    const res = await edit("77", { ...EDIT, [field]: "x" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining(`"${field}"`) });
    expect(graph).not.toHaveBeenCalled();
  });
});

it("delete removes that one translation, never the whole name", async () => {
  const graph = mockGraph();
  const res = await remove();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true });
  const { method, url } = sent(graph);
  expect(method).toBe("DELETE");
  expect(new URL(url).pathname).toMatch(new RegExp(`/${TEST_WABA_ID}/message_templates$`));
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ name: "promo", hsm_id: "77" });
});

const CHANGES = [["edit", edit], ["delete", remove]] as const;

it.each([
  ["edit", edit, undefined, 200],
  ["delete", remove, undefined, 200],
  ["edit of unknown outcome", edit, () => refusal(2, 503), 502],
] as const)("%s drops the cached copy, so the next send reads the new one", async (_, change, write, status) => {
  let text = "old";
  mockGraph({ write, list: () => Response.json({ data: [{ id: "77", name: "promo", language: "es", components: [{ type: "BODY", text }] }] }) });
  const cached = () =>
    runInDurableObject(gatewayStub(), (instance) =>
      (instance as unknown as { templateDefinitions: TemplateDefinitions }).templateDefinitions.get("promo", "es"),
    );
  await cached();
  text = "new";
  expect(await cached()).toEqual([{ type: "BODY", text: "old" }]);
  expect((await change()).status).toBe(status);
  expect(await cached()).toEqual([{ type: "BODY", text: "new" }]);
});

describe.each(CHANGES)("%s checks whose template it is", (_, change) => {
  it.each<[string, Graph]>([
    ["is another WABA's, whose name this one also uses", { node: () => Response.json({ id: "88", name: "promo", language: "es" }) }],
    ["is another WABA's, under a name this one lacks", { node: () => Response.json({ id: "88", name: "other", language: "es" }) }],
    ["is not a template", { node: () => Response.json({ id: "88" }) }],
    ["does not exist", { node: () => refusal(100) }],
  ])("404 and no write when the id %s", async (_case, graph) => {
    const spy = mockGraph(graph);
    const res = await change("88");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "template not found" });
    expect(spy).toHaveBeenCalled();
    expect(writes(spy)).toEqual([]);
  });

  it("404 without calling Meta when the id is not one", async () => {
    const spy = mockGraph();
    expect((await change("promo")).status).toBe(404);
    expect((await change("77%2Fsubscribed_apps")).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each<[string, Graph]>([
    ["the token is rejected", { node: () => refusal(190, 401) }],
    ["Meta fails", { node: () => refusal(100, 500) }],
    ["the id's read times out", { node: () => Promise.reject(new Error("timed out")) }],
    ["the id's read is not JSON", { node: () => new Response("<html>") }],
    ["the list fails", { list: () => refusal(2, 500) }],
    ["the list is not JSON", { list: () => new Response("<html>") }],
  ])("502, with nothing unknown and no write, when %s", async (_case, graph) => {
    const spy = mockGraph(graph);
    const res = await change();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false });
    expect(body).not.toHaveProperty("outcome");
    expect(writes(spy)).toEqual([]);
  });
});

describe("header sample", () => {
  it("uploads the raw file and answers its handle", async () => {
    const graph = mockGraph();
    const res = await upload(PNG, "Image/PNG; charset=binary");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, handle: "4::aW" });
    const [session, bytes] = graph.mock.calls;
    expect(Object.fromEntries(new URL(String(session![0])).searchParams)).toMatchObject({ file_length: "4", file_type: "image/png" });
    expect(new Uint8Array(bytes![1]?.body as ArrayBuffer)).toEqual(PNG);
  });

  it.each([
    ["a type Meta takes no header of", new Uint8Array(4), "image/gif", 400, "unsupported Content-Type"],
    ["an empty file", new Uint8Array(0), "image/png", 400, "needs a file"],
    ["an image over 5 MB", new Uint8Array(5 * 1024 * 1024 + 1), "image/png", 413, "too large"],
  ])("refuses %s without calling Meta", async (_case, bytes, type, status, error) => {
    const graph = mockGraph();
    const res = await upload(bytes, type);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.stringContaining(error) });
    expect(graph).not.toHaveBeenCalled();
  });

  it("answers 503 when the install has no Meta app id", async () => {
    delete appConfig.META_APP_ID;
    const graph = mockGraph();
    expect((await upload()).status).toBe(503);
    expect(graph).not.toHaveBeenCalled();
  });
});

const WRITES = [["create", () => create(), "template_create"], ["edit", () => edit(), "template_edit"], ["delete", () => remove(), "template_delete"], ["sample", () => upload(), "template_sample"]] as const;

describe.each(WRITES)("every write: %s", (_, write, event) => {
  it("passes on Meta's refusal, and logs its code but none of its text", async () => {
    const graph = mockGraph({ write: () => refusal(80008) });
    const res = await write();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: { error: { code: 80008, message: "Secret text refused" } } });
    expect(writes(graph)).toHaveLength(1);
    expect(lines()).toHaveLength(1);
    const { time, level, correlationId, ...line } = JSON.parse(lines()[0]!);
    expect(correlationId).toEqual(expect.any(String));
    expect(line).toEqual({ event, status: 502, wabaId: TEST_WABA_ID, httpStatus: 400, errorCode: 80008, errorSubcode: null, errorType: null });
  });

  it.each<[string, Answer]>([
    ["a timeout", () => Promise.reject(new Error("timed out"))],
    ["a 5xx", () => refusal(1, 503)],
  ])("says the outcome is unknown after %s, and does not retry", async (_case, answer) => {
    const graph = mockGraph({ write: answer });
    const res = await write();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ ok: false, outcome: "unknown" });
    expect(writes(graph)).toHaveLength(1);
  });

  it("logs a success with the WABA id and nothing of the template", async () => {
    mockGraph();
    expect((await write()).status).toBe(200);
    expect(lines()).toHaveLength(1);
    const { time, level, correlationId, ...line } = JSON.parse(lines()[0]!);
    expect(line).toEqual({ event, status: 200, wabaId: TEST_WABA_ID });
  });

  it("draws on a budget of its own, apart from messages", async () => {
    const limit = vi.fn(async (_: { key: string }) => ({ success: false }));
    limiters.SEND_RATE_LIMITER = { limit };
    const graph = mockGraph();
    const res = await write();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: "rate limited" });
    await request("POST", `${PATH}/messages`, JSON.stringify({ to: "34600000000", type: "text", text: { body: "Hi" } }));
    const [own, message] = limit.mock.calls.map(([options]) => options.key);
    expect(own).toBe(`${TEST_ACCOUNT_ID}:${TEST_WABA_ID}:template`);
    expect(message).not.toBe(own);
    expect(graph).not.toHaveBeenCalled();
  });

  it.each([
    ["the account is suspended", () => getControlPlaneStub(env).setAccountSuspension(TEST_ACCOUNT_ID, "policy_violation"), 403, "account_suspended"],
    ["the WABA is suspended", () => getControlPlaneStub(env).setWabaSuspension(TEST_WABA_ID, "policy_violation"), 403, "waba_suspended"],
    ["billing pauses sending", () => getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed" }), 402, "subscription_required"],
  ] as const)("is refused as a send is while %s", async (_case, block, status, code) => {
    await block();
    const graph = mockGraph();
    const res = await write();
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ ok: false, code });
    expect(graph).not.toHaveBeenCalled();
  });
});

it("a 2xx from Meta that is not JSON leaves the outcome unknown", async () => {
  for (const write of [create, edit, remove]) {
    mockGraph({ write: () => new Response("<html>") });
    const res = await write();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, outcome: "unknown", error: null });
  }
});

it.each([
  ["create", () => create(FLOW, FOREIGN)],
  ["edit", () => edit("77", EDIT, FOREIGN)],
  ["delete", () => remove("77", FOREIGN)],
  ["sample", () => upload(PNG, "image/png", FOREIGN)],
])("another account's WABA: %s is a 404 with no call to Meta", async (_, write) => {
  const graph = mockGraph();
  const res = await write();
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ ok: false, error: "WABA is not configured" });
  expect(graph).not.toHaveBeenCalled();
});

it("refuses text that is not UTF-8 instead of sending it altered", async () => {
  const graph = mockGraph();
  const latin1 = Uint8Array.from(JSON.stringify({ ...FLOW, name: "ma\u00f1ana" }), (char) => char.charCodeAt(0));
  const res = await request("POST", `${PATH}/templates`, latin1);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ ok: false, error: "invalid body" });
  expect(graph).not.toHaveBeenCalled();
});

it("a sample draws on the rate limit before its file is read: over both limits, it is a 429", async () => {
  limiters.SEND_RATE_LIMITER = { limit: async () => ({ success: false }) };
  expect((await upload(new Uint8Array(5 * 1024 * 1024 + 1))).status).toBe(429);
});

describe("the body's size", () => {
  const big = new TextEncoder().encode(JSON.stringify({ ...FLOW, name: "x".repeat(256 * 1024) }));
  /** A streamed body travels without `Content-Length`. */
  const streamed = (bytes: Uint8Array) =>
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });

  it.each([
    ["create", () => `${PATH}/templates`, "application/json", big],
    ["edit", () => `${PATH}/templates/77`, "application/json", big],
    ["sample", () => `${PATH}/template-samples`, "image/png", new Uint8Array(5 * 1024 * 1024 + 1)],
  ])("%s: 413 with or without Content-Length, before Meta is called", async (_, path, type, bytes) => {
    const graph = mockGraph();
    for (const body of [bytes, streamed(bytes)]) {
      const res = await request("POST", path(), body, { "content-type": type });
      expect(res.status).toBe(413);
      expect(await res.json()).toEqual({ ok: false, error: "request body is too large" });
    }
    expect(graph).not.toHaveBeenCalled();
  });

  it("a streamed body within the limit goes through", async () => {
    const graph = mockGraph();
    const res = await request("POST", `${PATH}/templates`, streamed(new TextEncoder().encode(JSON.stringify(FLOW))));
    expect(res.status).toBe(200);
    expect(sent(graph).body).toEqual(FLOW);
  });
});

it("needs an account key", async () => {
  const graph = mockGraph();
  const res = await exports.default.fetch(`http://example.com${PATH}/templates`, { method: "POST", body: JSON.stringify(FLOW) });
  expect(res.status).toBe(401);
  expect(graph).not.toHaveBeenCalled();
});
