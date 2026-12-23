import type { BillingStatus, OutboundSource } from "@eccos/gateway-contract";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const USAGE_WEEKS = 4;

/** One week of a WABA's activity. Content tables keep 30 days, so four weeks is all there is. */
export interface UsageWeek {
  /** Accepted sends by where they came from; `unknown` predates the `source` column. */
  sent: Partial<Record<OutboundSource | "unknown", number>>;
  failedSends: number;
  /** Live messages from customers, and echoes of what the business wrote in the WhatsApp Business app. */
  customerMessages: number;
  appEchoes: number;
  deliveredForwards: number;
  failedForwards: number;
}

/** A WABA's activity per week back from `now` (index 0 is the last 7 days), for `bun run ops:usage`. */
export interface UsageFacts {
  webhookConfigured: boolean;
  weeks: UsageWeek[];
}

export interface UsageOwner {
  accountId: string;
  wabaId: string;
  organizationId: string | null;
  billingStatus: BillingStatus;
  /** The account has a forwarding target, which the WABA uses unless it has its own. */
  accountWebhook: boolean;
}

export interface UsageReview extends UsageOwner {
  /** Null when the WABA's Durable Object could not be read. */
  facts: UsageFacts | null;
}

/** `relay`: the account keeps no conversations, so its messages are counted from the events. */
export function usageFacts(sql: SqlStorage, now: number, webhookConfigured: boolean, relay: boolean): UsageFacts {
  const since = now - USAGE_WEEKS * WEEK_MS;
  const weeks: UsageWeek[] = Array.from({ length: USAGE_WEEKS }, () => ({
    sent: {},
    failedSends: 0,
    customerMessages: 0,
    appEchoes: 0,
    deliveredForwards: 0,
    failedForwards: 0,
  }));
  const rows = (query: string) => sql.exec(query, now, WEEK_MS, since).toArray();
  const week = (row: Record<string, SqlStorageValue>) => weeks[Math.max(0, Math.min(Number(row.w), USAGE_WEEKS - 1))] as UsageWeek;

  for (const row of rows(
    `SELECT CAST((? - created_at) / ? AS INTEGER) AS w, COALESCE(source, 'unknown') AS s, status, COUNT(*) AS n
     FROM outbound_messages WHERE created_at >= ? GROUP BY w, s, status`,
  )) {
    const w = week(row);
    if (row.status === "sent") {
      const source = row.s as OutboundSource | "unknown";
      w.sent[source] = (w.sent[source] ?? 0) + Number(row.n);
    }
    else w.failedSends += Number(row.n);
  }
  for (const row of rows(
    relay
      ? `SELECT CAST((? - received_at) / ? AS INTEGER) AS w, CASE WHEN type IN ('reply', 'message') THEN 'in' ELSE 'echo' END AS direction,
           COUNT(*) AS n FROM inbound_events
         WHERE type IN ('reply', 'message', 'echo', 'message_echo') AND received_at >= ? GROUP BY w, direction`
      : `SELECT CAST((? - at) / ? AS INTEGER) AS w, direction, COUNT(*) AS n FROM messages
         WHERE origin = 'live' AND direction IN ('in', 'echo') AND at >= ? GROUP BY w, direction`,
  )) {
    if (row.direction === "in") week(row).customerMessages += Number(row.n);
    else week(row).appEchoes += Number(row.n);
  }
  for (const row of rows(
    `SELECT CAST((? - created_at) / ? AS INTEGER) AS w, status, COUNT(*) AS n FROM deliveries
     WHERE created_at >= ? AND status IN ('delivered', 'failed') GROUP BY w, status`,
  )) {
    if (row.status === "delivered") week(row).deliveredForwards += Number(row.n);
    else week(row).failedForwards += Number(row.n);
  }
  return { webhookConfigured, weeks };
}

export type UsageProfile = "gateway" | "workspace" | "both" | "none";

/**
 * How a WABA is used, from the weeks that show each habit (decided 2026-12-02): the gateway
 * forwards or sends by API (≥1 delivered forward or ≥5 API sends), the workspace replies from
 * the console (≥3) or sends a broadcast or scheduled message. Two of the four weeks make a habit.
 */
export function usageProfile(facts: UsageFacts): UsageProfile {
  const habit = (inWeek: (week: UsageWeek) => boolean) => facts.weeks.filter(inWeek).length >= 2;
  const gateway = habit((w) => w.deliveredForwards > 0 || (w.sent.api ?? 0) >= 5);
  const workspace = habit((w) => (w.sent.console_reply ?? 0) >= 3 || (w.sent.broadcast ?? 0) + (w.sent.scheduled ?? 0) > 0);
  if (gateway && workspace) return "both";
  return gateway ? "gateway" : workspace ? "workspace" : "none";
}
