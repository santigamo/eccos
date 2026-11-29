import { describe, expect, test } from "bun:test";
import { deriveHealth, type HealthEvidence } from "../src/health";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

function evidence(overrides: Partial<HealthEvidence> = {}): HealthEvidence {
  return {
    hasTarget: true,
    circuit: { failures: 0, openUntil: 0 },
    pendingLateSince: null,
    latestFinished: null,
    retryableFailed: 0,
    sendsLastHour: 0,
    transientFailedLastHour: 0,
    ...overrides,
  };
}

const reason = (overrides: Partial<HealthEvidence>) => deriveHealth(evidence(overrides), NOW).signals.reason;
const health = (overrides: Partial<HealthEvidence>) => deriveHealth(evidence(overrides), NOW).health;

describe("deriveHealth", () => {
  test("healthy by default", () => {
    expect(deriveHealth(evidence(), NOW)).toEqual({
      health: "healthy",
      signals: { reason: null, failedBatchAt: null, transientFailedLastHour: 0, retryableFailed: 0 },
    });
  });

  test("an open circuit is unhealthy, and only with a target", () => {
    expect(health({ circuit: { failures: 5, openUntil: NOW + 1 } })).toBe("unhealthy");
    expect(reason({ circuit: { failures: 5, openUntil: NOW + 1 } })).toBe("circuit_open");
    expect(health({ hasTarget: false, circuit: { failures: 5, openUntil: NOW + 1 } })).toBe("healthy");
  });

  test("a circuit whose pause has passed is not open", () => {
    expect(reason({ circuit: { failures: 5, openUntil: NOW } })).toBe("forwarding_delayed");
  });

  test("the latest finished batch failed within 24 h is unhealthy and names its time", () => {
    const finishedAt = NOW - 30 * MINUTE;
    expect(deriveHealth(evidence({ latestFinished: { status: "failed", finishedAt } }), NOW)).toMatchObject({
      health: "unhealthy",
      signals: { reason: "batch_failed", failedBatchAt: finishedAt },
    });
    expect(health({ latestFinished: { status: "failed", finishedAt: NOW - 25 * 60 * MINUTE } })).toBe("healthy");
  });

  test("a delivered batch since the dead letter heals it, which stays retryable", () => {
    const reading = deriveHealth(
      evidence({ latestFinished: { status: "delivered", finishedAt: NOW - MINUTE }, retryableFailed: 2 }),
      NOW,
    );
    expect(reading).toEqual({
      health: "healthy",
      signals: { reason: null, failedBatchAt: null, transientFailedLastHour: 0, retryableFailed: 2 },
    });
  });

  test("a single retried forward that then succeeds is healthy", () => {
    expect(health({ circuit: { failures: 1, openUntil: 0 }, pendingLateSince: NOW - 30_000 })).toBe("healthy");
    expect(health({ latestFinished: { status: "delivered", finishedAt: NOW } })).toBe("healthy");
  });

  test("three failures in a row are degraded", () => {
    expect(reason({ circuit: { failures: 2, openUntil: 0 } })).toBeNull();
    expect(reason({ circuit: { failures: 3, openUntil: 0 } })).toBe("forwarding_delayed");
  });

  test("a pending row late for more than five minutes is degraded", () => {
    expect(reason({ pendingLateSince: NOW - 5 * MINUTE })).toBeNull();
    expect(reason({ pendingLateSince: NOW - 5 * MINUTE - 1 })).toBe("forwarding_delayed");
  });

  test("held rows with no target are healthy", () => {
    expect(
      health({ hasTarget: false, pendingLateSince: NOW - 60 * MINUTE, circuit: { failures: 4, openUntil: 0 } }),
    ).toBe("healthy");
  });

  test("forwarding outranks sends", () => {
    expect(
      reason({
        latestFinished: { status: "failed", finishedAt: NOW - MINUTE },
        pendingLateSince: NOW - 10 * MINUTE,
        sendsLastHour: 3,
        transientFailedLastHour: 3,
      }),
    ).toBe("batch_failed");
  });

  test("281 sent and one recipient failure is healthy", () => {
    expect(health({ sendsLastHour: 282, transientFailedLastHour: 0 })).toBe("healthy");
  });

  test("one failure of two is healthy: three is the floor", () => {
    expect(health({ sendsLastHour: 2, transientFailedLastHour: 1 })).toBe("healthy");
    expect(health({ sendsLastHour: 2, transientFailedLastHour: 2 })).toBe("healthy");
  });

  test("three transient failures in at least a quarter of the hour's sends are degraded, with or without a target", () => {
    expect(reason({ sendsLastHour: 12, transientFailedLastHour: 3 })).toBe("sends_failing");
    expect(reason({ hasTarget: false, sendsLastHour: 12, transientFailedLastHour: 3 })).toBe("sends_failing");
    expect(reason({ sendsLastHour: 13, transientFailedLastHour: 3 })).toBeNull();
  });
});
