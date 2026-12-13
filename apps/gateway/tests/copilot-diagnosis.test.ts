import { afterEach, expect, spyOn, test } from "bun:test";
import { copilotDiagnosis, sendErrorOf, type CopilotDiagnosisInput } from "../src/copilot-diagnosis";
import { syncUnavailableMarker } from "../src/coexistence";

const cfg = { META_GRAPH_VERSION: "v25.0", META_APP_ID: "APP_OURS", META_APP_SECRET: "APP_SECRET" } as never;
const TOKEN = "CUSTOMER_TOKEN";
const WABA = "WABA_111";
const PHONE = "PHONE_222";

// Every value below must not reach the diagnosis.
const SECRETS = [
  TOKEN, "APP_SECRET", "USER_333", "TARGET_444", "FUNDING_555", "PARTNER_666", "Partner Agency",
  "APP_RIVAL", "Rival BSP", "rival.example", "Meta says something long", "Try this possible solution",
  "+34 600 000 000", "Verified Name SL", "REQ_777", "recipient 34600000000", "Message failed with text",
  "sync free text",
];

const health = (entityId: string) => ({
  can_send_message: "LIMITED",
  entities: [
    { entity_type: "WABA", id: WABA, can_send_message: "LIMITED", errors: [{ error_code: 141006, error_description: "Meta says something long", possible_solution: "Try this possible solution" }] },
    { entity_type: "BUSINESS", id: "BIZ_888", can_send_message: "AVAILABLE" },
    { entity_type: "APP", id: "APP_OURS", can_send_message: "AVAILABLE" },
    { entity_type: "APP", id: "APP_RIVAL", can_send_message: "BLOCKED", errors: [{ error_code: 1, error_description: "Rival BSP" }] },
    { entity_type: "PHONE_NUMBER", id: entityId, can_send_message: "LIMITED", additional_info: ["Meta says something long"] },
  ],
});

const WABA_NODE = {
  id: WABA,
  name: "Verified Name SL",
  account_review_status: "APPROVED",
  business_verification_status: "verified",
  ownership_type: "ON_BEHALF_OF",
  country: "ES",
  currency: "EUR",
  timezone_id: "37",
  owner_business_info: { id: "BIZ_888", name: "Customer SL" },
  on_behalf_of_business_info: { id: "PARTNER_666", name: "Partner Agency", status: "APPROVED", type: "SELF" },
  health_status: health(PHONE),
};

const PHONE_NODE = {
  id: PHONE,
  display_phone_number: "+34 600 000 000",
  verified_name: "Verified Name SL",
  status: "CONNECTED",
  is_on_biz_app: true,
  platform_type: "CLOUD_API",
  code_verification_status: "VERIFIED",
  name_status: "Meta says something long",
  account_mode: "LIVE",
  quality_rating: "GREEN",
  messaging_limit_tier: "TIER_1K",
  health_status: health(PHONE),
};

type Route = (url: URL) => { status?: number; body: unknown } | undefined;

function graph(route: Route) {
  const urls: URL[] = [];
  const spy = spyOn(globalThis, "fetch").mockImplementation((async (input: string, init?: RequestInit) => {
    expect(init?.method ?? "GET").toBe("GET");
    const url = new URL(String(input));
    urls.push(url);
    const answer = route(url) ?? defaults(url);
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }) as never);
  return { urls, spy };
}

function defaults(url: URL): { status?: number; body: unknown } {
  if (url.pathname.endsWith("/debug_token")) {
    return {
      body: {
        data: {
          app_id: "APP_OURS", application: "Eccos", user_id: "USER_333", is_valid: true, expires_at: 0,
          data_access_expires_at: 1_800_000_000, scopes: ["whatsapp_business_management", "business_management"],
          granular_scopes: [{ scope: "whatsapp_business_management", target_ids: [WABA, "TARGET_444"] }],
        },
      },
    };
  }
  if (url.pathname.endsWith("/subscribed_apps")) {
    return {
      body: {
        data: [
          { whatsapp_business_api_data: { id: "APP_OURS", name: "Eccos", link: "https://eccos.example" } },
          { whatsapp_business_api_data: { id: "APP_RIVAL", name: "Rival BSP", link: "https://rival.example" }, override_callback_uri: "https://rival.example/hook" },
        ],
        paging: { next: `https://graph.facebook.com/next?access_token=${TOKEN}` },
      },
    };
  }
  const node = url.pathname.endsWith(`/${WABA}`) ? WABA_NODE : PHONE_NODE;
  const fields = (url.searchParams.get("fields") ?? "").split(",");
  return { body: Object.fromEntries(Object.entries(node).filter(([key]) => key === "id" || fields.includes(key))) };
}

const input = (overrides: Partial<CopilotDiagnosisInput> = {}): CopilotDiagnosisInput => ({
  wabaId: WABA,
  phoneNumberId: PHONE,
  token: TOKEN,
  sendState: "blocked",
  coexistence: {
    onboardingType: "coexistence",
    verifiedOnboardingType: "coexistence",
    status: "unavailable",
    deadlineAt: 1_700_086_400_000,
    contactsStartedAt: 1_700_000_000_000,
    contactsRequestId: "REQ_777",
    historyStartedAt: 1_700_000_000_000,
    historyRequestId: syncUnavailableMarker("history_sharing_off", "sync free text"),
    error: "sync free text",
  },
  recentErrors: [],
  ...overrides,
});

afterEach(() => (globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.());

test("projects every sensitive field away in one request per node", async () => {
  const { urls } = graph(() => undefined);
  const recentErrors = [
    sendErrorOf(
      JSON.stringify({ error: { message: "Message failed with text", code: 131026, error_subcode: 2494010, fbtrace_id: "AbC123", error_data: { details: "recipient 34600000000" } } }),
      1_700_000_000_000,
    ),
  ];

  const result = await copilotDiagnosis(cfg, input({ recentErrors }));

  expect(urls).toHaveLength(4);
  expect(result.token).toEqual({
    value: { valid: true, expiresAt: 0, dataAccessExpiresAt: 1_800_000_000_000, scopes: { management: true, messaging: false }, coversWaba: true },
  });
  expect(result.waba).toEqual({
    accountReviewStatus: { value: "APPROVED" },
    businessVerificationStatus: { value: "verified" },
    ownershipType: { value: "ON_BEHALF_OF" },
    country: { value: "ES" },
    currency: { value: "EUR" },
    timezoneId: { value: "37" },
    fundingPresent: { value: false },
    creditLineSuspect: false,
    owner: { value: { id: "BIZ_888", name: "Customer SL" } },
    onBehalfOf: { value: true },
    health: {
      value: {
        canSendMessage: "LIMITED",
        entities: [
          { entityType: "WABA", canSendMessage: "LIMITED", errors: [{ code: 141006, subcode: null }] },
          { entityType: "BUSINESS", canSendMessage: "AVAILABLE", errors: [] },
          { entityType: "APP", canSendMessage: "AVAILABLE", errors: [] },
          { entityType: "PHONE_NUMBER", canSendMessage: "LIMITED", errors: [] },
        ],
      },
    },
  });
  expect(result.subscribedApps).toEqual({ value: { eccosSubscribed: true, otherApps: 1 } });
  expect(result.phone).toMatchObject({
    status: { value: "CONNECTED" },
    isOnBizApp: { value: true },
    nameStatus: { value: null },
    messagingLimitTier: { value: "TIER_1K" },
  });
  expect(result.send).toEqual({
    state: "blocked",
    recentErrors: [{ code: 131026, subcode: 2494010, createdAt: 1_700_000_000_000, fbtraceId: "AbC123" }],
  });
  expect(result.coexistence).toMatchObject({ status: "unavailable", contacts: "accepted", history: "history_sharing_off" });

  const json = JSON.stringify(result);
  for (const secret of SECRETS) expect(json).not.toContain(secret);
});

test("falls back to per-field reads only for a node Meta refuses, without Meta's message", async () => {
  const { urls } = graph((url) => {
    const fields = url.searchParams.get("fields") ?? "";
    if (!url.pathname.endsWith(`/${WABA}`)) return undefined;
    if (fields.includes(",") || fields === "primary_funding_id") {
      return { status: 400, body: { error: { message: "Meta says something long", code: 100, error_subcode: 33, fbtrace_id: "X" } } };
    }
    return undefined;
  });

  const result = await copilotDiagnosis(cfg, input({ recentErrors: [{ code: 10, subcode: null, createdAt: 1, fbtraceId: null }] }));

  expect(urls.filter((url) => url.pathname.endsWith(`/${WABA}`))).toHaveLength(11);
  expect(urls.filter((url) => url.pathname.endsWith(`/${PHONE}`))).toHaveLength(1);
  expect(result.waba.fundingPresent).toEqual({ error: { status: 400, code: 100, subcode: 33 } });
  expect(result.waba.creditLineSuspect).toBe(false);
  expect(result.waba.country).toEqual({ value: "ES" });
  expect(JSON.stringify(result)).not.toContain("Meta says something long");
});

test("does not retry field by field when the token is dead", async () => {
  const { urls } = graph((url) =>
    url.pathname.endsWith("/debug_token") ? undefined : { status: 401, body: { error: { message: "Session expired", code: 190 } } },
  );

  const result = await copilotDiagnosis(cfg, input({ phoneNumberId: null }));

  expect(urls).toHaveLength(3);
  expect(result.waba.ownershipType).toEqual({ error: { status: 401, code: 190, subcode: null } });
  expect(result.subscribedApps).toEqual({ error: { status: 401, code: 190, subcode: null } });
  expect(result.phone).toBeNull();
});

test("flags the credit line when the WABA has no funding and Meta refused a send with #10", async () => {
  graph(() => undefined);

  const result = await copilotDiagnosis(cfg, input({ recentErrors: [sendErrorOf(JSON.stringify({ error: { code: 10 } }), 1)] }));

  expect(result.waba.creditLineSuspect).toBe(true);
});

test("reads a stored error that is not a Graph envelope as no codes", () => {
  expect(sendErrorOf(JSON.stringify("META_PHONE_NUMBER_ID is not configured"), 5)).toEqual({ code: null, subcode: null, createdAt: 5, fbtraceId: null });
  expect(sendErrorOf("not json", 6)).toEqual({ code: null, subcode: null, createdAt: 6, fbtraceId: null });
});
