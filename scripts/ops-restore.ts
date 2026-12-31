#!/usr/bin/env node
// Restores one WABA's data in production to a point of the last 30 days
// (docs/operations.md#restoring-a-wabas-data). Without --apply it only shows the bookmarks.
// Runs under Node: Bun hangs on the remote proxy.
//   bun run ops:restore <accountId> <wabaId> <ISO time|bookmark> [--apply]
//   bun run ops:restore <accountId> <wabaId> --undo    # one cut short, which keeps the WABA closed
import { getPlatformProxy } from "wrangler";
import type { GatewayRPC } from "../apps/gateway/src/rpc.ts";

type Operator = Pick<GatewayRPC, "getRestorePoint" | "restoreWaba" | "undoWabaRestore">;

const [accountId, wabaId, point = "", flag] = process.argv.slice(2);
// A time without its zone would be read in this computer's.
const at = /^\d{4}-.*T.*(Z|[+-]\d\d:\d\d)$/.test(point) ? Date.parse(point) : Number.NaN;
const isBookmark = /^[0-9a-f]+(-[0-9a-f]+)+$/.test(point) && point.length > 40;
const known = point === "--undo" ? flag === undefined : (isBookmark || !Number.isNaN(at)) && (flag === undefined || flag === "--apply");
if (!accountId || !wabaId || !known) {
  console.error("usage: bun run ops:restore <accountId> <wabaId> <2026-12-31T10:00:00Z|bookmark> [--apply] | --undo");
  process.exit(2);
}

const proxy = await getPlatformProxy<{ GATEWAY: Operator }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const gateway = proxy.env.GATEWAY;
  if (point === "--undo") {
    await gateway.undoWabaRestore(wabaId, accountId);
    console.log("undone: the WABA is open again, as it was");
  } else {
    const points = await gateway.getRestorePoint(wabaId, accountId, isBookmark ? undefined : at);
    if (points.underWay) throw new Error("a restore was cut short and the WABA is closed: run it again with --undo");
    // The bookmark shown is the one restored, whatever the time would answer a moment later.
    const bookmark = isBookmark ? point : points.at;
    if (!bookmark) throw new Error("there is no restore point for that time");
    console.log("now     ", points.now);
    console.log("restore ", bookmark);
    if (flag === "--apply") console.log("restored", JSON.stringify(await gateway.restoreWaba(wabaId, accountId, bookmark)));
  }
} finally {
  await proxy.dispose();
}
