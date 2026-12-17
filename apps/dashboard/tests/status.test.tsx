import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { GatewayStatus, HealthSignals } from "@eccos/gateway-contract";
import { StatusCounts, countInk, countTotal } from "../src/ui";
import { healthReading } from "../src/lib/health";

describe("Status page count maps", () => {
  test("countTotal sums a per-status map into the headline total", () => {
    expect(countTotal({ delivered: 3, failed: 1 })).toBe(4);
    expect(countTotal({})).toBe(0);
  });

  // StatusCounts with entries renders router Links, which need a RouterProvider;
  // the arithmetic is covered by countTotal above. Only the empty branch is
  // renderable standalone.
  test("StatusCounts renders an explicit empty state instead of a link row", () => {
    const html = renderToStaticMarkup(
      <StatusCounts label="messages" counts={{}} target="messages" />,
    );
    expect(html).toContain("No messages recorded yet.");
    expect(html).not.toContain("<a");
  });

  test("failed counts are red only while the gateway is not healthy", () => {
    expect(countInk("failed")).toBe("text-destructive-foreground");
    expect(countInk("failed", true)).toBe("text-muted-foreground hover:text-foreground");
    expect(countInk("undelivered")).toBe("text-destructive-foreground");
    expect(countInk("undelivered", true)).toBe("text-muted-foreground hover:text-foreground");
    expect(countInk("pending", true)).toBe("text-warning-foreground");
  });
});

const QUIET: HealthSignals = { reason: null, failedBatchAt: null, transientFailedLastHour: 0, retryableFailed: 0 };

function status(overrides: Partial<GatewayStatus> = {}, signals: Partial<HealthSignals> = {}): GatewayStatus {
  return {
    name: "eccos",
    version: "1.0.0",
    health: "healthy",
    connection: { wabaId: "WABA1", phoneNumberId: "PN1", displayPhone: "+34600000000", connectedAt: null },
    counts: { inbound: 0, outbound: {}, deliveries: {} },
    signals: { ...QUIET, ...signals },
    ...overrides,
  };
}

describe("healthReading", () => {
  test("healthy with nothing held or retryable raises no banner", () => {
    const reading = healthReading(status(), true);
    expect(reading).toEqual({ label: "Healthy", banners: [] });
  });

  test("281 sent and one recipient failure: healthy, no banner", () => {
    const reading = healthReading(status({ counts: { inbound: 0, outbound: { sent: 281, failed: 1 }, deliveries: {} } }), true);
    expect(reading).toEqual({ label: "Healthy", banners: [] });
  });

  test("an open circuit is red and points at webhooks", () => {
    const reading = healthReading(status({ health: "unhealthy" }, { reason: "circuit_open" }), true);
    expect(reading.label).toBe("Unhealthy");
    expect(reading.banners).toEqual([
      {
        detail: "Forwarding to your server is failing; retrying automatically.",
        rail: "border-l-destructive",
        action: { to: "/webhooks", label: "Check webhooks" },
      },
    ]);
  });

  test("a failed latest batch names its time", () => {
    const failedBatchAt = Date.UTC(2026, 10, 29, 14, 2, 30);
    const reading = healthReading(
      status({ health: "unhealthy" }, { reason: "batch_failed", failedBatchAt, retryableFailed: 1 }),
      true,
    );
    expect(reading.banners).toEqual([
      {
        detail: "The forwarding batch at 14:02 failed after every retry. Check your server, then retry it.",
        rail: "border-l-destructive",
        action: { to: "/deliveries", label: "Open forwarding queue", search: { status: "failed" } },
      },
    ]);
  });

  test("delayed forwarding is amber and opens the pending queue", () => {
    const reading = healthReading(status({ health: "degraded" }, { reason: "forwarding_delayed" }), true);
    expect(reading.label).toBe("Degraded");
    expect(reading.banners).toEqual([
      {
        detail: "Forwarding to your server is delayed and retrying.",
        rail: "border-l-warning",
        action: { to: "/deliveries", label: "Open forwarding queue", search: { status: "pending" } },
      },
    ]);
  });

  test("failing sends count the last hour and open the failed messages", () => {
    const reading = healthReading(
      status({ health: "degraded" }, { reason: "sends_failing", transientFailedLastHour: 4 }),
      true,
    );
    expect(reading.banners).toEqual([
      {
        detail: "4 messages failed to reach Meta in the last hour.",
        rail: "border-l-warning",
        action: { to: "/messages", label: "Open failed messages", search: { status: "failed" } },
      },
    ]);
  });

  test("old retryable dead letters get one neutral line while healthy, and none otherwise", () => {
    const reading = healthReading(status({}, { retryableFailed: 2 }), true);
    expect(reading.label).toBe("Healthy");
    expect(reading.banners).toEqual([
      {
        detail: "Forwarding is healthy; 2 earlier batches can still be retried.",
        rail: "border-l-(--line-strong)",
        action: { to: "/deliveries", label: "Open forwarding queue", search: { status: "failed" } },
      },
    ]);
    expect(healthReading(status({}, { retryableFailed: 1 }), true).banners[0]?.detail).toBe(
      "Forwarding is healthy; 1 earlier batch can still be retried.",
    );
    const delayed = healthReading(status({ health: "degraded" }, { reason: "forwarding_delayed", retryableFailed: 2 }), true);
    expect(delayed.banners).toHaveLength(1);
  });

  test("held events with no target raise the amber line under a Healthy tag, with the deadline", () => {
    const held = status({ counts: { inbound: 0, outbound: {}, deliveries: { pending: 9 } } });
    const reading = healthReading(held, false, 30);
    expect(reading.label).toBe("Healthy");
    expect(reading.banners).toEqual([
      {
        detail:
          "9 events are waiting for a forwarding target. Save one and they are sent right away. Each is deleted 30 days after it arrived.",
        rail: "border-l-warning",
        action: { to: "/webhooks", label: "Set a forwarding target" },
      },
    ]);
    expect(healthReading(held, true, 30).banners).toEqual([]);
    expect(healthReading(held, null, 30).banners).toEqual([]);
  });

  test("a blocked or disconnected number links to /numbers without changing the health word", () => {
    const blocked = healthReading(status(), true, 30, "send_blocked");
    expect(blocked).toEqual({
      label: "Healthy",
      banners: [
        {
          detail: "Meta is refusing sends from this number.",
          rail: "border-l-warning",
          action: { to: "/numbers", label: "Open numbers" },
        },
      ],
    });
    expect(healthReading(status(), true, 30, "disconnected").banners[0]?.detail).toBe("This number is disconnected from Eccos.");
    expect(healthReading(status(), true, 30, "ready").banners).toEqual([]);
    expect(healthReading(status(), true, 30, "send_unverified").banners).toEqual([]);
  });

  test("a gateway without signals keeps its word's generic line", () => {
    const reading = healthReading(status({ health: "unhealthy", signals: undefined }), true);
    expect(reading.banners.map((banner) => banner.detail)).toEqual(["Forwarding to your server is failing."]);
    expect(healthReading(status({ signals: undefined }), true).banners).toEqual([]);
    const untimed = healthReading(status({ health: "unhealthy" }, { reason: "batch_failed" }), true);
    expect(untimed.banners.map((banner) => banner.detail)).toEqual(["Forwarding to your server is failing."]);
  });
});
