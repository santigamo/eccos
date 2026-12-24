import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateTemplateInput, UploadTemplateSampleInput } from "@eccos/gateway-contract";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { GatewayRPC } from "../../src/rpc";
import { forgetTokenReports } from "../../src/token-health";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

beforeEach(async () => {
  await bootstrapAccount();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const rpc = () => new GatewayRPC(createExecutionContext(), env);
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
const SAMPLE = "https://scontent.whatsapp.net/v/sample.png?x=1";
const IMAGE = { type: "HEADER", format: "IMAGE", example: { header_handle: [SAMPLE] } };

interface Meta {
  components?: unknown[];
  sample?: () => Response;
  session?: () => Response;
  bytes?: () => Response;
  list?: () => Response;
}

function mockMeta({ components = [IMAGE], sample, session, bytes, list }: Meta = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === SAMPLE) return sample?.() ?? new Response(PNG, { headers: { "content-type": "image/png" } });
    if (url.includes("/uploads?")) return session?.() ?? Response.json({ id: "upload:S1?sig=abc" });
    if (url.includes("/upload:S1")) return bytes?.() ?? Response.json({ h: "4::aW" });
    if ((init?.method ?? "GET") === "GET") {
      return list?.() ?? Response.json({ data: [{ id: "77", name: "promo", language: "es", components }] });
    }
    return Response.json({ id: "99", status: "PENDING", category: "MARKETING", success: true });
  });
}

type Calls = ReturnType<typeof mockMeta>["mock"]["calls"];
const urls = (calls: Calls) => calls.map(([input]) => String(input));
const submitted = (calls: Calls) => JSON.parse(String(calls.at(-1)?.[1]?.body)) as { components: unknown[] };

const upload = (over: Partial<UploadTemplateSampleInput> = {}): UploadTemplateSampleInput => ({
  wabaId: TEST_WABA_ID,
  format: "image",
  mimeType: "image/png",
  bytes: PNG,
  ...over,
});
const draft = (header: CreateTemplateInput["header"]): CreateTemplateInput => ({
  wabaId: TEST_WABA_ID,
  name: "promo_new",
  language: "es",
  category: "MARKETING",
  header,
  bodyText: "Feliz Navidad",
});
const sampleOf = { name: "promo", language: "es" };

describe("uploadTemplateSample", () => {
  it("opens a session on the app, sends the bytes and returns the handle", async () => {
    const { calls } = mockMeta().mock;
    expect(await rpc().uploadTemplateSample(upload(), TEST_ACCOUNT_ID)).toEqual({ ok: true, handle: "4::aW" });
    const session = new URL(urls(calls)[0]!);
    expect(session.pathname).toMatch(/\/test-app-id\/uploads$/);
    expect(Object.fromEntries(session.searchParams)).toEqual({ file_name: "file.png", file_length: "4", file_type: "image/png" });
    expect(urls(calls)[1]).toMatch(/\/upload:S1\?sig=abc$/);
    const headers = new Headers(calls[1]![1]?.headers);
    expect(headers.get("authorization")).toMatch(/^OAuth /);
    expect(headers.get("file_offset")).toBe("0");
    expect(calls[1]![1]?.body).toEqual(PNG);
  });

  it("answers Meta's refusal in its words", async () => {
    mockMeta({ session: () => Response.json({ error: { code: 100, message: "bad file" } }, { status: 400 }) });
    expect(await rpc().uploadTemplateSample(upload(), TEST_ACCOUNT_ID)).toEqual({ ok: false, detail: "bad file" });
  });

  it("says nothing of Meta's when it did not answer, or answered without a session or a handle", async () => {
    for (const meta of [
      { session: () => { throw new Error("timed out"); } },
      { session: () => Response.json({ id: "" }) },
      { bytes: () => Response.json({}) },
    ] satisfies Meta[]) {
      mockMeta(meta);
      expect(await rpc().uploadTemplateSample(upload(), TEST_ACCOUNT_ID)).toEqual({ ok: false, detail: null });
      vi.restoreAllMocks();
    }
  });

  it("a token Meta rejects on the bytes, sent as OAuth, is reported like any other", async () => {
    forgetTokenReports();
    await runInDurableObject(getControlPlaneStub(env), (i) => {
      const own = i as unknown as { env: object };
      own.env = { ...own.env, OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };
    });
    mockMeta({ bytes: () => Response.json({ error: { code: 190, message: "expired" } }, { status: 401 }) });
    await rpc().uploadTemplateSample(upload(), TEST_ACCOUNT_ID);
    const rejectedAt = () =>
      runInDurableObject(getControlPlaneStub(env), (i) =>
        i.sql.exec("SELECT token_rejected_at FROM wabas WHERE waba_id = ?", TEST_WABA_ID).one().token_rejected_at,
      );
    await vi.waitFor(async () => expect(await rejectedAt()).toEqual(expect.any(Number)));
  });

  it("refuses a wrong type, an empty or oversized file and another account, without calling Meta", async () => {
    const spy = mockMeta();
    for (const [bad, message] of [
      [{ mimeType: "image/gif" }, "image/jpeg or image/png"],
      [{ format: "document" as const }, "application/pdf"],
      [{ bytes: new ArrayBuffer(0) }, "needs a file"],
      [{ bytes: new ArrayBuffer(5 * 1024 * 1024 + 1) }, "over 5 MB"],
    ] as const) {
      await expect(rpc().uploadTemplateSample(upload(bad), TEST_ACCOUNT_ID)).rejects.toThrow(message);
    }
    await expect(rpc().uploadTemplateSample(upload(), "other-account")).rejects.toThrow(/not owned|does not exist/);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("a template with a media header", () => {
  it.each(["image", "video", "document"] as const)("creates a %s header from an uploaded handle, first in the components", async (format) => {
    const { calls } = mockMeta().mock;
    expect(await rpc().createTemplate(draft({ format, handle: "4::up" }), TEST_ACCOUNT_ID)).toMatchObject({ ok: true, id: "99" });
    expect(calls).toHaveLength(1);
    expect(submitted(calls).components).toEqual([
      { type: "HEADER", format: format.toUpperCase(), example: { header_handle: ["4::up"] } },
      { type: "BODY", text: "Feliz Navidad" },
    ]);
  });

  it("an edit that keeps the sample uploads Meta's own copy again: a link is not a handle", async () => {
    const { calls } = mockMeta().mock;
    const { category: _category, ...content } = draft({ format: "image", sampleOf });
    const result = await rpc().editTemplate({ ...content, name: "promo", templateId: "77" }, TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: true });
    expect(urls(calls)).toContain(SAMPLE);
    expect(submitted(calls).components[0]).toEqual({ type: "HEADER", format: "IMAGE", example: { header_handle: ["4::aW"] } });
  });

  it.each<[string, Meta]>([
    ["the template has no such header", { components: [{ type: "BODY", text: "Hi" }] }],
    ["the header is of another format", { components: [{ ...IMAGE, format: "VIDEO" }] }],
    ["the link has expired", { sample: () => new Response("gone", { status: 403 }) }],
    ["the link answers something else", { sample: () => new Response("<html>", { headers: { "content-type": "text/html" } }) }],
    ["the link redirects", { sample: () => new Response(null, { status: 302, headers: { location: "http://elsewhere.test" } }) }],
    ["the file does not fit in memory", { sample: () => new Response(new Uint8Array(33 * 1024 * 1024), { headers: { "content-type": "image/png" } }) }],
  ])("submits nothing when %s", async (_case, meta) => {
    const { calls } = mockMeta(meta).mock;
    const result = await rpc().createTemplate(draft({ format: "image", sampleOf }), TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: false, code: "sample_unavailable", detail: null });
    expect(calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  });

  it.each<[string, Meta, object]>([
    ["the list fails", { list: () => Response.json({ error: { code: 2, message: "try later" } }, { status: 500 }) }, { code: "graph", detail: "try later" }],
    ["Meta limits the upload", { session: () => Response.json({ error: { code: 80008, message: "slow down" } }, { status: 400 }) }, { code: "rate_limited", detail: "slow down" }],
  ])("keeps Meta's reason when %s", async (_case, meta, refusal) => {
    mockMeta(meta);
    expect(await rpc().createTemplate(draft({ format: "image", sampleOf }), TEST_ACCOUNT_ID)).toEqual({ ok: false, ...refusal });
  });
});

describe("uploadHeaderMedia", () => {
  const file = (over: object = {}) => ({ ...upload(), phoneNumberId: "PNID1", ...over });

  it("uploads for the sending number, without the operator's file name, and returns the id", async () => {
    const { calls } = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "900" })).mock;
    expect(await rpc().uploadHeaderMedia(file(), TEST_ACCOUNT_ID)).toEqual({ ok: true, id: "900" });
    expect(urls(calls as Calls)).toEqual([expect.stringMatching(/\/PNID1\/media$/)]);
    const form = calls[0]![1]?.body as FormData;
    expect(form.get("messaging_product")).toBe("whatsapp");
    expect(form.get("type")).toBe("image/png");
    const sent = form.get("file") as unknown as File;
    expect([sent.name, sent.type, sent.size]).toEqual(["file.png", "image/png", 4]);
  });

  it("answers Meta's refusal, and nothing when Meta did not answer", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    spy.mockResolvedValueOnce(Response.json({ error: { code: 131053, message: "bad type" } }, { status: 400 }));
    expect(await rpc().uploadHeaderMedia(file(), TEST_ACCOUNT_ID)).toEqual({ ok: false, detail: "bad type" });
    spy.mockRejectedValueOnce(new Error("timed out"));
    expect(await rpc().uploadHeaderMedia(file(), TEST_ACCOUNT_ID)).toEqual({ ok: false, detail: null });
  });

  it("refuses another account, another number and a wrong file without calling Meta", async () => {
    const spy = mockMeta();
    await expect(rpc().uploadHeaderMedia(file(), "other-account")).rejects.toThrow(/not owned|does not exist/);
    await expect(rpc().uploadHeaderMedia(file({ phoneNumberId: "PNID9" }), TEST_ACCOUNT_ID)).rejects.toThrow("not registered");
    await expect(rpc().uploadHeaderMedia(file({ mimeType: "image/gif" }), TEST_ACCOUNT_ID)).rejects.toThrow("image/jpeg or image/png");
    expect(spy).not.toHaveBeenCalled();
  });
});
