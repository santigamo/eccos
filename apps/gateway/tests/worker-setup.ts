import { env } from "cloudflare:workers";
import { abortAllDurableObjects, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, vi } from "vitest";
import { getControlPlaneStub } from "../src/control-plane-stub";
import { EccosGateway } from "../src/gateway";

/** Vitest gives up on `vi.waitFor` after one second, less than a loaded machine can stall. */
const WAIT_MS = 8_000;

const waitFor = vi.waitFor;
vi.waitFor = (callback, options) =>
  waitFor(callback, typeof options === "number" ? options : { timeout: WAIT_MS, ...options });

/** The gateway objects the current test has started. */
const started = new Map<string, DurableObjectId>();
const gateway = EccosGateway.prototype as unknown as { ctx: DurableObjectState; initSchema: () => void };
const { initSchema } = gateway;
gateway.initSchema = function () {
  started.set(this.ctx.id.toString(), this.ctx.id);
  initSchema.call(this);
};

/** Any row, a used AUTOINCREMENT counter (`sqlite_sequence`) included, or an armed alarm. */
async function keptData(storage: DurableObjectStorage): Promise<boolean> {
  if ((await storage.getAlarm()) !== null) return true;
  return storage.sql
    .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB '_cf_*'")
    .toArray()
    .some(({ name }) => storage.sql.exec(`SELECT 1 FROM ${name} LIMIT 1`).toArray().length > 0);
}

/**
 * The specs call `reset()` after each test, but it can leave an object's data: when the object has stopped
 * (cloudflare/workerd#8024), or when its alarm is just ending. This runs after a spec's own hooks, and resets again
 * if anything stayed. Looking starts the objects, so it stops them: the next test's are then all in `started`.
 */
afterEach(async () => {
  const stubs = [getControlPlaneStub(env), ...[...started.values()].map((id) => env.ECCOS.get(id))];
  const kept = await Promise.all([
    ...stubs.map((stub) => runInDurableObject(stub as DurableObjectStub, (_instance, { storage }) => keptData(storage))),
    env.MEDIA.list({ limit: 1 }).then(({ objects }) => objects.length > 0),
  ]);
  await (kept.includes(true) ? reset() : abortAllDurableObjects());
  started.clear();
});
