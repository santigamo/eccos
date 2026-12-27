import { describe, expect, it } from "bun:test";
import type { WabaCapabilities } from "@eccos/gateway-contract";
import { SEND_BLOCK_CODE_LIST } from "@eccos/gateway-contract/closed-lists";
import { type CapabilityReview, proposeCapabilities } from "../src/capability-backfill";
import type { CapabilityFacts } from "../src/capability-evidence";
import { readinessOf, sendBlockCode, storedErrorBlockCode } from "../src/capabilities";

const stored: WabaCapabilities = {
  receive: { status: "unverified", verifiedAt: null },
  send: { status: "unverified", changedAt: null, blockCode: null, suspect: false },
  import: "not_applicable",
};
const none: CapabilityFacts = {
  receivedAt: null,
  deliveredAt: null,
  block: null,
  activation: null,
  pendingScheduled: 0,
  runningBroadcasts: 0,
};
const review = (facts: Partial<CapabilityFacts> | null, extra: Partial<CapabilityReview> = {}): CapabilityReview => ({
  accountId: "acc_1",
  wabaId: "1",
  status: "active",
  capabilities: stored,
  coexistenceRefused: false,
  facts: facts && { ...none, ...facts },
  ...extra,
});

describe("the backfill writes only what the evidence shows", () => {
  it("a delivered own send verifies sending; an inbound message verifies receiving", () => {
    expect(proposeCapabilities(review({ receivedAt: 10, deliveredAt: 20 }))).toEqual({
      receive: true,
      send: "verified",
      suspect: false,
      evidence: { receivedAt: 10, send: { state: "verified", at: 20, blockCode: null } },
      undecided: false,
      losesBulk: false,
    });
  });

  it("an activation by a delivered send counts as one", () => {
    const proposal = proposeCapabilities(review({ activation: { trigger: "outbound_delivered", at: 30 } }));
    expect(proposal.evidence.send).toEqual({ state: "verified", at: 30, blockCode: null });
    expect(proposeCapabilities(review({ activation: { trigger: "webhook_2xx", at: 30 } })).send).toBe("unverified");
  });

  it("a blocking error after the last delivery blocks; one before it does not", () => {
    expect(proposeCapabilities(review({ deliveredAt: 20, block: { code: "10", at: 25 } })).evidence.send).toEqual({
      state: "blocked",
      at: 25,
      blockCode: "10",
    });
    expect(proposeCapabilities(review({ deliveredAt: 20, block: { code: "10", at: 15 } })).send).toBe("verified");
    expect(proposeCapabilities(review({ block: { code: "131042", at: 5 } })).send).toBe("blocked");
  });

  it("no evidence leaves it to the operator, flagged when queued sends would hold", () => {
    expect(proposeCapabilities(review({}))).toMatchObject({ send: "unverified", undecided: true, losesBulk: false });
    expect(proposeCapabilities(review({ pendingScheduled: 3 }))).toMatchObject({ undecided: true, losesBulk: true });
    expect(proposeCapabilities(review({ runningBroadcasts: 1, block: { code: "368", at: 1 } }))).toMatchObject({
      send: "blocked",
      undecided: false,
      losesBulk: true,
    });
  });

  it("a coexistence sync refused with a permission error marks an unverified number suspect", () => {
    expect(proposeCapabilities(review({}, { coexistenceRefused: true })).suspect).toBe(true);
    expect(proposeCapabilities(review({ deliveredAt: 1 }, { coexistenceRefused: true })).suspect).toBe(false);
  });

  it("writes nothing for a number that is not active or whose history could not be read", () => {
    const empty = { receivedAt: null, send: null };
    expect(proposeCapabilities(review({ deliveredAt: 1 }, { status: "disconnected" })).evidence).toEqual(empty);
    expect(proposeCapabilities(review(null))).toMatchObject({ evidence: empty, undecided: true });
  });
});

describe("capability rules", () => {
  it("only account and billing codes block sending", () => {
    for (const code of SEND_BLOCK_CODE_LIST) {
      expect(sendBlockCode(code)).toBe(code);
      expect(sendBlockCode(Number(code))).toBe(code);
    }
    for (const code of [131047, 131026, 131049, 132000, 130429, null]) expect(sendBlockCode(code)).toBeNull();
    expect(storedErrorBlockCode(JSON.stringify({ error: { code: 100, error_subcode: 2593184 } }))).toBe("2593184");
    expect(storedErrorBlockCode("not json")).toBeNull();
  });

  it("readiness is the connection status first, then sending", () => {
    expect(readinessOf("pending", "verified")).toBe("pending");
    expect(readinessOf("disconnected", "verified")).toBe("disconnected");
    expect(readinessOf("active", "blocked")).toBe("send_blocked");
    expect(readinessOf("active", "unverified")).toBe("send_unverified");
    expect(readinessOf("active", "verified")).toBe("ready");
  });
});
