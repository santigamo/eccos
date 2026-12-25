/** A URL or a path wherever it sits in a string ("GET /connect#…" included), or a query string on its own. */
const URL_LIKE = /\/[^\s?#]*(?:[?#]\S*)?|\?[\w.%[\]-]+=\S*/g;
/** Fields that hold a query string or a fragment without its URL, or the user agent, which the SDK adds to traces on its own. */
const BARE_KEYS = new Set(["query_string", "http.query", "url.query", "http.fragment", "url.fragment", "user_agent.original"]);

const ISO_DATE = String.raw`(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?!\d)(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?`;
const UUID = String.raw`[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}`;
/** Meta's ids run to 15 digits and more, longer than any phone number in use: a shorter one here may be a phone. */
const META_ID = String.raw`\/(?:wabas|phones|media)\/[1-9]\d{14}(?!\d)`;
/** A digit that does not open a date or a UUID. */
const DIGIT = String.raw`(?!${ISO_DATE}|${UUID})\d`;
/** Unicode dashes and the middle dot too, which phones and chats put in a copied number. Never a line break. */
const SEPARATOR = String.raw`(?:[-.()\u00b7\u2010-\u2014\u2212]|[^\S\r\n]|%(?:25)*(?:20|28|29|2d|2e)|%(?:25)*c2%(?:25)*b7){0,3}`;
/** 8 to 15 digits, however they are separated, on their own or after an encoded character ("%2B34600000000"). */
const PHONE = String.raw`(^|%(?:25)*[\da-f]{2}|[^\da-z%])${DIGIT}(?:${SEPARATOR}${DIGIT}){7,14}(?![\da-z])`;
/** Meta's message ids are base64 that contains the customer's number. */
const WAMID = /wamid\.[\w+/=%-]+/g;
/** No lookbehind: a browser without it would fail to load the console. */
const KEPT_OR_PHONE = new RegExp(`(${ISO_DATE}|${UUID}|${META_ID})|${PHONE}`, "gi");

function scrubText(text: string): string {
  return text
    .replace(WAMID, "wamid.[redacted]")
    .replace(URL_LIKE, (url) => url.replace(/[?#].*/, ""))
    .replace(KEPT_OR_PHONE, (_match, kept?: string, before?: string) => kept ?? `${before}[redacted]`);
}

function scrubValue(value: unknown, parents: object[]): unknown {
  if (typeof value === "string") return scrubText(value);
  if (value === null || typeof value !== "object") return value;
  if (parents.includes(value)) return "[circular]";
  const path = [...parents, value];
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, path));
  const prototype = Object.getPrototypeOf(value);
  // Sentry has already turned the class instances it sends into plain data.
  if (prototype !== Object.prototype && prototype !== null) return "[object]";
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (BARE_KEYS.has(key)) continue;
    try {
      copy[scrubText(key)] = scrubValue((value as Record<string, unknown>)[key], path);
    } catch {
      copy[scrubText(key)] = "[unreadable]";
    }
  }
  return copy;
}

/**
 * A copy of an error report without phone numbers, query strings or fragments: `?waId=` is a
 * customer's phone, and on /connect the fragment is the link token. Every string is cleaned, so
 * no field has to be remembered here.
 */
export function scrubReport<T>(report: T): T {
  return scrubValue(report, []) as T;
}

/** Console lines and clicked elements (`aria-label`, `title`) carry message text and names, which no pattern finds. */
export function dropContentBreadcrumb<T extends { category?: string }>(breadcrumb: T): T | null {
  return /^(?:console$|ui\.)/.test(breadcrumb.category ?? "") ? null : breadcrumb;
}
