import { env } from "cloudflare:workers";
import { createExecutionContext, runInDurableObject, reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatewayRPC } from "../../src/rpc";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";
import { validateTemplateDraft, validateTemplateEdit } from "@eccos/core/template-rules";

/**
 * `createTemplate` / `deleteTemplate` — the console's authoring surface.
 *
 * Two invariants shape every test here. The RPC adds SCOPING and never reshapes
 * the request: what reaches Meta is the body the console described, plus the
 * WABA's own credentials. And ownership is the control plane's, always — a WABA
 * the account does not own fails closed before any credential is opened.
 */

beforeEach(async () => {
  await bootstrapAccount();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

function makeRpc() {
  return new GatewayRPC(createExecutionContext(), env);
}

function draft(overrides: Record<string, unknown> = {}) {
  return {
    wabaId: TEST_WABA_ID,
    name: "order_update",
    language: "en_US",
    category: "UTILITY",
    bodyText: "Hi {{1}}, your order is on its way.",
    bodyExamples: ["Ada"],
    ...overrides,
  } as Parameters<GatewayRPC["createTemplate"]>[0];
}

/** A Graph mock that accepts any create with Meta's own success envelope. */
function mockCreateOk(category = "UTILITY") {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: "1234567890", status: "PENDING", category }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

/** The message the console's own core rule throws for this record. */
function coreMessage(validate: (record: Record<string, unknown>) => unknown, record: Record<string, unknown>): string {
  try {
    validate(record);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`core accepted ${JSON.stringify(record)}`);
}

function writes(fetchSpy: { mock: { calls: unknown[][] } }) {
  return fetchSpy.mock.calls.filter(([, init]) => ((init as RequestInit | undefined)?.method ?? "GET") !== "GET");
}

/** Input the console refuses, sent straight down the binding. */
const CONSOLE_REFUSED: Record<string, unknown>[] = [
  { bodyText: "   ", bodyExamples: [] },
  { bodyText: "Hi {{name}}", bodyExamples: ["Ada"] },
  { bodyText: "Hi {{1}} and {{3}}", bodyExamples: ["a", "b"] },
  { bodyExamples: ["Ada", "Bob"] },
  { bodyExamples: ["line one\nline two"] },
  { buttons: [{ text: "Track", url: "https://e.cc/track", exampleUrl: "https://e.cc/track" }] },
  { buttons: [{ text: "Track", url: "https://e.cc/t/{{1}}", exampleUrl: "ftp://e.cc/t/T-4" }] },
  { buttons: [{ text: "Track", url: "https://e.cc/t/{{code}}", exampleUrl: "https://e.cc/t/T-4" }] },
  { buttons: [{ text: "Track", url: "https://e.cc/t/{{my code}}", exampleUrl: "https://e.cc/t/T-4" }] },
  { footerText: "x".repeat(61) },
];

/** Fields outside the narrow shape, put at the root and inside every nested object. */
const UNKNOWN = { components: [{ type: "CAROUSEL" }], allow_category_change: true, parameter_format: "NAMED" };
const WITH_UNKNOWN = {
  ...UNKNOWN,
  footerText: "Eccos",
  buttons: [
    { text: "Track", url: "https://e.cc/t/{{1}}", exampleUrl: "https://e.cc/t/T-4", type: "OTP", ...UNKNOWN },
    { text: "Help", url: "https://e.cc/help", type: "QUICK_REPLY", ...UNKNOWN },
  ],
};
const HEADERS_WITH_UNKNOWN: [string, Record<string, unknown>][] = [
  ["a handle", { format: "image", handle: "4::aW", link: "https://e.cc/a.png", ...UNKNOWN }],
  ["a sampleOf", { format: "image", ...UNKNOWN, sampleOf: { name: "promo", language: "es", ...UNKNOWN } }],
];
/** All that Meta may get of {@link WITH_UNKNOWN} under either header. */
const NARROW_COMPONENTS = [
  { type: "HEADER", format: "IMAGE", example: { header_handle: ["4::aW"] } },
  { type: "BODY", text: "Hi {{1}}, your order is on its way.", example: { body_text: [["Ada"]] } },
  { type: "FOOTER", text: "Eccos" },
  {
    type: "BUTTONS",
    buttons: [
      { type: "URL", text: "Track", url: "https://e.cc/t/{{1}}", example: ["https://e.cc/t/T-4"] },
      { type: "URL", text: "Help", url: "https://e.cc/help" },
    ],
  },
];

/** Meta with the edited template and the `sampleOf` one, whose sample uploads again as `4::aW`. */
function mockMetaWithSample() {
  const sample = "https://scontent.whatsapp.net/sample.png";
  const header = { type: "HEADER", format: "IMAGE", example: { header_handle: [sample] } };
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (request, init) => {
    const url = String(request);
    if (url === sample) return new Response(new Uint8Array([137, 80]), { headers: { "content-type": "image/png" } });
    if (url.includes("/uploads?")) return Response.json({ id: "upload:S1" });
    if (url.includes("/upload:S1")) return Response.json({ h: "4::aW" });
    if ((init?.method ?? "GET") === "GET") {
      return Response.json({
        data: [
          { id: "555", name: "order_update", language: "en_US" },
          { id: "77", name: "promo", language: "es", components: [header] },
        ],
      });
    }
    return Response.json({ id: "555", status: "PENDING", category: "UTILITY", success: true });
  });
}

/** A Graph mock that refuses with one of Meta's own error envelopes. */
function mockGraphError(
  error: { code?: number; error_subcode?: number; message?: string },
  status = 400,
) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ error: { type: "OAuthException", ...error } }), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

describe("GatewayRPC.createTemplate", () => {
  it("passes the exact Graph body through and returns Meta's answer", async () => {
    // The RPC adds scoping, never reshaping: the WABA id and the bearer token
    // come from the registry, and everything else is what the console described.
    const fetchSpy = mockCreateOk();
    const result = await makeRpc().createTemplate(draft(), TEST_ACCOUNT_ID);
    expect(result).toEqual({
      ok: true,
      id: "1234567890",
      status: "PENDING",
      category: "UTILITY",
    });

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toMatch(new RegExp(`/${TEST_WABA_ID}/message_templates$`));
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "order_update",
      language: "en_US",
      category: "UTILITY",
      components: [
        {
          type: "BODY",
          text: "Hi {{1}}, your order is on its way.",
          example: { body_text: [["Ada"]] },
        },
      ],
    });
  });

  it("reports the category META assigned, not the one requested", async () => {
    // `allow_category_change` is now the default behaviour: Meta recategorises
    // on its own, and the console has to be able to say so.
    mockCreateOk("MARKETING");
    const result = await makeRpc().createTemplate(draft(), TEST_ACCOUNT_ID);
    expect(result).toMatchObject({ ok: true, category: "MARKETING" });
  });

  it("omits `example` for a zero-parameter body", async () => {
    const fetchSpy = mockCreateOk();
    await makeRpc().createTemplate(
      draft({ bodyText: "Welcome and congratulations!", bodyExamples: [] }),
      TEST_ACCOUNT_ID,
    );
    const body = JSON.parse(String(fetchSpy.mock.calls[0]![1]?.body));
    expect(body.components[0]).not.toHaveProperty("example");
  });

  it("passes a footer and URL buttons through to the Graph body", async () => {
    // The RPC never reshapes what the console described: a footer becomes a
    // FOOTER component after the BODY, and the buttons become a BUTTONS
    // component with URL buttons in order — exampleUrls included for the
    // dynamic ones, omitted for static ones.
    const fetchSpy = mockCreateOk();
    await makeRpc().createTemplate(
      draft({
        footerText: "Powered by Eccos",
        buttons: [
          { text: "Track", url: "https://example.com/track" },
          {
            text: "Status",
            url: "https://example.com/status?t={{1}}",
            exampleUrl: "https://example.com/status?t=T-4",
          },
        ],
      }),
      TEST_ACCOUNT_ID,
    );
    const body = JSON.parse(String(fetchSpy.mock.calls[0]![1]?.body));
    expect(body.components).toEqual([
      {
        type: "BODY",
        text: "Hi {{1}}, your order is on its way.",
        example: { body_text: [["Ada"]] },
      },
      { type: "FOOTER", text: "Powered by Eccos" },
      {
        type: "BUTTONS",
        buttons: [
          { type: "URL", text: "Track", url: "https://example.com/track" },
          {
            type: "URL",
            text: "Status",
            url: "https://example.com/status?t={{1}}",
            example: ["https://example.com/status?t=T-4"],
          },
        ],
      },
    ]);
  });

  it("fails closed for a WABA the account does not own, without calling Meta", async () => {
    // Tenant isolation: ownership is decided by the control plane before any
    // credential is opened.
    const fetchSpy = mockCreateOk();
    const error = await makeRpc()
      .createTemplate(draft(), "other-account")
      .then(() => null, (reason) => reason);
    expect(String(error?.message ?? error)).toMatch(/not owned|does not exist/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("works on a WABA that has no active phone yet", async () => {
    // The `setSubscriberConfig` asymmetry, applied to authoring: creation is a
    // WABA-LEVEL write that needs only the WABA id and its stored token, and an
    // account still waiting for its number is exactly the one preparing its
    // templates. Authoring precedes provisioning.
    await runInDurableObject(getControlPlaneStub(env), async (cp) => {
      await cp.registerWaba({
        accountId: TEST_ACCOUNT_ID,
        wabaId: "WABA_PENDING",
        metaAccessToken: "pending-token",
        provisioningStatus: "pending",
        phones: [],
      });
    });
    const fetchSpy = mockCreateOk();
    const result = await makeRpc().createTemplate(
      draft({ wabaId: "WABA_PENDING" }),
      TEST_ACCOUNT_ID,
    );
    expect(result).toMatchObject({ ok: true, id: "1234567890" });
    expect(String(fetchSpy.mock.calls[0]![0])).toMatch(/WABA_PENDING/);
  });

  it("maps Meta's codes to the closed vocabulary, subcode first", async () => {
    // Legible failures: the console renders per-code copy, so raw Graph JSON
    // never becomes the UI's contract. Meta reuses code 100 for every malformed
    // request, so only the SUBCODE separates "this name is taken" from "this
    // shape is wrong" — and an unmapped code degrades to `graph` carrying
    // Meta's own sentence.
    const cases = [
      { error: { code: 100, error_subcode: 2388024, message: "name exists" }, code: "name_taken", detail: "name exists" },
      { error: { code: 80008, message: "too many" }, code: "rate_limited", detail: "too many" },
      { error: { code: 100, message: "bad format" }, code: "invalid", detail: "bad format" },
      { error: { code: 999999, message: "meta says 999999" }, code: "graph", detail: "meta says 999999" },
    ] as const;

    for (const entry of cases) {
      vi.restoreAllMocks();
      mockGraphError({ ...entry.error });
      const result = await makeRpc().createTemplate(draft(), TEST_ACCOUNT_ID);
      expect(result, JSON.stringify(entry.error)).toEqual({
        ok: false,
        code: entry.code,
        detail: entry.detail,
      });
    }
  });

  it("falls back to the HTTP status when Meta sends no message text", async () => {
    mockGraphError({}, 502);
    expect(await makeRpc().createTemplate(draft(), TEST_ACCOUNT_ID)).toEqual({
      ok: false,
      code: "graph",
      detail: "HTTP 502",
    });
  });

  it("throws on malformed input, because only a regressed console can produce it", async () => {
    // Defense in depth: the dashboard validator is the strict one and the only
    // caller. Reaching any of these means that validator regressed, which is a
    // programmer error — a throw in the logs, not a failure code in the UI.
    const fetchSpy = mockCreateOk();
    for (const bad of [
      { name: "Order Update" },
      { language: "english" },
      { category: "AUTHENTICATION" },
      { bodyText: "" },
      { bodyText: "x".repeat(1025) },
      { bodyExamples: [""] },
      { bodyExamples: Array.from({ length: 31 }, () => "x") },
      { footerText: "" },
      { footerText: "x".repeat(61) },
      { footerText: "a one\na two" },
      { footerText: "Hi {{1}}" },
      { buttons: Array.from({ length: 4 }, () => ({ text: "x", url: "https://e.cc" })) },
      { buttons: [{ text: "", url: "https://e.cc" }] },
      { buttons: [{ text: "x", url: "ftp://e.cc" }] },
      { buttons: [{ text: "x", url: "https://e.cc/{{1}}" }] },
      { buttons: [{ text: "x", url: "https://e.cc/{{1}}", exampleUrl: "" }] },
    ]) {
      const error = await makeRpc()
        .createTemplate(draft(bad), TEST_ACCOUNT_ID)
        .then(() => null, (reason) => reason);
      expect(error, JSON.stringify(bad)).not.toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses what the console refuses, with the console's message, for any caller on the binding", async () => {
    const fetchSpy = mockCreateOk();
    for (const bad of CONSOLE_REFUSED) {
      const request = draft(bad);
      const expected = coreMessage(validateTemplateDraft, request as unknown as Record<string, unknown>);
      await expect(makeRpc().createTemplate(request, TEST_ACCOUNT_ID), JSON.stringify(bad)).rejects.toThrow(expected);
    }
    expect(writes(fetchSpy)).toHaveLength(0);
  });

  it("refuses a non-object request the way the console does", async () => {
    const fetchSpy = mockCreateOk();
    for (const bad of [null, [], "order_update"]) {
      await expect(
        makeRpc().createTemplate(bad as unknown as Parameters<GatewayRPC["createTemplate"]>[0], TEST_ACCOUNT_ID),
      ).rejects.toThrow();
    }
    expect(writes(fetchSpy)).toHaveLength(0);
  });

  it("sends Meta the normalized values, as the console would", async () => {
    const fetchSpy = mockCreateOk();
    await makeRpc().createTemplate(
      draft({
        name: " order_update ",
        language: " en_US ",
        bodyExamples: [" Ada "],
        footerText: " Powered by Eccos ",
        buttons: [{ text: " Track ", url: " https://e.cc/t/{{1}} ", exampleUrl: " https://e.cc/t/T-4 " }],
      }),
      TEST_ACCOUNT_ID,
    );
    const body = JSON.parse(String(fetchSpy.mock.calls[0]![1]?.body));
    expect(body.name).toBe("order_update");
    expect(body.language).toBe("en_US");
    expect(body.components[0].example).toEqual({ body_text: [["Ada"]] });
    expect(body.components[1]).toEqual({ type: "FOOTER", text: "Powered by Eccos" });
    expect(body.components[2].buttons[0]).toMatchObject({ text: "Track", url: "https://e.cc/t/{{1}}", example: ["https://e.cc/t/T-4"] });
  });

  it("refuses a button url over 2000 characters with the core message", async () => {
    const fetchSpy = mockCreateOk();
    await expect(
      makeRpc().createTemplate(
        draft({ buttons: [{ text: "Go", url: `https://e.cc/${"x".repeat(2000)}` }] }),
        TEST_ACCOUNT_ID,
      ),
    ).rejects.toThrow("button url is at most 2000 characters");
    expect(writes(fetchSpy)).toHaveLength(0);
  });

  it.each(HEADERS_WITH_UNKNOWN)("never sends Meta a field outside the narrow shape, with %s", async (_case, header) => {
    const fetchSpy = mockMetaWithSample();
    const result = await makeRpc().createTemplate(draft({ ...WITH_UNKNOWN, header }), TEST_ACCOUNT_ID);
    expect(result).toMatchObject({ ok: true });
    const [url, init] = fetchSpy.mock.calls.at(-1)!;
    expect(String(url)).toMatch(new RegExp(`/${TEST_WABA_ID}/message_templates$`));
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "order_update",
      language: "en_US",
      category: "UTILITY",
      components: NARROW_COMPONENTS,
    });
  });
});

describe("GatewayRPC.deleteTemplate", () => {
  it("deletes exactly one translation, by name AND hsm_id", async () => {
    // The name-only form of Meta's DELETE removes every language. The row the
    // operator clicked is one name+language pair, so this asserts the
    // per-translation form is what actually leaves.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const result = await makeRpc().deleteTemplate(
      { wabaId: TEST_WABA_ID, name: "order_update", templateId: "1234567890" },
      TEST_ACCOUNT_ID,
    );
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(init?.method).toBe("DELETE");
    const query = new URL(String(url)).searchParams;
    expect(query.get("name")).toBe("order_update");
    expect(query.get("hsm_id")).toBe("1234567890");
  });

  it("fails closed for a WABA the account does not own, and throws on a malformed id", async () => {
    const fetchSpy = mockCreateOk();
    const unowned = await makeRpc()
      .deleteTemplate(
        { wabaId: TEST_WABA_ID, name: "order_update", templateId: "1234567890" },
        "other-account",
      )
      .then(() => null, (reason) => reason);
    expect(String(unowned?.message ?? unowned)).toMatch(/not owned|does not exist/);

    const malformed = await makeRpc()
      .deleteTemplate(
        { wabaId: TEST_WABA_ID, name: "order_update", templateId: "not-an-id" },
        TEST_ACCOUNT_ID,
      )
      .then(() => null, (reason) => reason);
    expect(malformed).not.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns a legible refusal rather than throwing when Meta says no", async () => {
    mockGraphError({ code: 100, message: "template not found" });
    expect(
      await makeRpc().deleteTemplate(
        { wabaId: TEST_WABA_ID, name: "order_update", templateId: "1234567890" },
        TEST_ACCOUNT_ID,
      ),
    ).toEqual({ ok: false, code: "graph", detail: "template not found" });
  });
});

describe("GatewayRPC.editTemplate", () => {
  function edit(overrides: Record<string, unknown> = {}) {
    return {
      ...draft(),
      category: undefined,
      templateId: "555",
      ...overrides,
    } as Parameters<GatewayRPC["editTemplate"]>[0];
  }

  /** First call: the ownership lookup. Second: the edit itself. */
  function mockLookupThen(rows: unknown[], editResponse: Response) {
    return vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ data: rows }))
      .mockResolvedValueOnce(editResponse);
  }

  it("checks the id is this WABA's translation, then replaces its components", async () => {
    const fetchSpy = mockLookupThen(
      [{ id: "555", name: "order_update", language: "en_US" }],
      Response.json({ success: true }),
    );
    const result = await makeRpc().editTemplate(edit({ footerText: "Eccos" }), TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: true });

    const lookup = new URL(String(fetchSpy.mock.calls[0]![0]));
    expect(lookup.pathname).toMatch(new RegExp(`/${TEST_WABA_ID}/message_templates$`));
    expect(lookup.searchParams.get("name")).toBe("order_update");

    const [url, init] = fetchSpy.mock.calls[1]!;
    expect(String(url)).toMatch(/\/555$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      components: [
        { type: "BODY", text: "Hi {{1}}, your order is on its way.", example: { body_text: [["Ada"]] } },
        { type: "FOOTER", text: "Eccos" },
      ],
    });
  });

  it("sends a category change only when one is asked for", async () => {
    const fetchSpy = mockLookupThen([{ id: "555", name: "order_update", language: "en_US" }], Response.json({ success: true }));
    await makeRpc().editTemplate(edit({ category: "MARKETING" }), TEST_ACCOUNT_ID);
    expect(JSON.parse(String(fetchSpy.mock.calls[1]![1]?.body)).category).toBe("MARKETING");
  });

  it("refuses an id that is not this name+language on this WABA, without editing", async () => {
    const fetchSpy = mockLookupThen([{ id: "555", name: "order_update", language: "es" }], Response.json({ success: true }));
    const result = await makeRpc().editTemplate(edit(), TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: false, code: "not_found", detail: null });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses an id whose name differs from the one claimed, so the audit can never be wrong", async () => {
    const fetchSpy = mockLookupThen(
      [{ id: "555", name: "order_update_v2", language: "en_US" }],
      Response.json({ success: true }),
    );
    expect(await makeRpc().editTemplate(edit(), TEST_ACCOUNT_ID)).toEqual({
      ok: false,
      code: "not_found",
      detail: null,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("a failed lookup is Meta's refusal, and nothing is edited", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ error: { code: 190, message: "Token expired" } }, { status: 401 }));
    expect(await makeRpc().editTemplate(edit(), TEST_ACCOUNT_ID)).toEqual({
      ok: false,
      code: "graph",
      detail: "Token expired",
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("fails closed for a WABA the account does not own, without calling Meta", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(
      makeRpc().editTemplate(edit({ wabaId: "999999999" }), TEST_ACCOUNT_ID),
    ).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("maps Meta's refusals to the closed vocabulary with Meta's sentence", async () => {
    mockLookupThen(
      [{ id: "555", name: "order_update", language: "en_US" }],
      Response.json({ error: { code: 100, message: "Invalid parameter" } }, { status: 400 }),
    );
    expect(await makeRpc().editTemplate(edit(), TEST_ACCOUNT_ID)).toEqual({
      ok: false,
      code: "invalid",
      detail: "Invalid parameter",
    });
  });

  it("refuses what the console refuses, with the console's message, before any lookup or edit", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: [] }));
    for (const bad of CONSOLE_REFUSED) {
      const request = edit(bad);
      const expected = coreMessage(validateTemplateEdit, request as unknown as Record<string, unknown>);
      await expect(makeRpc().editTemplate(request, TEST_ACCOUNT_ID), JSON.stringify(bad)).rejects.toThrow(expected);
    }
    expect(writes(fetchSpy)).toHaveLength(0);
  });

  it("looks up and edits with the normalized values", async () => {
    const fetchSpy = mockLookupThen(
      [{ id: "555", name: "order_update", language: "en_US" }],
      Response.json({ success: true }),
    );
    const result = await makeRpc().editTemplate(
      edit({ language: " en_US ", templateId: " 555 ", bodyExamples: [" Ada "] }),
      TEST_ACCOUNT_ID,
    );
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls[1]!;
    expect(String(url)).toMatch(/\/555$/);
    expect(JSON.parse(String(init?.body)).components[0].example).toEqual({ body_text: [["Ada"]] });
  });

  it("refuses a button url over 2000 characters with the core message", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: [] }));
    await expect(
      makeRpc().editTemplate(edit({ buttons: [{ text: "Go", url: `https://e.cc/${"x".repeat(2000)}` }] }), TEST_ACCOUNT_ID),
    ).rejects.toThrow("button url is at most 2000 characters");
    expect(writes(fetchSpy)).toHaveLength(0);
  });

  it.each(HEADERS_WITH_UNKNOWN)("never sends Meta a field outside the narrow shape, with %s", async (_case, header) => {
    const fetchSpy = mockMetaWithSample();
    const result = await makeRpc().editTemplate(edit({ ...WITH_UNKNOWN, header }), TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls.at(-1)!;
    expect(String(url)).toMatch(/\/555$/);
    expect(JSON.parse(String(init?.body))).toEqual({ components: NARROW_COMPONENTS });
  });

  it("throws on a malformed id or category", async () => {
    await expect(makeRpc().editTemplate(edit({ templateId: "../x" }), TEST_ACCOUNT_ID)).rejects.toThrow();
    await expect(
      makeRpc().editTemplate(edit({ category: "AUTHENTICATION" }), TEST_ACCOUNT_ID),
    ).rejects.toThrow();
  });
});

describe("GatewayRPC.listTemplates", () => {
  it("asks Meta for the review fields", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: [] }));
    await makeRpc().listTemplates(TEST_WABA_ID, 100, TEST_ACCOUNT_ID);
    const fields = new URL(String(fetchSpy.mock.calls[0]![0])).searchParams.get("fields") ?? "";
    expect(fields.split(",")).toEqual(expect.arrayContaining(["rejected_reason", "quality_score", "last_updated_time"]));
  });

  it("passes the page cursor and the name filter to Meta", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: [] }));
    await makeRpc().listTemplates(TEST_WABA_ID, 100, TEST_ACCOUNT_ID, { after: "CURSOR", name: "order" });
    const params = new URL(String(fetchSpy.mock.calls[0]![0])).searchParams;
    expect([params.get("after"), params.get("name")]).toEqual(["CURSOR", "order"]);
  });

  it("keeps the name filter on the fallback", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ error: { code: 100, message: "Unknown field" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    await makeRpc().listTemplates(TEST_WABA_ID, 100, TEST_ACCOUNT_ID, { name: "order" });
    expect(fetchSpy.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("name"))).toEqual(["order", "order"]);
  });

  it("does not retry a 100 that came with a page cursor, which a retry would only repeat", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ error: { code: 100, message: "Invalid cursor" } }, { status: 400 }));
    const result = await makeRpc().listTemplates(TEST_WABA_ID, 100, TEST_ACCOUNT_ID, { after: "STALE" });
    expect(result.ok).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back to Meta's default fields when it refuses one of them", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ error: { code: 100, message: "Unknown field" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: "1" }] }));
    const result = await makeRpc().listTemplates(TEST_WABA_ID, 100, TEST_ACCOUNT_ID);
    expect(result).toEqual({ ok: true, data: { data: [{ id: "1" }] } });
    expect(new URL(String(fetchSpy.mock.calls[1]![0])).searchParams.has("fields")).toBe(false);
  });
});
