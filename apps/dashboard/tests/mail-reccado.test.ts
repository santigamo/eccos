/**
 * reccado mail adapter tests (eccos-3ne).
 *
 * Pins the frozen provider contract: every documented status maps to exactly
 * one outcome or one throw, the request is shaped the way the contract
 * requires, and the Idempotency-Key is a digest rather than a live token.
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  deriveIdempotencyKey,
  extractTokenFromUrl,
  MailProviderError,
  TEMPLATE_VARIABLES,
  VERIFY_EMAIL_VARIABLES,
  RESET_PASSWORD_VARIABLES,
  INVITE_MEMBER_VARIABLES,
  ConsoleMailSender,
} from "../src/auth/mail";
import { ReccadoMailSender } from "../src/auth/mail-reccado";
import { createMailSenderFromEnv } from "../src/auth/config";

const ENDPOINT =
  "https://reccado.example.workers.dev/v1/mailboxes/mbx_42/transactional/messages";

const ENV = {
  RECCADO_API_KEY: "rc_test_key_123",
  RECCADO_ENDPOINT: ENDPOINT,
};

const KEY_ID = "833ce64a804f457bb47e40ba6d4bddf7";

/** A reccado refusal: `status` is always `rejected`, the reason is in `error`. */
function rejected(error: string) {
  return { status: "rejected", requestId: "", keyId: KEY_ID, error };
}

interface Captured {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body: { template?: string; to?: string; variables?: Record<string, string>; replyTo?: string };
}

const captured: Captured[] = [];
const originalFetch = globalThis.fetch;

/** Answer the next send with one status + JSON envelope. */
function mockProvider(status: number, envelope: unknown): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(
      (init?.headers ?? {}) as Record<string, string>,
    )) {
      headers[key.toLowerCase()] = value;
    }
    captured.push({
      url: String(input),
      method: init?.method,
      headers,
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(JSON.stringify(envelope), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

function send(overrides: Partial<Parameters<ReccadoMailSender["sendTemplate"]>[0]> = {}) {
  const sender = new ReccadoMailSender(ENV);
  return sender.sendTemplate({
    template: "verify-email",
    to: "user@example.com",
    variables: { name: "Ada", url: "https://app.eccos.chat/verify-email?token=tok" },
    idempotencyKey: "a".repeat(64),
    ...overrides,
  });
}

beforeEach(() => {
  captured.length = 0;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("configuration", () => {
  test("fails closed without an API key", () => {
    expect(() => new ReccadoMailSender({ ...ENV, RECCADO_API_KEY: "" })).toThrow(
      /RECCADO_API_KEY/,
    );
  });

  test("fails closed without an endpoint — it is configuration, not a constant", () => {
    // The provider's custom domain is behind Cloudflare Access and answers only
    // on its workers.dev host today; a hardcoded host would strand the
    // deployment the moment the other one becomes live.
    expect(() => new ReccadoMailSender({ ...ENV, RECCADO_ENDPOINT: "" })).toThrow(
      /RECCADO_ENDPOINT/,
    );
  });

  // The endpoint is ONE setting: the key already determines the mailbox, and a
  // second, disagreeing id is reported as `403 invalid_api_key` — blaming the
  // key rather than the pairing. So the value is validated whole, at
  // construction, and a broken deployment refuses to boot.
  test("fails closed on a non-absolute endpoint", () => {
    expect(
      () =>
        new ReccadoMailSender({
          ...ENV,
          RECCADO_ENDPOINT: "/v1/mailboxes/mbx_42/transactional/messages",
        }),
    ).toThrow(/RECCADO_ENDPOINT must be an absolute URL/);
  });

  test("fails closed on a non-local http endpoint", () => {
    expect(
      () =>
        new ReccadoMailSender({
          ...ENV,
          RECCADO_ENDPOINT: ENDPOINT.replace("https:", "http:"),
        }),
    ).toThrow(/RECCADO_ENDPOINT must use https/);
  });

  test("fails closed on an endpoint carrying credentials", () => {
    expect(
      () =>
        new ReccadoMailSender({
          ...ENV,
          RECCADO_ENDPOINT: ENDPOINT.replace("https://", "https://user:secret@"),
        }),
    ).toThrow(/RECCADO_ENDPOINT must not carry credentials/);
  });

  test("fails closed on an endpoint carrying a query string", () => {
    // A status lookup is this string plus `/<requestId>`; a query would not
    // survive that concatenation, so it can never be a third setting either.
    expect(
      () => new ReccadoMailSender({ ...ENV, RECCADO_ENDPOINT: `${ENDPOINT}?mailbox=other` }),
    ).toThrow(/RECCADO_ENDPOINT must not carry a query string/);
  });

  test("http is allowed on the loopback hosts, as the gateway allows it", () => {
    // Same carve-out as `validatePublicOrigin` in apps/gateway — one convention.
    for (const host of ["localhost:8787", "127.0.0.1:8787", "[::1]:8787"]) {
      expect(
        () =>
          new ReccadoMailSender({
            ...ENV,
            RECCADO_ENDPOINT: `http://${host}/v1/mailboxes/mbx_42/transactional/messages`,
          }),
      ).not.toThrow();
    }
  });

  test("no key configured selects the development console sender", () => {
    const sender = createMailSenderFromEnv({});
    expect(sender instanceof ConsoleMailSender).toBe(true);
  });

  test("a configured key selects the reccado sender", () => {
    expect(createMailSenderFromEnv(ENV) instanceof ReccadoMailSender).toBe(true);
  });
});

describe("request shape", () => {
  test("posts JSON to the mailbox transactional endpoint with the mandatory headers", async () => {
    mockProvider(200, { status: "sent", requestId: "req_1", providerMessageId: "m_1" });
    await send({ idempotencyKey: "b".repeat(64) });

    const request = captured[0]!;
    expect(request.url).toBe(ENDPOINT);
    expect(request.method).toBe("POST");
    expect(request.headers.authorization).toBe(`Bearer ${ENV.RECCADO_API_KEY}`);
    // MANDATORY — the provider answers 400 without it.
    expect(request.headers["idempotency-key"]).toBe("b".repeat(64));
    // Anything else is a 415.
    expect(request.headers["content-type"]).toBe("application/json");
    expect(request.body.template).toBe("verify-email");
    expect(request.body.to).toBe("user@example.com");
    expect("replyTo" in request.body).toBe(false);
  });

  test("SUPPORT_EMAIL is sent as replyTo", async () => {
    mockProvider(200, { status: "sent" });
    await new ReccadoMailSender({ ...ENV, SUPPORT_EMAIL: " help@example.com " }).sendTemplate({
      template: "verify-email",
      to: "user@example.com",
      variables: { name: "Ada", url: "https://app.eccos.chat/verify-email?token=t" },
      idempotencyKey: "d".repeat(64),
    });
    expect(captured[0]!.body.replyTo).toBe("help@example.com");
  });

  test("a trailing slash on the endpoint is normalised away", async () => {
    // It would otherwise double up under the `/<requestId>` status derivation.
    mockProvider(200, { status: "sent" });
    await new ReccadoMailSender({
      ...ENV,
      RECCADO_ENDPOINT: `${ENDPOINT}/`,
    }).sendTemplate({
      template: "verify-email",
      to: "user@example.com",
      variables: { name: "Ada", url: "https://app.eccos.chat/verify-email?token=t" },
      idempotencyKey: "c".repeat(64),
    });
    expect(captured[0]!.url).toBe(ENDPOINT);
  });
});

describe("status mapping", () => {
  test("200 sent is a send", async () => {
    mockProvider(200, { status: "sent", requestId: "r", providerMessageId: "m" });
    expect(await send()).toEqual({ status: "sent" });
  });

  test("200 duplicate is a send that did not re-send", async () => {
    mockProvider(200, { status: "duplicate", requestId: "r", providerMessageId: "m" });
    expect(await send()).toEqual({ status: "sent", deduplicated: true });
  });

  test("202 accepted is a send", async () => {
    mockProvider(202, { status: "accepted" });
    expect(await send()).toEqual({ status: "sent" });
  });

  // The bodies below are the shapes reccado actually answers with
  // (docs/INTEGRATING.md §4 in the provider repo), not a simplified envelope:
  // a refusal is `status: "rejected"` with its reason in `error`, and carries
  // `requestId: ""`. An earlier version of these tests used
  // `{status: "recipient_suppressed"}`, which the provider never sends — so the
  // adapter matched a shape that could not occur and every suppressed
  // recipient was reported as a broken deployment.
  test("502 permanent_failure is undeliverable", async () => {
    mockProvider(502, {
      status: "permanent_failure",
      requestId: "req_1",
      keyId: KEY_ID,
      providerMessageId: null,
    });
    expect(await send()).toEqual({
      status: "undeliverable",
      reason: "permanent_failure",
    });
  });

  test("504 unknown is unresolved — and is never retried", async () => {
    mockProvider(504, {
      status: "unknown",
      requestId: "req_1",
      keyId: KEY_ID,
      providerMessageId: null,
      error: "ambiguous",
    });
    expect(await send()).toEqual({ status: "unresolved" });
    // TERMINAL: exactly one request left the Worker. A replay would return the
    // stored status without re-asking, and delivery events cannot resolve it
    // (they correlate by a provider message id that is null precisely here).
    expect(captured.length).toBe(1);
  });

  test("403 rejected/recipient_suppressed is undeliverable, not a thrown misconfiguration", async () => {
    mockProvider(403, rejected("recipient_suppressed"));
    expect(await send()).toEqual({
      status: "undeliverable",
      reason: "recipient_suppressed",
    });
  });

  // The key's recipient policy refused THIS address. That is a fact about the
  // recipient, not about the deployment: the same key sends to other
  // addresses, and only a different address (or a policy change) fixes it.
  for (const code of ["not_allowed_by_policy", "denied_by_policy"]) {
    test(`403 rejected/${code} is undeliverable (recipient-level), not a misconfiguration`, async () => {
      mockProvider(403, rejected(code));
      expect(await send()).toEqual({
        status: "undeliverable",
        reason: "recipient_rejected_by_policy",
      });
    });
  }

  test("a 200 with an unreadable body is still a send", async () => {
    globalThis.fetch = (async () =>
      new Response("not json", { status: 200 })) as typeof fetch;
    expect(await send()).toEqual({ status: "sent" });
  });
});

describe("statuses that throw — a bug here or an operational emergency", () => {
  // [http, provider body, expected kind, expected providerStatus]
  const cases: [number, unknown, string, string][] = [
    [400, rejected("idempotency_key_required"), "idempotency_key_required", "idempotency_key_required"],
    [401, rejected("missing_authorization"), "missing_authorization", "missing_authorization"],
    [
      409,
      { status: "idempotency_conflict", requestId: "req_1", keyId: KEY_ID },
      "idempotency_conflict",
      "idempotency_conflict",
    ],
    [429, rejected("quota_exceeded"), "quota_exceeded", "quota_exceeded"],
  ];

  for (const [status, body, kind, providerStatus] of cases) {
    test(`${status} ${providerStatus} throws (${kind})`, async () => {
      mockProvider(status, body);
      const error = (await send().catch((e) => e)) as MailProviderError;
      expect(error).toBeInstanceOf(MailProviderError);
      expect(error.kind).toBe(kind);
      expect(error.httpStatus).toBe(status);
      // The reason, not the generic `rejected`, is what an operator needs.
      expect(error.providerStatus).toBe(providerStatus);
    });
  }

  test("415 (plain-text body) throws as unsupported_media_type", async () => {
    globalThis.fetch = (async () =>
      new Response("Unsupported Media Type", { status: 415 })) as typeof fetch;
    const error = (await send().catch((e) => e)) as MailProviderError;
    expect(error.kind).toBe("unsupported_media_type");
    expect(error.httpStatus).toBe(415);
  });

  // Every other 403 is a deployment that is wrong, not a message that failed.
  for (const code of [
    "invalid_api_key",
    "insufficient_scope",
    "key_expired",
    "key_revoked",
    "template_not_allowed",
    "template_not_found",
    "test_key_not_allowed_in_production_send",
  ]) {
    test(`403 rejected/${code} throws as a misconfiguration naming the reason`, async () => {
      mockProvider(403, rejected(code));
      const error = (await send().catch((e) => e)) as MailProviderError;
      expect(error).toBeInstanceOf(MailProviderError);
      expect(error.kind).toBe("misconfiguration");
      expect(error.providerStatus).toBe(code);
      expect(error.message).toContain(code);
      expect(error.message).not.toContain("rejected the send: rejected");
    });
  }

  test("an unknown 403 reason is still a refusal, never a delivery outcome", async () => {
    mockProvider(403, rejected("some_future_reason"));
    const error = (await send().catch((e) => e)) as MailProviderError;
    expect(error.kind).toBe("misconfiguration");
    expect(error.providerStatus).toBe("some_future_reason");
  });

  test("an undefined status throws rather than being guessed at", async () => {
    mockProvider(500, { status: "kaboom" });
    const error = (await send().catch((e) => e)) as MailProviderError;
    expect(error.kind).toBe("unexpected_status");
  });
});

describe("variable sets are exact in both directions", () => {
  test("a missing declared placeholder is rejected before it reaches the provider", async () => {
    mockProvider(200, { status: "sent" });
    const error = (await send({ variables: { name: "Ada" } }).catch(
      (e) => e,
    )) as MailProviderError;
    expect(error).toBeInstanceOf(MailProviderError);
    expect(error.kind).toBe("contract_violation");
    expect(error.message).toContain("missing: url");
    // Never left the Worker: a local contract break is not the provider's problem.
    expect(captured.length).toBe(0);
  });

  test("an extra undeclared variable is rejected too", async () => {
    mockProvider(200, { status: "sent" });
    const error = (await send({
      variables: { name: "Ada", url: "https://app.eccos.chat/x", extra: "nope" },
    }).catch((e) => e)) as MailProviderError;
    expect(error.kind).toBe("contract_violation");
    expect(error.message).toContain("undeclared: extra");
    expect(captured.length).toBe(0);
  });

  test("the declared sets are registered one constant per template", () => {
    expect(TEMPLATE_VARIABLES["verify-email"]).toBe(VERIFY_EMAIL_VARIABLES);
    expect(TEMPLATE_VARIABLES["reset-password"]).toBe(RESET_PASSWORD_VARIABLES);
    expect(TEMPLATE_VARIABLES["invite-member"]).toBe(INVITE_MEMBER_VARIABLES);
    expect(Object.keys(TEMPLATE_VARIABLES).sort()).toEqual([
      "connect-link-connected",
      "connect-link-failed",
      "funnel-activated",
      "funnel-activation-nudge",
      "funnel-alert",
      "funnel-cancelled",
      "funnel-never-activated",
      "funnel-not-connected",
      "funnel-paused",
      "funnel-recovery",
      "funnel-window-ending",
      "invite-member",
      "reset-password",
      "two-factor-changed",
      "two-factor-code",
      "verify-email",
    ]);
  });
});

describe("idempotency key derivation", () => {
  const TOKEN = "verification-token-abc123";

  test("is a SHA-256 hex digest", async () => {
    const key = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  test("is stable for the same token — a framework retry replays and dedupes", async () => {
    const a = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    const b = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    expect(a).toBe(b);
  });

  test("differs for a different token — a user-initiated resend genuinely sends", async () => {
    const a = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    const b = await deriveIdempotencyKey("verify-email", "user@example.com", `${TOKEN}!`);
    expect(a).not.toBe(b);
  });

  test("differs by recipient and by template", async () => {
    const base = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    expect(
      await deriveIdempotencyKey("verify-email", "other@example.com", TOKEN),
    ).not.toBe(base);
    expect(
      await deriveIdempotencyKey("reset-password", "user@example.com", TOKEN),
    ).not.toBe(base);
  });

  test("never carries the raw token — the provider stores this key and never purges it", async () => {
    const key = await deriveIdempotencyKey("verify-email", "user@example.com", TOKEN);
    expect(key).not.toContain(TOKEN);
    expect(key).not.toBe(TOKEN);
    // Nor the recipient, nor the template name: it is a digest, not an encoding.
    expect(key).not.toContain("user@example.com");
    expect(key).not.toContain("verify-email");
  });
});

describe("token extraction from the URL better-auth builds", () => {
  test("verify-email carries the token in ?token=", () => {
    expect(
      extractTokenFromUrl(
        "https://app.eccos.chat/api/auth/verify-email?token=abc.def&callbackURL=%2F",
        "verify-email",
      ),
    ).toBe("abc.def");
  });

  test("reset-password carries the token as the last path segment", () => {
    expect(
      extractTokenFromUrl(
        "https://app.eccos.chat/api/auth/reset-password/tok_9?callbackURL=",
        "reset-password",
      ),
    ).toBe("tok_9");
  });

  test("a URL that does not match returns null so the caller falls back to the token field", () => {
    // Critically it must NOT return the URL: hashing the URL would key on a
    // string that contains the live token.
    expect(extractTokenFromUrl("https://app.eccos.chat/verify-email", "verify-email")).toBeNull();
    expect(extractTokenFromUrl("not a url", "verify-email")).toBeNull();
    expect(
      extractTokenFromUrl("https://app.eccos.chat/reset-password", "reset-password"),
    ).toBeNull();
  });
});
