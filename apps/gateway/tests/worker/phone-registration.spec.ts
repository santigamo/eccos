import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EccosControlPlane } from "../../src/control-plane";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import { MAX_REGISTRATIONS } from "../../src/phone-pins";
import { registerNewNumbers } from "../../src/phone-registration";
import { reconcileWaba } from "../../src/provisioning";

const ACCOUNT = "acc-register";
const WABA = "WABA_REGISTER";
const PHONE = "PN_NEW";
const PENDING = { id: PHONE, status: "PENDING", platform_type: "NOT_APPLICABLE", is_on_biz_app: false };

function cp<T>(fn: (instance: EccosControlPlane) => T | Promise<T>): Promise<T> {
  return runInDurableObject(getControlPlaneStub(env), fn);
}

let pins: string[];
let logged: string[];

/** Graph with these numbers on the WABA, answering each registration with the next of `answers` (the last repeats). */
function graph(numbers: object[], answers: Response[] = [Response.json({ success: true })]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/register")) {
      expect(url).toContain(`/${PHONE}/register`);
      expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer token-v1" } });
      const body = JSON.parse(String(init?.body));
      expect(body.messaging_product).toBe("whatsapp");
      pins.push(body.pin);
      return (answers.length > 1 ? answers.shift()! : answers[0]!).clone();
    }
    return url.includes("/phone_numbers") ? Response.json({ data: numbers }) : Response.json({ success: true });
  });
}
const refusal = (code: number, status: number) => Response.json({ error: { code, message: "no" } }, { status });
const connect = () => reconcileWaba(env, ACCOUNT, WABA);
const events = (event: string) => logged.filter((line) => line.includes(`"${event}"`)).map((line) => JSON.parse(line));

beforeEach(async () => {
  pins = [];
  logged = [];
  for (const method of ["log", "error"] as const) vi.spyOn(console, method).mockImplementation((line) => void logged.push(String(line)));
  await cp(async (i) => {
    await i.createAccount({ accountId: ACCOUNT });
    await i.beginWabaProvisioning({
      accountId: ACCOUNT,
      wabaId: WABA,
      metaAccessToken: "token-v1",
      callbackUrl: "https://gateway.example/webhooks/meta",
      phones: [{ phoneNumberId: PHONE, displayPhoneNumber: "+34 600 000 001" }],
    });
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("a new number at the end of a connection", () => {
  it("is registered with the Cloud API, with a PIN kept sealed and never logged", async () => {
    graph([PENDING]);
    expect((await connect()).waba?.status).toBe("active");

    expect(pins).toEqual([expect.stringMatching(/^\d{6}$/)]);
    expect(events("phone_registered")).toHaveLength(1);
    const row = await cp((i) => i.sql.exec("SELECT sealed_pin FROM phone_pins WHERE phone_number_id = ?", PHONE).one());
    expect(row.sealed_pin).toMatch(/^ecs1\./);
    expect(logged.join("\n")).not.toContain(pins[0]);
  });

  it.each([
    ["on the WhatsApp Business app", { ...PENDING, is_on_biz_app: true }],
    ["already on the Cloud API", { ...PENDING, status: "CONNECTED", platform_type: "CLOUD_API" }],
    ["on another platform", { ...PENDING, platform_type: "ON_PREMISE" }],
    ["Meta says too little about", { id: PHONE, status: "PENDING", platform_type: "NOT_APPLICABLE" }],
    ["the account does not hold", { ...PENDING, id: "PN_OTHER" }],
  ])("is left alone when it is one %s", async (_, number) => {
    graph([number]);
    expect((await connect()).waba?.status).toBe("active");
    expect(pins).toEqual([]);
    expect(events("phone_registration_failed")).toEqual([]);
  });

  it("is tried again at once when Meta falters, with the same PIN", async () => {
    graph([PENDING], [refusal(2, 500), Response.json({ success: true })]);
    await connect();
    expect(pins).toHaveLength(2);
    expect(pins[1]).toBe(pins[0]);
    expect(events("phone_registration_failed")).toEqual([]);
  });

  it("stays connected when Meta refuses it, and a recheck of the active WABA registers it with the same PIN", async () => {
    graph([PENDING], [refusal(133005, 400)]);
    expect((await connect()).waba?.status).toBe("active");
    expect(pins).toHaveLength(1);
    expect(events("phone_registration_failed")).toMatchObject([{ accountId: ACCOUNT, wabaId: WABA, code: 133005 }]);

    graph([PENDING]);
    expect(await connect()).toMatchObject({ attempted: false, waba: { status: "active" } });
    expect(pins).toHaveLength(2);
    expect(pins[1]).toBe(pins[0]);
  });

  it("stops before Meta's limit of registrations, and starts over once the window has passed", async () => {
    graph([PENDING], [refusal(133005, 400)]);
    for (let i = 0; i < MAX_REGISTRATIONS + 2; i++) await connect();
    expect(pins).toHaveLength(MAX_REGISTRATIONS);

    await cp((i) => i.sql.exec("UPDATE phone_pins SET window_started_at = window_started_at - ?", 72 * 3600_000));
    await connect();
    expect(pins).toHaveLength(MAX_REGISTRATIONS + 1);
    expect(new Set(pins).size).toBe(1);
  });

  it("waits for a reconnect in flight instead of asking Meta with the token it replaces", async () => {
    graph([]);
    await connect();
    await cp(async (i) => {
      await i.beginWabaProvisioning({
        accountId: ACCOUNT,
        wabaId: WABA,
        metaAccessToken: "token-v2",
        callbackUrl: "https://gateway.example/webhooks/meta",
        phones: [{ phoneNumberId: PHONE, displayPhoneNumber: "+34 600 000 001" }],
      });
      await i.claimWabaProvisioning(ACCOUNT, WABA);
    });
    vi.mocked(fetch).mockClear();
    expect(await connect()).toMatchObject({ attempted: false, waba: { status: "active" } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is not looked for on a WABA Meta verified as coexistence", async () => {
    graph([PENDING]);
    const waba = await getControlPlaneStub(env).getWabaRecord(ACCOUNT, WABA);
    if (!waba) throw new Error("no WABA");
    await registerNewNumbers(env, { ...waba, coexistence: { ...waba.coexistence, verifiedOnboardingType: "coexistence" } });
    expect(fetch).not.toHaveBeenCalled();
  });
});
