import type { WabaReadiness } from "@eccos/gateway-contract";
import { clock } from "../i18n/format";
import { en, type StatusCopy } from "../messages/status/en";
import type { GatewayStatus, Health } from "../server/gateway";
import { targetMissing } from "./forwarding";

/**
 * What the Status page SAYS about the gateway's health: pure, so the sentences
 * are asserted without a DOM. Type-only imports keep it runnable under `bun test`.
 * The sentences live in messages/status; `messages` is the active locale's.
 */

export interface HealthBanner {
  detail: string;
  /** Left rail of the banner: the semantic colour lives here. */
  rail: string;
  /** The page that resolves the state. */
  action?: { to: string; label: string; search?: Record<string, string> };
}

export interface HealthReading {
  /** The English state token (`Healthy`); the tag words it, and its tone is keyed on it. */
  label: string;
  /** Empty while there is nothing to say. */
  banners: HealthBanner[];
}

const HEALTH_LABEL: Record<Health, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  unhealthy: "Unhealthy",
};

const failedQueue = (m: StatusCopy["health"]) => ({ to: "/deliveries", label: m.openQueue, search: { status: "failed" } });

/** What a word says when the gateway sends no `signals` (it predates them). */
function genericBanner(health: Health, m: StatusCopy["health"]): HealthBanner | null {
  if (health === "degraded") return { detail: m.generic.degraded, rail: "border-l-warning" };
  if (health === "unhealthy") return { detail: m.generic.unhealthy, rail: "border-l-destructive" };
  return null;
}

function reasonBanner(status: GatewayStatus, m: StatusCopy["health"], time: (at: number) => string): HealthBanner | null {
  const signals = status.signals;
  if (!signals) return genericBanner(status.health, m);
  switch (signals.reason) {
    case "circuit_open":
      return {
        detail: m.circuitOpen,
        rail: "border-l-destructive",
        action: { to: "/webhooks", label: m.checkWebhooks },
      };
    case "batch_failed":
      if (signals.failedBatchAt === null) return genericBanner("unhealthy", m);
      return {
        detail: m.batchFailed(time(signals.failedBatchAt)),
        rail: "border-l-destructive",
        action: failedQueue(m),
      };
    case "forwarding_delayed":
      return {
        detail: m.forwardingDelayed,
        rail: "border-l-warning",
        action: { to: "/deliveries", label: m.openQueue, search: { status: "pending" } },
      };
    case "sends_failing":
      return {
        detail: m.sendsFailing(signals.transientFailedLastHour),
        rail: "border-l-warning",
        action: { to: "/messages", label: m.openFailedMessages, search: { status: "failed" } },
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
  messages: StatusCopy = en,
  time: (at: number) => string = (at) => clock("en", "UTC", at),
): HealthReading {
  const m = messages.health;
  const banners: HealthBanner[] = [];
  const reason = reasonBanner(status, m, time);
  if (reason) banners.push(reason);
  const retryable = status.signals?.retryableFailed ?? 0;
  if (status.health === "healthy" && retryable > 0) {
    banners.push({ detail: m.retryable(retryable), rail: "border-l-(--line-strong)", action: failedQueue(m) });
  }
  const held = status.counts.deliveries.pending ?? 0;
  if (targetMissing(hasForwardingTarget) && held > 0) {
    banners.push({
      detail: messages.held.sentence(held, retentionDays),
      rail: "border-l-warning",
      action: { to: "/webhooks", label: m.setTarget },
    });
  }
  const numbers = readiness === "send_blocked" || readiness === "disconnected" ? m.readiness[readiness] : undefined;
  if (numbers) banners.push({ detail: numbers, rail: "border-l-warning", action: { to: "/numbers", label: m.openNumbers } });
  return { label: HEALTH_LABEL[status.health], banners };
}
