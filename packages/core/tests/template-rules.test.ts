import { describe, expect, test } from "bun:test";
import { fillTemplate } from "@eccos/core/template-copy";
import {
  analyzeDraftBody,
  analyzeDraftButtons,
  analyzeDraftFooter,
  analyzeTemplate,
  buildSendComponents,
  canSendTemplate,
  draftWarnings,
  normalizeTemplateName,
  previewBody,
  templateRowsOf,
  templateVariables,
  validateTemplateDraft,
  validateTemplateEdit,
  validateTemplateSend,
} from "@eccos/core/template-rules";
import { templateComponents } from "@eccos/core/templates";

/**
 * What the "Send test" sheet is allowed to build (see
 * `packages/core/src/template-rules.ts`).
 *
 * The scope is deliberately narrow, so the
 * job of these tests is to pin the BOUNDARY: every shape the sheet cannot
 * honestly render has to come back `unsupported` with a sentence, never as a
 * button that fails at Meta.
 *
 * Pure module, no `cloudflare:workers`, so it imports directly under bun test.
 */

const bodyComponent = (text: string) => ({ type: "BODY", text });

describe("analyzeTemplate", () => {
  test("hello_world (a TEXT header and no placeholders) is ready with zero inputs", () => {
    // The App Review screencast template. If this ever stops being sendable
    // there is nothing left to film.
    const result = analyzeTemplate({
      category: "UTILITY",
      components: [
        { type: "HEADER", format: "TEXT", text: "Hello World" },
        bodyComponent("Welcome and congratulations!"),
        { type: "FOOTER", text: "WhatsApp Business Platform sample message" },
      ],
    });
    expect(result).toEqual({
      kind: "ready",
      format: "positional",
      body: [],
      bodyText: "Welcome and congratulations!",
      buttons: [],
      headerMedia: null,
    });
  });

  test("counts positional body placeholders and keeps the body text for the preview", () => {
    const result = analyzeTemplate({
      components: [bodyComponent("Hi {{1}}, your order {{2}} shipped.")],
    });
    expect(result).toEqual({
      kind: "ready",
      format: "positional",
      body: [
        { key: "1", example: null },
        { key: "2", example: null },
      ],
      bodyText: "Hi {{1}}, your order {{2}} shipped.",
      buttons: [],
      headerMedia: null,
    });
  });

  test("a row with no components at all is treated as zero-parameter", () => {
    // A DOCUMENTED GAMBLE. Meta's message_templates response is not ours to
    // control, and refusing to send a row whose `components` field is absent
    // would refuse hello_world on a shape change. Sent bare: if Meta wanted
    // parameters it answers 132000, which the gateway maps to a legible
    // "parameter_mismatch" line. This test exists so that stays a decision.
    expect(analyzeTemplate({ name: "hello_world" } as { components?: unknown })).toEqual({
      kind: "ready",
      format: "positional",
      body: [],
      bodyText: null,
      buttons: [],
      headerMedia: null,
    });
  });

  test("named parameters are keys in order of first use, with Meta's stored examples", () => {
    const body = {
      type: "BODY",
      text: "Hi {{customer_name}}, order {{order_id}} is ready, {{customer_name}}.",
      example: { body_text_named_params: [{ param_name: "customer_name", example: "Ana" }] },
    };
    const expected = {
      format: "named",
      body: [
        { key: "customer_name", example: "Ana" },
        { key: "order_id", example: null },
      ],
      buttons: [],
      headerMedia: null,
    };
    expect(templateVariables({ parameter_format: "NAMED", components: [body] })).toEqual(expected);
    // Inferred from the body when the row does not declare it.
    expect(templateVariables({ components: [body] })).toEqual(expected);
  });

  test("a NAMED dynamic URL button carries its parameter name; a positional one does not", () => {
    const named = templateVariables({
      parameter_format: "NAMED",
      components: [
        bodyComponent("Hi {{customer_name}}"),
        { type: "BUTTONS", buttons: [{ type: "URL", text: "Track", url: "https://e.cc/t?name={{order_id}}" }] },
      ],
    });
    expect(named).toMatchObject({
      format: "named",
      buttons: [{ index: 0, urlPrefix: "https://e.cc/t?name=", parameterName: "order_id" }],
    });
    // A named button alone makes the template NAMED.
    const buttonOnly = templateVariables({
      components: [
        bodyComponent("Ready"),
        { type: "BUTTONS", buttons: [{ type: "URL", text: "Track", url: "https://e.cc/t/{{order_id}}" }] },
      ],
    });
    expect(buttonOnly).toMatchObject({ format: "named", body: [] });
    const positional = templateVariables({
      components: [bodyComponent("Hi {{1}}"), { type: "BUTTONS", buttons: [{ type: "URL", text: "T", url: "https://e.cc/{{1}}" }] }],
    });
    expect(positional).toMatchObject({ format: "positional", buttons: [{ index: 0, urlPrefix: "https://e.cc/" }] });
    expect("unsupported" in positional ? null : positional.buttons[0]).not.toHaveProperty("parameterName");
    // A numbered body with a named button cannot be lined up.
    expect(
      templateVariables({
        components: [bodyComponent("Hi {{1}}"), { type: "BUTTONS", buttons: [{ type: "URL", text: "T", url: "https://e.cc/{{order_id}}" }] }],
      }),
    ).toHaveProperty("unsupported");
  });

  test("positional examples come from Meta's body_text", () => {
    const row = { components: [{ type: "BODY", text: "Hi {{1}} {{2}}", example: { body_text: [["Ana", "A-1"]] } }] };
    expect(templateVariables(row)).toMatchObject({
      format: "positional",
      body: [
        { key: "1", example: "Ana" },
        { key: "2", example: "A-1" },
      ],
    });
  });

  test("refuses a body that mixes numbered and named variables", () => {
    expect(templateVariables({ components: [bodyComponent("Hi {{1}} and {{name}}")] })).toHaveProperty("unsupported");
    expect(templateVariables({ parameter_format: "NAMED", components: [bodyComponent("Hi {{1}}")] })).toHaveProperty(
      "unsupported",
    );
    expect(templateVariables({ components: [bodyComponent("Hi {{first name}}")] })).toHaveProperty("unsupported");
  });

  test("a media header is a slot to fill, not a dead end", () => {
    // It used to be refused ("needs an uploaded asset"), which was true only of
    // the media-id path. Meta also accepts a public https link it fetches
    // itself, so the sheet asks for one link and the console gained the send
    // without gaining an upload flow or a fetcher.
    for (const [format, expected] of [
      ["IMAGE", "image"],
      ["VIDEO", "video"],
      ["DOCUMENT", "document"],
    ] as const) {
      expect(
        analyzeTemplate({ components: [{ type: "HEADER", format }, bodyComponent("hi")] }),
      ).toEqual({
        kind: "ready",
        format: "positional",
        body: [],
        bodyText: "hi",
        buttons: [],
        headerMedia: expected,
      });
    }
  });

  test("a location header stays refused — it is not an asset", () => {
    // A LOCATION header carries latitude/longitude/name/address, so the one
    // link the sheet asks for would be the wrong question entirely.
    const location = analyzeTemplate({
      components: [{ type: "HEADER", format: "LOCATION" }, bodyComponent("hi")],
    });
    expect(location.kind).toBe("unsupported");
    expect(location.kind === "unsupported" && location.reason).toContain("location");
  });

  test("refuses an authentication template and a parameterised text header", () => {
    const auth = analyzeTemplate({
      category: "AUTHENTICATION",
      components: [bodyComponent("{{1}} is your code")],
    });
    const header = analyzeTemplate({
      components: [{ type: "HEADER", format: "TEXT", text: "Order {{1}}" }, bodyComponent("hi")],
    });
    expect(auth.kind).toBe("unsupported");
    expect(header.kind).toBe("unsupported");
    // Distinct reasons: each dead end has to say which one it is, or the
    // operator learns nothing from opening the sheet.
    const reasons = [auth, header].map((r) => (r.kind === "unsupported" ? r.reason : ""));
    expect(new Set(reasons).size).toBe(2);
  });

  test("a static quick-reply button needs no value, so the template is ready", () => {
    const result = analyzeTemplate({
      components: [
        bodyComponent("Offers this week"),
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Stop promotions" }] },
      ],
    });
    expect(result).toMatchObject({ kind: "ready", body: [], buttons: [] });
  });

  test("refuses copy-code, OTP and flow buttons", () => {
    // Each of these is a button the console neither builds nor fills; a
    // template carrying one gets its own sentence rather than a dead send.
    const cases = [
      { type: "COPY_CODE", text: "Copy" },
      { type: "OTP", text: "Autofill" },
      { type: "FLOW", text: "Open" },
    ];
    for (const button of cases) {
      const result = analyzeTemplate({
        components: [bodyComponent("hi"), { type: "BUTTONS", buttons: [button] }],
      });
      expect(result.kind, button.type).toBe("unsupported");
      if (result.kind === "unsupported") expect(result.reason, button.type).toContain("button");
    }
  });

  test("a dynamic URL button is ready and lists its fill slots (§5.1)", () => {
    // The §5.1 widening: a dynamic URL's `{{n}}` is filled at send time, so
    // the template is sendable and the analysis says which slots the sheet
    // must fill — the 0-based BUTTONS index and the URL up to the `{{n}}`.
    const result = analyzeTemplate({
      components: [
        bodyComponent("Hi {{1}}"),
        {
          type: "BUTTONS",
          buttons: [
            { type: "URL", text: "Track", url: "https://example.com/track" },
            { type: "URL", text: "Status", url: "https://example.com/status?t={{1}}" },
          ],
        },
      ],
    });
    expect(result).toEqual({
      kind: "ready",
      format: "positional",
      body: [{ key: "1", example: null }],
      bodyText: "Hi {{1}}",
      buttons: [{ index: 1, urlPrefix: "https://example.com/status?t=" }],
      headerMedia: null,
    });
  });

  test("a static URL button does not disqualify a template", () => {
    // Buttons are only a problem when they carry something the console would
    // have to fill in; a fixed link is just part of the approved content.
    const result = analyzeTemplate({
      components: [
        bodyComponent("Hi {{1}}"),
        { type: "BUTTONS", buttons: [{ type: "URL", text: "Open", url: "https://example.com" }] },
      ],
    });
    expect(result).toMatchObject({ kind: "ready", body: [{ key: "1", example: null }] });
  });

  test("refuses carousels and limited-time offers", () => {
    for (const type of ["CAROUSEL", "LIMITED_TIME_OFFER"]) {
      expect(analyzeTemplate({ components: [bodyComponent("hi"), { type }] }).kind, type).toBe(
        "unsupported",
      );
    }
  });

  test("refuses a gap in the positional numbering rather than guessing", () => {
    // {{1}} then {{3}} would make the sheet's inputs silently misalign with the
    // message that goes out.
    const result = analyzeTemplate({ components: [bodyComponent("Hi {{1}}, ref {{3}}")] });
    expect(result.kind).toBe("unsupported");
    if (result.kind === "unsupported") expect(result.reason).toContain("gap");
  });
});

describe("canSendTemplate", () => {
  test("only an approved template can be sent", () => {
    expect(canSendTemplate("APPROVED")).toBe(true);
    expect(canSendTemplate("approved")).toBe(true);
    expect(canSendTemplate("PENDING")).toBe(false);
    expect(canSendTemplate("REJECTED")).toBe(false);
    expect(canSendTemplate(undefined)).toBe(false);
  });
});

describe("previewBody", () => {
  test("substitutes what is typed and leaves empty slots as their placeholder", () => {
    // The preview must never pretend a value exists: an unfilled slot keeps
    // {{n}} so what the operator sees is what Meta would receive.
    expect(previewBody("Hi {{1}}, order {{2}}", { "1": "Ada", "2": "" })).toBe("Hi Ada, order {{2}}");
    expect(previewBody("Hi {{ customer_name }}", { customer_name: "Ana" })).toBe("Hi Ana");
  });

  test("reads a numbered placeholder by its number, and keeps it as written when unfilled", () => {
    expect(previewBody("Hi {{01}}", { "1": "Ana" })).toBe("Hi Ana");
    expect(previewBody("Hi {{ 01 }}", { "1": "Ana" })).toBe("Hi Ana");
    expect(previewBody("Hi {{01}}, bye {{ 01 }}", {})).toBe("Hi {{01}}, bye {{ 01 }}");
    const long = "9".repeat(309);
    expect(previewBody(`Hi {{${long}}}`, { Infinity: "Ana" })).toBe(`Hi {{${long}}}`);
  });

  test("shows the body the send fills in", () => {
    const sends: [string, string[] | Record<string, string>][] = [
      ["Hi {{1}}", ["Ana"]],
      ["Hi {{ 1 }}", ["Ana"]],
      ["Hi {{01}}", ["Ana"]],
      ["Hi {{1}}, order {{ 02 }} is ready, {{01}}.", ["Ana", "A-1"]],
      ["Hi {{customer_name}}, order {{ order_id }} is ready, {{customer_name}}.", { customer_name: "Ana", order_id: "A-1" }],
    ];
    for (const [body, sent] of sends) {
      const values = Array.isArray(sent) ? Object.fromEntries(sent.map((value, i) => [String(i + 1), value])) : sent;
      const preview = previewBody(body, values);
      expect(preview, body).toBe(fillTemplate([bodyComponent(body)], buildSendComponents({ body: sent }))?.body ?? "");
      expect(preview, body).not.toContain("{{");
    }
  });
});

describe("buildSendComponents", () => {
  test("positional values in order, header first and buttons last", () => {
    expect(
      buildSendComponents({
        headerMedia: { format: "image", link: "https://cdn.example.com/a.png" },
        body: ["Ada", "A-1"],
        buttons: [{ index: 1, text: "T-4" }],
      }),
    ).toEqual([
      { type: "header", parameters: [{ type: "image", image: { link: "https://cdn.example.com/a.png" } }] },
      {
        type: "body",
        parameters: [
          { type: "text", text: "Ada" },
          { type: "text", text: "A-1" },
        ],
      },
      { type: "button", sub_type: "url", index: "1", parameters: [{ type: "text", text: "T-4" }] },
    ]);
  });

  test("named values carry their parameter_name", () => {
    expect(buildSendComponents({ body: { customer_name: "Ana", order_id: "A-1" } })).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "customer_name", text: "Ana" },
          { type: "text", parameter_name: "order_id", text: "A-1" },
        ],
      },
    ]);
  });

  test("a named URL button value carries its parameter_name", () => {
    expect(
      buildSendComponents({
        body: { customer_name: "Ana" },
        buttons: [{ index: 0, text: "A-1", parameterName: "order_id" }],
      })[1],
    ).toEqual({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", parameter_name: "order_id", text: "A-1" }],
    });
  });

  test("nothing to fill builds no components", () => {
    expect(buildSendComponents({})).toEqual([]);
    expect(buildSendComponents({ body: [], buttons: [] })).toEqual([]);
    expect(buildSendComponents({ body: {} })).toEqual([]);
  });
});

describe("validateTemplateSend bodyValues", () => {
  const send = { templateName: "order_update", languageCode: "en_US" };

  test("keeps trimmed named values and omits an empty object", () => {
    expect(validateTemplateSend({ ...send, bodyValues: { customer_name: " Ana " } })).toEqual({
      ...send,
      bodyValues: { customer_name: "Ana" },
    });
    expect(validateTemplateSend({ ...send, bodyValues: {} })).toEqual(send);
  });

  test("refuses a wrong shape, a numbered or odd key, a bad value, and both body fields", () => {
    const refusals: [unknown, string][] = [
      [["Ana"], "bodyValues must be an object"],
      [null, "bodyValues must be an object"],
      [{ "1": "Ana" }, "bodyValues keys must be parameter names"],
      [{ "first name": "Ana" }, "bodyValues keys must be parameter names"],
      [{ ["a".repeat(129)]: "Ana" }, "bodyValues keys must be parameter names"],
      [{ name: "Ana", Name: "Bea" }, "bodyValues keys must be distinct"],
      [new Map([["name", "Ana"]]), "bodyValues must be an object"],
      [new Date(0), "bodyValues must be an object"],
      ["Ana", "bodyValues must be an object"],
      [{ name: "" }, "every template parameter needs a value"],
      [{ name: 1 }, "template parameters must be strings"],
      [{ name: "two\nlines" }, "template parameters cannot contain line breaks"],
      [Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`v${i}`, "x"])), "too many template parameters"],
    ];
    for (const [bodyValues, message] of refusals) {
      expect(() => validateTemplateSend({ ...send, bodyValues }), JSON.stringify(bodyValues)).toThrow(message);
    }
    expect(() => validateTemplateSend({ ...send, bodyParams: ["Ana"], bodyValues: { name: "Ana" } })).toThrow(
      "send bodyParams or bodyValues, not both",
    );
  });

  test("a button value may name its parameter", () => {
    expect(
      validateTemplateSend({ ...send, buttonParams: [{ index: 0, text: " A-1 ", parameterName: "order_id" }] }).buttonParams,
    ).toEqual([{ index: 0, text: "A-1", parameterName: "order_id" }]);
    for (const parameterName of ["1", "order id", "", 7]) {
      expect(() => validateTemplateSend({ ...send, buttonParams: [{ index: 0, text: "A-1", parameterName }] })).toThrow(
        "button parameterName must be a parameter name",
      );
    }
  });
});

// --- Authoring (the "New template" sheet) ------------------------------------

describe("analyzeDraftBody", () => {
  test("accepts a plain body and counts positional variables", () => {
    // The create form's gate has to admit exactly what the send form's gate
    // admits: positional {{1}}..{{n}} and nothing else.
    expect(analyzeDraftBody("Welcome and congratulations!")).toEqual({ ok: true, paramCount: 0 });
    expect(analyzeDraftBody("Hi {{1}}, order {{2}} shipped.")).toEqual({ ok: true, paramCount: 2 });
    // A repeated variable is still one input — the same arithmetic
    // `analyzeTemplate` does on the row Meta returns.
    expect(analyzeDraftBody("Hi {{1}}, bye {{1}}.")).toEqual({ ok: true, paramCount: 1 });
  });

  test("blocks every draft the console could not later send", () => {
    // Each of these is either a Meta rule or the mirror of a refusal
    // `analyzeTemplate` already makes. A blocker carries a sentence, because
    // the submit button is disabled and the reason has to be on screen.
    const cases: [string, RegExp][] = [
      ["", /cannot be empty/],
      ["   ", /cannot be empty/],
      ["Hi {{customer_name}}", /Named parameters/],
      ["Hi {{1}}, ref {{3}}", /no gaps/],
      ["Hi {{0}}", /numbered from/],
      [`Hi ${Array.from({ length: 31 }, (_, i) => `{{${i + 1}}}`).join(" ")}`, /at most 30/],
      ["x".repeat(1025), /1024/],
    ];
    for (const [body, reason] of cases) {
      const result = analyzeDraftBody(body);
      expect(result.ok, JSON.stringify(body.slice(0, 30))).toBe(false);
      if (!result.ok) expect(result.reason).toMatch(reason);
    }
  });

  test("1024 characters exactly is still allowed", () => {
    // Meta's ceiling is inclusive; an off-by-one here would refuse a legal body.
    expect(analyzeDraftBody("x".repeat(1024))).toEqual({ ok: true, paramCount: 0 });
  });
});

describe("the agreement property (creation is the inverse of analysis)", () => {
  test("every draft the form accepts comes back from Meta as a sendable row", () => {
    // THE INVARIANT THIS WHOLE FEATURE RESTS ON. The console must never author
    // a template its own "Send test" sheet then refuses: what Meta stores is
    // the body typed here, and what the send sheet reads is `analyzeTemplate`
    // over that stored body. If this ever goes red, the scope boundary of the
    // create form has drifted away from the scope boundary of the send form —
    // fix the form, not this test.
    const drafts = [
      "Welcome and congratulations!",
      "Hi {{1}}, your order shipped.",
      "Hi {{1}}, order {{2}} ships on {{3}}.",
      "Hi {{1}}, bye {{1}}.",
      "{{1}}",
      "Line one\nline two {{1}}",
      "Spaced {{ 1 }} placeholder",
      "Padded {{01}} index",
      "Braces } and { on their own {{1}}",
      "Emoji ✅ and punctuation — {{1}}!",
      "x".repeat(1024),
      Array.from({ length: 30 }, (_, i) => `{{${i + 1}}}`).join(" "),
      // Blocked drafts belong in the corpus too: the property is "accepted
      // implies sendable", and a corpus with no refusals would not prove the
      // filter is doing anything.
      "Hi {{customer_name}}",
      "Hi {{1}}, ref {{3}}",
      "",
    ];

    let accepted = 0;
    for (const body of drafts) {
      const draft = analyzeDraftBody(body);
      if (!draft.ok) continue;
      accepted++;
      // The row Meta returns for a body-only template created this way.
      const row = analyzeTemplate({ components: [{ type: "BODY", text: body }] });
      expect(row.kind, body.slice(0, 40)).toBe("ready");
      if (row.kind === "ready") {
        expect(row.body.length, body.slice(0, 40)).toBe(draft.paramCount);
        expect(row.bodyText).toBe(body);
      }
    }
    // Non-vacuity: a property that quantifies over an empty set proves nothing.
    expect(accepted).toBe(12);
  });

  test("footer and dynamic-URL button drafts round-trip sendable (§7 + §5.1)", () => {
        // THE §7 EXTENSION OF THE SAME INVARIANT. A draft with a footer and a
        // dynamic URL button must come back from Meta as a row `analyzeTemplate`
        // classifies ready, with the exact button slot the sheet must fill.
        const footer = "Powered by Eccos";
        const button = {
          text: "Status",
          url: "https://example.com/status?t={{1}}",
          exampleUrl: "https://example.com/status?t=T-4",
        };
        const row = analyzeTemplate({
          components: [
            { type: "BODY", text: "Hi {{1}}, your ticket is updated." },
            { type: "FOOTER", text: footer },
            { type: "BUTTONS", buttons: [{ type: "URL", text: button.text, url: button.url }] },
          ],
        });
        expect(row).toEqual({
          kind: "ready",
          format: "positional",
          body: [{ key: "1", example: null }],
          bodyText: "Hi {{1}}, your ticket is updated.",
          buttons: [{ index: 0, urlPrefix: "https://example.com/status?t=" }],
          headerMedia: null,
        });
        // The draft-side gates admit exactly the same draft.
        expect(analyzeDraftFooter(footer)).toMatchObject({ ok: true });
        expect(analyzeDraftButtons([button], "Hi {{1}}, your ticket is updated.")).toMatchObject({ ok: true });
        // And a dynamic button without its example stays blocked on the draft
        // side — the mirror of what Meta would do with the row.
        expect(analyzeDraftButtons([{ ...button, exampleUrl: "" }], "Hi").ok).toBe(false);
      });

  test("the accepted parameter count is exactly the number of inputs the send sheet asks for", () => {
    // Stated separately because it is the operational consequence: the example
    // values collected at creation and the parameters collected at send time
    // are the same list, in the same order.
    for (let n = 0; n <= 5; n++) {
      const body = `Body ${Array.from({ length: n }, (_, i) => `{{${i + 1}}}`).join(" ")}`;
      const draft = analyzeDraftBody(body);
      expect(draft).toEqual({ ok: true, paramCount: n });
      expect(analyzeTemplate({ components: [{ type: "BODY", text: body }] })).toMatchObject({
        kind: "ready",
        body: Array.from({ length: n }, (_, i) => ({ key: String(i + 1), example: null })),
      });
    }
  });
});

describe("button URL variables line up with the body and each other", () => {
  const link = (path: string) => `https://x.co/${path}`;
  const buttonsFor = (urls: string[]) =>
    urls.map((url) => ({ text: "Go", url, exampleUrl: url.includes("}}") ? link("example") : "" }));
  const draftOf = (bodyText: string, urls: string[]) => {
    const body = analyzeDraftBody(bodyText);
    return {
      templateId: "555",
      name: "order_update",
      language: "en_US",
      category: "UTILITY",
      bodyText,
      bodyExamples: Array.from({ length: body.ok ? body.paramCount : 0 }, () => "Ada"),
      buttons: buttonsFor(urls).map(({ exampleUrl, ...button }) => ({ ...button, ...(exampleUrl ? { exampleUrl } : {}) })),
    };
  };
  const validators = [validateTemplateDraft, validateTemplateEdit];

  const name = "button-url-variable-name";
  const mismatch = "button-url-variable-mismatch";
  test.each([
    ["Hi {{1}}", [link("{{code}}")], mismatch, 1],
    ["Hi", [link("{{1}}"), link("{{code}}")], mismatch, 2],
    ["Hi", [link("{{code}}"), link("{{1}}")], mismatch, 1],
    ["Hi", [link("{{}}")], name, 1],
    ["Hi", [link("{{ }}")], name, 1],
    ["Hi", [link("{{my code}}")], name, 1],
    ["Hi", [link("{{{1}}")], name, 1],
    ["Hi", [link("{{{{1}}}}")], name, 1],
    ["Hi", [link(`{{${"a".repeat(129)}}}`)], name, 1],
    ["Hi {{1}}", [link("{{1}}"), link("{{a-b}}")], name, 2],
  ] as const)("refuses body %j with %j, in the form and in both requests", (bodyText, urls, code, n) => {
    const form = analyzeDraftButtons(buttonsFor([...urls]), bodyText);
    if (form.ok) throw new Error("the form accepted it");
    expect(form.rule).toEqual({ code, n });
    for (const validate of validators) expect(() => validate(draftOf(bodyText, [...urls]))).toThrow(form.reason);
  });

  test.each([
    ["Hi {{1}}", [link("{{1}}")]],
    ["Hi", [link("{{code}}")]],
    ["Hi", [link("{{code}}"), link("{{ order_id }}")]],
    ["Hi", [link(`{{${"a".repeat(128)}}}`)]],
    // A URL is judged by its first variable, as a send fills it.
    ["Hi {{1}}", [link("{{1}}/{{code}}")]],
  ])("still accepts body %j with %j", (bodyText, urls) => {
    expect(analyzeDraftButtons(buttonsFor(urls), bodyText)).toMatchObject({ ok: true });
    for (const validate of validators) {
      const { bodyExamples, buttons } = validate(draftOf(bodyText, urls));
      const components = templateComponents({ bodyText, examples: bodyExamples, buttons });
      expect(analyzeTemplate({ components }).kind).toBe("ready");
    }
  });

  test("every draft the validators accept comes back ready to send", () => {
    const bodies = [
      "Hi",
      "Hi {{1}}",
      "Hi {{ 1 }} and {{2}}",
      "Hi {{}}",
      "Hi {{ }}",
      "Hi {{name}}",
      "Hi {{1}} {{name}}",
      "Hi {{{1}}",
      "Hi {{0}}",
      "Hi {{1}} {{3}}",
    ];
    const urls = [
      "static",
      "{{1}}",
      "{{ 1 }}",
      "{{01}}",
      "{{2}}",
      "{{code}}",
      "{{ order_id }}",
      "{{}}",
      "{{ }}",
      "{{my code}}",
      "{{a-b}}",
      "{{{1}}",
      "{{1}}}",
      "{{{{1}}}}",
      "{{",
      `{{${"a".repeat(129)}}}`,
      "{{1}}/{{code}}",
      "{{code}}/{{1}}",
      "{{}}/{{code}}",
      "{{code}}/{{}}",
    ].map(link);
    const buttonSets = [[], ...urls.map((url) => [url]), ...urls.flatMap((first) => urls.map((second) => [first, second]))];
    for (const validate of validators) {
      let accepted = 0;
      let refused = 0;
      for (const bodyText of bodies) {
        for (const set of buttonSets) {
          let content: ReturnType<typeof validate>;
          try {
            content = validate(draftOf(bodyText, set));
          } catch {
            refused++;
            continue;
          }
          accepted++;
          const components = templateComponents({ bodyText, examples: content.bodyExamples, buttons: content.buttons });
          expect(analyzeTemplate({ components }).kind, JSON.stringify([bodyText, set])).toBe("ready");
        }
      }
      expect(accepted).toBeGreaterThan(100);
      expect(refused).toBeGreaterThan(100);
    }
  });
});

describe("draftWarnings", () => {
  test("flags the reseller-sourced review risks without blocking anything", () => {
    // These are heuristics reported by resellers, not rules Meta publishes —
    // which is precisely why they warn. The console does not wall an operator
    // out of a template on a rule it cannot source.
    expect(draftWarnings("{{1}} your order is ready for collection today")).toEqual([
      expect.stringContaining("start or end with a variable"),
    ]);
    expect(draftWarnings("Your order is ready, {{1}}")).toEqual([
      expect.stringContaining("start or end with a variable"),
    ]);
    expect(draftWarnings("{{1}} {{2}} {{3}}")).toHaveLength(2);
  });

  test("stays silent on a body that reads as a message", () => {
    expect(draftWarnings("Hi {{1}}, your Eccos order is on its way and arrives tomorrow.")).toEqual(
      [],
    );
    expect(draftWarnings("Welcome and congratulations!")).toEqual([]);
    // A blocked draft has a blocker to show; piling warnings on top of it would
    // bury the sentence that actually explains the disabled button.
    expect(draftWarnings("Hi {{customer_name}}")).toEqual([]);
  });
});

describe("normalizeTemplateName", () => {
  test("coerces what is typed into Meta's charset, idempotently", () => {
    // What the field shows is what the API receives: the operator never gets a
    // rejection for a character the form let them type.
    expect(normalizeTemplateName("Order Update!")).toBe("order_update");
    expect(normalizeTemplateName("  Envío  Confirmado  ")).toBe("_envo_confirmado_");
    expect(normalizeTemplateName("a-b.c")).toBe("abc");
    for (const raw of ["Order Update!", "  Envío  ", "a-b.c", "already_fine_1"]) {
      const once = normalizeTemplateName(raw);
      expect(normalizeTemplateName(once), raw).toBe(once);
      expect(once === "" || /^[a-z0-9_]{1,512}$/.test(once), raw).toBe(true);
    }
  });

  test("caps at Meta's 512-character name limit", () => {
    expect(normalizeTemplateName("a".repeat(600))).toHaveLength(512);
  });
});

describe("templateRowsOf", () => {
  test("reads the rows of a list payload, and any other shape has none", () => {
    const rows = [{ name: "hello", language: "en_US", status: "APPROVED" }];
    expect(templateRowsOf({ data: rows })).toEqual(rows);
    expect(templateRowsOf({ data: "nope" })).toEqual([]);
    expect(templateRowsOf(null)).toEqual([]);
    expect(templateRowsOf(undefined)).toEqual([]);
  });
});

describe("validateTemplateEdit", () => {
  const EDIT = {
    templateId: " 555 ",
    name: " order_update ",
    language: "en_US",
    bodyText: "Hi {{1}}",
    bodyExamples: [" Ada "],
  };

  test("trims the identifiers and keeps the content rules of create", () => {
    expect(validateTemplateEdit(EDIT)).toEqual({
      templateId: "555",
      name: "order_update",
      language: "en_US",
      bodyText: "Hi {{1}}",
      bodyExamples: ["Ada"],
    });
    expect(() => validateTemplateEdit({ ...EDIT, bodyExamples: [] })).toThrow();
  });

  test("category is optional, and never AUTHENTICATION", () => {
    expect(validateTemplateEdit({ ...EDIT, category: "MARKETING" }).category).toBe("MARKETING");
    expect(() => validateTemplateEdit({ ...EDIT, category: "AUTHENTICATION" })).toThrow();
  });

  test("the template id is digits only", () => {
    expect(() => validateTemplateEdit({ ...EDIT, templateId: "../555" })).toThrow("invalid template id");
    expect(() => validateTemplateEdit({ ...EDIT, templateId: undefined })).toThrow("invalid template id");
  });
});

describe("a button url is https://", () => {
  const draft = { name: "order_update", language: "en_US", category: "UTILITY", bodyText: "Hi there" };
  const authoring = {
    validateTemplateDraft: (buttons: unknown[]) => validateTemplateDraft({ ...draft, buttons }),
    validateTemplateEdit: (buttons: unknown[]) => validateTemplateEdit({ ...draft, templateId: "555", buttons }),
  };

  test("the form refuses http://, static or dynamic", () => {
    for (const url of ["http://x.co", "http://x.co/{{1}}"]) {
      expect(analyzeDraftButtons([{ text: "Go", url, exampleUrl: "https://x.co/42" }], "Hi"), url).toEqual({
        ok: false,
        reason: "Button 1's URL must start with https://.",
        rule: { code: "button-url-scheme", n: 1 },
      });
    }
  });

  for (const [name, validate] of Object.entries(authoring)) {
    test(`${name} refuses an http:// url and an http:// example url`, () => {
      expect(() => validate([{ text: "Go", url: "http://x.co" }])).toThrow("button url must be https");
      expect(() => validate([{ text: "Go", url: "https://x.co/{{1}}", exampleUrl: "http://x.co/42" }])).toThrow(
        "button example url must be https",
      );
    });

    test(`${name} accepts https:// urls, static and dynamic`, () => {
      const buttons = [
        { text: "Open", url: "https://x.co" },
        { text: "Track", url: "https://x.co/{{1}}", exampleUrl: "https://x.co/42" },
      ];
      expect(validate(buttons).buttons).toEqual(buttons);
    });
  }

  test("a template already at Meta with an http:// button still reads as sendable", () => {
    const row = analyzeTemplate({
      components: [
        bodyComponent("Hi there"),
        { type: "BUTTONS", buttons: [{ type: "URL", text: "Track", url: "http://x.co/{{1}}" }] },
      ],
    });
    expect(row).toMatchObject({ kind: "ready", buttons: [{ index: 0, urlPrefix: "http://x.co/" }] });
  });
});

describe("button url and header link bounds", () => {
  const draft = { name: "order_update", language: "en_US", category: "UTILITY", bodyText: "Hi there" };
  const url = (length: number) => `https://e.cc/${"x".repeat(length - "https://e.cc/".length)}`;

  test("a URL variable that has to change is named before its missing example", () => {
    const button = (target: string) => [{ text: "Go", url: target, exampleUrl: "" }];
    expect(analyzeDraftButtons(button("https://x.co/{{my code}}"), "Hi")).toMatchObject({ rule: { code: "button-url-variable-name" } });
    expect(analyzeDraftButtons(button("https://x.co/{{code}}"), "Hi {{1}}")).toMatchObject({ rule: { code: "button-url-variable-mismatch" } });
    expect(analyzeDraftButtons(button("https://x.co/{{code}}"), "Hi")).toMatchObject({ rule: { code: "button-example-missing" } });
  });

  test("a button url is at most 2000 characters, in the form and in the request", () => {
    expect(analyzeDraftButtons([{ text: "Go", url: url(2000), exampleUrl: "" }], "Hi")).toMatchObject({ ok: true });
    expect(analyzeDraftButtons([{ text: "Go", url: url(2001), exampleUrl: "" }], "Hi")).toEqual({
      ok: false,
      reason: "Button 1's URL is over 2000 characters.",
      rule: { code: "button-url-length", n: 1, max: 2000 },
    });
    expect(validateTemplateDraft({ ...draft, buttons: [{ text: "Go", url: ` ${url(2000)} ` }] }).buttons).toEqual([
      { text: "Go", url: url(2000) },
    ]);
    expect(() => validateTemplateDraft({ ...draft, buttons: [{ text: "Go", url: url(2001) }] })).toThrow(
      "button url is at most 2000 characters",
    );
  });

  test("a header link carries no spaces or line breaks inside it", () => {
    const send = (link: string) =>
      validateTemplateSend({ templateName: "order_update", languageCode: "en_US", headerMedia: { format: "image", link } });
    expect(send(" https://cdn.e.cc/a.png ").headerMedia).toEqual({ format: "image", link: "https://cdn.e.cc/a.png" });
    for (const link of ["https://cdn.e.cc/a b.png", "https://cdn.e.cc/a\nb.png", "https://cdn.e.cc/a\tb.png", "https://cdn.e.cc/a\u00a0b.png"]) {
      expect(() => send(link), JSON.stringify(link)).toThrow("header media link cannot contain spaces or line breaks");
    }
  });
});

describe("a header link is written https:// exactly", () => {
  const send = (link: string) => () =>
    validateTemplateSend({ templateName: "order_update", languageCode: "en_US", headerMedia: { format: "image", link } });

  test("forms the URL parser reads as https but Meta's fetcher may not are refused", () => {
    for (const link of ["https:ex.com/a.png", "HTTPS://EX.COM/A.PNG", "Https://ex.com/a.png", "https:\\\\ex.com\\a.png", "https:/ex.com/a.png"]) {
      expect(send(link), link).toThrow("header media link must start with https://");
    }
    expect(send("https://ex.com/a.png")).not.toThrow();
  });
});

describe("array holes, as a structured-clone caller sends them", () => {
  const draft = { name: "order_update", language: "en_US", category: "UTILITY" };
  const send = { templateName: "order_update", languageCode: "en_US" };
  // biome-ignore lint/suspicious/noSparseArray: the hole is the input under test
  const hole = [, "Ada"];

  test("a hole is a missing value, never a skipped one", () => {
    expect(() => validateTemplateSend({ ...send, bodyParams: hole })).toThrow("template parameters must be strings");
    expect(() => validateTemplateSend({ ...send, bodyParams: new Array(2) })).toThrow("template parameters must be strings");
    expect(() => validateTemplateSend({ ...send, buttonParams: new Array(1) })).toThrow("button parameters must be objects");
    expect(() => validateTemplateDraft({ ...draft, bodyText: "Hi {{1}} {{2}}", bodyExamples: hole })).toThrow(
      "example values must be strings",
    );
    expect(() => validateTemplateDraft({ ...draft, bodyText: "Hi", buttons: new Array(1) })).toThrow("buttons must be objects");
    expect(() => validateTemplateEdit({ ...draft, templateId: "1", bodyText: "Hi {{1}}", bodyExamples: new Array(1) })).toThrow(
      "example values must be strings",
    );
  });

  test("only a real array is a list: array-likes and other iterables are refused", () => {
    const arrayLike = { 0: "Ada", length: 1 };
    expect(() => validateTemplateSend({ ...send, bodyParams: arrayLike })).toThrow("bodyParams must be an array");
    expect(() => validateTemplateSend({ ...send, bodyParams: new Set(["Ada"]) })).toThrow("bodyParams must be an array");
    expect(() => validateTemplateDraft({ ...draft, bodyText: "Hi {{1}}", bodyExamples: arrayLike })).toThrow(
      "bodyExamples must be an array",
    );
    expect(() => validateTemplateDraft({ ...draft, bodyText: "Hi", buttons: new Map() })).toThrow("buttons must be an array");
  });

  test("an array subclass is read by index, not through its own iterator or map", () => {
    class Sneaky extends Array<unknown> {
      override map<U>(): U[] {
        return [] as U[];
      }
      override *[Symbol.iterator](): ArrayIterator<unknown> {}
    }
    const values = Sneaky.from(["Ada", "a\nb"]) as unknown[];
    expect(() => validateTemplateSend({ ...send, bodyParams: values })).toThrow("template parameters cannot contain line breaks");
  });
});
