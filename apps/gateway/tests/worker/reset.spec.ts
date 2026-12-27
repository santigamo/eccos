/** `reset()` leaves the storage of an object that is not running (cloudflare/workerd#8024); `worker-setup.ts` finds it and resets again. */
import { env } from "cloudflare:workers";
import { abortAllDurableObjects, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { gatewayStub } from "./helpers";

afterEach(() => reset());

const inGateway = <T>(look: (i: EccosGateway, state: DurableObjectState) => T | Promise<T>) => runInDurableObject(gatewayStub(), look);

/** Everything the cases below leave. */
const left = async () => ({
  gateway: await inGateway(async ({ sql }, { storage }) => ({
    rows: sql.exec("SELECT key FROM ops_state").toArray().length,
    counters: sql.exec("SELECT name FROM sqlite_sequence").toArray().length,
    alarm: await storage.getAlarm(),
  })),
  accounts: await runInDurableObject(getControlPlaneStub(env), (i) => i.sql.exec("SELECT account_id FROM accounts").toArray().length),
  files: (await env.MEDIA.list()).objects.length,
});
const NOTHING = { gateway: { rows: 0, counters: 0, alarm: null }, accounts: 0, files: 0 };

describe.each<[string, () => Promise<unknown>]>([
  ["a WABA's row", () => inGateway(({ sql }) => void sql.exec("INSERT INTO ops_state (key, value) VALUES ('k', 'v')"))],
  ["a used id counter", () => inGateway(({ sql }) => void sql.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('deliveries', 1)"))],
  ["an armed alarm", () => inGateway((_i, { storage }) => storage.setAlarm(Date.now() + 3_600_000))],
  ["an account", () => getControlPlaneStub(env).createAccount("left")],
  ["a file", () => env.MEDIA.put("left", "x")],
])("%s in an object that stopped", (_name, leave) => {
  it("is left by one test", async () => {
    await leave();
    expect(await left()).not.toEqual(NOTHING);
    await abortAllDurableObjects();
  });

  it("does not reach the next one", async () => {
    expect(await left()).toEqual(NOTHING);
  });
});
