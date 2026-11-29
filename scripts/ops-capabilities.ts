#!/usr/bin/env node
// Reviews every WABA's capabilities in production and, with --apply, writes the ones its history
// proves (docs/operations.md#number-capabilities). Runs under Node: Bun hangs on the remote proxy.
//   bun run ops:capabilities            # read-only table
//   bun run ops:capabilities --apply    # writes evidence-backed values only
import { getPlatformProxy } from "wrangler";
import type { CapabilityEvidence, KnownCapabilities } from "../apps/gateway/src/capabilities.ts";
import { type CapabilityReview, proposeCapabilities } from "../apps/gateway/src/capability-backfill.ts";

interface Operator {
  reviewWabaCapabilities(): Promise<CapabilityReview[]>;
  applyWabaCapabilities(wabaId: string, evidence: CapabilityEvidence, suspect: boolean): Promise<KnownCapabilities | null>;
}

const flag = process.argv[2];
if (flag !== undefined && flag !== "--apply") {
  console.error("usage: bun run ops:capabilities [--apply]");
  process.exit(2);
}

const day = (at: number | null | undefined) => (at == null ? "-" : new Date(at).toISOString().slice(0, 10));

const proxy = await getPlatformProxy<{ GATEWAY: Operator }>({
  configPath: new URL("ops.wrangler.jsonc", import.meta.url).pathname,
  envFiles: [],
  persist: false,
});
try {
  const gateway = proxy.env.GATEWAY;
  // RPC results arrive as proxy stubs; JSON reads their fields.
  const reviews = JSON.parse(JSON.stringify(await gateway.reviewWabaCapabilities())) as CapabilityReview[];
  const rows = reviews.map((review) => ({ review, proposal: proposeCapabilities(review) }));
  console.table(
    rows.map(({ review: { wabaId, status, capabilities, coexistenceRefused, facts }, proposal }) => ({
      waba: wabaId,
      status,
      inbound: facts ? day(facts.receivedAt) : "unreadable",
      delivered: day(facts?.deliveredAt),
      block: facts?.block ? `${facts.block.code} ${day(facts.block.at)}` : "-",
      activatedVia: facts?.activation?.trigger ?? "-",
      coexist10: coexistenceRefused ? "yes" : "-",
      scheduled: facts?.pendingScheduled ?? "-",
      broadcasts: facts?.runningBroadcasts ?? "-",
      now: `${capabilities.receive.status === "verified" ? "R" : "-"} ${capabilities.send.status}`,
      proposed: `${proposal.receive ? "R" : "-"} ${proposal.send}${proposal.suspect ? " suspect" : ""}`,
      note: [proposal.undecided && status === "active" ? "operator decides" : "", proposal.losesBulk ? "LOSES BULK" : ""]
        .filter(Boolean)
        .join(", "),
    })),
  );
  if (flag === "--apply") {
    for (const { review, proposal } of rows) {
      const { evidence, suspect } = proposal;
      if (evidence.receivedAt === null && evidence.send === null && !suspect) continue;
      const known = await gateway.applyWabaCapabilities(review.wabaId, evidence, suspect);
      console.log("applied", review.wabaId, JSON.stringify(known));
    }
  }
} finally {
  await proxy.dispose();
}
