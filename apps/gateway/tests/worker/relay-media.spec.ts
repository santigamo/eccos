import { env, exports } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { getGatewayStubForWaba } from "../../src/gateway-stub";
import { MAX_MEDIA_BYTES } from "../../src/media-download";
import { openLiveMedia } from "../../src/relay-media";
import { forgetTokenReports } from "../../src/token-health";
import { bootstrapAccount, gatewayStub, holdAlarms, runAlarm, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const MULTI = "WABA_MULTI";
const MEDIA_ID = "9001";
const BYTES = "fake-voice-note-bytes";
const DIGEST = "ab".repeat(32);
const CDN = "https://lookaside.example/cdn/signed-secret";
const META_TEXT = "sentinel text from Meta";
const TOKEN = "tenant-token";

let apiKey: string;
let logged: string[];
/** Meta's two answers: the lookup on Graph, then the bytes from its CDN. */
let lookup: () => Response;
let download: () => Response;
let calls: Array<{ url: string; init: RequestInit | undefined }>;
let telegram: string[];

const info = (extra: Record<string, unknown> = {}) =>
  Response.json({ url: CDN, mime_type: "audio/ogg", sha256: DIGEST, file_size: BYTES.length, id: MEDIA_ID, ...extra });
const graphError = (status: number, error: Record<string, unknown>) => () =>
  Response.json({ error: { message: META_TEXT, ...error } }, { status });

const unreachable = (): Response => {
  throw new Error(`${CDN} ${META_TEXT}`);
};

const setMode = (mode: string) =>
  runInDurableObject(getControlPlaneStub(env), (i) => {
    i.sql.exec("UPDATE accounts SET storage_mode = ?, storage_revision = storage_revision + 1 WHERE account_id = ?", mode, TEST_ACCOUNT_ID);
  });

const get = (query = "", { wabaId = TEST_WABA_ID, mediaId = MEDIA_ID, key = apiKey } = {}) =>
  exports.default.fetch(`http://example.com/v1/wabas/${wabaId}/media/${mediaId}${query}`, { headers: { authorization: `Bearer ${key}` } });

const lookups = () => calls.map(({ url }) => url).filter((url) => url.startsWith("https://graph.facebook.com/"));
const mediaLines = () => logged.filter((line) => line.includes('"event":"media_get"')).map((line) => JSON.parse(line));

/** Every row of the WABA's and the control plane's objects, and every R2 key. */
async function stored(): Promise<unknown> {
  const dump = (i: { sql: SqlStorage }) =>
    i.sql
      .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'")
      .toArray()
      .map(({ name }) => [name, i.sql.exec(`SELECT * FROM ${name}`).toArray()]);
  return {
    waba: await runInDurableObject(gatewayStub(), dump),
    control: await runInDurableObject(getControlPlaneStub(env), dump),
    r2: (await env.MEDIA.list()).objects.map(({ key }) => key),
  };
}

beforeEach(async () => {
  ({ apiKey } = await bootstrapAccount());
  await bootstrapAccount(TEST_ACCOUNT_ID, MULTI, [{ phoneNumberId: "PN_A" }, { phoneNumberId: "PN_B" }]);
  await holdAlarms();
  await holdAlarms(getGatewayStubForWaba(env, MULTI));
  await setMode("relay");
  forgetTokenReports();
  lookup = info;
  download = () => new Response(BYTES);
  calls = [];
  telegram = [];
  logged = [];
  for (const method of ["log", "warn", "error", "info"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://api.telegram.org/")) {
      telegram.push(String(init?.body));
      return Response.json({ ok: true });
    }
    calls.push({ url, init });
    const res = url.startsWith("https://graph.facebook.com/") ? lookup() : download();
    const location = res.headers.get("location");
    return location && init?.redirect !== "manual" ? globalThis.fetch(location, init) : res;
  });
});

afterEach(async () => {
  delete (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER;
  vi.restoreAllMocks();
  await reset();
});

describe("a relay-only account's media, live from Meta", () => {
  it("streams the file scoped to the WABA's only phone, and writes nothing to R2 or SQLite", async () => {
    const before = await stored();

    const res = await get();

    expect(res.status).toBe(200);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "audio/ogg",
      "content-length": String(BYTES.length),
      "x-media-sha256": DIGEST,
      "cache-control": "no-store",
      "content-disposition": "attachment",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
    expect(await res.text()).toBe(BYTES);
    expect(calls.map(({ url }) => url)).toEqual([`https://graph.facebook.com/v25.0/${MEDIA_ID}?phone_number_id=PNID1`, CDN]);
    for (const { init } of calls) {
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
      expect(init?.redirect).toBe("manual");
    }
    expect(await stored()).toEqual(before);
    expect(mediaLines()).toMatchObject([{ status: 200, wabaId: TEST_WABA_ID, size: BYTES.length }]);
  });

  it("hands the bytes over while Meta is still sending them", async () => {
    let meta!: ReadableStreamDefaultController<Uint8Array>;
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        meta = controller;
      },
    });
    download = () => new Response(source);
    const encode = (text: string) => new TextEncoder().encode(text);

    // Called directly: a test cannot feed a stream that belongs to the worker's own request.
    const media = await openLiveMedia({ mediaId: MEDIA_ID, phoneNumberId: "PNID1", token: TOKEN, graphVersion: "v25.0", fetch: globalThis.fetch });
    if (!media.ok) throw new Error(media.reason);
    const reader = media.body.pipeThrough(new TextDecoderStream()).getReader();

    meta.enqueue(encode(BYTES.slice(0, 4)));
    expect((await reader.read()).value).toBe(BYTES.slice(0, 4));
    meta.enqueue(encode(BYTES.slice(4)));
    meta.close();
    expect((await reader.read()).value).toBe(BYTES.slice(4));
  });

  it("stops Meta's download when the caller hangs up", async () => {
    let meta!: ReadableStreamDefaultController<Uint8Array>;
    const cancelled = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        meta = controller;
      },
      cancel: cancelled,
    });
    download = () => new Response(source);
    const media = await openLiveMedia({ mediaId: MEDIA_ID, phoneNumberId: "PNID1", token: TOKEN, graphVersion: "v25.0", fetch: globalThis.fetch });
    if (!media.ok) throw new Error(media.reason);

    await media.body.cancel();
    meta.enqueue(new TextEncoder().encode("x"));

    await vi.waitFor(() => expect(cancelled).toHaveBeenCalled());
  });

  it("refuses HEAD without opening a download", async () => {
    const res = await exports.default.fetch(`http://example.com/v1/wabas/${TEST_WABA_ID}/media/${MEDIA_ID}`, {
      method: "HEAD",
      headers: { authorization: `Bearer ${apiKey}` },
    });
    expect(res.status).toBe(405);
    expect(calls).toEqual([]);
  });

  it("asks for the number named when the WABA has several", async () => {
    const res = await get("?phone_number_id=PN_B", { wabaId: MULTI });
    expect(res.status).toBe(200);
    await res.text();
    expect(lookups()).toEqual([`https://graph.facebook.com/v25.0/${MEDIA_ID}?phone_number_id=PN_B`]);
  });

  it.each([
    ["several numbers and none named", MULTI, ""],
    ["several numbers and an empty one named", MULTI, "?phone_number_id="],
    ["a number of another WABA of the account", MULTI, "?phone_number_id=PNID1"],
    ["a number that is not the WABA's only one", TEST_WABA_ID, "?phone_number_id=PN_A"],
  ])("answers 400 without asking Meta for %s", async (_, wabaId, query) => {
    const res = await get(query, { wabaId });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.stringMatching(/phone/) });
    expect(calls).toEqual([]);
  });

  it("answers 404 without asking Meta for another account's WABA, an inactive one and a malformed id", async () => {
    const other = await bootstrapAccount("other-account", "WABA_FOREIGN", [{ phoneNumberId: "PN_FOREIGN" }]);
    expect((await get("", { wabaId: "WABA_FOREIGN" })).status).toBe(404);
    expect((await get("", { key: other.apiKey })).status).toBe(404);
    expect((await get("", { mediaId: "not-a-media-id" })).status).toBe(404);
    await runInDurableObject(getControlPlaneStub(env), (i) => {
      i.sql.exec("UPDATE wabas SET status = 'pending' WHERE waba_id = ?", TEST_WABA_ID);
    });
    expect((await get()).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it.each<[string, { lookup?: () => Response; download?: () => Response }, number, string, string]>([
    ["404 when Meta no longer has it", { lookup: graphError(400, { code: 100, error_subcode: 33 }) }, 404, "media not found", "gone"],
    ["404 when Meta answers 404", { lookup: graphError(404, {}) }, 404, "media not found", "gone"],
    ["413 over the limit", { lookup: () => info({ file_size: MAX_MEDIA_BYTES + 1 }) }, 413, "media_too_large", "too_large"],
    ["502 for a rejected token", { lookup: graphError(401, { code: 190 }) }, 502, "media_unavailable", "token_rejected"],
    ["502 when the lookup fails", { lookup: graphError(500, { code: 1 }) }, 502, "media_unavailable", "unavailable"],
    ["502 when the download URL is not https", { lookup: () => info({ url: "http://lookaside.example/x" }) }, 502, "media_unavailable", "unavailable"],
    ["502 when Meta does not say the size", { lookup: () => info({ file_size: undefined }) }, 502, "media_unavailable", "unavailable"],
    ["502 when the download redirects", { download: () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example/" } }) }, 502, "media_unavailable", "unavailable"],
    ["502 when the download fails", { download: () => new Response(META_TEXT, { status: 403 }) }, 502, "media_unavailable", "unavailable"],
    ["502 when Meta cannot be reached", { download: unreachable }, 502, "media_unavailable", "unavailable"],
  ])("answers %s, without Meta's text", async (_, meta, status, error, reason) => {
    lookup = meta.lookup ?? lookup;
    download = meta.download ?? download;

    const res = await get();

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ ok: false, error });
    expect(mediaLines()).toMatchObject([{ status, wabaId: TEST_WABA_ID, reason }]);
    for (const secret of [META_TEXT, TOKEN, CDN]) expect(logged.join("\n")).not.toContain(secret);
    expect(calls.some(({ url }) => url.includes("elsewhere"))).toBe(false);
  });

  it.each([
    ["fewer", BYTES.slice(0, 5)],
    ["more", `${BYTES}${BYTES}`],
  ])("fails the body when Meta sends %s bytes than it announced", async (_, sent) => {
    download = () => new Response(sent);
    const res = await get();
    expect(res.headers.get("content-length")).toBe(String(BYTES.length));
    await expect(res.text()).rejects.toThrow();
  });

  it("reports a rejected token to token health", async () => {
    const rejectedAt = () =>
      runInDurableObject(getControlPlaneStub(env), (i) =>
        i.sql.exec("SELECT token_rejected_at FROM wabas WHERE waba_id = ?", TEST_WABA_ID).one().token_rejected_at,
      );
    await runInDurableObject(getControlPlaneStub(env), (i) => {
      const own = i as unknown as { env: object };
      own.env = { ...own.env, OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };
    });
    lookup = graphError(400, { code: 190 });
    expect(await rejectedAt()).toBeNull();

    expect((await get()).status).toBe(502);

    await vi.waitFor(async () => expect(await rejectedAt()).toEqual(expect.any(Number)));
    await vi.waitFor(() => expect(telegram).toHaveLength(1));
  });

  it("takes the read rate limit per account and WABA, a padded id included, before asking Meta", async () => {
    const limit = vi.fn(async (_options: { key: string }) => ({ success: false }));
    (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER = { limit };
    for (const wabaId of [TEST_WABA_ID, "%20WABA_TEST"]) {
      const res = await get("", { wabaId });
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ ok: false, error: "rate limited" });
    }
    expect(limit.mock.calls.map(([{ key }]) => key)).toEqual(Array(2).fill(`${TEST_ACCOUNT_ID}:${TEST_WABA_ID}`));
    expect(calls).toEqual([]);
  });
});

describe("an account with full storage", () => {
  it("still serves its stored copy: no live call, no phone check, no rate limit", async () => {
    await setMode("full");
    const limit = vi.fn(async () => ({ success: false }));
    (env as { READ_RATE_LIMITER?: RateLimit }).READ_RATE_LIMITER = { limit };
    lookup = () => info({ sha256: undefined });
    await gatewayStub().ingest([
      { type: "message", from: "34600000001", messageId: "wamid.M", at: Date.now(), phoneNumberId: "PNID1", messageType: "audio", media: { id: MEDIA_ID, mimeType: "audio/ogg" } },
    ]);

    expect((await get()).status).toBe(409);
    expect(calls).toEqual([]);
    await runAlarm();
    expect(lookups()).toEqual([`https://graph.facebook.com/v25.0/${MEDIA_ID}`]);
    expect(calls.every(({ init }) => init?.redirect === undefined)).toBe(true);
    calls = [];

    const res = await get("?phone_number_id=PN_UNKNOWN");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(BYTES);
    expect(calls).toEqual([]);
    expect(limit).not.toHaveBeenCalled();
  });
});
