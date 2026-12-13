import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, setSendState, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const RECIPIENT = "34600000001";

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

const rpc = () => new GatewayRPC(createExecutionContext(), env);

function mockGraph() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/debug_token")) return Response.json({ data: { is_valid: true, user_id: "USER_1" } });
    if (url.includes("/subscribed_apps")) return Response.json({ data: [{ whatsapp_business_api_data: { id: env.META_APP_ID } }] });
    return Response.json({ id: "N", status: "CONNECTED", account_review_status: "APPROVED" });
  });
}

/** Failed sends at `at`, as every send path logs them. */
async function failedSends(count: number, at: (i: number) => number, error: (i: number) => unknown) {
  await runInDurableObject(gatewayStub(), (gateway: EccosGateway) => {
    for (let i = 0; i < count; i++) {
      gateway.sql.exec(
        "INSERT INTO outbound_messages (recipient, request, status, error, created_at) VALUES (?, ?, 'failed', ?, ?)",
        RECIPIENT,
        JSON.stringify({ to: RECIPIENT, text: { body: "secret body" } }),
        JSON.stringify(error(i)),
        at(i),
      );
    }
    gateway.sql.exec("INSERT INTO outbound_messages (recipient, request, status, created_at) VALUES (?, '{}', 'sent', 99)", RECIPIENT);
  });
}

it("returns the owner's last 10 failed sends as codes and refuses another account", async () => {
  await bootstrapAccount();
  await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PN_OTHER" }]);
  await holdAlarms();
  await failedSends(
    12,
    (i) => (i < 2 ? i : 10),
    (i) => ({ error: { code: 131000 + i, message: `Re-engagement for ${RECIPIENT}`, fbtrace_id: `Trace${i}` } }),
  );
  const graph = mockGraph();

  const diagnosis = await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID);

  expect(graph).toHaveBeenCalledTimes(4);
  expect(diagnosis.send.recentErrors).toHaveLength(10);
  expect(diagnosis.send.recentErrors[0]).toEqual({ code: 131011, subcode: null, createdAt: 10, fbtraceId: "Trace11" });
  expect(diagnosis.send.recentErrors.map((error) => error.code)).not.toContain(131000);
  expect(diagnosis.send.recentErrors.map((error) => error.code)).not.toContain(131001);
  // Accepted, but no callback said delivered.
  expect(diagnosis.send.lastDeliveredAt).toBeNull();
  expect(diagnosis.subscribedApps).toEqual({ value: { eccosSubscribed: true, otherApps: 0 } });
  const json = JSON.stringify(diagnosis);
  for (const leak of [RECIPIENT, "secret body", "Re-engagement", "USER_1", "tenant-token"]) expect(json).not.toContain(leak);

  graph.mockClear();
  await expect(rpc().getCopilotDiagnosis("WABA_OTHER", TEST_ACCOUNT_ID)).rejects.toThrow(/not owned/);
  await expect(rpc().getCopilotDiagnosis(TEST_WABA_ID, "")).rejects.toThrow(/accountId is required/);
  expect(graph).not.toHaveBeenCalled();
});

/** A send Meta accepted, and the status its callback left on the message. */
async function sendWithStatus(wamid: string, createdAt: number, status: string) {
  await runInDurableObject(gatewayStub(), (gateway: EccosGateway) => {
    gateway.sql.exec(
      "INSERT INTO outbound_messages (recipient, request, status, transport_message_id, created_at) VALUES (?, '{}', 'sent', ?, ?)",
      RECIPIENT,
      wamid,
      createdAt,
    );
    gateway.sql.exec(
      "INSERT INTO messages (id, wa_id, direction, origin, type, at, status, created_at) VALUES (?, ?, 'out', 'api', 'text', ?, ?, ?)",
      wamid,
      RECIPIENT,
      createdAt,
      status,
      createdAt,
    );
  });
}

it("dates the last delivered send only from a delivered or read callback, never an accepted or failed one", async () => {
  await bootstrapAccount();
  await holdAlarms();
  mockGraph();
  await sendWithStatus("wamid.FAILED", 300, "failed");
  await sendWithStatus("wamid.ACCEPTED", 400, "sent");
  expect((await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID)).send.lastDeliveredAt).toBeNull();

  await sendWithStatus("wamid.DELIVERED", 100, "delivered");
  await sendWithStatus("wamid.READ", 200, "read");
  expect((await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID)).send.lastDeliveredAt).toBe(200);
});

it("gives the active block code, and none for an old #10 once sends are verified", async () => {
  await bootstrapAccount();
  await holdAlarms();
  await failedSends(1, () => 1, () => ({ error: { code: 10 } }));
  mockGraph();

  expect((await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID)).send).toMatchObject({
    state: "verified",
    blockCode: null,
    recentErrors: [{ code: 10 }],
  });

  await setSendState("blocked", "2593184");
  expect((await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID)).send).toMatchObject({ state: "blocked", blockCode: "2593184" });
});

it("diagnoses a WABA still pending its number", async () => {
  await runInDurableObject(getControlPlaneStub(env), async (cp) => {
    await cp.createAccount({ accountId: TEST_ACCOUNT_ID });
    await cp.registerWaba({ accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, metaAccessToken: "tenant-token", provisioningStatus: "pending", phones: [] });
  });
  const graph = mockGraph();

  const diagnosis = await rpc().getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID);

  expect(graph).toHaveBeenCalledTimes(3);
  expect(diagnosis.phone).toBeNull();
  expect(diagnosis.send).toEqual({ state: "unverified", blockCode: null, recentErrors: [], lastDeliveredAt: null });
});
