/** Status health from live signals: the Durable Object reads behind `getHealth` and `getStatus`. */
import { env } from "cloudflare:workers";
import { createExecutionContext, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EccosGateway } from "../../src/gateway";
import { GatewayRPC } from "../../src/rpc";
import { bootstrapAccount, gatewayStub, holdAlarms, SUBSCRIBER_URL, TEST_ACCOUNT_ID, TEST_WABA_ID } from "./helpers";

const MINUTE = 60_000;
const recipientError = JSON.stringify({ error: { code: 131026, message: "undeliverable" } });
const metaError = JSON.stringify({ error: { code: 131000, message: "something went wrong" } });

afterEach(async () => {
  await reset();
});

beforeEach(async () => {
  await bootstrapAccount();
  await holdAlarms();
});

function sql(run: (sql: SqlStorage, now: number) => void) {
  return runInDurableObject(gatewayStub(), (i: EccosGateway) => run(i.sql, Date.now()));
}

function delivery(
  sql: SqlStorage,
  status: string,
  createdAt: number,
  finishedAt: number | null,
  payload = "{}",
  attempts = 0,
) {
  sql.exec(
    `INSERT INTO deliveries (payload, status, attempts, next_attempt_at, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?)`,
    payload,
    status,
    attempts,
    createdAt,
    createdAt,
    finishedAt,
  );
}

function send(sql: SqlStorage, status: "sent" | "failed", error: string | null, at: number) {
  sql.exec(
    `INSERT INTO outbound_messages (recipient, request, status, error, created_at) VALUES ('34600000000', '{}', ?, ?, ?)`,
    status,
    error,
    at,
  );
}

const health = () => gatewayStub().getHealth();
const withTarget = () => gatewayStub().saveConfig({ SUBSCRIBER_WEBHOOK_URL: SUBSCRIBER_URL });

describe("getHealth", () => {
  it("reads through its partial indexes", async () => {
    const plan = (s: SqlStorage, query: string) =>
      s
        .exec(`EXPLAIN QUERY PLAN ${query}`)
        .toArray()
        .map((row) => String(row.detail))
        .join(" | ");
    await sql((s) => {
      expect(plan(s, `SELECT status, finished_at FROM deliveries WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`)).toContain(
        "idx_deliveries_finished",
      );
      expect(plan(s, `SELECT COUNT(*) AS c FROM deliveries WHERE status = 'failed' AND payload != ''`)).toContain(
        "idx_deliveries_retryable",
      );
      expect(plan(s, `SELECT error FROM outbound_messages WHERE status = 'failed' AND created_at >= 0`)).toContain(
        "idx_outbound_failed",
      );
    });
  });

  it("is healthy with nothing stored", async () => {
    expect(await health()).toEqual({
      health: "healthy",
      signals: { reason: null, failedBatchAt: null, transientFailedLastHour: 0, retryableFailed: 0 },
    });
  });

  it("held rows without a target never degrade it", async () => {
    await sql((s, now) => {
      for (let n = 0; n < 20; n++) delivery(s, "pending", now - 60 * MINUTE, null);
    });
    expect((await health()).health).toBe("healthy");
  });

  it("a pending row still failing after five minutes with a target is degraded", async () => {
    await withTarget();
    await sql((s, now) => delivery(s, "pending", now - 4 * MINUTE, null, "{}", 2));
    expect((await health()).signals.reason).toBeNull();
    await sql((s, now) => delivery(s, "pending", now - 6 * MINUTE, null, "{}", 3));
    expect((await health()).signals.reason).toBe("forwarding_delayed");
  });

  it("an old dead letter queued again is not late before it is tried", async () => {
    await withTarget();
    await sql((s, now) => delivery(s, "failed", now - 120 * MINUTE, now - 30 * MINUTE, "{}", 6));
    expect((await health()).signals.reason).toBe("batch_failed");
    const [row] = await gatewayStub().listDeliveries();
    expect((await gatewayStub().retryDelivery(row!.id)).ok).toBe(true);
    expect((await health()).health).toBe("healthy");
  });

  it("held rows released by saving a target are not late", async () => {
    await sql((s, now) => {
      for (let n = 0; n < 5; n++) delivery(s, "pending", now - 60 * MINUTE, null);
    });
    await withTarget();
    expect((await health()).health).toBe("healthy");
  });

  it("the latest finished batch failed within 24 h is unhealthy and names its time", async () => {
    await withTarget();
    let finishedAt = 0;
    await sql((s, now) => {
      finishedAt = now - 10 * MINUTE;
      delivery(s, "delivered", now - 90 * MINUTE, now - 80 * MINUTE);
      delivery(s, "failed", now - 75 * MINUTE, finishedAt);
    });
    expect(await health()).toMatchObject({
      health: "unhealthy",
      signals: { reason: "batch_failed", failedBatchAt: finishedAt, retryableFailed: 1 },
    });
  });

  it("a delivery after the dead letter heals it, and the dead letter stays retryable", async () => {
    await withTarget();
    await sql((s, now) => {
      delivery(s, "failed", now - 75 * MINUTE, now - 10 * MINUTE);
      delivery(s, "delivered", now - MINUTE, now - MINUTE / 2);
      delivery(s, "failed", now - 80 * MINUTE, now - 20 * MINUTE, "");
    });
    expect(await health()).toMatchObject({ health: "healthy", signals: { reason: null, retryableFailed: 1 } });
  });

  it("a dead letter older than 24 h is no longer unhealthy", async () => {
    await withTarget();
    await sql((s, now) => delivery(s, "failed", now - 26 * 60 * MINUTE, now - 25 * 60 * MINUTE));
    expect((await health()).health).toBe("healthy");
  });

  it("an open circuit is unhealthy; three failures in a row are degraded", async () => {
    await withTarget();
    const circuit = (value: object) =>
      sql((s) => {
        s.exec(`INSERT OR REPLACE INTO ops_state (key, value) VALUES ('forward_circuit', ?)`, JSON.stringify(value));
      });
    await circuit({ failures: 3, trips: 0, openUntil: 0 });
    expect((await health()).signals.reason).toBe("forwarding_delayed");
    await circuit({ failures: 5, trips: 1, openUntil: Date.now() + MINUTE });
    expect((await health()).signals.reason).toBe("circuit_open");
  });

  it("281 sent and one recipient failure is healthy", async () => {
    await sql((s, now) => {
      for (let n = 0; n < 281; n++) send(s, "sent", null, now - MINUTE);
      send(s, "failed", recipientError, now - MINUTE);
    });
    expect(await health()).toMatchObject({ health: "healthy", signals: { transientFailedLastHour: 0 } });
  });

  it("three transient failures in a quarter of the last hour's sends are degraded", async () => {
    await sql((s, now) => {
      for (let n = 0; n < 4; n++) send(s, "sent", null, now - MINUTE);
      send(s, "failed", metaError, now - MINUTE);
      send(s, "failed", JSON.stringify("timeout"), now - MINUTE);
      send(s, "failed", "null", now - MINUTE);
      for (let n = 0; n < 5; n++) send(s, "failed", recipientError, now - MINUTE);
      for (let n = 0; n < 5; n++) send(s, "failed", metaError, now - 61 * MINUTE);
    });
    expect(await health()).toMatchObject({
      health: "degraded",
      signals: { reason: "sends_failing", transientFailedLastHour: 3 },
    });
  });

  it("getStatus carries health and signals over RPC", async () => {
    await withTarget();
    await sql((s, now) => delivery(s, "failed", now - 75 * MINUTE, now - MINUTE));
    const status = await new GatewayRPC(createExecutionContext(), env).getStatus(TEST_WABA_ID, TEST_ACCOUNT_ID);
    expect(status.health).toBe("unhealthy");
    expect(status.signals?.reason).toBe("batch_failed");
    expect(status.counts.deliveries).toEqual({ failed: 1 });
  });
});
