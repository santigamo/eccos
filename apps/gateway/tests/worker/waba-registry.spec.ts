import { env, exports } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

let apiKey = "";
let otherKey = "";

beforeEach(async () => {
  apiKey = (await bootstrapAccount()).apiKey;
  await bootstrapAccount(TEST_ACCOUNT_ID, "WABA_MULTI", [{ phoneNumberId: "PN_A" }, { phoneNumberId: "PN_B" }]);
  otherKey = (await bootstrapAccount("other-account", "WABA_FOREIGN", [{ phoneNumberId: "PN_FOREIGN" }])).apiKey;
  await runInDurableObject(getControlPlaneStub(env), async (cp) => {
    await cp.registerWaba({ accountId: TEST_ACCOUNT_ID, wabaId: "WABA_PENDING", metaAccessToken: "t", provisioningStatus: "pending", phones: [] });
    await cp.registerWaba({ accountId: TEST_ACCOUNT_ID, wabaId: "WABA_FAILED", metaAccessToken: "t", provisioningStatus: "pending", phones: [] });
    cp.sql.exec("UPDATE wabas SET status = 'failed', provisioning_error = 'no phone number' WHERE waba_id = 'WABA_FAILED'");
    cp.sql.exec(
      "UPDATE wabas SET status = 'disconnected', disconnect_reason = 'account_deleted', disconnected_at = 1 WHERE waba_id = 'WABA_MULTI'",
    );
  });
});

afterEach(async () => {
  await reset();
});

function list(query = "", key = apiKey) {
  return exports.default.fetch(`http://example.com/v1/wabas${query}`, { headers: { authorization: `Bearer ${key}` } });
}

function patch(wabaId: string, body: unknown, key = apiKey) {
  return exports.default.fetch(`http://example.com/v1/wabas/${wabaId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function wabaIds(query = ""): Promise<string[]> {
  const res = await list(query);
  expect(res.status).toBe(200);
  return ((await res.json()) as { wabas: { wabaId: string }[] }).wabas.map((w) => w.wabaId);
}

describe("GET /v1/wabas", () => {
  it("lists the account's WABAs in every status, and never another account's", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      wabas: [
        { wabaId: "WABA_FAILED", reference: null, status: "failed", reason: "setup_failed", phones: [] },
        {
          wabaId: "WABA_MULTI",
          reference: null,
          status: "disconnected",
          reason: "account_deleted",
          phones: [
            { phoneNumberId: "PN_A", displayPhoneNumber: "" },
            { phoneNumberId: "PN_B", displayPhoneNumber: "" },
          ],
        },
        { wabaId: "WABA_PENDING", reference: null, status: "pending", phones: [] },
        {
          wabaId: TEST_WABA_ID,
          reference: null,
          status: "active",
          phones: [{ phoneNumberId: "PNID1", displayPhoneNumber: "+34600000000" }],
        },
      ],
    });
    const other = (await (await list("", otherKey)).json()) as { wabas: { wabaId: string }[] };
    expect(other.wabas.map((w) => w.wabaId)).toEqual(["WABA_FOREIGN"]);
  });

  it("filters by reference and by phone, with every phone of the WABA kept", async () => {
    expect((await patch(TEST_WABA_ID, { reference: "tenant 42" })).status).toBe(200);
    expect((await patch("WABA_PENDING", { reference: "tenant 42" })).status).toBe(200);
    expect((await patch("WABA_FOREIGN", { reference: "tenant 42" }, otherKey)).status).toBe(200);

    expect(await wabaIds("?reference=tenant%2042")).toEqual(["WABA_PENDING", TEST_WABA_ID]);
    expect(await wabaIds("?reference=unknown")).toEqual([]);
    const res = await list("?phoneNumberId=PN_B");
    const body = (await res.json()) as { wabas: { wabaId: string; phones: unknown[] }[] };
    expect(body.wabas.map((w) => [w.wabaId, w.phones.length])).toEqual([["WABA_MULTI", 2]]);
    expect(await wabaIds("?phoneNumberId=PN_FOREIGN")).toEqual([]);
    expect(await wabaIds("?reference=tenant%2042&phoneNumberId=PNID1")).toEqual([TEST_WABA_ID]);
  });

  it("refuses an invalid reference filter and a missing key", async () => {
    expect((await list("?reference=")).status).toBe(400);
    expect((await list(`?reference=${"x".repeat(129)}`)).status).toBe(400);
    expect((await list("?phoneNumberId=")).status).toBe(400);
    expect((await list("?phoneNumberId=%20")).status).toBe(400);
    expect((await exports.default.fetch("http://example.com/v1/wabas")).status).toBe(401);
  });
});

describe("PATCH /v1/wabas/{wabaId}", () => {
  async function storedReference(wabaId: string) {
    return runInDurableObject(getControlPlaneStub(env), (cp) =>
      cp.sql.exec("SELECT reference FROM wabas WHERE waba_id = ?", wabaId).one().reference,
    );
  }

  it("fills an empty reference once, repeats idempotently, and refuses another one", async () => {
    const set = await patch(TEST_WABA_ID, { reference: "  tenant-42  " });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({ ok: true, waba: { wabaId: TEST_WABA_ID, reference: "tenant-42", status: "active" } });

    const again = await patch(TEST_WABA_ID, { reference: "tenant-42" });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ waba: { reference: "tenant-42" } });

    const other = await patch(TEST_WABA_ID, { reference: "tenant-43" });
    expect(other.status).toBe(409);
    expect(await other.json()).toEqual({ ok: false, error: "reference_conflict" });
    expect(await storedReference(TEST_WABA_ID)).toBe("tenant-42");
  });

  it("answers 404 for another account's WABA and a malformed id, leaving the row alone", async () => {
    expect((await patch("WABA_FOREIGN", { reference: "mine" })).status).toBe(404);
    expect(await storedReference("WABA_FOREIGN")).toBeNull();
    expect((await patch("WABA_UNKNOWN", { reference: "mine" })).status).toBe(404);
    expect((await patch("bad%20id", { reference: "mine" })).status).toBe(404);
  });

  it("refuses a missing, empty, long or non-printable reference", async () => {
    for (const body of [{}, { reference: "" }, { reference: "   " }, { reference: 42 }, { reference: "x".repeat(129) }, { reference: "tab\there" }, { reference: "ñ" }, "not json"]) {
      const res = await patch(TEST_WABA_ID, body);
      expect(res.status).toBe(400);
    }
    expect((await patch(TEST_WABA_ID, { reference: "x".repeat(128) })).status).toBe(200);
  });
});

describe("GatewayRPC, for the MCP server", () => {
  const rpc = () => new GatewayRPC(createExecutionContext(), env);

  it("lists the WABAs exactly as GET /v1/wabas does", async () => {
    const { wabas } = (await (await list()).json()) as { wabas: unknown[] };
    expect(await rpc().listWabas(TEST_ACCOUNT_ID)).toEqual(wabas);
  });

  it("sets a reference with PATCH's rule", async () => {
    expect(await rpc().setWabaReference(TEST_WABA_ID, " tenant-42 ", TEST_ACCOUNT_ID)).toMatchObject({ ok: true, waba: { reference: "tenant-42" } });
    expect(await rpc().setWabaReference(TEST_WABA_ID, "tenant-42", TEST_ACCOUNT_ID)).toMatchObject({ ok: true });
    expect(await rpc().setWabaReference(TEST_WABA_ID, "tenant-43", TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "reference_conflict" });
    expect(await rpc().setWabaReference("WABA_FOREIGN", "tenant-42", TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "not_found" });
    expect(await rpc().setWabaReference("WABA_PENDING", "\n", TEST_ACCOUNT_ID)).toEqual({ ok: false, code: "invalid_reference" });
  });
});
