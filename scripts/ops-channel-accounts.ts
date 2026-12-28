#!/usr/bin/env node
// Which channels bring accounts that connect a number and pay (docs/operations.md#channels).
// Read-only, and prints totals only. Runs under Node: Bun hangs on the remote proxy.
//   bun run ops:channel-accounts [-- weeks]
import { getPlatformProxy } from "wrangler";
import type { GatewayRPC } from "../apps/gateway/src/rpc.ts";
import type { UsageReview } from "../apps/gateway/src/usage-facts.ts";
import { authRows } from "./auth-db.ts";
import { countAccounts } from "./channels.ts";
import { umamiEvents, weeksAgo } from "./umami.ts";

interface User {
  createdAt: string;
  verified: number;
  provider: string | null;
  organizations: string | null;
}

const start = weeksAgo(process.argv[2]);
const USERS = `SELECT u.createdAt, u.emailVerified AS verified,
  (SELECT a.providerId FROM account a WHERE a.userId = u.id ORDER BY a.createdAt LIMIT 1) AS provider,
  (SELECT group_concat(m.organizationId) FROM member m WHERE m.userId = u.id AND m.role = 'owner') AS organizations
  FROM user u WHERE u.createdAt >= '${start.toISOString()}'`;

const proxy = await getPlatformProxy<{ GATEWAY: Pick<GatewayRPC, "reviewUsage"> }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const [events, review] = await Promise.all([umamiEvents(start), proxy.env.GATEWAY.reviewUsage()]);
  // RPC results arrive as proxy stubs; JSON reads their fields.
  const numbers = JSON.parse(JSON.stringify(review)) as UsageReview[];
  const connected = new Set(numbers.map((number) => number.organizationId));
  const paying = new Set(
    numbers.filter((n) => n.billingStatus === "active" || n.billingStatus === "past_due").map((n) => n.organizationId),
  );
  const accounts = authRows<User>(USERS).map((user) => {
    const organizations = user.organizations?.split(",") ?? [];
    return {
      createdAt: user.createdAt,
      google: user.provider === "google",
      verified: Boolean(user.verified),
      connected: organizations.some((id) => connected.has(id)),
      paying: organizations.some((id) => paying.has(id)),
    };
  });
  const channels = [...countAccounts(events, accounts)].sort(([, a], [, b]) => b.accounts - a.accounts);
  console.table(Object.fromEntries(channels));
  console.log(`Accounts created since ${start.toISOString().slice(0, 10)}. connected and paying: with an active number today.`);
} finally {
  await proxy.dispose();
}
