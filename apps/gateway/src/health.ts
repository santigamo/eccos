import type { Health, HealthReason, HealthSignals } from "@eccos/gateway-contract";
import { isTransientSendError } from "./meta/graph-error";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DELAYED_PENDING_MS = 5 * MINUTE;
const FAILED_BATCH_WINDOW_MS = 24 * HOUR;
const DELAYED_CIRCUIT_FAILURES = 3;
const SENDS_FAILING_MIN = 3;
const SENDS_FAILING_SHARE = 0.25;

/** What one Durable Object knows about its relay right now, read by `readHealthEvidence`. */
export interface HealthEvidence {
  hasTarget: boolean;
  circuit: { failures: number; openUntil: number };
  /** `created_at` of the oldest `pending` delivery; null when none or no target. */
  oldestPendingAt: number | null;
  latestFinished: { status: string; finishedAt: number } | null;
  retryableFailed: number;
  sendsLastHour: number;
  transientFailedLastHour: number;
}

/** Health from live signals, first match wins and healthy by default. Held rows never count. */
export function deriveHealth(e: HealthEvidence, now: number): { health: Health; signals: HealthSignals } {
  const batchFailed =
    e.latestFinished?.status === "failed" && e.latestFinished.finishedAt >= now - FAILED_BATCH_WINDOW_MS;
  const sendsFailing =
    e.transientFailedLastHour >= SENDS_FAILING_MIN &&
    e.transientFailedLastHour >= SENDS_FAILING_SHARE * e.sendsLastHour;

  let reason: HealthReason | null = null;
  if (e.hasTarget && e.circuit.openUntil > now) reason = "circuit_open";
  else if (e.hasTarget && batchFailed) reason = "batch_failed";
  else if (
    e.hasTarget &&
    (e.circuit.failures >= DELAYED_CIRCUIT_FAILURES ||
      (e.oldestPendingAt !== null && e.oldestPendingAt < now - DELAYED_PENDING_MS))
  ) {
    reason = "forwarding_delayed";
  } else if (sendsFailing) reason = "sends_failing";

  const health: Health =
    reason === "circuit_open" || reason === "batch_failed" ? "unhealthy" : reason ? "degraded" : "healthy";
  return {
    health,
    signals: {
      reason,
      failedBatchAt: reason === "batch_failed" ? (e.latestFinished?.finishedAt ?? null) : null,
      transientFailedLastHour: e.transientFailedLastHour,
      retryableFailed: e.retryableFailed,
    },
  };
}

/** The bounded reads behind `deriveHealth`; each walks an index, never a table. */
export function readHealthEvidence(
  sql: SqlStorage,
  hasTarget: boolean,
  circuit: HealthEvidence["circuit"],
  redactedPayload: string,
  now: number,
): HealthEvidence {
  const oldest = hasTarget
    ? sql.exec(`SELECT MIN(created_at) AS at FROM deliveries WHERE status = 'pending'`).toArray()[0]?.at
    : null;
  const latest = sql
    .exec(
      `SELECT status, finished_at FROM deliveries WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`,
    )
    .toArray()[0];
  const retryable = sql
    .exec(`SELECT COUNT(*) AS c FROM deliveries WHERE status = 'failed' AND payload != ?`, redactedPayload)
    .toArray()[0];
  let sendsLastHour = 0;
  let transientFailedLastHour = 0;
  for (const row of sql.exec(`SELECT status, error FROM outbound_messages WHERE created_at >= ?`, now - HOUR)) {
    sendsLastHour++;
    if (row.status === "failed" && isTransientSendError(row.error as string | null)) transientFailedLastHour++;
  }
  return {
    hasTarget,
    circuit,
    oldestPendingAt: oldest == null ? null : Number(oldest),
    latestFinished: latest ? { status: String(latest.status), finishedAt: Number(latest.finished_at) } : null,
    retryableFailed: Number(retryable?.c ?? 0),
    sendsLastHour,
    transientFailedLastHour,
  };
}
