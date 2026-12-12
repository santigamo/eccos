import { afterEach, describe, expect, it } from "bun:test";
import {
  extractTokenTargetIds,
  findWabaPhoneNumbersForToken,
  getPhoneNumberOnboarding,
  inspectToken,
  listPhoneNumbers,
  MetaGraphError,
  probeWabaWithToken,
} from "../src/meta/connect-api";
import { connectRoutes, oauthStateIsValid } from "../src/routes/connect";

describe("extractTokenTargetIds", () => {
  it("extracts unique WhatsApp granular scope targets", () => {
    expect(
      extractTokenTargetIds({
        data: {
          granular_scopes: [
            { scope: "public_profile", target_ids: ["ignored"] },
            { scope: "whatsapp_business_management", target_ids: ["waba-1", "waba-2"] },
            { scope: "whatsapp_business_messaging", target_ids: ["waba-1"] },
          ],
        },
      }),
    ).toEqual(["waba-1", "waba-2"]);
  });
});

/**
 * The classifier behind the console's pasted-token form (eccos-up9).
 *
 * Its whole job is to turn one Graph answer into a verdict an operator can act
 * on: a token this deployment's Meta app did not issue is a dead end that
 * points at Embedded Signup, while an expired own-app token is a one-minute
 * fix. Reading the difference off Meta's message text is what these tests exist
 * to prevent.
 */
describe("inspectToken", () => {
  const CFG = { META_GRAPH_VERSION: "v25.0", META_APP_ID: "app-id", META_APP_SECRET: "app-secret" };

  function answer(body: unknown, status = 200): void {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), { status })) as typeof fetch;
  }

  it("reads Graph code 100 as a foreign-app token", async () => {
    // INVARIANT: the managed-cloud dead end is a closed code, never a raw Graph
    // sentence. Meta answers a token issued by another app with exactly this,
    // and it is the case every Eccos Cloud customer's own token would hit.
    answer(
      {
        error: {
          message: "The App_id in the input_token did not match the Viewing App",
          type: "OAuthException",
          code: 100,
        },
      },
      400,
    );
    await expect(inspectToken(CFG, "someone-elses-token")).resolves.toMatchObject({
      kind: "foreign_app",
    });
  });

  it("reads a 200 naming another app_id as the same dead end", async () => {
    // INVARIANT: the deployment's app is the only accepted issuer even when
    // Meta answers 200 — the status code is not what decides this.
    answer({ data: { app_id: "another-app", is_valid: true, granular_scopes: [] } });
    await expect(inspectToken(CFG, "token")).resolves.toMatchObject({ kind: "foreign_app" });
  });

  it("does not read an ABSENT app_id as a mismatch", async () => {
    // INVARIANT: a field Meta did not send is not a verdict (the rule
    // `getPhoneNumberOnboarding` states). Meta omits `app_id` on some answers,
    // and reading the omission as "another app" would break the one flow that
    // works — including every Embedded Signup exchange.
    answer({
      data: { granular_scopes: [{ scope: "whatsapp_business_management", target_ids: ["WABA1"] }] },
    });
    await expect(inspectToken(CFG, "token")).resolves.toEqual({
      kind: "ok",
      targetIds: ["WABA1"],
      health: null,
    });
  });

  it("reads a missing or non-numeric expires_at as unknown, and 0 as never", async () => {
    answer({ data: { app_id: "app-id", is_valid: true, expires_at: "soon", granular_scopes: [] } });
    await expect(inspectToken(CFG, "token")).resolves.toMatchObject({ health: { expiresAt: null, dataAccessExpiresAt: null } });
    answer({ data: { app_id: "app-id", is_valid: true, expires_at: 0, granular_scopes: [] } });
    await expect(inspectToken(CFG, "token")).resolves.toMatchObject({ health: { expiresAt: 0 } });
  });

  it("returns the token's expiry from the same debug_token answer", async () => {
    answer({ data: { app_id: "app-id", is_valid: true, expires_at: 1_800_000_000, data_access_expires_at: 0, granular_scopes: [] } });
    await expect(inspectToken(CFG, "token")).resolves.toMatchObject({
      kind: "ok",
      health: { valid: true, expiresAt: 1_800_000_000_000, dataAccessExpiresAt: 0 },
    });
  });

  it("reads Graph code 190 and is_valid:false as expiry, not as the dead end", async () => {
    // INVARIANT: an expired OWN-app token reads as expiry. The App Dashboard's
    // test token dies in about a day, so this is the failure the filming
    // operator meets most often, and its remedy (paste a fresh one) is nothing
    // like the foreign-app remedy.
    answer({ error: { message: "Session has expired", type: "OAuthException", code: 190 } }, 400);
    await expect(inspectToken(CFG, "expired")).resolves.toMatchObject({ kind: "invalid_token" });

    answer({ data: { app_id: "app-id", is_valid: false } });
    await expect(inspectToken(CFG, "expired")).resolves.toMatchObject({ kind: "invalid_token" });
  });

  it("throws on a Graph failure it cannot classify", async () => {
    // INVARIANT: two verdicts, never invented for a third case. An unclassified
    // failure has to reach the caller as one, so it lands on `failed` with
    // Meta's own words rather than accusing the operator's token.
    answer({ error: { message: "Please reduce the amount of data", code: 1 } }, 500);
    await expect(inspectToken(CFG, "token")).rejects.toThrow(/debug_token failed: 500/);
  });

  it("keeps the token out of the URL query it does not belong in", async () => {
    // The app access token is a deployment secret and rides the Authorization
    // header; only `input_token` — the shape Meta documents — is in the URL.
    const requests: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(String(input));
      expect((init?.headers as Record<string, string>).authorization).toBe(
        "Bearer app-id|app-secret",
      );
      return new Response(JSON.stringify({ data: { granular_scopes: [] } }), { status: 200 });
    }) as typeof fetch;
    await inspectToken(CFG, "pasted-token");
    expect(requests[0]).not.toContain("app-secret");
    expect(requests[0]).not.toContain("access_token=");
  });
});

describe("listPhoneNumbers", () => {
  it("follows Meta pagination without putting the business token in the URL", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, init });
      if (requests.length === 1) {
        return new Response(
          JSON.stringify({
            data: [{ id: "PN_1", display_phone_number: "+34 600 000 001" }],
            paging: {
              next: "https://graph.facebook.com/v25.0/WABA/phone_numbers?after=cursor&access_token=secret-token",
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [{ id: "PN_2" }] }), { status: 200 });
    }) as typeof fetch;

    await expect(
      listPhoneNumbers({ META_GRAPH_VERSION: "v25.0" }, "WABA", "secret-token"),
    ).resolves.toEqual([
      { id: "PN_1", display_phone_number: "+34 600 000 001" },
      { id: "PN_2" },
    ]);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.url).not.toContain("access_token");
    expect(requests[1]?.url).not.toContain("access_token");
    expect(requests[0]?.init?.headers).toMatchObject({ authorization: "Bearer secret-token" });
    expect(requests[1]?.init?.headers).toMatchObject({ authorization: "Bearer secret-token" });
  });

  it("keeps the app secret out of the debug-token URL", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      if (requests.length === 1) {
        return new Response(
          JSON.stringify({ data: { granular_scopes: [{ scope: "whatsapp_business_management", target_ids: ["WABA"] }] } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [{ id: "PN" }] }), { status: 200 });
    }) as typeof fetch;

    await expect(
      findWabaPhoneNumbersForToken(
        { META_GRAPH_VERSION: "v25.0", META_APP_ID: "app-id", META_APP_SECRET: "app-secret" },
        "business-token",
      ),
    ).resolves.toEqual([{ wabaId: "WABA", phones: [{ id: "PN" }] }]);
    expect(requests[0]?.url).not.toContain("app-secret");
    expect(requests[0]?.url).not.toContain("access_token");
    expect(requests[0]?.init?.headers).toMatchObject({ authorization: "Bearer app-id|app-secret" });
  });
});

/**
 * The seed behind the console's WABA-id question (eccos-up9 follow-up).
 *
 * `debug_token`'s `target_ids` is nullable and was measured ABSENT on a System
 * User token that could read its WABA perfectly well, so the operator's id has
 * to be provable on its own. These tests pin the one distinction the whole
 * design rests on: Meta REFUSING the read is a verdict the operator can act on,
 * Meta FAILING is not, and the two must never be reported as the same thing.
 */
describe("probeWabaWithToken", () => {
  const CFG = { META_GRAPH_VERSION: "v25.0" };

  it("reads the phones behind a WABA the token can reach, with the token in the header only", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return new Response(
        JSON.stringify({ data: [{ id: "PN_1", display_phone_number: "+34 600 000 001" }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    await expect(probeWabaWithToken(CFG, "WABA_SEED", "biz-token")).resolves.toEqual({
      kind: "ok",
      phones: [{ id: "PN_1", display_phone_number: "+34 600 000 001" }],
    });
    expect(requests[0]?.url).toContain("/v25.0/WABA_SEED/phone_numbers");
    expect(requests[0]?.url).not.toContain("access_token");
    expect(requests[0]?.init?.headers).toMatchObject({ authorization: "Bearer biz-token" });
  });

  it("reports an empty WABA as readable with no phones, not as a refusal", async () => {
    // INVARIANT: "Meta let us read it and there is nothing on it" is a
    // different fact from "Meta would not let us read it", and only the caller
    // can word them. The probe does not collapse them.
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [] }), { status: 200 })) as typeof fetch;

    await expect(probeWabaWithToken(CFG, "WABA_EMPTY", "biz-token")).resolves.toEqual({
      kind: "ok",
      phones: [],
    });
  });

  it("reads a 4xx as no_access carrying Meta's sentence", async () => {
    // Graph answers a mistyped id and an unassigned asset with the same
    // refusal, which is why the console has to name both remedies.
    const refusal =
      "Unsupported get request. Object with ID 'X' does not exist, cannot be loaded due to missing permissions, or does not support this operation.";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: { message: refusal, type: "GraphMethodException", code: 100, error_subcode: 33 },
        }),
        { status: 400 },
      )) as typeof fetch;

    const probe = await probeWabaWithToken(CFG, "WABA_NOPE", "biz-token");
    expect(probe.kind).toBe("no_access");
    if (probe.kind !== "no_access") throw new Error("expected a refusal");
    expect(probe.error).toBeInstanceOf(MetaGraphError);
    expect(probe.error.status).toBe(400);
    // Meta's sentence, and only Meta's — no "phone_numbers failed" prefix, so
    // the console can show it as the sentence it is.
    expect(probe.error.graphMessage).toBe(refusal);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "(#200) Permissions error", code: 200 } }), {
        status: 403,
      })) as typeof fetch;
    const forbidden = await probeWabaWithToken(CFG, "WABA_NOPE", "biz-token");
    expect(forbidden.kind).toBe("no_access");
    if (forbidden.kind !== "no_access") throw new Error("expected a refusal");
    expect(forbidden.error.status).toBe(403);
    expect(forbidden.error.graphMessage).toBe("(#200) Permissions error");
  });

  it("keeps Meta's fbtrace_id for support, and reads an empty one as none", async () => {
    const refuse = (fbtrace_id: unknown) => {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: { message: "No", code: 200, fbtrace_id } }), {
          status: 403,
        })) as typeof fetch;
    };
    const traceOf = async () => {
      const probe = await probeWabaWithToken(CFG, "WABA_NOPE", "biz-token");
      if (probe.kind !== "no_access") throw new Error("expected a refusal");
      return probe.error.fbtraceId;
    };
    refuse("AbC123");
    expect(await traceOf()).toBe("AbC123");
    refuse("");
    expect(await traceOf()).toBeNull();
    refuse(42);
    expect(await traceOf()).toBeNull();
  });

  it("throws on a 5xx so the caller reports a failure, never a refusal", async () => {
    // INVARIANT: Meta failing is not Meta refusing. Reporting a 503 as
    // `no_access` would tell an operator their id or their asset grant is
    // wrong when neither is.
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "Please reduce the amount of data" } }), {
        status: 503,
      })) as typeof fetch;

    await expect(probeWabaWithToken(CFG, "WABA_SEED", "biz-token")).rejects.toThrow(
      /phone_numbers failed: 503/,
    );
  });
});

describe("MetaGraphError", () => {
  it("keeps Meta's sentence apart from its own prefix", () => {
    // The prefixed `message` is what logs want; `graphMessage` is what an
    // operator-facing console may show without the operation name leaking into
    // the copy.
    const error = new MetaGraphError("phone_numbers", 400, "Nope");
    expect(error.message).toBe("phone_numbers failed: 400: Nope");
    expect(error.graphMessage).toBe("Nope");
    expect(new MetaGraphError("phone_numbers", 400, null).graphMessage).toBeNull();
  });
});

/**
 * The read that turns Eccos's coexistence *assertion* into evidence
 * (eccos-vss, item 3). Everything downstream of it is once-only and
 * irreversible, so both the request shape and the parsing of a partial answer
 * matter.
 */
describe("getPhoneNumberOnboarding", () => {
  it("asks Meta for the two documented fields, on the phone number node", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return new Response(
        JSON.stringify({ id: "PN_1", is_on_biz_app: true, platform_type: "CLOUD_API" }),
        { status: 200 },
      );
    }) as typeof fetch;

    await expect(
      getPhoneNumberOnboarding({ META_GRAPH_VERSION: "v25.0" }, "PN_1", "biz-token"),
    ).resolves.toEqual({ isOnBizApp: true, platformType: "CLOUD_API" });

    const url = new URL(requests[0]?.url ?? "");
    // The node is the phone number, not the WABA.
    expect(url.pathname).toBe("/v25.0/PN_1");
    expect(url.searchParams.get("fields")).toBe("is_on_biz_app,platform_type");
    // The business token travels in the header, never in the URL.
    expect(url.searchParams.get("access_token")).toBeNull();
    expect(requests[0]?.init?.headers).toMatchObject({ authorization: "Bearer biz-token" });
  });

  it("reports a field Meta omitted as unknown rather than as false", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ id: "PN_1" }), { status: 200 })) as typeof fetch;
    await expect(
      getPhoneNumberOnboarding({ META_GRAPH_VERSION: "v25.0" }, "PN_1", "biz-token"),
    ).resolves.toEqual({ isOnBizApp: null, platformType: null });
  });

  it("throws on a Graph error, so the caller retries instead of concluding", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "temporarily unavailable" } }), {
        status: 503,
      })) as typeof fetch;
    await expect(
      getPhoneNumberOnboarding({ META_GRAPH_VERSION: "v25.0" }, "PN_1", "biz-token"),
    ).rejects.toThrow(/phone_number onboarding failed: 503/);
  });
});

// --- F4: /connect fail-closed (CSRF state + account-bound exchange) -------

const STATE_COOKIE_NAME = "eccos_connect_state";

/**
 * Minimal stand-in for the Cloudflare `Env` binding: only the fields
 * `getAppConfig`/the connect auth read, plus a fake control-plane stub that
 * records the state/OAuth mutations and a fake `ECCOS` namespace that records
 * `saveConfig` calls so tests can assert a rejected request never mutated the
 * connected WABA/phone config.
 */
function makeEnv(saveConfigCalls: Record<string, string>[], accountId = "acc-test") {
  return {
    META_GRAPH_VERSION: "v25.0",
    META_APP_SECRET: "app-secret",
    META_WEBHOOK_VERIFY_TOKEN: "verify-token",
    META_APP_ID: "app-id",
    META_ES_CONFIG_ID: "es-config-id",
    CONTROL_PLANE: {
      idFromName: (name: string) => name,
      get: () => ({
        authenticateApiKey: async (raw: string) =>
          raw === "account-key" ? { accountId, keyId: "key_1" } : null,
        startConnectState: async (state: string, id: string, expiresAt: number) => {
          void state;
          void id;
          void expiresAt;
        },
        getConnectStateAccount: async (state: string) => (state === "valid-state" ? accountId : null),
        getConnectState: async (state: string) =>
          state === "valid-state" ? { accountId, redirectUri: null } : null,
        consumeConnectState: async (state: string) => (state === "valid-state" ? accountId : null),
        consumeConnectStateForAccount: async (state: string) =>
          state === "valid-state" ? { accountId, redirectUri: null } : null,
        consumeConnectStateRecord: async (state: string) =>
          state === "valid-state" ? { accountId, redirectUri: null } : null,
        connectReturn: async () => null,
        accountSuspension: async () => null,
        beginWabaProvisioningBatch: async (inputs: unknown[]) => {
          const first = inputs[0] as { wabaId: string; phones: Array<{ phoneNumberId: string }> };
          return [{
            waba: {
              accountId,
              wabaId: first.wabaId,
              callbackUrl: null,
              createdAt: 1,
              status: "pending",
              provisioningError: null,
              phones: first.phones.map((p) => ({ phoneNumberId: p.phoneNumberId })),
            },
            phones: first.phones.map((p) => ({ phoneNumberId: p.phoneNumberId })),
          }];
        },
        getWabaById: async () => null,
      }),
    },
    ECCOS: {
      idFromName: (name: string) => name,
      get: () => ({
        saveConfig: async (entries: Record<string, string>) => {
          saveConfigCalls.push(entries);
        },
      }),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function extractCookieValue(setCookieHeader: string | null, name: string): string {
  if (!setCookieHeader) throw new Error("expected a set-cookie header on the response");
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  if (!match) throw new Error(`cookie ${name} not present in set-cookie header: ${setCookieHeader}`);
  return match[1];
}

/** Mocks the three Graph API calls the account-bound exchange makes on success. */
function mockMetaFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/oauth/access_token")) {
      return new Response(JSON.stringify({ access_token: "biz-token" }), { status: 200 });
    }
    if (url.includes("/debug_token")) {
      return new Response(
        JSON.stringify({
          data: {
            granular_scopes: [{ scope: "whatsapp_business_management", target_ids: ["WABA123"] }],
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes("/phone_numbers")) {
      return new Response(
        JSON.stringify({ data: [{ id: "PNID", display_phone_number: "+34 600 000 000" }] }),
        { status: 200 },
      );
    }
    if (url.includes("/subscribed_apps")) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("oauthStateIsValid (F4a CSRF helper)", () => {
  it.each([
    ["rejects a missing query state", null, "cookie-state", false],
    ["rejects a missing cookie state", "query-state", undefined, false],
    ["rejects a mismatched state", "query-state", "other-state", false],
    ["accepts a matching state", "same-state", "same-state", true],
  ])("%s", (_, query, cookie, valid) => {
    expect(oauthStateIsValid(query, cookie)).toBe(valid);
  });
});

describe("GET /connect OAuth state (F4a CSRF, route-level)", () => {
  it("requires an account API key for a fresh handoff", async () => {
    const app = connectRoutes();
    const res = await app.request("http://localhost/connect", {}, makeEnv([]));
    expect(res.status).toBe(401);
    const body = await res.text();
    // Not a dead end and not developer shorthand: the page names the one entry
    // point a self-hoster can actually use from here (eccos-7jk).
    expect(body).toContain("http://localhost/connect/start");
    expect(body).toContain("ECCOS_ACCOUNT_API_KEY");
    // Nothing to click through to Meta: this branch has no state to hand it.
    expect(body).not.toContain("facebook.com");
    expect(body).not.toContain("Manual OAuth flow");
  });

  it("sets an HttpOnly/Secure/SameSite=Lax state cookie on a public HTTPS origin", async () => {
    const app = connectRoutes();
    const res = await app.request(
      "https://gateway.example/connect",
      { headers: { authorization: "Bearer account-key" } },
      makeEnv([]),
    );
    // The cookie rides out on the redirect to Meta, not on an interstitial.
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("https://www.facebook.com/");
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain(`${STATE_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/connect");
    expect(setCookie).toContain("Max-Age=7200");
  });

  it("omits Secure for a localhost HTTP development origin", async () => {
    const app = connectRoutes();
    const res = await app.request(
      "http://localhost/connect",
      { headers: { authorization: "Bearer account-key" } },
      makeEnv([]),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("set-cookie")).not.toContain("Secure");
  });

  it("keeps the redirect to Meta uncacheable and body-free", async () => {
    // A cached handoff would replay a spent state at Meta; a body would be a
    // place for the state to leak into.
    const app = connectRoutes();
    const res = await app.request(
      "https://gateway.example/connect",
      { headers: { authorization: "Bearer account-key" } },
      makeEnv([]),
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    const state = extractCookieValue(res.headers.get("set-cookie"), STATE_COOKIE_NAME);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.searchParams.get("state")).toBe(state);
    expect(location.searchParams.get("redirect_uri")).toBe("https://gateway.example/connect");
    expect(location.searchParams.get("client_id")).toBe("app-id");
    expect(location.searchParams.get("config_id")).toBe("es-config-id");
  });

  it("rejects the callback when state is missing entirely (no config write)", async () => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const env = makeEnv(calls);
    const render = await app.request(
      "http://localhost/connect",
      { headers: { authorization: "Bearer account-key" } },
      env,
    );
    const cookieValue = extractCookieValue(render.headers.get("set-cookie"), STATE_COOKIE_NAME);

    const res = await app.request(
      "http://localhost/connect?code=oauth-code",
      { headers: { Cookie: `${STATE_COOKIE_NAME}=${cookieValue}` } },
      env,
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("rejects the callback when the state does not match the cookie (no config write)", async () => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const env = makeEnv(calls);
    const render = await app.request(
      "http://localhost/connect",
      { headers: { authorization: "Bearer account-key" } },
      env,
    );
    const cookieValue = extractCookieValue(render.headers.get("set-cookie"), STATE_COOKIE_NAME);

    const res = await app.request(
      `http://localhost/connect?code=oauth-code&state=not-${cookieValue}`,
      { headers: { Cookie: `${STATE_COOKIE_NAME}=${cookieValue}` } },
      env,
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("rejects the callback when there is no state cookie at all (no config write)", async () => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const res = await app.request(
      "http://localhost/connect?code=oauth-code&state=whatever",
      {},
      makeEnv(calls),
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("POST /connect/exchange (account-bound, F4b)", () => {
  it.each([
    ["no Authorization/x-api-key header is present", {}],
    ["the account key is unknown", { authorization: "Bearer wrong-key" }],
  ])("rejects with 401 when %s (no config write)", async (_, auth: Record<string, string>) => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const res = await app.request(
      "http://localhost/connect/exchange",
      {
        method: "POST",
        headers: { "content-type": "application/json", ...auth },
        body: JSON.stringify({ code: "oauth-code", waba_id: "WABA123" }),
      },
      makeEnv(calls),
    );
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("returns 400 for a malformed JSON body with valid auth (no config write)", async () => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const res = await app.request(
      "http://localhost/connect/exchange",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer account-key" },
        body: "{ not valid json",
      },
      makeEnv(calls),
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("rejects 400 when no account-bound OAuth state is provided", async () => {
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const res = await app.request(
      "http://localhost/connect/exchange",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer account-key" },
        body: JSON.stringify({ code: "oauth-code", waba_id: "WABA123" }),
      },
      makeEnv(calls),
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("completes the exchange with a valid account key + account-bound state", async () => {
    globalThis.fetch = mockMetaFetch();
    const app = connectRoutes();
    const calls: Record<string, string>[] = [];
    const res = await app.request(
      "http://localhost/connect/exchange",
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer account-key" },
        body: JSON.stringify({ code: "oauth-code", state: "valid-state", waba_id: "WABA123" }),
      },
      makeEnv(calls),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ ok: true, waba_id: "WABA123", phone_number_id: "PNID", status: "pending" });
    // The account-bound exchange provisions through the control plane
    // (beginWabaProvisioningBatch), so it must not write the data-plane
    // ECCOS config — no saveConfig call is expected.
    expect(calls).toHaveLength(0);
  });
});
