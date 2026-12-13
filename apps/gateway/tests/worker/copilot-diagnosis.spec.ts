import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const RECIPIENT = "34600000001";

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

it("returns the owner's failed sends as codes and refuses another account", async () => {
  await bootstrapAccount();
  await bootstrapAccount("other-account", "WABA_OTHER", [{ phoneNumberId: "PN_OTHER" }]);
  await holdAlarms();
  await runInDurableObject(gatewayStub(), (gateway: EccosGateway) => {
    const failed = (at: number, error: unknown) =>
      gateway.sql.exec(
        "INSERT INTO outbound_messages (recipient, request, status, error, created_at) VALUES (?, ?, 'failed', ?, ?)",
        RECIPIENT,
        JSON.stringify({ to: RECIPIENT, text: { body: "secret body" } }),
        JSON.stringify(error),
        at,
      );
    failed(1, { error: { code: 131047, message: `Re-engagement for ${RECIPIENT}`, fbtrace_id: "Trace1" } });
    failed(2, { error: { code: 10, error_subcode: 2494100, message: "Application does not have permission" } });
    gateway.sql.exec("INSERT INTO outbound_messages (recipient, request, status, created_at) VALUES (?, '{}', 'sent', 3)", RECIPIENT);
  });
  const graph = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/debug_token")) return Response.json({ data: { is_valid: true, user_id: "USER_1" } });
    if (url.includes("/subscribed_apps")) return Response.json({ data: [{ whatsapp_business_api_data: { id: env.META_APP_ID } }] });
    return Response.json({ id: "N", status: "CONNECTED", account_review_status: "APPROVED" });
  });
  const rpc = new GatewayRPC(createExecutionContext(), env);

  const diagnosis = await rpc.getCopilotDiagnosis(TEST_WABA_ID, TEST_ACCOUNT_ID);

  expect(graph).toHaveBeenCalledTimes(4);
  expect(diagnosis.send.recentErrors).toEqual([
    { code: 10, subcode: 2494100, createdAt: 2, fbtraceId: null },
    { code: 131047, subcode: null, createdAt: 1, fbtraceId: "Trace1" },
  ]);
  expect(diagnosis.waba.creditLineSuspect).toBe(true);
  expect(diagnosis.subscribedApps).toEqual({ value: { eccosSubscribed: true, otherApps: 0 } });
  const json = JSON.stringify(diagnosis);
  for (const leak of [RECIPIENT, "secret body", "permission", "USER_1", "tenant-token"]) expect(json).not.toContain(leak);

  graph.mockClear();
  await expect(rpc.getCopilotDiagnosis("WABA_OTHER", TEST_ACCOUNT_ID)).rejects.toThrow(/not owned/);
  await expect(rpc.getCopilotDiagnosis(TEST_WABA_ID, "")).rejects.toThrow(/accountId is required/);
  expect(graph).not.toHaveBeenCalled();
});
