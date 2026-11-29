import type { ProvisioningStatus, SendState, WabaCapabilities } from "@eccos/gateway-contract";
import type { CapabilityEvidence } from "./capabilities";
import type { CapabilityFacts } from "./capability-evidence";

// The one-time backfill of WABAs connected before capabilities existed
// (docs/operations.md#number-capabilities). Pure: the operator script prints it, and
// `--apply` writes `evidence` only, so a number without evidence stays for the operator.

export interface CapabilityReview {
  accountId: string;
  wabaId: string;
  status: ProvisioningStatus;
  capabilities: WabaCapabilities;
  coexistenceRefused: boolean;
  /** Null when the WABA's Durable Object could not be read. */
  facts: CapabilityFacts | null;
}

export interface CapabilityProposal {
  receive: boolean;
  send: SendState;
  suspect: boolean;
  /** What `--apply` writes; empty when there is nothing to write. */
  evidence: CapabilityEvidence;
  /** No evidence either way: the operator decides. */
  undecided: boolean;
  /** Not verified while sends are queued: they hold, and new ones are refused. */
  losesBulk: boolean;
}

export function proposeCapabilities(review: CapabilityReview): CapabilityProposal {
  const facts = review.facts;
  if (review.status !== "active" || !facts) {
    return {
      receive: review.capabilities.receive.status === "verified",
      send: review.capabilities.send.status,
      suspect: review.capabilities.send.suspect,
      evidence: { receivedAt: null, send: null },
      undecided: review.status === "active",
      losesBulk: false,
    };
  }
  const activationDelivered = facts.activation?.trigger === "outbound_delivered" ? facts.activation.at : null;
  const deliveredAt = Math.max(facts.deliveredAt ?? -1, activationDelivered ?? -1);
  const evidence: CapabilityEvidence = { receivedAt: facts.receivedAt, send: null };
  if (facts.block && facts.block.at > deliveredAt) {
    evidence.send = { state: "blocked", at: facts.block.at, blockCode: facts.block.code };
  } else if (deliveredAt >= 0) {
    evidence.send = { state: "verified", at: deliveredAt, blockCode: null };
  }
  const send = evidence.send?.state ?? "unverified";
  return {
    receive: facts.receivedAt !== null,
    send,
    suspect: send === "unverified" && review.coexistenceRefused,
    evidence,
    undecided: evidence.send === null,
    losesBulk: send !== "verified" && facts.pendingScheduled + facts.runningBroadcasts > 0,
  };
}
