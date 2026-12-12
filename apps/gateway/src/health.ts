import type { Health, HealthReason, HealthSignals, ProvisioningStatus } from "@eccos/gateway-contract";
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
  /**
   * `created_at` of the oldest `pending` delivery that has failed an attempt. A row queued
   * again by a retry or a held release starts at zero attempts, so it is not late until it
   * fails again. Null when none or no target.
   */
  pendingLateSince: number | null;
  latestFinished: { status: string; finishedAt: number } | null;
  retryableFailed: number;
  transientFailedLastHour: number;
  /** Counted only once `transientFailedLastHour` reaches the floor; 0 below it. */
  sendsLastHour: number;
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
      (e.pendingLateSince !== null && e.pendingLateSince < now - DELAYED_PENDING_MS))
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

/** `GET /v1/wabas/{wabaId}/health`'s reasons: the relay's, then the connection's, the account's, the bulk pause's and the target's. */
export type WabaHealthReason =
  | HealthReason
  | "setting_up"
  | "not_connected"
  | "account_suspended"
  | "forwarding_held"
  | "bulk_paused"
  | "no_target";

/**
 * One WABA's health as a platform reads it: the connection first, then the relay's own signals,
 * then whether anything receives its events. Never `healthy` without a target, while the
 * account's forwarding is held (suspended, or paused or closed billing), nor while its bulk sends
 * are paused. `relay` is null until the WABA's data is the account's (`EccosGateway.healthFor`).
 */
export function wabaHealth(
  status: ProvisioningStatus,
  hasTarget: boolean,
  account: { held: boolean; suspended: boolean },
  bulkPaused: boolean,
  relay: { health: Health; signals: HealthSignals } | null,
): { health: Health; reason: WabaHealthReason | null } {
  if (status === "failed" || status === "disconnected") return { health: "unhealthy", reason: "not_connected" };
  if (status === "pending" || relay === null) return { health: "degraded", reason: "setting_up" };
  if (account.suspended) return { health: "unhealthy", reason: "account_suspended" };
  if (account.held) return { health: "unhealthy", reason: "forwarding_held" };
  if (relay.health !== "healthy") return { health: relay.health, reason: relay.signals.reason };
  if (bulkPaused) return { health: "degraded", reason: "bulk_paused" };
  if (!hasTarget) return { health: "degraded", reason: "no_target" };
  return { health: "healthy", reason: null };
}

/**
 * The reads behind `deriveHealth`. Each is index-backed and reads live rows only: pending
 * deliveries, one finished delivery, retryable dead letters and the last hour's failed sends.
 */
export function readHealthEvidence(
  sql: SqlStorage,
  hasTarget: boolean,
  circuit: HealthEvidence["circuit"],
  now: number,
): HealthEvidence {
  const late = hasTarget
    ? sql.exec(`SELECT MIN(created_at) AS at FROM deliveries WHERE status = 'pending' AND attempts > 0`).toArray()[0]?.at
    : null;
  const latest = sql
    .exec(
      `SELECT status, finished_at FROM deliveries WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`,
    )
    .toArray()[0];
  // The literal '' is REDACTED_PAYLOAD; it must match idx_deliveries_retryable's predicate.
  const retryable = sql
    .exec(`SELECT COUNT(*) AS c FROM deliveries WHERE status = 'failed' AND payload != ''`)
    .toArray()[0];
  const since = now - HOUR;
  let transientFailedLastHour = 0;
  for (const row of sql.exec(`SELECT error FROM outbound_messages WHERE status = 'failed' AND created_at >= ?`, since)) {
    if (isTransientSendError(row.error as string | null)) transientFailedLastHour++;
  }
  const sendsLastHour =
    transientFailedLastHour >= SENDS_FAILING_MIN
      ? Number(sql.exec(`SELECT COUNT(*) AS c FROM outbound_messages WHERE created_at >= ?`, since).toArray()[0]?.c ?? 0)
      : 0;
  return {
    hasTarget,
    circuit,
    pendingLateSince: late == null ? null : Number(late),
    latestFinished: latest ? { status: String(latest.status), finishedAt: Number(latest.finished_at) } : null,
    retryableFailed: Number(retryable?.c ?? 0),
    transientFailedLastHour,
    sendsLastHour,
  };
}
