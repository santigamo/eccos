import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { checkActiveWabas, metaCheckVerdict } from "../../src/meta-check";
import { MetaGraphError } from "../../src/meta/connect-api";
import { reconcileWaba } from "../../src/provisioning";
import { bootstrapAccount, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const DAY = 24 * 3600_000;

function cp<T>(fn: (instance: EccosControlPlane) => T | Promise<T>): Promise<T> {
  return runInDurableObject(getControlPlaneStub(env), fn);
}

/** Makes the test WABA old enough to be checked, and due now. */
const due = () => cp((i) => i.sql.exec("UPDATE wabas SET created_at = ?, meta_check_next_at = 0", Date.now() - 2 * DAY));
const row = () =>
  cp((i) =>
    i.sql.exec("SELECT status, disconnect_reason, meta_check_failures, meta_check_next_at FROM wabas WHERE waba_id = ?", TEST_WABA_ID).one(),
  );
const graph = (status: number, body: unknown) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(body), { status }));

let log: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await bootstrapAccount();
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("metaCheckVerdict", () => {
  const err = (status: number, code: number | null, subcode: number | null = null) => new MetaGraphError("waba", status, null, code, subcode);
  it("is definitive only for a 4xx in the 100, 190, 10 and 200 families", () => {
    expect(metaCheckVerdict(err(400, 100, 33))).toBe("not_found");
    expect(metaCheckVerdict(err(400, 100))).toBe("transient");
    expect(metaCheckVerdict(err(401, 190))).toBe("token_invalid");
    expect(metaCheckVerdict(err(403, 200))).toBe("no_permission");
    expect(metaCheckVerdict(err(403, 10))).toBe("no_permission");
    expect(metaCheckVerdict(err(400, 4))).toBe("transient");
    expect(metaCheckVerdict(err(401, null))).toBe("token_invalid");
    expect(metaCheckVerdict(err(429, 200))).toBe("transient");
    expect(metaCheckVerdict(err(500, 100, 33))).toBe("transient");
    expect(metaCheckVerdict(new DOMException("timed out", "TimeoutError"))).toBe("transient");
  });
});

describe("checkActiveWabas", () => {
  it("reads each due WABA with its own token and waits a day after a good answer", async () => {
    await due();
    const fetchMock = graph(200, { id: TEST_WABA_ID });

    await checkActiveWabas(env);

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(`/${TEST_WABA_ID}?fields=id`);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ headers: { authorization: "Bearer tenant-token" } });
    expect(await row()).toMatchObject({ status: "active", meta_check_failures: 0 });
    expect(Number((await row()).meta_check_next_at)).toBeGreaterThan(Date.now() + DAY - 60_000);
    await checkActiveWabas(env);
    // The WABA read, its numbers' quality, its number's category and its owner; nothing on the second run.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("fills and refreshes the owner portfolio of a WABA connected before it was read, and keeps it when a read fails", async () => {
    const owner = () => cp((i) => i.listAccountResources(TEST_ACCOUNT_ID).wabas[0]?.ownerBusiness);
    const answer = (ownerAnswer: () => Response) =>
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
        String(input).includes("owner_business_info") ? ownerAnswer() : new Response(JSON.stringify({ id: TEST_WABA_ID, data: [] })),
      );
    expect(await owner()).toBeNull();

    answer(() => new Response(JSON.stringify({ owner_business_info: { id: "555000111", name: "Example Shop" } })));
    await due();
    await checkActiveWabas(env);
    expect(await owner()).toEqual({ id: "555000111", name: "Example Shop" });

    answer(() => new Response(JSON.stringify({ error: { code: 200 } }), { status: 403 }));
    await due();
    await checkActiveWabas(env);
    expect(await owner()).toEqual({ id: "555000111", name: "Example Shop" });
    // The owner read never counts toward a disconnect.
    expect(await row()).toMatchObject({ status: "active", meta_check_failures: 0 });

    answer(() => new Response(JSON.stringify({ owner_business_info: { id: "555000222" } })));
    await due();
    await checkActiveWabas(env);
    expect(await owner()).toEqual({ id: "555000222", name: null });
  });

  it("skips a WABA connected in the last day", async () => {
    const fetchMock = graph(200, {});
    await checkActiveWabas(env);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("disconnects on the second definitive failure in a row, never on transient ones", async () => {
    await due();
    graph(500, { error: { code: 2 } });
    await checkActiveWabas(env);
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", meta_check_failures: 0 });

    graph(400, { error: { code: 100, error_subcode: 33, message: "does not exist" } });
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", meta_check_failures: 1 });
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "not_found" });

    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines.filter((line) => line.event === "waba_disconnected")).toEqual([
      { event: "waba_disconnected", accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, reason: "not_found", source: "meta_check" },
    ]);
    const [waba] = await cp((i) => i.listAccountResources(TEST_ACCOUNT_ID).wabas);
    expect(waba?.disconnection).toEqual({ reason: "not_found", at: expect.any(Number) });
  });

  it("resets the count after a good answer, so two failures a day apart with a success between do not disconnect", async () => {
    await due();
    graph(401, { error: { code: 190 } });
    await checkActiveWabas(env);
    graph(200, { id: TEST_WABA_ID });
    await due();
    await checkActiveWabas(env);
    graph(401, { error: { code: 190 } });
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", meta_check_failures: 1 });
  });

  it("counts nothing and alerts the operator once when several WABAs are refused in one run", async () => {
    await bootstrapAccount(TEST_ACCOUNT_ID, "WABA_TEST_2", [{ phoneNumberId: "PNID2" }]);
    const alerting = { ...env, OPS_TELEGRAM_BOT_TOKEN: "bot", OPS_TELEGRAM_CHAT_ID: "chat", OPS_TELEGRAM_THREAD_ID: "7" };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("api.telegram.org")
        ? new Response(JSON.stringify({ ok: true, result: { message_thread_id: 7 } }), { status: 200 })
        : new Response(JSON.stringify({ error: { code: 190 } }), { status: 401 }),
    );
    const telegram = () => fetchMock.mock.calls.filter(([input]) => String(input).includes("api.telegram.org"));

    await due();
    await checkActiveWabas(alerting);
    await due();
    await checkActiveWabas(alerting);

    const rows = await cp((i) => i.sql.exec("SELECT status, meta_check_failures FROM wabas ORDER BY waba_id").toArray());
    expect(rows).toEqual([
      { status: "active", meta_check_failures: 0 },
      { status: "active", meta_check_failures: 0 },
    ]);
    expect(telegram()).toHaveLength(1);
    const { text } = JSON.parse(String(telegram()[0]?.[1]?.body));
    expect(text).toContain("2 definitive refusals out of 2");
    expect(text).not.toContain("Ref ");
  });

  it("is undone by a reconnect: the re-registration clears the state", async () => {
    await cp((i) =>
      i.sql.exec("UPDATE wabas SET status = 'disconnected', disconnect_reason = 'not_found', disconnected_at = 1, meta_check_failures = 2"),
    );
    await bootstrapAccount();
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null, meta_check_failures: 0 });
  });
});

describe("phone status (coexistence_lapsed)", () => {
  const phoneRow = (phoneNumberId = "PNID1") =>
    cp((i) =>
      i.sql
        .exec(
          "SELECT phone_status, platform_type, is_on_biz_app, phone_disconnected_streak FROM phones WHERE phone_number_id = ?",
          phoneNumberId,
        )
        .one(),
    );

  const graphPhones = (data: unknown[]) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/phone_numbers?")) return new Response(JSON.stringify({ data }), { status: 200 });
      return new Response(JSON.stringify({ id: TEST_WABA_ID }), { status: 200 });
    });

  const DROPPED = { id: "PNID1", quality_rating: "GREEN", status: "DISCONNECTED", platform_type: "ON_PREMISE", is_on_biz_app: true };
  const HEALTHY = { id: "PNID1", quality_rating: "GREEN", status: "CONNECTED", platform_type: "CLOUD_API", is_on_biz_app: true };

  it("requests status, platform_type and is_on_biz_app with id first, and ignores null or absent fields and a single dropped read", async () => {
    const mock = graphPhones([{ id: "PNID1", quality_rating: "GREEN", status: null, platform_type: null }]);
    await due();
    await checkActiveWabas(env);
    await due();
    await checkActiveWabas(env);
    expect(
      mock.mock.calls.some(([input]) =>
        String(input).includes("/phone_numbers?fields=id,quality_rating,whatsapp_business_manager_messaging_limit,status,platform_type,is_on_biz_app"),
      ),
    ).toBe(true);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
    expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 0 });

    // A single DISCONNECTED/ON_PREMISE reading does not disconnect yet, and schedules a 1h re-check.
    graphPhones([DROPPED]);
    await due();
    const before = Date.now();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
    expect(Number((await row()).meta_check_next_at)).toBeLessThan(before + 2 * 3600_000);
    expect(await phoneRow()).toMatchObject({
      phone_status: "DISCONNECTED",
      platform_type: "ON_PREMISE",
      is_on_biz_app: 1,
      phone_disconnected_streak: 1,
    });

    // Null/absent values after a single drop neither disconnect nor reset the streak.
    graphPhones([{ id: "PNID1", quality_rating: "GREEN" }]);
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
    expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 1 });
  });

  it("disconnects as coexistence_lapsed on the second consecutive dropped read, and resets on CONNECTED/CLOUD_API", async () => {
    graphPhones([DROPPED]);
    await due();
    await checkActiveWabas(env);

    // A healthy read between two dropped ones clears the streak.
    graphPhones([HEALTHY]);
    await due();
    await checkActiveWabas(env);
    expect(await phoneRow()).toMatchObject({ phone_status: "CONNECTED", platform_type: "CLOUD_API", phone_disconnected_streak: 0 });

    graphPhones([DROPPED]);
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });

    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });

    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines.filter((line) => line.event === "waba_disconnected")).toEqual([
      { event: "waba_disconnected", accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, reason: "coexistence_lapsed", source: "meta_check" },
    ]);
  });

  it("keeps a multi-phone WABA active while any registered number stays connected, and disconnects only when all drop", async () => {
    await cp((i) => i.sql.exec("INSERT INTO phones (waba_id, phone_number_id, display_phone_number) VALUES (?, 'PNID2', '+34600000002')", TEST_WABA_ID));
    const healthy2 = { id: "PNID2", quality_rating: "GREEN", status: "CONNECTED", platform_type: "CLOUD_API", is_on_biz_app: true };
    const dropped2 = { id: "PNID2", quality_rating: "GREEN", status: "DISCONNECTED", platform_type: "ON_PREMISE", is_on_biz_app: true };

    graphPhones([DROPPED, healthy2]);
    await due();
    await checkActiveWabas(env);
    await due();
    await checkActiveWabas(env);

    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
    expect(await phoneRow("PNID1")).toMatchObject({ phone_status: "DISCONNECTED", phone_disconnected_streak: 2 });
    expect(await phoneRow("PNID2")).toMatchObject({ phone_status: "CONNECTED", phone_disconnected_streak: 0 });

    graphPhones([DROPPED, dropped2]);
    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });

    await due();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });
  });

  it("re-checks coexistence_lapsed for 7 days and reactivates on CONNECTED/CLOUD_API, then stops after 7 days", async () => {
    const disconnectedAt = Date.now() - 2 * DAY;
    await cp((i) => {
      i.sql.exec(
        "UPDATE wabas SET status = 'disconnected', disconnect_reason = 'coexistence_lapsed', disconnected_at = ?, created_at = ?, meta_check_next_at = 0 WHERE waba_id = ?",
        disconnectedAt,
        Date.now() - 10 * DAY,
        TEST_WABA_ID,
      );
      i.sql.exec(
        "UPDATE phones SET phone_status = 'DISCONNECTED', platform_type = 'ON_PREMISE', phone_disconnected_streak = 2 WHERE phone_number_id = 'PNID1'",
      );
    });

    graphPhones([HEALTHY]);
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null, meta_check_failures: 0 });
    expect(await phoneRow()).toMatchObject({ phone_status: "CONNECTED", platform_type: "CLOUD_API", phone_disconnected_streak: 0 });
    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines.filter((line) => line.event === "waba_reinstated")).toEqual([
      { event: "waba_reinstated", accountId: TEST_ACCOUNT_ID, wabaId: TEST_WABA_ID, reason: "coexistence_lapsed", source: "meta_check" },
    ]);

    // After 7 days disconnected, the cron stops querying it.
    await cp((i) =>
      i.sql.exec(
        "UPDATE wabas SET status = 'disconnected', disconnect_reason = 'coexistence_lapsed', disconnected_at = ?, meta_check_next_at = 0 WHERE waba_id = ?",
        Date.now() - 7 * DAY - 1000,
        TEST_WABA_ID,
      ),
    );
    const staleMock = graphPhones([HEALTHY]);
    staleMock.mockClear();
    await checkActiveWabas(env);
    expect(staleMock).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });
  });

  const lapsed = () =>
    cp((i) => {
      i.sql.exec(
        "UPDATE wabas SET status = 'disconnected', disconnect_reason = 'coexistence_lapsed', disconnected_at = ?, created_at = ?, meta_check_next_at = 0 WHERE waba_id = ?",
        Date.now() - DAY,
        Date.now() - 10 * DAY,
        TEST_WABA_ID,
      );
      i.sql.exec("UPDATE phones SET phone_disconnected_streak = 2 WHERE phone_number_id = 'PNID1'");
    });

  it("never stops a number on one signal alone, or one the Business app does not hold", async () => {
    for (const reading of [
      { ...DROPPED, platform_type: "CLOUD_API" },
      { ...DROPPED, platform_type: "NOT_APPLICABLE" },
      { ...DROPPED, status: "CONNECTED" },
      { ...DROPPED, is_on_biz_app: false },
    ]) {
      graphPhones([reading]);
      for (let i = 0; i < 2; i++) {
        await due();
        await checkActiveWabas(env);
      }
      expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
      expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 0 });
    }
  });

  it("reads a lapsed WABA again within the hour, so a number that returns is not kept from sending for a day", async () => {
    await lapsed();
    graphPhones([DROPPED]);
    const before = Date.now();
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });
    expect(Number((await row()).meta_check_next_at)).toBeGreaterThan(before + 50 * 60_000);
    expect(Number((await row()).meta_check_next_at)).toBeLessThan(before + 2 * 3600_000);
  });

  it("takes Meta's refusal as the reason of a lapsed WABA at the second one, and stops reading it", async () => {
    await lapsed();
    const refused = graph(401, { error: { code: 190, message: "revoked" } });
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ disconnect_reason: "coexistence_lapsed", meta_check_failures: 1 });
    expect(Number((await row()).meta_check_next_at)).toBeGreaterThan(Date.now() + 50 * 60_000);

    await cp((i) => i.sql.exec("UPDATE wabas SET meta_check_next_at = 0"));
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "token_invalid" });

    refused.mockClear();
    await cp((i) => i.sql.exec("UPDATE wabas SET meta_check_next_at = 0"));
    await checkActiveWabas(env);
    expect(refused).not.toHaveBeenCalled();
  });

  const HOUR = 3600_000;
  /** One read, as if the test WABA's last one had been `ago` ms earlier. Any other WABA keeps its clock. */
  const readAgain = async (ago = HOUR) => {
    await cp((i) =>
      i.sql.exec(
        "UPDATE phones SET phone_status_updated_at = phone_status_updated_at - ?, phone_dropped_at = phone_dropped_at - ? WHERE waba_id = ?",
        ago,
        ago,
        TEST_WABA_ID,
      ),
    );
    await due();
    await checkActiveWabas(env);
  };
  /** A second WABA of the account, active, whose only number began to drop `droppedAgo` ago. */
  const addWaba = async (wabaId: string, droppedAgo: number | null) => {
    await bootstrapAccount(TEST_ACCOUNT_ID, wabaId, [{ phoneNumberId: `PN_${wabaId}`, displayPhoneNumber: "+34600000009" }]);
    if (droppedAgo !== null) {
      await cp((i) => i.sql.exec("UPDATE phones SET phone_disconnected_streak = 1, phone_dropped_at = ? WHERE waba_id = ?", Date.now() - droppedAgo, wabaId));
    }
  };

  it("holds a drop while another WABA's began within 6 hours, and confirms it once it lasted that long", async () => {
    await addWaba("WABA_TWO", HOUR);
    // Only the first one is read here.
    await cp((i) => i.sql.exec("UPDATE wabas SET provisioning_next_attempt_at = 1 WHERE waba_id = 'WABA_TWO'"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    graphPhones([DROPPED]);
    await due();
    await checkActiveWabas(env);
    for (let i = 0; i < 4; i++) await readAgain();
    expect(await row()).toMatchObject({ status: "active", disconnect_reason: null });
    expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 1 });
    expect(warn.mock.calls.some(([line]) => String(line).includes("waba_phone_drop_held"))).toBe(true);

    for (let i = 0; i < 3; i++) await readAgain();
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });
  });

  it("tells ops of a held number even when another of its WABA is connected", async () => {
    await bootstrapAccount(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1" }, { phoneNumberId: "PNID2" }]);
    await addWaba("WABA_TWO", HOUR);
    await cp((i) => i.sql.exec("UPDATE wabas SET provisioning_next_attempt_at = 1 WHERE waba_id = 'WABA_TWO'"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    graphPhones([HEALTHY, { ...DROPPED, id: "PNID2" }]);
    await due();
    await checkActiveWabas(env);
    await readAgain();
    expect(await row()).toMatchObject({ status: "active" });
    expect(await phoneRow("PNID2")).toMatchObject({ phone_disconnected_streak: 1 });
    expect(warn.mock.calls.some(([line]) => String(line).includes("waba_phone_drop_held"))).toBe(true);
  });

  it("forgets a drop when its WABA connects again, even of a number the reconnect does not name", async () => {
    await bootstrapAccount(TEST_ACCOUNT_ID, TEST_WABA_ID, [{ phoneNumberId: "PNID1" }, { phoneNumberId: "PNID2" }]);
    graphPhones([{ ...DROPPED, id: "PNID2" }]);
    await due();
    await checkActiveWabas(env);
    expect(await phoneRow("PNID2")).toMatchObject({ phone_disconnected_streak: 1 });
    await bootstrapAccount();
    expect(await phoneRow("PNID2")).toMatchObject({ phone_status: null, phone_disconnected_streak: 0 });
  });

  it("counts only readings in a row: another state or a long gap starts over", async () => {
    graphPhones([DROPPED]);
    await due();
    await checkActiveWabas(env);
    graphPhones([{ ...DROPPED, status: "FLAGGED", platform_type: "CLOUD_API" }]);
    await readAgain();
    expect(await phoneRow()).toMatchObject({ phone_status: "FLAGGED", phone_disconnected_streak: 0 });

    graphPhones([DROPPED]);
    await readAgain();
    await readAgain(7 * HOUR);
    expect(await row()).toMatchObject({ status: "active" });
    expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 1 });
    await readAgain();
    expect(await row()).toMatchObject({ status: "disconnected" });
  });

  it("does not take a missing is_on_biz_app for a drop", async () => {
    graphPhones([{ ...DROPPED, is_on_biz_app: undefined }]);
    await due();
    await checkActiveWabas(env);
    await readAgain();
    expect(await row()).toMatchObject({ status: "active" });
    expect(await phoneRow()).toMatchObject({ phone_disconnected_streak: 0 });
  });

  it("re-checks by hand against Meta: still dropped stays disconnected, connected comes back", async () => {
    await lapsed();
    const mock = graphPhones([DROPPED]);
    expect(await reconcileWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ waba: { status: "disconnected" }, error: null });
    expect(mock.mock.calls.some(([input]) => String(input).includes("subscribed_apps"))).toBe(false);

    graphPhones([HEALTHY]);
    expect(await reconcileWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).toMatchObject({ waba: { status: "active" } });
  });

  it("does not let a re-check, or the cron, bring back a number the plan refuses", async () => {
    await lapsed();
    await cp((i) => {
      (i as unknown as { mayRevive: () => boolean }).mayRevive = () => false;
    });
    graphPhones([HEALTHY]);
    await expect(reconcileWaba(env, TEST_ACCOUNT_ID, TEST_WABA_ID)).rejects.toThrow(/subscription required/);
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "coexistence_lapsed" });
  });

  it("takes a ban or a removal over a lapse, so nothing revives it", async () => {
    await lapsed();
    expect(await cp((i) => i.markWabaDisconnected(TEST_WABA_ID, "account_disabled", null))).toBe(TEST_ACCOUNT_ID);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "account_disabled" });
    graphPhones([HEALTHY]);
    await cp((i) => i.sql.exec("UPDATE wabas SET meta_check_next_at = 0"));
    await checkActiveWabas(env);
    expect(await row()).toMatchObject({ status: "disconnected", disconnect_reason: "account_disabled" });
  });

  it("leaves the refusals of lapsed WABAs out of the mass-failure guard", async () => {
    await addWaba("WABA_TWO", null);
    await lapsed();
    await cp((i) =>
      i.sql.exec("UPDATE wabas SET status = 'disconnected', disconnect_reason = 'coexistence_lapsed', disconnected_at = ?, created_at = 0, provisioned_at = 0", Date.now() - HOUR),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const refusals = graph(401, { error: { code: 190, message: "revoked" } });
    for (let i = 0; i < 2; i++) {
      await cp((c) => c.sql.exec("UPDATE wabas SET meta_check_next_at = 0"));
      await checkActiveWabas(env);
    }
    expect(refusals.mock.calls.filter(([input]) => String(input).includes("WABA_TWO"))).toHaveLength(2);
    expect(await row()).toMatchObject({ disconnect_reason: "token_invalid" });
    expect(warn.mock.calls.some(([line]) => String(line).includes("waba_meta_check_suspended"))).toBe(false);
  });

  it("does not count a platform-wide refusal against a lapsed WABA", async () => {
    await addWaba("WABA_TWO", null);
    await addWaba("WABA_THREE", null);
    await due();
    await lapsed();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    graph(401, { error: { code: 190, message: "revoked" } });
    for (let i = 0; i < 2; i++) {
      await cp((c) => c.sql.exec("UPDATE wabas SET meta_check_next_at = 0"));
      await checkActiveWabas(env);
    }
    expect(await row()).toMatchObject({ disconnect_reason: "coexistence_lapsed", meta_check_failures: 0 });
  });

  it("tells a platform account when its number lapses and when it is back", async () => {
    await cp((i) => i.sql.exec("UPDATE accounts SET platform_enabled_at = 1"));
    const notices = () => cp((i) => i.sql.exec("SELECT notice FROM waba_notice_handoffs ORDER BY id").toArray().map((r) => JSON.parse(r.notice as string)));
    await cp((i) => {
      (i as unknown as { deliverWabaNotices: () => Promise<number> }).deliverWabaNotices = async () => 0;
    });
    graphPhones([DROPPED]);
    await due();
    await checkActiveWabas(env);
    await readAgain();
    graphPhones([HEALTHY]);
    await readAgain();
    expect((await notices()).map((n) => [n.type, n.reason ?? null])).toEqual([["waba_disconnected", "coexistence_lapsed"], ["waba_connected", null]]);
  });
});
