#!/usr/bin/env node
// Restores one WABA's data in production to a point of the last 30 days
// (docs/operations.md#restoring-a-wabas-data). Without --apply it only shows the bookmarks.
// Runs under Node: Bun hangs on the remote proxy.
//   bun run ops:restore <accountId> <wabaId> <ISO time|bookmark> [--apply]
import { getPlatformProxy } from "wrangler";
import type { GatewayRPC } from "../apps/gateway/src/rpc.ts";

type Operator = Pick<GatewayRPC, "getRestorePoint" | "restoreWaba">;

const [accountId, wabaId, point = "", flag] = process.argv.slice(2);
const isBookmark = /^[0-9a-f]{8}(-[0-9a-f]+){3}$/.test(point);
// A time without its zone would be read in this computer's.
const at = /T.*(Z|[+-]\d\d:\d\d)$/.test(point) ? Date.parse(point) : Number.NaN;
if (!accountId || !wabaId || (!isBookmark && Number.isNaN(at)) || (flag !== undefined && flag !== "--apply")) {
  console.error("usage: bun run ops:restore <accountId> <wabaId> <2026-12-31T10:00:00Z|bookmark> [--apply]");
  process.exit(2);
}

const proxy = await getPlatformProxy<{ GATEWAY: Operator }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const gateway = proxy.env.GATEWAY;
  const points = await gateway.getRestorePoint(wabaId, accountId, isBookmark ? undefined : at);
  // The bookmark printed is the one restored, whatever the time would answer a moment later.
  const bookmark = isBookmark ? point : points.at;
  console.log("now     ", points.now);
  console.log("restore ", bookmark);
  if (flag === "--apply" && bookmark) console.log("restored", JSON.stringify(await gateway.restoreWaba(wabaId, accountId, bookmark)));
} finally {
  await proxy.dispose();
}
