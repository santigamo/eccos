import { env } from "cloudflare:workers";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { CopilotActor, CopilotAuthorizeResult } from "@eccos/console-contract";
import type { CopilotDiagnosis } from "@eccos/gateway-contract";
import { consoleStub, fetcher, newToken } from "./helpers";

export const COPILOT_URL = "https://mcp.example.test/copilot-mcp";

const controls = consoleStub as unknown as {
  grantCopilot(token: string, result: CopilotAuthorizeResult): Promise<void>;
  copilotCalls(): Promise<{ resource: string; token: string }[]>;
};

export const copilotCalls = () => controls.copilotCalls();

let sequence = 0;

export function copilotActor(overrides: Partial<CopilotActor> = {}): CopilotActor {
  sequence += 1;
  return {
    userId: `copilot-user-${sequence}`,
    organizationId: "org-a",
    accountId: "acct-a",
    role: "owner",
    sessionId: `session-${sequence}`,
    timeZone: null,
    stepUpUntil: null,
    ...overrides,
  };
}

/** A host token the stub console resolves to `result` (by default, `actor`). */
export async function copilotToken(actor: CopilotActor, result?: CopilotAuthorizeResult): Promise<string> {
  const token = newToken();
  await controls.grantCopilot(token, result ?? { ok: true, actor, expiresAt: Math.floor(Date.now() / 1000) + 1200 });
  return token;
}

/** A raw request to /copilot-mcp, as Avisso's 2026-07-28 client sends it. */
export function postCopilot(
  body: unknown,
  { token, headers = {}, method = "POST", raw }: { token?: string; headers?: Record<string, string>; method?: string; raw?: BodyInit } = {},
) {
  const { method: rpc } = (body ?? {}) as { method?: string };
  return fetcher()(COPILOT_URL, {
    method,
    ...(raw instanceof ReadableStream ? { duplex: "half" } : {}),
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      ...(rpc ? { "mcp-method": rpc } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(method === "POST" ? { body: raw ?? JSON.stringify(body) } : {}),
  } as RequestInit);
}

/** The MCP SDK client Avisso uses, negotiating the protocol as it does, connected to /copilot-mcp. */
export async function connectCopilot(token: string): Promise<Client> {
  const client = new Client({ name: "avisso-test", version: "0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(COPILOT_URL), { authProvider: { token: async () => token }, fetch: fetcher(undefined, env) } as never),
  );
  return client;
}

/** A healthy WABA's diagnosis: Eccos subscribed, nothing refused. */
export function diagnosis(overrides: Partial<CopilotDiagnosis> = {}): CopilotDiagnosis {
  const none = { value: null };
  return {
    token: { value: { valid: true, expiresAt: 0, dataAccessExpiresAt: null, scopes: { management: true, messaging: true }, coversWaba: true } },
    waba: {
      accountReviewStatus: { value: "APPROVED" },
      businessVerificationStatus: { value: "verified" },
      ownershipType: none,
      country: { value: "ES" },
      currency: { value: "EUR" },
      timezoneId: none,
      owner: { value: { id: "biz-1", name: "Acme" } },
      onBehalfOf: { value: false },
      health: { value: [] },
    },
    subscribedApps: { value: { eccosSubscribed: true, otherApps: 0 } },
    phone: {
      status: { value: "CONNECTED" },
      isOnBizApp: { value: false },
      platformType: { value: "CLOUD_API" },
      codeVerificationStatus: none,
      nameStatus: none,
      accountMode: none,
      qualityRating: { value: "GREEN" },
      messagingLimitTier: none,
      health: { value: [] },
    },
    send: { state: "verified", blockCode: null, recentErrors: [], lastDeliveredAt: null },
    coexistence: {
      onboardingType: "standard",
      verifiedOnboardingType: null,
      status: "not_applicable",
      deadlineAt: null,
      contacts: "not_started",
      history: "not_started",
    },
    ...overrides,
  };
}
