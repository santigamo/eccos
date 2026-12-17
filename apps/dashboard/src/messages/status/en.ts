import { plural } from "../../i18n/format";

/**
 * The Status page, the gateway-health banners, the held-events sentence, and the
 * words status tags and count rows say. `words` is keyed by the English token the
 * data carries (`failed`, `retrying`, `not_coexistence`): the token stays the
 * filter value in URLs and the key of a tag's tone, only what a reader sees is translated.
 */
export const en = {
  words: {
    healthy: "healthy",
    degraded: "degraded",
    unhealthy: "unhealthy",
    active: "active",
    delivered: "delivered",
    sent: "sent",
    read: "read",
    completed: "completed",
    approved: "approved",
    forwarding: "forwarding",
    paused: "paused",
    forwarded: "forwarded",
    held: "held",
    queued: "queued",
    retrying: "retrying",
    pending: "pending",
    "no target": "no target",
    unreachable: "unreachable",
    failed: "failed",
    disconnected: "disconnected",
    rejected: "rejected",
    "not created": "not created",
    halted: "halted",
    unknown: "unknown",
    "invalid number": "invalid number",
    "missing value": "missing value",
    "too long": "too long",
    not_coexistence: "not_coexistence",
    undelivered: "not delivered",
  } as Record<string, string>,

  counts: {
    /** What a count row names when it has nothing to count, by the row's own label. */
    empty: { messages: "No messages recorded yet.", deliveries: "No deliveries recorded yet." } as Record<string, string>,
    by: { messages: "messages by status", deliveries: "deliveries by status" } as Record<string, string>,
  },

  page: {
    title: "Status",
    kicker: "Gateway",
    gatewayStatus: "Gateway status: ",
    traffic: "Traffic at a glance",
    events: {
      kicker: "Events",
      caption: "callbacks received",
      aria: (count: number) => `${count} events received`,
      fromPeople: (count: number) => plural("en", count, { zero: "none from a person", one: `${count} from a person`, other: `${count} from a person` }),
    },
    messages: { kicker: "Messages", caption: "messages sent", aria: (count: number) => `${count} messages sent` },
    undelivered: {
      kicker: "Not delivered · 24 h",
      caption: (sends: number) => plural("en", sends, { zero: "no sends", one: "of 1 send", other: `of ${sends} sends` }),
      aria: (count: number, sends: number) =>
        `Not delivered in the last 24 hours: ${count} of ${sends} ${plural("en", sends, { one: "send", other: "sends" })}`,
      otherReason: "Other reason",
      noNumber: "no number",
      byReason: "Not delivered, by reason",
      byNumber: "Not delivered, by number",
      ratio: (count: number, sends: number) => `${count} of ${sends}`,
    },
    forwards: { kicker: "Forwards", caption: "batches to your server", aria: (count: number) => `${count} forwarding batches` },
    connection: {
      title: "Connection",
      wabaId: "WABA ID",
      phoneNumberId: "Phone number ID",
      displayPhone: "Display phone",
      connectedAt: "Connected at",
    },
    scope: {
      title: "Scope",
      mode: "Mode",
      accountScoped: "Account scoped",
      account: "Account",
      accountId: "Account ID",
      selectedWaba: "Selected WABA",
      registered: "Registered WABAs and phones",
      selected: "selected",
      notLabelled: "not labelled",
    },
  },

  /** The gateway-health lines under the Status heading. */
  health: {
    generic: {
      degraded: "The gateway is running with reduced capacity.",
      unhealthy: "Forwarding to your server is failing.",
    },
    readiness: {
      send_blocked: "Meta is refusing sends from this number.",
      disconnected: "This number is disconnected from Eccos.",
    },
    circuitOpen: "Forwarding to your server is failing; retrying automatically.",
    checkWebhooks: "Check webhooks",
    batchFailed: (time: string) => `The forwarding batch at ${time} failed after every retry. Check your server, then retry it.`,
    openQueue: "Open forwarding queue",
    forwardingDelayed: "Forwarding to your server is delayed and retrying.",
    sendsFailing: (count: number) =>
      plural("en", count, {
        one: `${count} message failed to reach Meta in the last hour.`,
        other: `${count} messages failed to reach Meta in the last hour.`,
      }),
    openFailedMessages: "Open failed messages",
    retryable: (count: number) =>
      plural("en", count, {
        one: `Forwarding is healthy; ${count} earlier batch can still be retried.`,
        other: `Forwarding is healthy; ${count} earlier batches can still be retried.`,
      }),
    setTarget: "Set a forwarding target",
    openNumbers: "Open numbers",
  },

  /** Events waiting for a forwarding target, said above a page and in the Status banners. */
  held: {
    count: (pending: number) =>
      plural("en", pending, {
        one: `${pending} event is waiting for a forwarding target.`,
        other: `${pending} events are waiting for a forwarding target.`,
      }),
    sentence: (pending: number, retentionDays: number | null | undefined) => {
      const deadline = retentionDays ? `${retentionDays} days after it arrived` : "when its retention window ends";
      return plural("en", pending, {
        one: `${pending} event is waiting for a forwarding target. Save one and it is sent right away. It is deleted ${deadline}.`,
        other: `${pending} events are waiting for a forwarding target. Save one and they are sent right away. Each is deleted ${deadline}.`,
      });
    },
    setTarget: "Set a forwarding target",
  },
};

export type StatusCopy = typeof en;
