import { describe, expect, test } from "bun:test";
import { dropContentBreadcrumb, scrubReport } from "../src/scrub";

const PHONE = "34600000000";
const META_ID = "100000000000001";
const UUID = "12345678-1234-1234-1234-123456789012";

describe("scrubReport", () => {
  test.each([
    // Query strings and fragments: `?waId=` is a phone, and on /connect the fragment is the link token.
    [`/conversations?waId=${PHONE}`, "/conversations"],
    [`https://app.test/connect?x=1#sel.secret`, "https://app.test/connect"],
    [`Failed to load /conversations?waId=${PHONE} twice`, "Failed to load /conversations twice"],
    [`?waId=${PHONE}`, ""],
    // Phones in a path.
    [`/chats/${PHONE}/${PHONE}`, "/chats/[redacted]/[redacted]"],
    [`/chats/+${PHONE}`, "/chats/+[redacted]"],
    [`/chats/%2B${PHONE}`, "/chats/%2B[redacted]"],
    [`/chats/%252B${PHONE}`, "/chats/%252B[redacted]"],
    [`/broadcasts/cita-${PHONE}`, "/broadcasts/cita-[redacted]"],
    // Phones anywhere else.
    [`Recipient ${PHONE} is not allowed`, "Recipient [redacted] is not allowed"],
    [`{"to":"${PHONE}"}`, '{"to":"[redacted]"}'],
    [`1234567 ${PHONE} ${PHONE}`, "1234567 [redacted] [redacted]"],
    // Phones with separators.
    ["to +34 600 00 00 00.", "to +[redacted]."],
    ["+34-600-000-000", "+[redacted]"],
    ["34.600.000.000", "[redacted]"],
    ["+1 (555) 010-0000", "+[redacted]"],
    ["/chats/34%20600%20000%20000/media", "/chats/[redacted]/media"],
    ["/chats/%2B1%20%28555%29%20010%2D0000", "/chats/%2B[redacted]"],
    ["+34\u2011600\u2011000\u2011000", "+[redacted]"],
    ["600·112·233", "[redacted]"],
    ["34600·112·233", "[redacted]"],
    ["34600%C2%B7112%C2%B7233", "[redacted]"],
    ["/chats/34600%25c2%25b7112%25c2%25b7233/media", "/chats/[redacted]/media"],
    // Phones next to what is kept, or where a Meta id belongs.
    [`2026-12-23 ${PHONE}`, "2026-12-23 [redacted]"],
    [`cita-2026-12-23-${PHONE}`, "cita-2026-12-23-[redacted]"],
    ["2026-12-23·600·112·233", "2026-12-23·[redacted]"],
    [`/phones/${META_ID}·600·112·233`, `/phones/${META_ID}·[redacted]`],
    [`/phones/${PHONE}/messages`, "/phones/[redacted]/messages"],
    [`/phones/00${PHONE}00`, "/phones/[redacted]"],
    // Meta's message ids, which contain the number in base64.
    [`wamid.${btoa(PHONE)}/a+b== was not found`, "wamid.[redacted] was not found"],
    [`/messages/wamid.${btoa(PHONE)}%3D%3D?x=1`, "/messages/wamid.[redacted]"],
  ])("%s leaves as %s", (text, expected) => {
    expect(scrubReport(text)).toBe(expected);
  });

  test.each([
    "line 1234\n5678",
    "HTTP 500 at 2026-12-23T10:11:12.345Z",
    "from 2026-12-23 10:11:12 to 2026-12-24",
    `/broadcasts/${UUID}`,
    `job 5-${UUID}`,
    `/v1/wabas/${META_ID}/phones/${META_ID}/messages`,
    `/v1/wabas/${META_ID}/media/${META_ID}`,
    "5·2026-12-23·2026-12-24T10:11:12.345Z·5",
    "5%C2%B72026-12-23%C2%B72026-12-24",
    `5·${UUID}·${UUID}·5`,
    `5%C2%B7${UUID}%C2%B7${UUID}`,
    `5·/v1/wabas/${META_ID}·/phones/${META_ID}·5`,
    `/v1/wabas/${META_ID}%C2%B7/media/${META_ID}%C2%B75`,
    "/numbers/1234567",
    "/numbers/1234567890123456",
    "/assets/index-a34600000000.js",
    "#kept, not a URL",
    "What now? Retry in 5 s",
  ])("%s is kept", (text) => {
    expect(scrubReport(text)).toBe(text);
  });

  test("Sentry's own ids are kept", () => {
    const ids = {
      event_id: "12345678901234567890123456789012",
      release: UUID,
      contexts: { trace: { trace_id: "0f3a1b2c4d5e6f708192a3b4c5d6e7f8", span_id: "1234567890123456", parent_span_id: "12345678e0123456" } },
      debug_meta: { images: [{ code_file: "https://app.test/assets/index-Bx12_9aQ.js", debug_id: UUID }] },
    };
    expect(scrubReport(ids)).toEqual(ids);
  });

  test("every string is cleaned, keys included, and bare query strings and fragments go", () => {
    expect(
      scrubReport({
        message: PHONE,
        tags: { to: PHONE },
        extra: { [PHONE]: [PHONE, 7, null] },
        request: { query_string: "a=b" },
        data: { "http.query": "a=b", "url.query": "a=b", "http.fragment": "sel.secret", "url.fragment": "sel.secret" },
      }),
    ).toEqual({
      message: "[redacted]",
      tags: { to: "[redacted]" },
      extra: { "[redacted]": ["[redacted]", 7, null] },
      request: {},
      data: {},
    });
  });

  test("a cycle, a getter that throws or a class instance does not lose the report", () => {
    const shared = { to: PHONE };
    const report: Record<string, unknown> = { message: "boom", first: shared, second: shared, map: new Map([[PHONE, PHONE]]) };
    report.self = report;
    Object.defineProperty(report, "broken", {
      enumerable: true,
      get() {
        throw new Error("no");
      },
    });
    expect(scrubReport(report)).toEqual({
      message: "boom",
      first: { to: "[redacted]" },
      second: { to: "[redacted]" },
      map: "[object]",
      self: "[circular]",
      broken: "[unreadable]",
    });
  });

  test("the original is not edited", () => {
    const link = Object.freeze({ href: `/conversations?waId=${PHONE}` });
    expect(scrubReport({ link })).toEqual({ link: { href: "/conversations" } });
    expect(link.href).toBe(`/conversations?waId=${PHONE}`);
  });
});

test("console and DOM breadcrumbs are dropped, the others kept", () => {
  const kept = [{ category: "fetch" }, { category: "navigation" }, { message: "no category" }];
  const dropped = [{ category: "console" }, { category: "ui.click" }, { category: "ui.input" }];
  expect([...kept, ...dropped].map(dropContentBreadcrumb)).toEqual([...kept, null, null, null]);
});
