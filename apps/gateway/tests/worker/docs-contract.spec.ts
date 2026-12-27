/**
 * Contract tests for the public API docs (apps/docs). Every example, table row and code sample is
 * read from the markdown, so the suite fails when docs and code drift apart.
 * The parser side lives in tests/docs-events.test.ts.
 */
import { env, exports } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EccosGateway, backoffMs, resolveRetentionDays, withJitter } from "../../src/gateway";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { signPayload } from "@eccos/core/signature";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { RELAY_CONTENT_MAX_AGE_MS } from "../../src/relay-storage";
import { setStorageMode } from "../../src/storage-mode";
import { EVENTS_PAGE_DEFAULT, EVENTS_PAGE_MAX } from "../../src/events-query";
import { codeSpans, fences, jsonFences, quoted, tableRows } from "../docs-md";
import authMd from "../../../docs/src/content/docs/authentication.md?raw";
import bulkMd from "../../../docs/src/content/docs/bulk-sending.md?raw";
import dataMd from "../../../docs/src/content/docs/data-endpoints.md?raw";
import errorsMd from "../../../docs/src/content/docs/errors-and-rate-limits.md?raw";
import idempotencyMd from "../../../docs/src/content/docs/idempotency.md?raw";
import platformsMd from "../../../docs/src/content/docs/platforms.md?raw";
import relayMd from "../../../docs/src/content/docs/relay-only.md?raw";
import scheduledMd from "../../../docs/src/content/docs/scheduled-sends.md?raw";
import sendingMd from "../../../docs/src/content/docs/sending-messages.md?raw";
import webhooksMd from "../../../docs/src/content/docs/webhooks.md?raw";
import wabasMd from "../../../docs/src/content/docs/wabas.md?raw";
import sessionsMd from "../../../docs/src/content/docs/connect-sessions.md?raw";
import { provisionWaba } from "../../src/provisioning";
import * as nodeSample from "../../../docs/src/content/docs/webhooks.md?ts-fence=0";
import * as webCryptoSample from "../../../docs/src/content/docs/webhooks.md?ts-fence=1";
import {
  bootstrapAccount,
  gatewayStub,
  holdAlarms,
  runAlarm,
  SUBSCRIBER_SECRET,
  SUBSCRIBER_URL,
  TEST_ACCOUNT_ID,
  TEST_WABA_ID,
} from "./helpers";

const MULTI = "WABA_MULTI";
const BSUID = sendingMd.match(/US\.\d+/)![0];
let apiKey = "";

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await bootstrapAccount(TEST_ACCOUNT_ID, MULTI, [
    { phoneNumberId: "PN_A" },
    { phoneNumberId: "PN_B" },
  ]);
  await bootstrapAccount("other-account", "WABA_FOREIGN", [
    { phoneNumberId: "PN_FOREIGN" },
  ]);
  await runInDurableObject(getControlPlaneStub(env), (cp) =>
    cp.registerWaba({
      accountId: TEST_ACCOUNT_ID,
      wabaId: "WABA_PENDING",
      metaAccessToken: "t",
      provisioningStatus: "pending",
      phones: [],
    }),
  );
  await holdAlarms();
});

afterEach(async () => {
  delete (env as { SEND_RATE_LIMITER?: RateLimit }).SEND_RATE_LIMITER;
  delete (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER;
  vi.restoreAllMocks();
  await reset();
});

// --- helpers -----------------------------------------------------------------

interface Call {
  path: string;
  method?: string;
  headers?: Record<string, string | undefined>;
  body?: unknown;
}

function call({ path, method = "POST", headers = {}, body }: Call) {
  const merged: Record<string, string | undefined> = {
    authorization: `Bearer ${apiKey}`,
    "content-type": "application/json",
    ...headers,
  };
  return exports.default.fetch(`http://example.com${path}`, {
    method,
    headers: Object.fromEntries(
      Object.entries(merged).filter(
        (e): e is [string, string] => e[1] !== undefined,
      ),
    ),
    body:
      body === undefined
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body),
  });
}

const MSG = `/v1/wabas/${TEST_WABA_ID}/messages`;
const TEMPLATES = `/v1/wabas/${TEST_WABA_ID}/templates`;
const exportCall = () => call({ path: `/v1/wabas/${TEST_WABA_ID}/export`, method: "GET" });
const text = (to = "34600000000") => ({
  to,
  type: "text",
  text: { body: "Hello" },
});
const send = (body: unknown = text(), headers?: Call["headers"], path = MSG) =>
  call({ path, body, headers });

type MetaAnswer = () => Response | Promise<Response>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const accepted = (id = "wamid.TEST") => json({ messages: [{ id }] });

/** Stubs Meta for the whole test; every request it receives is recorded in `.mock.calls`. */
function mockMeta(answer: MetaAnswer = () => accepted()) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => answer());
}

const metaRequest = (spy: ReturnType<typeof mockMeta>, n = 0) => {
  const [url, init] = spy.mock.calls[n]!;
  return {
    url: String(url),
    body: JSON.parse(String(init?.body)) as Record<string, unknown>,
  };
};

const limiter = (success: boolean) => {
  const limit = vi.fn(async () => ({ success }));
  (env as { SEND_RATE_LIMITER?: RateLimit }).SEND_RATE_LIMITER = { limit };
  return limit;
};

const statusOf = (cell: string) => Number(cell.match(/\b\d{3}\b/)![0]);

/** `422 {"ok":false,...}` -> [422, {...}]; `...` and <placeholders> become null. */
function statusAndJson(span: string): [number, Record<string, unknown>] {
  const [, status, rest] = span.match(/^(\d{3}) (.*)$/)!;
  return [Number(status), JSON.parse(rest!.replace(/\.\.\.|<[^>]+>/g, "null"))];
}

// --- authentication.md ---------------------------------------------------------

describe("authentication.md", () => {
  const [unauthorizedSpec] = fences(authMd).filter((f) =>
    /^\d{3} /.test(f.code),
  );
  const [unauthorizedStatus, unauthorizedBody] = statusAndJson(
    unauthorizedSpec!.code.trim(),
  );
  const probe = (headers: Call["headers"]) =>
    call({ path: `/v1/wabas/${TEST_WABA_ID}/scheduled`, method: "GET", headers });

  it("documents both header forms, and both work", async () => {
    const headerBlock = fences(authMd)[0]!.code;
    expect(headerBlock).toContain("Authorization: Bearer ek_");
    expect(headerBlock).toContain("X-API-Key: ek_");
    expect((await probe({ authorization: `Bearer ${apiKey}` })).status).toBe(
      200,
    );
    expect(
      (await probe({ authorization: undefined, "x-api-key": apiKey })).status,
    ).toBe(200);
  });

  it("uses Authorization: Bearer when both are present, and Bearer is case-sensitive", async () => {
    expect(
      (
        await probe({
          authorization: `Bearer ${apiKey}`,
          "x-api-key": "ek_wrong",
        })
      ).status,
    ).toBe(200);
    expect(
      (await probe({ authorization: "Bearer ek_wrong", "x-api-key": apiKey }))
        .status,
    ).toBe(401);
    expect((await probe({ authorization: `bearer ${apiKey}` })).status).toBe(
      401,
    );
  });

  it("answers a missing or unknown key with the documented 401 body", async () => {
    for (const headers of [
      { authorization: undefined },
      { authorization: "Bearer ek_unknown" },
    ]) {
      const res = await probe(headers);
      expect(res.status).toBe(unauthorizedStatus);
      expect(await res.json()).toEqual(unauthorizedBody);
    }
  });
});

// --- errors-and-rate-limits.md ---------------------------------------------------

describe("errors-and-rate-limits.md error table", () => {
  const rows = tableRows(errorsMd, "| Status");
  const metaError = jsonFences(errorsMd)[0] as { ok: false; error: unknown };

  const drivers: Record<string, () => Promise<Response>> = {
    "Body is not valid JSON": () => send("{nope"),
    "[Read receipt](/sending-messages#read-receipts-and-typing) without a message": () => send({ status: "read" }),
    "Bad recipient": () => send(text("12")),
    "Several numbers and none chosen": () =>
      send(text(), undefined, `/v1/wabas/${MULTI}/messages`),
    "URL and body name different numbers": () =>
      send(
        { ...text(), phone_number_id: "PN_B" },
        undefined,
        `/v1/wabas/${MULTI}/phones/PN_A/messages`,
      ),
    "Malformed `Idempotency-Key`": () =>
      send(text(), { "idempotency-key": "a b" }),
    "Missing, unknown or revoked key": () =>
      send(text(), { authorization: undefined }),
    "Workspace whose sending is paused": async () => {
      await getControlPlaneStub(env).setAccountBilling(TEST_ACCOUNT_ID, { billingStatus: "closed" });
      return send();
    },
    "Workspace suspended by Eccos": async () => {
      await getControlPlaneStub(env).setAccountSuspension(TEST_ACCOUNT_ID, "policy_violation");
      return send();
    },
    "WABA suspended by Eccos": async () => {
      await getControlPlaneStub(env).setWabaSuspension(TEST_WABA_ID, "policy_violation");
      return send();
    },
    "WABA unknown, malformed, not yours, or not active": () =>
      send(text(), undefined, "/v1/wabas/WABA_NOPE/messages"),
    "Number not in this WABA": () =>
      send(
        text(),
        undefined,
        `/v1/wabas/${TEST_WABA_ID}/phones/PN_NOPE/messages`,
      ),
    "[Template](/sending-messages#create-a-template) field the call does not take": () =>
      send({ name: "t", bodyText: "Hi" }, undefined, TEMPLATES),
    "[Header sample](/sending-messages#upload-a-header-sample) of another type": () =>
      send("GIF89a", { "content-type": "image/gif" }, `/v1/wabas/${TEST_WABA_ID}/template-samples`),
    "Template not in this WABA": () => {
      mockMeta(() => json({ error: { code: 100 } }, 400));
      return send({ components: [] }, undefined, `${TEMPLATES}/77`);
    },
    "Template body or header sample too large": () => send("x".repeat(256 * 1024 + 1), undefined, TEMPLATES),
    "Idempotency key in progress or unknown outcome": async () => {
      mockMeta(() => json({}, 503));
      await send(text(), { "idempotency-key": "k" });
      return send(text(), { "idempotency-key": "k" });
    },
    "Idempotency key reused with a different body": async () => {
      mockMeta();
      await send(text(), { "idempotency-key": "k" });
      return send(text("34600000099"), { "idempotency-key": "k" });
    },
    "Rate limit": async () => {
      limiter(false);
      return send();
    },
    "Export repeated within its cooldown": async () => {
      await (await exportCall()).text();
      return exportCall();
    },
    "Meta did not accept the message": async () => {
      mockMeta(() => json(metaError.error, 400));
      return send();
    },
  };

  it("has a driver for every row, and no stale driver", () => {
    expect(rows.map((r) => r[1]!).sort()).toEqual(Object.keys(drivers).sort());
  });

  for (const row of rows) {
    const [status, when, errorCell] = [statusOf(row[0]!), row[1]!, row[2]!];
    it(`${status} ${when}`, async () => {
      const res = await drivers[when]!();
      expect(res.status).toBe(status);
      const body = (await res.json()) as { ok: boolean; error: unknown };
      expect(body.ok).toBe(false);
      const [literal] = codeSpans(errorCell);
      if (literal?.startsWith('"')) {
        // <placeholders> stand for any text.
        const parts = (JSON.parse(literal) as string).split(/<[^>]+>/);
        if (parts.length === 1) expect(body.error).toBe(parts[0]);
        else for (const part of parts) expect(body.error).toContain(part);
      }
      if (status === 409)
        expect(body.error).toBe(
          JSON.parse(
            codeSpans(tableRows(idempotencyMd, "| Situation")[2]![1]!)[1]!,
          ),
        );
      if (status === 502) expect(body).toEqual(metaError);
      if (status === 402) expect(body).toMatchObject({ code: "subscription_required" });
      if (status === 403) expect(body).toMatchObject({ code: errorCell.match(/"code": "(\w+)"/)![1] });
    });
  }

  it("404 also covers a WABA of another account, one that is not active and a malformed id", async () => {
    const expected = quoted(
      rows.find((r) => r[0] === "404" && r[1]!.startsWith("WABA unknown"))![2]!,
    );
    for (const waba of ["WABA_FOREIGN", "WABA_PENDING", "bad%21id"]) {
      const res = await send(text(), undefined, `/v1/wabas/${waba}/messages`);
      expect(res.status, waba).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: expected });
    }
  });

  it("unknown outcome: error is Meta's JSON, a string, or null; a 2xx without a message id is unknown too", async () => {
    const outcome = async (answer: MetaAnswer) => {
      mockMeta(answer);
      const res = await send();
      expect(res.status).toBe(502);
      return (await res.json()) as Record<string, unknown>;
    };
    expect(await outcome(() => json({ error: { code: 1 } }, 503))).toEqual({
      ok: false,
      outcome: "unknown",
      error: { error: { code: 1 } },
    });
    expect(
      await outcome(() => Promise.reject(new Error("timeout"))),
    ).toMatchObject({ ok: false, outcome: "unknown", error: "timeout" });
    expect(
      await outcome(() => new Response("bad gateway", { status: 502 })),
    ).toEqual({ ok: false, outcome: "unknown", error: null });
    expect(await outcome(() => json({ contacts: [] }))).toMatchObject({
      ok: false,
      outcome: "unknown",
    });
  });
});

describe("errors-and-rate-limits.md rate limit", () => {
  it("answers the documented 429 body and sends no Retry-After", async () => {
    const [, body] = statusAndJson(
      `429 ${errorsMd.match(/`(\{"ok":false,"error":"rate limited"\})`/)![1]}`,
    );
    const meta = mockMeta();
    limiter(false);
    const res = await send();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual(body);
    expect(res.headers.get("retry-after")).toBeNull();
    expect(meta).not.toHaveBeenCalled();
  });

  it("counts validated sends (replays and Meta rejections included) and not 400/404", async () => {
    const limit = limiter(true);
    mockMeta(() => json({ error: { code: 100 } }, 400));
    const outcomes = [
      await send("{nope"),
      await send(text(), undefined, "/v1/wabas/WABA_NOPE/messages"),
      await send(text(), undefined, "/v1/wabas/bad%21id/messages"),
    ];
    expect(outcomes.map((r) => r.status)).toEqual([400, 404, 404]);
    expect(limit).not.toHaveBeenCalled();
    await send(text(), { "idempotency-key": "k" });
    await send(text(), { "idempotency-key": "k" });
    expect(limit).toHaveBeenCalledTimes(2);
  });
});

describe("errors-and-rate-limits.md export cooldown", () => {
  it("answers the documented 429 body with Retry-After equal to retryAfter", async () => {
    const section = errorsMd.slice(errorsMd.indexOf("## Export cooldown"));
    expect(section).toContain("15 minutes");
    const [, body] = statusAndJson(`429 ${section.match(/`(\{"ok":false,"error":"export rate limited"[^`]*\})`/)![1]}`);
    const first = await exportCall();
    await first.text();
    expect(first.status).toBe(200);
    const res = await exportCall();
    expect(res.status).toBe(429);
    const answer = (await res.json()) as { retryAfter: number };
    expect(answer).toEqual({ ...body, retryAfter: answer.retryAfter });
    // 15 minutes, or one second less when the clock ticked between the two calls.
    expect([899, 900]).toContain(answer.retryAfter);
    expect(res.headers.get("retry-after")).toBe(String(answer.retryAfter));
  });
});

// --- idempotency.md --------------------------------------------------------------

describe("idempotency.md table", () => {
  const rows = tableRows(idempotencyMd, "| Situation");
  const key = { "idempotency-key": "doc-key" };
  const scenarios: Array<[RegExp, () => Promise<void>]> = [
    [
      /^First use/,
      async () => {
        const meta = mockMeta();
        const res = await send(text(), key);
        expect(res.status).toBe(200);
        expect(meta).toHaveBeenCalledTimes(1);
      },
    ],
    [
      /^Same key and body, result already stored/,
      async () => {
        const [replayed, stored] = codeSpans(rows[1]![1]!).map(Number);
        const meta = mockMeta();
        const first = await send(text(), key);
        const second = await send(text(), key);
        expect([first.status, second.status]).toEqual([replayed, replayed]);
        expect(await second.json()).toEqual(await first.json());
        expect(meta).toHaveBeenCalledTimes(1);
        // the stored 502 replays with its status
        mockMeta(() => json({ error: { code: 100 } }, 400));
        const failed = await send(text(), { "idempotency-key": "other" });
        expect(failed.status).toBe(stored);
        expect(
          (await send(text(), { "idempotency-key": "other" })).status,
        ).toBe(stored);
      },
    ],
    [
      /^Same key while the first request is still running/,
      async () => {
        const [status, message] = codeSpans(rows[2]![1]!);
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const meta = mockMeta(async () => {
          await gate;
          return accepted();
        });
        const first = send(text(), key);
        await vi.waitFor(() => expect(meta).toHaveBeenCalledTimes(1));
        const second = await send(text(), key);
        expect(second.status).toBe(Number(status));
        expect(await second.json()).toEqual({
          ok: false,
          error: JSON.parse(message!),
        });
        release();
        await first;
      },
    ],
    [
      /^Same key, different body or number/,
      async () => {
        const [expectedStatus, expectedBody] = statusAndJson(
          codeSpans(rows[3]![1]!)[0]!,
        );
        mockMeta();
        await send(text(), key);
        const body = await send(text("34600000099"), key);
        expect(body.status).toBe(expectedStatus);
        expect(await body.json()).toEqual(expectedBody);
        const viaPhone = (phone: string) =>
          send(text(), key, `/v1/wabas/${MULTI}/phones/${phone}/messages`);
        expect((await viaPhone("PN_A")).status).toBe(200);
        const number = await viaPhone("PN_B");
        expect(number.status).toBe(expectedStatus);
      },
    ],
    [
      /^Meta unreachable, timed out, or answered 5xx/,
      async () => {
        const [expectedStatus, expectedBody] = statusAndJson(
          codeSpans(rows[4]![1]!)[0]!,
        );
        for (const answer of [
          () => Promise.reject(new Error("timeout")),
          () => json({}, 503),
        ]) {
          await reset();
          await beforeEachSetup();
          const meta = mockMeta(answer);
          const res = await send(text(), key);
          const body = (await res.json()) as Record<string, unknown>;
          expect(res.status).toBe(expectedStatus);
          expect(body).toMatchObject({
            ok: expectedBody.ok,
            outcome: expectedBody.outcome,
          });
          expect(Object.keys(body)).toContain("error");
          expect((await send(text(), key)).status, "retries get 409").toBe(409);
          expect(meta).toHaveBeenCalledTimes(1);
          vi.restoreAllMocks();
        }
      },
    ],
    [
      /^Meta rejected the message \(4xx\)/,
      async () => {
        const [expectedStatus, expectedBody] = statusAndJson(
          codeSpans(rows[5]![1]!)[0]!,
        );
        const meta = mockMeta(() => json({ error: { code: 100 } }, 400));
        const first = await send(text(), key);
        expect(first.status).toBe(expectedStatus);
        expect(await first.json()).toEqual({
          ...expectedBody,
          error: { error: { code: 100 } },
        });
        const second = await send(text(), key);
        expect(second.status).toBe(expectedStatus);
        expect(meta).toHaveBeenCalledTimes(1);
      },
    ],
  ];

  async function beforeEachSetup() {
    apiKey = (await bootstrapAccount()).apiKey;
    await holdAlarms();
  }

  it("has a scenario for every row, in order", () => {
    expect(rows).toHaveLength(scenarios.length);
    for (const [i, [match]] of scenarios.entries())
      expect(rows[i]![0], `row ${i}`).toMatch(match);
  });

  for (const [i, [, run]] of scenarios.entries()) it(`row ${i + 1}`, run);
});

// --- sending-messages.md ---------------------------------------------------------

describe("sending-messages.md", () => {
  const [success, template, voiceNote, contactRequest] = jsonFences(sendingMd);

  it("keeps the voice-note example as the third json fence, which the pass-through case covers", () => {
    expect(voiceNote).toMatchObject({ type: "audio", audio: { voice: true } });
  });
  const [firstSend, textSend] = fences(sendingMd)
    .filter((f) => f.lang === "bash")
    .map((f) => JSON.parse(f.code.match(/-d '(.*)'/)![1]!));

  it("answers the documented success shape with Meta's message id", async () => {
    const id = (success!.messages as Array<{ id: string }>)[0]!.id;
    mockMeta(() => accepted(id));
    const res = await send();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(success);
  });

  it.each([
    ["first template (curl)", firstSend],
    ["text (curl)", textSend],
    ["template", template],
    ["voice note", voiceNote],
  ])(
    "forwards the documented %s body to Meta unchanged but for messaging_product",
    async (_, body) => {
      const meta = mockMeta();
      expect((await send(body)).status).toBe(200);
      const sent = metaRequest(meta);
      expect(sent.url).toContain("/PNID1/messages");
      expect(sent.body).toEqual({
        messaging_product: "whatsapp",
        ...(body as object),
      });
    },
  );

  it("forwards the documented contact request to the customer's BSUID", async () => {
    const meta = mockMeta();
    expect((await send(contactRequest)).status).toBe(200);
    const { to, ...message } = contactRequest!;
    expect(to).toMatch(/^US\.\d+$/);
    expect(message.interactive).toMatchObject({
      type: "request_contact_info",
      action: { name: "request_contact_info" },
    });
    expect(metaRequest(meta).body).toEqual({ messaging_product: "whatsapp", recipient: to, ...message });
  });

  it("strips phone_number_id and uses it to pick the number", async () => {
    const meta = mockMeta();
    expect(
      (
        await send(
          { ...text(), phone_number_id: "PN_B" },
          undefined,
          `/v1/wabas/${MULTI}/messages`,
        )
      ).status,
    ).toBe(200);
    const sent = metaRequest(meta);
    expect(sent.url).toContain("/PN_B/messages");
    expect(sent.body).not.toHaveProperty("phone_number_id");
    expect(
      (await send(text(), undefined, `/v1/wabas/${MULTI}/phones/PN_A/messages`))
        .status,
    ).toBe(200);
    expect(metaRequest(meta, 1).url).toContain("/PN_A/messages");
  });

  it("accepts a leading +, separators inside, and 5 to 15 digits; rejects a leading ( and other shapes", async () => {
    mockMeta();
    for (const to of [
      "+34600000000",
      "34 600.000-000",
      "+34 (600) 000 000",
      "12345",
      "123456789012345",
    ]) {
      expect((await send(text(to))).status, to).toBe(200);
    }
    for (const to of [
      "(34)600000000",
      "1234",
      "1234567890123456",
      "abc",
      "+",
    ]) {
      expect((await send(text(to))).status, to).toBe(400);
    }
  });

  it("sends a BSUID in Meta's recipient field, given as to or as recipient", async () => {
    const meta = mockMeta();
    expect(
      (await send({ type: "text", text: { body: "hi" }, recipient: BSUID }))
        .status,
    ).toBe(200);
    expect((await send(text(BSUID))).status).toBe(200);
    for (const n of [0, 1]) {
      const { body } = metaRequest(meta, n);
      expect(body.recipient).toBe(BSUID);
      expect(body).not.toHaveProperty("to");
    }
  });

  it("sends the documented template writes to Meta, and answers the documented handle", async () => {
    const examples = fences(sendingMd).filter((f) => f.lang === "sh").map((f) => f.code);
    expect(examples).toHaveLength(4);
    const [created, edited, deleted, sample] = examples.map((code) => ({
      method: code.match(/-X (\w+)/)![1]!,
      path: code.match(/api\.eccos\.chat(\S+)/)![1]!.replace("$WABA_ID", TEST_WABA_ID).replace("$TEMPLATE_ID", "77"),
      headers: { "content-type": code.match(/Content-Type: ([^"]+)/)?.[1] },
      body: code.match(/-d '([\s\S]*)'/)?.[1],
    }));
    const handle = (JSON.parse(sendingMd.match(/`(\{"ok":true,"handle":[^`]+\})`/)![1]!) as { handle: string }).handle;
    const meta = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/uploads?")) return json({ id: "upload:S1" });
      if (url.includes("/upload:S1")) return json({ h: handle });
      if (init?.method !== "GET") return json({ success: true });
      const template = { id: "77", name: "visit_reminder", language: "en_US" };
      return json(url.includes("/message_templates") ? { data: [template] } : template);
    });
    for (const { body, ...example } of [created!, edited!]) {
      meta.mockClear();
      expect((await call({ ...example, body })).status).toBe(200);
      expect(JSON.parse(String(meta.mock.calls.at(-1)![1]?.body))).toEqual(JSON.parse(body!));
    }
    expect((await call(deleted!)).status).toBe(200);
    expect(meta.mock.calls.at(-1)![1]?.method).toBe("DELETE");
    const uploaded = await call({ ...sample!, body: "png bytes" });
    expect(await uploaded.json()).toEqual({ ok: true, handle });
  });

  it("returns Meta's templates response unchanged and clamps limit to 1..1000 (default 100)", async () => {
    const page = {
      data: [{ name: "hello_world", language: "en_US", status: "APPROVED" }],
      paging: {},
    };
    const meta = mockMeta(() => json(page));
    const get = (query = "") =>
      call({
        path: `/v1/wabas/${TEST_WABA_ID}/templates${query}`,
        method: "GET",
      });
    const res = await get();
    expect(await res.json()).toEqual(page);
    await get("?limit=5000");
    await get("?limit=0");
    expect(
      meta.mock.calls.map(([url]) => String(url).match(/limit=(\d+)/)![1]),
    ).toEqual(["100", "1000", "1"]);
    const fields = new URL(String(meta.mock.calls[0]![0])).searchParams.get("fields")!.split(",");
    expect(fields).toEqual(["id", "name", "language", "status", "category", "components"]);
    mockMeta(() => json({ error: { code: 190 } }, 401));
    const failed = await get();
    expect(failed.status).toBe(502);
    expect(await failed.json()).toMatchObject({ ok: false });
  });
});

// --- webhooks.md -----------------------------------------------------------------

describe("webhooks.md", () => {
  let forwards: Array<{ init: RequestInit; body: string }> = [];
  let subscriber: () => Response = () => new Response("ok");

  beforeEach(async () => {
    forwards = [];
    subscriber = () => new Response("ok");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) !== SUBSCRIBER_URL)
        return new Response("nope", { status: 404 });
      forwards.push({ init: init!, body: String(init?.body) });
      return subscriber();
    });
    await gatewayStub().saveConfig({
      SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL,
      SUBSCRIBER_SECRET: SUBSCRIBER_SECRET,
    });
  });

  async function receiveFromMeta() {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: TEST_WABA_ID,
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: "PNID1" },
                statuses: [
                  {
                    id: "wamid.OUT",
                    status: "delivered",
                    timestamp: "1700000000",
                  },
                ],
                messages: [
                  {
                    from: "34600000000",
                    id: "wamid.IN",
                    timestamp: "1700000000",
                    type: "text",
                    text: { body: "hi" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const res = await exports.default.fetch(
      "http://example.com/webhooks/meta",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": await signPayload(body, env.META_APP_SECRET),
        },
        body,
      },
    );
    expect(res.status).toBe(200);
  }

  it("forwards the documented request: method, headers and { wabaId, events } body", async () => {
    const requestBlock = fences(webhooksMd).find((f) =>
      f.code.startsWith("POST <your URL>"),
    )!.code;
    const documentedHeaders = [...requestBlock.matchAll(/^([a-z-]+): /gm)].map(
      (m) => m[1]!,
    );
    await receiveFromMeta();
    await runAlarm();
    expect(forwards).toHaveLength(1);
    const { init, body } = forwards[0]!;
    expect(init.method).toBe(requestBlock.split(" ")[0]);
    const headers = new Headers(init.headers);
    expect([...headers.keys()].sort()).toEqual([...documentedHeaders].sort());
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("accept")).toBe("*/*");
    expect(headers.get("user-agent")).toBe("Eccos-Webhooks/1.0 (+https://eccos.chat)");
    expect(headers.get("x-eccos-signature")).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(headers.get("x-webhook-event")).toBe(
      JSON.parse(body).events[0].type,
    );
    expect(headers.get("x-idempotency-key")).toMatch(/^[0-9a-f]{64}$/);
    const documentedBody = requestBlock.trim().split("\n").at(-1)!;
    const parsed = JSON.parse(body);
    expect(Object.keys(parsed)).toEqual([...documentedBody.matchAll(/"(\w+)": /g)].map((m) => m[1]));
    expect(parsed.wabaId).toBe(TEST_WABA_ID);
    expect(parsed.events.length).toBeGreaterThan(1);
  });

  it("omits x-eccos-signature when no signing secret is set", async () => {
    await gatewayStub().saveConfig({ SUBSCRIBER_SECRET: "" });
    await receiveFromMeta();
    await runAlarm();
    expect(
      new Headers(forwards[0]!.init.headers).has("x-eccos-signature"),
    ).toBe(false);
  });

  describe("signature verification samples", () => {
    const tamper = (body: string) => body.replace("hi", "ho");
    const malformed = [
      undefined,
      "",
      "sha256=",
      "sha256=xyz",
      "md5=abc",
      `sha256=${"G".repeat(64)}`,
      `sha256=${"a".repeat(63)}`,
      `SHA256=${"a".repeat(64)}`,
    ];

    async function forwarded() {
      await receiveFromMeta();
      await runAlarm();
      const { init, body } = forwards[0]!;
      return {
        body,
        header: new Headers(init.headers).get("x-eccos-signature")!,
      };
    }

    it("the Node sample accepts the real forward, rejects tampering, never throws on a bad header", async () => {
      const { body, header } = await forwarded();
      expect(
        nodeSample.verifyEccos(Buffer.from(body), header, SUBSCRIBER_SECRET),
      ).toBe(true);
      expect(
        nodeSample.verifyEccos(
          Buffer.from(tamper(body)),
          header,
          SUBSCRIBER_SECRET,
        ),
      ).toBe(false);
      expect(
        nodeSample.verifyEccos(Buffer.from(body), header, "wrong-secret"),
      ).toBe(false);
      for (const bad of malformed)
        expect(
          nodeSample.verifyEccos(Buffer.from(body), bad, SUBSCRIBER_SECRET),
          String(bad),
        ).toBe(false);
    });

    it("the WebCrypto sample accepts the real forward, rejects tampering, never throws on a bad header", async () => {
      const { body, header } = await forwarded();
      expect(
        await webCryptoSample.verifyEccos(body, header, SUBSCRIBER_SECRET),
      ).toBe(true);
      expect(
        await webCryptoSample.verifyEccos(
          tamper(body),
          header,
          SUBSCRIBER_SECRET,
        ),
      ).toBe(false);
      expect(
        await webCryptoSample.verifyEccos(body, header, "wrong-secret"),
      ).toBe(false);
      for (const bad of malformed)
        expect(
          await webCryptoSample.verifyEccos(
            body,
            bad ?? null,
            SUBSCRIBER_SECRET,
          ),
          String(bad),
        ).toBe(false);
    });
  });

  describe("retries", () => {
    const runs = tableRows(webhooksMd, "| Attempt")[0]!;
    const documentedDelays = runs.slice(2).map((cell) => {
      const [, n, unit] = cell.match(/~(\d+) (s|min)/)!;
      return { value: Number(n), unit: unit === "s" ? 1000 : 60_000 };
    });
    const attempts = Number(webhooksMd.match(/There are (\d+) attempts/)![1]);

    it("backoffMs matches the documented schedule, with +/-10% jitter", () => {
      expect(documentedDelays).toHaveLength(attempts - 1);
      for (const [i, { value, unit }] of documentedDelays.entries()) {
        expect(Math.round(backoffMs(i + 1) / unit), `attempt ${i + 1}`).toBe(
          value,
        );
      }
      expect(backoffMs(1)).toBe(5000 * 5 ** 0);
      expect(backoffMs(20)).toBe(3_600_000);
      expect(withJitter(1000, () => 0)).toBe(900);
      expect(withJitter(1000, () => 1)).toBe(1100);
    });

    it("a failing subscriber gets the documented number of attempts, then the batch is marked failed", async () => {
      subscriber = () => new Response("down", { status: 500 });
      await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
        (
          instance as unknown as { env: { FORWARD_MAX_ATTEMPTS: string } }
        ).env.FORWARD_MAX_ATTEMPTS = "";
      });
      await receiveFromMeta();
      for (let attempt = 1; attempt <= attempts + 2; attempt++) {
        await runAlarm();
        await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
          const row = instance.sql
            .exec("SELECT status, attempts, next_attempt_at FROM deliveries")
            .toArray()[0]!;
          if (attempt < attempts) {
            const wait = Number(row.next_attempt_at) - Date.now();
            expect(row.status).toBe("pending");
            expect(wait).toBeGreaterThan(backoffMs(attempt) * 0.85);
            expect(wait).toBeLessThanOrEqual(backoffMs(attempt) * 1.1);
          }
          instance.sql.exec(
            "UPDATE deliveries SET next_attempt_at = 0 WHERE status = 'pending'",
          );
          // Skipping the backoff skips the circuit breaker's pause with it: by the
          // fifth failure the backoff (52 min) is far longer than the pause.
          instance.sql.exec(
            "UPDATE ops_state SET value = json_set(value, '$.openUntil', 1) WHERE key = 'forward_circuit' AND json_extract(value, '$.openUntil') > 0",
          );
        });
      }
      expect(forwards).toHaveLength(attempts);
      await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
        expect(
          instance.sql.exec("SELECT status FROM deliveries").toArray()[0]!
            .status,
        ).toBe("failed");
      });
    });

    it("counts a redirect as a failure and does not follow it", async () => {
      subscriber = () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://elsewhere.test/" },
        });
      await receiveFromMeta();
      await runAlarm();
      expect(forwards).toHaveLength(1);
      expect(forwards[0]!.init.redirect).toBe("manual");
      await runInDurableObject(gatewayStub(), (instance: EccosGateway) => {
        expect(
          instance.sql
            .exec("SELECT attempts, status FROM deliveries")
            .toArray()[0],
        ).toMatchObject({ attempts: 1, status: "pending" });
      });
    });
  });
});

// --- wabas.md -------------------------------------------------------------------

describe("wabas.md", () => {
  const [example] = jsonFences(wabasMd) as Array<{ wabas: Array<{ status: string }> }>;
  const statuses = tableRows(wabasMd, "| `status`").map((row) => codeSpans(row[0]!)[0]);
  const list = (query = "") => call({ path: `/v1/wabas${query}`, method: "GET" });
  const patch = (wabaId: string, reference: unknown) =>
    call({ path: `/v1/wabas/${wabaId}`, method: "PATCH", body: { reference } });

  it("lists the documented shape, with every status in the table", async () => {
    expect((await patch(TEST_WABA_ID, "customer-42")).status).toBe(200);
    const body = (await (await list("?reference=customer-42")).json()) as typeof example;
    expect(Object.keys(body).sort()).toEqual(Object.keys(example!).sort());
    expect(Object.keys(body.wabas[0]!).sort()).toEqual(Object.keys(example!.wabas[0]!).sort());
    const all = (await (await list()).json()) as typeof example;
    expect(all.wabas.map((w) => w.status).sort()).toEqual(["active", "active", "pending"]);
    for (const waba of all.wabas) expect(statuses).toContain(waba.status);
  });

  it("PATCH answers the documented errors and conflict body", async () => {
    const errors = wabasMd.match(/Errors: (.*?)\n\n/s)![1]!;
    expect([...errors.matchAll(/`(\d{3})`/g)].map((m) => m[1])).toEqual(["400", "404", "409"]);
    expect((await patch(TEST_WABA_ID, "")).status).toBe(400);
    expect((await patch("WABA_FOREIGN", "customer-42")).status).toBe(404);
    expect((await patch(TEST_WABA_ID, "customer-42")).status).toBe(200);
    expect((await patch(TEST_WABA_ID, "customer-42")).status).toBe(200);
    const conflict = await patch(TEST_WABA_ID, "customer-43");
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual(JSON.parse(wabasMd.match(/`409` `(\{.*?\})`/)![1]!));
  });
});

// --- connect-sessions.md ---------------------------------------------------------

describe("connect-sessions.md", () => {
  const [created, connected, disconnected, suspended] = jsonFences(sessionsMd) as Array<Record<string, unknown>>;
  const returnUrl = "https://app.example.com/whatsapp/done";
  // Over https: the link is built on the gateway's own public origin.
  const create = (body: unknown, key = apiKey) =>
    exports.default.fetch("https://example.com/v1/connect-sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const cp = <T>(fn: (i: import("../../src/control-plane").EccosControlPlane) => T | Promise<T>) =>
    runInDurableObject(getControlPlaneStub(env), fn);
  const documented = (status: number) =>
    JSON.parse(sessionsMd.match(new RegExp(`\`${status}\` \`(\\{.*?\\})\``))![1]!);

  it("creates the documented session, and answers the documented errors", async () => {
    const errors = sessionsMd.match(/Errors: (.*?)\n\n/s)![1]!;
    expect([...errors.matchAll(/`(\d{3})`/g)].map((m) => m[1])).toEqual(["400", "401", "403"]);
    const refused = await create({ reference: "customer-42", returnUrl });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual(documented(403));

    await cp((i) => i.setPlatformEnabled(TEST_ACCOUNT_ID, true));
    const unset = await create({ reference: "customer-42", returnUrl });
    expect(unset.status).toBe(400);
    expect(await unset.json()).toEqual(documented(400));
    await cp((i) => i.setPlatformReturnOrigin(TEST_ACCOUNT_ID, new URL(returnUrl).origin));
    const res = await create({ reference: "customer-42", returnUrl });
    expect(res.status).toBe(201);
    expect(Object.keys(await res.json()).sort()).toEqual(Object.keys(created!).sort());
    const off = await create({ reference: "customer-42", returnUrl: "https://example.com/" });
    expect(off.status).toBe(400);
    expect(await off.json()).toEqual({ ok: false, error: "return_url_not_allowed" });
    expect((await create({ reference: "", returnUrl })).status).toBe(400);
    expect((await create({ reference: "customer-42", returnUrl }, "ek_nope")).status).toBe(401);
  });

  it("documents the fields of the WABA notices", async () => {
    mockMeta(() => json({ success: true }));
    await cp((i) => i.setPlatformEnabled(TEST_ACCOUNT_ID, true));
    await cp((i) =>
      i.beginWabaProvisioning({
        accountId: TEST_ACCOUNT_ID,
        wabaId: TEST_WABA_ID,
        metaAccessToken: "token-v2",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [{ phoneNumberId: "PNID1" }],
        session: { id: "cs_docs", reference: "customer-42" },
      }),
    );
    await provisionWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID);
    await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "partner_removed", Date.now()));
    await cp((i) => i.setWabaSuspension(TEST_WABA_ID, "policy_violation"));
    await cp((i) => i.setWabaSuspension(TEST_WABA_ID, null));

    const queued = await runInDurableObject(gatewayStub(), (i: EccosGateway) =>
      i.sql.exec("SELECT payload FROM deliveries ORDER BY id").toArray().map((row) => JSON.parse(String(row.payload)).events[0]),
    );
    expect(queued.map((n: Record<string, unknown>) => Object.keys(n).sort())).toEqual(
      [connected!, disconnected!, suspended!, suspended!].map((n) => Object.keys(n).sort()),
    );
  });
});

// --- data-endpoints.md -----------------------------------------------------------

describe("data-endpoints.md", () => {
  const erasureExample = jsonFences(dataMd).find((f) => "counts" in f) as
    | { ok: true; phone: string; counts: Record<string, number> }
    | undefined;
  const erasePath = `/v1/wabas/${TEST_WABA_ID}/privacy/erasure`;

  it("GET /health needs no authentication and returns { ok: true, ... }", async () => {
    const res = await exports.default.fetch("http://example.com/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("the export answers { ok: true, data } with the documented collections", async () => {
    const res = await call({
      path: `/v1/wabas/${TEST_WABA_ID}/export`,
      method: "GET",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: Record<string, unknown>;
    };
    expect(Object.keys(body).sort()).toEqual(["data", "ok"]);
    expect(body.ok).toBe(true);
    const paragraph = dataMd.slice(
      dataMd.indexOf("**Export**"),
      dataMd.indexOf("**Erasure**"),
    );
    const documented = codeSpans(paragraph).filter((s) =>
      /^[a-zA-Z]+$/.test(s),
    );
    expect(documented.length).toBeGreaterThanOrEqual(5);
    for (const collection of documented)
      expect(body.data, collection).toHaveProperty(collection);
  });

  it("erasure answers the documented shape and counts keys, echoing the phone as digits", async () => {
    const res = await call({
      path: erasePath,
      body: { phone: "+34 600-000-000" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as typeof erasureExample;
    expect(Object.keys(body).sort()).toEqual(
      Object.keys(erasureExample!).sort(),
    );
    expect(body.phone).toBe(erasureExample!.phone);
    expect(Object.keys(body.counts).sort()).toEqual(
      Object.keys(erasureExample!.counts).sort(),
    );
    for (const value of Object.values(body.counts))
      expect(typeof value).toBe("number");
  });

  it("erasure errors: 400 for a missing or invalid phone, 404 for an unknown WABA, 503 when it did not finish", async () => {
    const errors = dataMd
      .slice(dataMd.indexOf("**Erasure**"))
      .match(/Errors: (.*)$/s)![1]!;
    const documented = Object.fromEntries(
      [...errors.matchAll(/`(\d{3})`/g)].map((m) => [m[1], true]),
    );
    expect(Object.keys(documented)).toEqual(["400", "404", "503"]);
    for (const body of [{}, { phone: "" }, { phone: 5 }, { phone: "1234" }]) {
      expect(
        (await call({ path: erasePath, body })).status,
        JSON.stringify(body),
      ).toBe(400);
    }
    expect(
      (
        await call({
          path: "/v1/wabas/WABA_NOPE/privacy/erasure",
          body: { phone: "34600000000" },
        })
      ).status,
    ).toBe(404);
    vi.spyOn(EccosGateway.prototype, "eraseByPhone").mockRejectedValueOnce(
      new Error("storage reset"),
    );
    expect(
      (await call({ path: erasePath, body: { phone: "34600000000" } })).status,
    ).toBe(503);
    expect(
      (await call({ path: erasePath, body: { phone: "34600000000" } })).status,
      "repeating the same request works",
    ).toBe(200);
  });
});

describe("data-endpoints.md relay-only media", () => {
  const section = dataMd.slice(dataMd.indexOf("### Relay-only accounts"), dataMd.indexOf("## Events"));
  const rows = tableRows(section, "| Status");
  const file = (extra: object = {}) =>
    json({ url: "https://cdn.example/f", mime_type: "image/jpeg", sha256: "ab".repeat(32), file_size: 4, ...extra });
  const media = (wabaId = TEST_WABA_ID) => call({ path: `/v1/wabas/${wabaId}/media/9001`, method: "GET" });

  const drivers: Record<string, () => Promise<Response>> = {
    "200": () => {
      mockMeta(() => new Response("jpeg")).mockImplementationOnce(async () => file());
      return media();
    },
    "400": () => media(MULTI),
    "404": () => {
      mockMeta(() => json({ error: { code: 100, error_subcode: 33 } }, 400));
      return media();
    },
    "413": () => {
      const megabytes = Number(rows.find(([status]) => status === "413")![1]!.match(/(\d+) MB/)![1]);
      mockMeta(() => file({ file_size: megabytes * 1024 * 1024 + 1 }));
      return media();
    },
    "429": () => {
      (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER = { limit: async () => ({ success: false }) };
      return media();
    },
    "502": () => {
      mockMeta(() => json({}, 500));
      return media();
    },
  };

  beforeEach(() =>
    runInDurableObject(getControlPlaneStub(env), (cp) => {
      cp.sql.exec("UPDATE accounts SET storage_mode = 'relay' WHERE account_id = ?", TEST_ACCOUNT_ID);
    }),
  );

  it("has a driver for every row", () => {
    expect(rows.map(([status]) => status)).toEqual(Object.keys(drivers));
  });

  it.each(rows)("%s: %s", async (status, meaning) => {
    const res = await drivers[status!]!();
    expect(res.status).toBe(Number(status));
    if (status === "200") {
      for (const header of codeSpans(meaning!)) expect(res.headers.get(header), header).not.toBeNull();
      expect(await res.text()).toBe("jpeg");
      return;
    }
    const documented = codeSpans(meaning!)[0]!;
    const body = await res.json();
    if (documented.startsWith("{")) expect(body).toEqual(JSON.parse(documented));
    else expect(body).toMatchObject({ ok: false });
  });
});

describe("data-endpoints.md events", () => {
  const section = dataMd.slice(
    dataMd.indexOf("## Events"),
    dataMd.indexOf("## Data endpoints"),
  );
  const [example] = jsonFences(section) as Array<{
    events: Array<{ event: WhatsAppCallbackEvent }>;
  }>;
  const params = tableRows(section, "| Parameter");
  const events = (query = "", wabaId = TEST_WABA_ID) =>
    call({ path: `/v1/wabas/${wabaId}/events${query}`, method: "GET" });

  it("is where webhooks.md sends readers to catch up", () => {
    expect(webhooksMd).toContain("(/data-endpoints#events)");
    expect(section.startsWith("## Events\n")).toBe(true);
  });

  it("answers the documented shape", async () => {
    await gatewayStub().ingest([example!.events[0]!.event]);
    const res = await events();
    expect(res.status).toBe(200);
    const body = (await res.json()) as typeof example & { next: unknown };
    expect(Object.keys(body).sort()).toEqual(Object.keys(example!).sort());
    expect(Object.keys(body.events[0]!).sort()).toEqual(
      Object.keys(example!.events[0]!).sort(),
    );
    expect(body.events[0]!.event).toEqual(example!.events[0]!.event);
    expect(body.next).toBeNull();
  });

  it("accepts every documented parameter, with the documented page sizes", async () => {
    const values: Record<string, string> = {
      after: "0",
      since: "0",
      type: "reply",
      limit: "1",
    };
    expect(params.map(([cell]) => codeSpans(cell!)[0])).toEqual(
      Object.keys(values),
    );
    for (const [name, value] of Object.entries(values))
      expect((await events(`?${name}=${value}`)).status, name).toBe(200);
    const limitRow = params.find(([cell]) => cell === "`limit`")![1]!;
    const [, byDefault, max] = limitRow.match(
      /(\d+) by default, at most (\d+)/,
    )!;
    expect([Number(byDefault), Number(max)]).toEqual([
      EVENTS_PAGE_DEFAULT,
      EVENTS_PAGE_MAX,
    ]);
  });

  it("errors: 400 for an invalid parameter, 404 for an unknown WABA, 429 with the documented body", async () => {
    const errors = section.match(/Errors: (.*)$/s)![1]!;
    expect([...errors.matchAll(/`(\d{3})`/g)].map((m) => m[1])).toEqual([
      "400",
      "404",
      "429",
    ]);
    expect((await events("?limit=many")).status).toBe(400);
    expect((await events("", "WABA_FOREIGN")).status).toBe(404);
    (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER = {
      limit: async () => ({ success: false }),
    };
    const limited = await events();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual(
      JSON.parse(errors.match(/`(\{"ok":false[^`]*\})`/)![1]!),
    );
  });
});

describe("relay-only.md", () => {
  const rows = tableRows(relayMd, "| Request").map(([request, answer]) => {
    const [method, path] = codeSpans(request!)[0]!.split(" ");
    return { method: method!, path: path!, answer: JSON.parse(codeSpans(answer!)[0]!) as unknown };
  });
  const request = ({ method, path }: { method: string; path: string }) =>
    call({
      path: path.replace("{wabaId}", TEST_WABA_ID).replace("{key}", "appt-1"),
      method,
      body: method === "GET" ? undefined : {},
    });

  it.each(rows)("$method $path answers the documented 409 while relay-only is on, and only then", async (row) => {
    expect((await request(row)).status).not.toBe(409);
    await setStorageMode(env, TEST_ACCOUNT_ID, "relay");
    const refused = await request(row);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual(row.answer);
    await setStorageMode(env, TEST_ACCOUNT_ID, "full");
    expect((await request(row)).status).not.toBe(409);
  });

  it("the endpoints' own pages document the same answer and link here", () => {
    const [{ answer }] = rows as [(typeof rows)[number]];
    expect(dataMd).toContain(`\`${JSON.stringify(answer)}\``);
    for (const md of [bulkMd, scheduledMd]) {
      expect(tableRows(md, "| Response").find(([status]) => status === "`409`")![1]).toContain(`\`${(answer as { error: string }).error}\``);
    }
    for (const md of [platformsMd, dataMd, bulkMd, scheduledMd, webhooksMd]) expect(md).toContain("(/relay-only)");
  });

  it("quotes the gateway's own windows", () => {
    const hours = RELAY_CONTENT_MAX_AGE_MS / 3_600_000;
    expect(new Set([...relayMd.matchAll(/(\d+) hours/g)].map(([, n]) => Number(n)))).toEqual(new Set([hours]));
    expect(webhooksMd).toContain(`${hours} hours in a [relay-only](/relay-only) workspace`);
    const { contentDays, deliveryDays } = resolveRetentionDays(env);
    expect(tableRows(relayMd, "| Record").map(([, , window]) => window)).toEqual([`${contentDays} days`, `${deliveryDays} days`]);
  });

  it("still sends, and still lists broadcasts and scheduled sends", async () => {
    await setStorageMode(env, TEST_ACCOUNT_ID, "relay");
    mockMeta();
    expect((await send()).status).toBe(200);
    for (const path of ["broadcasts", "scheduled"]) {
      expect((await call({ path: `/v1/wabas/${TEST_WABA_ID}/${path}`, method: "GET" })).status, path).toBe(200);
    }
  });
});
