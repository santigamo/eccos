#!/usr/bin/env node
// How each active number is used in production: the last week's activity by source and the
// profile its last four weeks show (docs/operations.md#usage). Read-only. Runs under Node: Bun
// hangs on the remote proxy. Needs apps/dashboard/wrangler.production.jsonc for the auth D1.
//   bun run ops:usage
import { execFileSync } from "node:child_process";
import { getPlatformProxy } from "wrangler";
import type { OrganizationAccountContext } from "../packages/gateway-contract/src/index.ts";
import { type UsageReview, type UsageWeek, usageProfile } from "../apps/gateway/src/usage-facts.ts";

interface Operator {
  reviewUsage(): Promise<UsageReview[]>;
  resolveOrganizationScope(organizationId: string): Promise<OrganizationAccountContext>;
}

interface Organization {
  id: string;
  name: string;
  lastSession: string | null;
}

const ORGANIZATIONS = `SELECT o.id, o.name, MAX(s.createdAt) AS lastSession FROM organization o
  LEFT JOIN member m ON m.organizationId = o.id LEFT JOIN session s ON s.userId = m.userId GROUP BY o.id`;

function organizations(): Organization[] {
  const config = new URL("../apps/dashboard/wrangler.production.jsonc", import.meta.url).pathname;
  const args = ["wrangler", "d1", "execute", "eccos-auth", "--remote", "-c", config, "--json", "--command", ORGANIZATIONS];
  return JSON.parse(execFileSync("bunx", args, { encoding: "utf8" }))[0].results;
}

const sent = (week: UsageWeek | undefined, ...sources: (keyof UsageWeek["sent"])[]) =>
  sources.reduce((n, source) => n + (week?.sent[source] ?? 0), 0);

const proxy = await getPlatformProxy<{ GATEWAY: Operator }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const gateway = proxy.env.GATEWAY;
  const byAccount = new Map<string, { org: Organization; billing: string }>();
  for (const org of organizations()) {
    // RPC results arrive as proxy stubs; JSON reads their fields.
    const scope = JSON.parse(JSON.stringify(await gateway.resolveOrganizationScope(org.id))) as OrganizationAccountContext;
    if (scope.accountId) byAccount.set(scope.accountId, { org, billing: scope.resources?.account.billingStatus ?? "-" });
  }
  const reviews = JSON.parse(JSON.stringify(await gateway.reviewUsage())) as UsageReview[];
  console.table(
    reviews.map(({ accountId, wabaId, facts }) => {
      const owner = byAccount.get(accountId);
      const week = facts?.weeks[0];
      return {
        org: owner?.org.name ?? accountId,
        waba: wabaId,
        billing: owner?.billing ?? "-",
        lastSession: owner?.org.lastSession?.slice(0, 10) ?? "-",
        webhook: facts ? (facts.webhookConfigured ? "yes" : "no") : "unreadable",
        profile: facts ? usageProfile(facts) : "-",
        api: sent(week, "api"),
        reply: sent(week, "console_reply"),
        test: sent(week, "console_test"),
        mcp: sent(week, "mcp"),
        bulk: sent(week, "broadcast", "scheduled"),
        unknown: sent(week, "unknown"),
        customers: week?.customerMessages ?? 0,
        echoes: week?.appEchoes ?? 0,
        forwards: week ? `${week.deliveredForwards}/${week.failedForwards}` : "-",
      };
    }),
  );
  console.log("Sends, messages and forwards are the last 7 days; profile reads 4 weeks. forwards = delivered/failed.");
} finally {
  await proxy.dispose();
}
