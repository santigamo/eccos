#!/usr/bin/env node
// Which channels bring accounts that connect a number and pay (docs/operations.md#channels).
// Read-only, and prints totals only. Runs under Node: Bun hangs on the remote proxy.
//   bun run ops:channel-accounts [-- weeks]
import { getPlatformProxy } from "wrangler";
import type { GatewayRPC } from "../apps/gateway/src/rpc.ts";
import type { UsageReview } from "../apps/gateway/src/usage-facts.ts";
import { authRows } from "./auth-db.ts";
import { type AccountCount, countAccounts } from "./channels.ts";
import { googleSubmits, umamiEvents, weeksAgo } from "./umami.ts";

interface User {
  id: string;
  createdAt: string;
  verified: number;
  googleSince: string | null;
  organizations: string | null;
}

const start = weeksAgo(process.argv[2]);
// Umami keeps a session for a calendar month: its first source may be earlier than `start`.
const eventsStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
// People invited to someone else's workspace did not come through a channel.
const USERS = `SELECT u.id, u.createdAt, u.emailVerified AS verified,
  (SELECT MIN(a.createdAt) FROM account a WHERE a.userId = u.id AND a.providerId = 'google') AS googleSince,
  (SELECT group_concat(m.organizationId) FROM member m WHERE m.userId = u.id AND m.role = 'owner') AS organizations
  FROM user u WHERE u.createdAt >= '${start.toISOString()}'
  AND (NOT EXISTS (SELECT 1 FROM member m WHERE m.userId = u.id)
    OR EXISTS (SELECT 1 FROM member m WHERE m.userId = u.id AND m.role = 'owner'))`;
// Our own accounts, and whoever objects to the analytics (privacy policy 8.2).
const excluded = new Set(process.env.ANALYTICS_EXCLUDE_USER_IDS?.split(",").map((id) => id.trim()));

const proxy = await getPlatformProxy<{ GATEWAY: Pick<GatewayRPC, "reviewUsage"> }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const [events, google, review] = await Promise.all([
    umamiEvents(eventsStart),
    googleSubmits(eventsStart),
    proxy.env.GATEWAY.reviewUsage(),
  ]);
  // RPC results arrive as proxy stubs; JSON reads their fields.
  const numbers = JSON.parse(JSON.stringify(review)) as UsageReview[];
  const connected = new Set(numbers.map((number) => number.organizationId));
  const paying = new Set(
    numbers.filter((n) => n.billingStatus === "active" || n.billingStatus === "past_due").map((n) => n.organizationId),
  );
  const users = authRows<User>(USERS).filter((user) => !excluded.has(user.id));
  const accounts = users.map((user) => {
    const organizations = user.organizations?.split(",") ?? [];
    return {
      createdAt: user.createdAt,
      // Someone who signed up with the form may add Google later.
      google: user.googleSince !== null && Date.parse(user.googleSince) - Date.parse(user.createdAt) < 60_000,
      verified: Boolean(user.verified),
      connected: organizations.some((id) => connected.has(id)),
      paying: organizations.some((id) => paying.has(id)),
    };
  });
  const channels = [...countAccounts(events, accounts, google)].sort(([, a], [, b]) => b.accounts - a.accounts);
  const sum = (key: keyof AccountCount) => channels.reduce((n, [, count]) => n + count[key], 0);
  const total = { accounts: sum("accounts"), verified: sum("verified"), connected: sum("connected"), paying: sum("paying") };
  console.table({ ...Object.fromEntries(channels), total });
  console.log(`Accounts created since ${start.toISOString().slice(0, 10)}. connected: has an active WABA today. paying: and a live subscription.`);
} finally {
  await proxy.dispose();
}
