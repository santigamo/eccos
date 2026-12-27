/** `reset()` leaves the storage of an object that is not running (cloudflare/workerd#8024); `worker-setup.ts` starts and resets them again. */
import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import { getControlPlaneStub } from "../../src/control-plane-stub";
import type { EccosGateway } from "../../src/gateway";
import { bootstrapAccount, gatewayStub } from "./helpers";

afterEach(() => reset());

const stored = () =>
  runInDurableObject(gatewayStub(), (i: EccosGateway) => i.sql.exec("SELECT value FROM ops_state WHERE key = 'owner_account'").toArray());

it("a test that ends with its objects stopped", async () => {
  await bootstrapAccount();
  expect(await stored()).toHaveLength(1);
  for (const stub of [gatewayStub(), getControlPlaneStub(env)]) {
    await expect(runInDurableObject(stub, (_i, state) => state.abort("stopped"))).rejects.toThrow("stopped");
  }
});

it("leaves nothing to the next one", async () => {
  expect(await stored()).toEqual([]);
  expect(await runInDurableObject(getControlPlaneStub(env), (i) => i.sql.exec("SELECT account_id FROM accounts").toArray())).toEqual([]);
});
