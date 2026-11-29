import type { WabaReadiness } from "@eccos/gateway-contract";
import type { GatewayStatus, Health } from "../server/gateway";
import { heldSentence, targetMissing } from "./forwarding";

/**
 * What the Status page SAYS about the gateway's health: pure, so the sentences
 * are asserted without a DOM. Type-only imports keep it runnable under `bun test`.
 */

export interface HealthBanner {
  detail: string;
  /** Left rail of the banner: the semantic colour lives here. */
  rail: string;
  /** The page that resolves the state. */
  action?: { to: string; label: string; search?: Record<string, string> };
}

export interface HealthReading {
  label: string;
  /** Empty while there is nothing to say. */
  banners: HealthBanner[];
}

const HEALTH_LABEL: Record<Health, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  unhealthy: "Unhealthy",
};

const FAILED_QUEUE = { to: "/deliveries", label: "Open forwarding queue", search: { status: "failed" } };

/** What a word says when the gateway sends no `signals` (it predates them). */
const GENERIC_BANNER: Record<Health, HealthBanner | null> = {
  healthy: null,
  degraded: { detail: "The gateway is running with reduced capacity.", rail: "border-l-warning" },
  unhealthy: { detail: "Forwarding to your server is failing.", rail: "border-l-destructive" },
};

const READINESS_BANNER: Partial<Record<WabaReadiness, string>> = {
  send_blocked: "Meta is refusing sends from this number.",
  disconnected: "This number is disconnected from Eccos.",
};

function hhmmUtc(ms: number): string {
  return new Date(ms).toISOString().slice(11, 16);
}

function reasonBanner(status: GatewayStatus): HealthBanner | null {
  const signals = status.signals;
  if (!signals) return GENERIC_BANNER[status.health];
  switch (signals.reason) {
    case "circuit_open":
      return {
        detail: "Forwarding to your server is failing; retrying automatically.",
        rail: "border-l-destructive",
        action: { to: "/webhooks", label: "Check webhooks" },
      };
    case "batch_failed":
      if (signals.failedBatchAt === null) return GENERIC_BANNER.unhealthy;
      return {
        detail: `The forwarding batch at ${hhmmUtc(signals.failedBatchAt)} UTC failed after every retry. Check your server, then retry it.`,
        rail: "border-l-destructive",
        action: FAILED_QUEUE,
      };
    case "forwarding_delayed":
      return {
        detail: "Forwarding to your server is delayed and retrying.",
        rail: "border-l-warning",
        action: { to: "/deliveries", label: "Open forwarding queue", search: { status: "pending" } },
      };
    case "sends_failing":
      return {
        detail: `${signals.transientFailedLastHour} messages failed to reach Meta in the last hour.`,
        rail: "border-l-warning",
        action: { to: "/messages", label: "Open failed messages", search: { status: "failed" } },
      };
    default:
      return null;
  }
}

/**
 * One line per fact, each with its own door. A healthy gateway with nothing held
 * or retryable raises none: the tag beside the heading already says it. Held
 * events show on a CONFIRMED missing target only (`targetMissing`).
 */
export function healthReading(
  status: GatewayStatus,
  hasForwardingTarget: boolean | null,
  retentionDays?: number | null,
  readiness?: WabaReadiness,
): HealthReading {
  const banners: HealthBanner[] = [];
  const reason = reasonBanner(status);
  if (reason) banners.push(reason);
  const retryable = status.signals?.retryableFailed ?? 0;
  if (status.health === "healthy" && retryable > 0) {
    banners.push({
      detail: `Forwarding is healthy; ${retryable} earlier ${retryable === 1 ? "batch" : "batches"} can still be retried.`,
      rail: "border-l-(--line-strong)",
      action: FAILED_QUEUE,
    });
  }
  const held = status.counts.deliveries.pending ?? 0;
  if (targetMissing(hasForwardingTarget) && held > 0) {
    banners.push({
      detail: heldSentence(held, retentionDays),
      rail: "border-l-warning",
      action: { to: "/webhooks", label: "Set a forwarding target" },
    });
  }
  const numbers = readiness ? READINESS_BANNER[readiness] : undefined;
  if (numbers) banners.push({ detail: numbers, rail: "border-l-warning", action: { to: "/numbers", label: "Open numbers" } });
  return { label: HEALTH_LABEL[status.health], banners };
}
