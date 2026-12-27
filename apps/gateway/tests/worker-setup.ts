import { env } from "cloudflare:workers";
import { reset, runInDurableObject } from "cloudflare:test";
import { beforeEach, vi } from "vitest";
import { getControlPlaneStub } from "../src/control-plane-stub";
import { EccosGateway } from "../src/gateway";

/** Vitest gives up on `vi.waitFor` after one second, less than a loaded machine can stall. This stays under `testTimeout`,
 * so a wait that never ends still fails with its own assertion. */
const WAIT_MS = 8_000;

const waitFor = vi.waitFor;
vi.waitFor = (callback, options) =>
  waitFor(callback, typeof options === "number" ? options : { timeout: WAIT_MS, ...options });

/** The gateway objects started since the last test began. */
const started = new Map<string, DurableObjectId>();
const gateway = EccosGateway.prototype as unknown as { ctx: DurableObjectState; initSchema: () => void };
const { initSchema } = gateway;
gateway.initSchema = function () {
  started.set(this.ctx.id.toString(), this.ctx.id);
  initSchema.call(this);
};

function holdsData({ sql }: DurableObjectStorage): boolean {
  return sql
    .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB '_cf_*' AND name != 'sqlite_sequence'")
    .toArray()
    .some(({ name }) => sql.exec(`SELECT 1 FROM ${name} LIMIT 1`).toArray().length > 0);
}

/**
 * Every spec resets the storage after each test, but `reset()` empties only the objects running: one that stopped keeps
 * its data for the next test (cloudflare/workerd#8024). Looking into the objects the last test used starts them, so a
 * second reset empties the ones that kept any.
 */
beforeEach(async () => {
  const stubs = [getControlPlaneStub(env), ...[...started.values()].map((id) => env.ECCOS.get(id))];
  const kept = await Promise.all(
    stubs.map((stub) => runInDurableObject(stub as DurableObjectStub, (_instance, { storage }) => holdsData(storage))),
  );
  if (kept.includes(true)) await reset();
  started.clear();
});
