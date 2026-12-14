/**
 * The built Worker must still export the named entrypoints other Workers bind to: a build that
 * drops one deploys fine and fails every call over that binding ("does not export an entrypoint").
 */
import { readFileSync } from "node:fs";

const ENTRYPOINTS = ["ConsoleRPC", "FunnelMailRPC"];

const built = readFileSync(new URL("../dist/server/index.js", import.meta.url), "utf8");
const exported = [...built.matchAll(/export\s*\{([^}]*)\}/g)].flatMap((match) =>
  (match[1] ?? "").split(",").map((name) => name.trim().split(/\s+as\s+/).at(-1)),
);
const missing = ENTRYPOINTS.filter((name) => !exported.includes(name));
if (missing.length > 0) {
  console.error(`dist/server/index.js does not export ${missing.join(", ")}`);
  process.exit(1);
}
