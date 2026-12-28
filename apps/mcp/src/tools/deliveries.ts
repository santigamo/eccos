import type { DeliveryRecord } from "@eccos/gateway-contract";
import { forwardFailure } from "@eccos/gateway-contract/forward-failure";
import { z } from "zod";
import { subscriptionNeeded } from "./billing";
import { type Step, offer } from "./next";
import { ToolError, defineTool } from "./registry";
import { cursorInput, cursorOf, isoInput, timeInput, trafficWaba, wabaIdInput } from "./scope";
import { relayOnlyNote, withNote } from "./storage";
import { isoAt, isoTime } from "./time";

export const FORWARD_STATUSES = ["pending", "delivered", "failed", "held"] as const;

const deliveryRow = z.object({
  id: z.number(),
  phoneNumberId: z.string().nullable(),
  status: z.enum(FORWARD_STATUSES).describe("held: kept while the workspace is paused for billing."),
  attempts: z.number(),
  lastHttpStatus: z.number().nullable().describe("The webhook's answer on the last failed attempt."),
  error: z.enum(["http_error", "timeout", "unreachable"]).nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  nextAttemptAt: z.string().nullable(),
  events: z.record(z.string(), z.number()).describe("Count by event type."),
  retryable: z.boolean().describe("False once its events are gone."),
});

type Delivery = z.infer<typeof deliveryRow>;

/** The stored `{ events }` batch, or null once retention emptied it. */
function eventsOf(payload: string): Record<string, unknown>[] | null {
  if (!payload) return null;
  try {
    const events = (JSON.parse(payload) as { events?: unknown }).events;
    return Array.isArray(events) ? events.filter((event): event is Record<string, unknown> => event !== null && typeof event === "object") : null;
  } catch {
    return null;
  }
}

/** What emptied a forward: retention, or relay-only's shorter rules. */
const removed = (note: string) => (note ? "Eccos no longer keeps" : "retention removed");

/** Metadata only: the batch's event types are counted, its events never returned. */
function delivery(row: DeliveryRecord, zone: string | null): Delivery {
  const events: Record<string, number> = {};
  for (const event of eventsOf(row.payload) ?? []) {
    const type = typeof event.type === "string" ? event.type : "unknown";
    events[type] = (events[type] ?? 0) + 1;
  }
  const { httpStatus, error } = forwardFailure(row.last_error);
  return {
    id: row.id,
    phoneNumberId: row.phone_number_id,
    status: row.status as Delivery["status"],
    attempts: row.attempts,
    lastHttpStatus: httpStatus,
    error,
    createdAt: isoAt(row.created_at, zone),
    finishedAt: isoTime(row.finished_at, zone),
    nextAttemptAt: row.status === "pending" ? isoAt(row.next_attempt_at, zone) : null,
    events,
    retryable: row.payload !== "",
  };
}

const RETRY: Step = { tool: "delivery_retry", call: "Call delivery_retry with a failed id once the webhook answers 2xx." };
const RETRY_WINDOW: Step = { tool: "deliveries_retry_failed", call: "Call deliveries_retry_failed to retry every failure in a time window." };
const REPLAY: Step = { tool: "held_events_replay", call: "Once the workspace is resumed, call held_events_replay to forward what it held." };

const deliveryId = z.number().int().positive().describe("The id from deliveries_list.");

/** The widest window deliveries_retry_failed queues at once: old events reach the customer's system late. */
const MAX_RETRY_WINDOW_DAYS = 30;

export const deliveriesList = defineTool({
  name: "deliveries_list",
  action: "view",
  stepUp: false,
  title: "List webhook forwards",
  description: [
    "Lists one WABA's forwards of events to the workspace's webhook, newest first: status, attempts, the last HTTP status or error, times and",
    "the event types carried. Metadata only: no payloads. Use it to see why events do not reach the webhook.",
  ].join(" "),
  inputSchema: z.object({
    wabaId: wabaIdInput,
    status: z.enum(FORWARD_STATUSES).optional(),
    cursor: cursorInput,
    limit: z.number().int().min(1).max(50).default(20),
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    deliveries: z.array(deliveryRow),
    nextCursor: z.string().nullable(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const [waba, note] = await Promise.all([trafficWaba(deps, actor, input.wabaId), relayOnlyNote(deps, actor)]);
    const rows = await gateway.listDeliveries(
      { wabaId: waba.wabaId, status: input.status, before: cursorOf(input.cursor), limit: input.limit },
      actor.accountId,
    );
    const deliveries = rows.map((row) => delivery(row, actor.timeZone));
    const last = rows.at(-1);
    const next = rows.length === input.limit && last ? String(last.id) : null;
    const fact = withNote(`${deliveries.length} forward${deliveries.length === 1 ? "" : "s"} on WABA ${waba.wabaId}.${next ? " Pass nextCursor for older ones." : ""}`, note);
    const steps = [
      ...(deliveries.some((row) => row.status === "failed" && row.retryable) ? [RETRY, RETRY_WINDOW] : []),
      ...(deliveries.some((row) => row.status === "held") ? [REPLAY] : []),
    ];
    return { wabaId: waba.wabaId, deliveries, nextCursor: next, ...(steps.length > 0 ? offer(deps, actor, fact, ...steps) : { detail: fact, nextTool: null }) };
  },
});

export const deliveryGet = defineTool({
  name: "delivery_get",
  action: "view",
  stepUp: false,
  title: "Get one webhook forward",
  description:
    "Returns one forward of events to the webhook: status, attempts, the last HTTP status or error, times, and the wamids it carried, to look up with messages_list. Metadata only: no payload.",
  inputSchema: z.object({ wabaId: wabaIdInput, deliveryId }),
  outputSchema: z.object({
    wabaId: z.string(),
    delivery: deliveryRow.extend({ messageIds: z.array(z.string()) }),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const [waba, note] = await Promise.all([trafficWaba(deps, actor, input.wabaId), relayOnlyNote(deps, actor)]);
    const row = await gateway.getDelivery(input.deliveryId, waba.wabaId, actor.accountId);
    if (!row) {
      throw new ToolError(
        offer(deps, actor, `WABA ${waba.wabaId} has no forward ${input.deliveryId}.`, { tool: "deliveries_list", call: "Call deliveries_list to see its ids." }).detail,
      );
    }
    const found = delivery(row, actor.timeZone);
    // A batch can carry several statuses of one send.
    const messageIds = [
      ...new Set(
        (eventsOf(row.payload) ?? []).map((event) => event.messageId ?? event.transportMessageId).filter((id): id is string => typeof id === "string"),
      ),
    ];
    const fact: Record<Delivery["status"], string> = {
      delivered: "The webhook answered 2xx.",
      pending: found.attempts === 0 ? "Queued; nothing has been tried yet, or no webhook is set." : "Waiting to be tried again.",
      failed: found.retryable ? "Every attempt failed." : `Every attempt failed, and ${removed(note)} its events, so it cannot be retried.`,
      held: "Kept while the workspace is paused for billing.",
    };
    const step = found.status === "failed" && found.retryable ? RETRY : found.status === "held" ? REPLAY : null;
    const detail = withNote(fact[found.status], note);
    return {
      wabaId: waba.wabaId,
      delivery: { ...found, messageIds },
      ...(step ? offer(deps, actor, detail, step) : { detail, nextTool: null }),
    };
  },
});

export const deliveryRetry = defineTool({
  name: "delivery_retry",
  action: "operate",
  stepUp: false,
  title: "Retry one webhook forward",
  description: [
    "Queues one failed forward to the webhook again. Fix the webhook first; the retry reaches the customer's system. A forward that is",
    "delivered or still pending is not sent again: that would put a second copy in the customer's system.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput, deliveryId }),
  outputSchema: z.object({
    status: z.literal("queued"),
    wabaId: z.string(),
    deliveryId: z.number(),
    previousStatus: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  audit: (input, output) => ({ wabaId: output?.wabaId ?? input.wabaId ?? null, deliveryId: input.deliveryId }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("operate");
    const waba = await trafficWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    // Only a failed forward: a failed row is final, so no drain can deliver it between this read and
    // the retry, while a pending or delivered one would land a second copy downstream.
    const row = await deps.for("view").gateway.getDelivery(input.deliveryId, waba.wabaId, actor.accountId);
    if (row?.status === "delivered" || row?.status === "pending") {
      throw new ToolError(
        `Forward ${input.deliveryId} is ${row.status}, so it is not sent again: that would put a second copy in the customer's system. Only a failed forward is retried.`,
        row.status,
      );
    }
    const result = await gateway.retryDelivery(input.deliveryId, waba.wabaId, actor.accountId);
    if (!result.ok && result.previousStatus === null) {
      throw new ToolError(
        offer(deps, actor, `WABA ${waba.wabaId} has no forward ${input.deliveryId}.`, { tool: "deliveries_list", call: "Call deliveries_list to see its ids." }).detail,
        "not_found",
      );
    }
    if (!result.ok && result.code === "held") {
      throw new ToolError(
        offer(deps, actor, `Forward ${input.deliveryId} is held while the workspace is paused for billing, so it cannot be retried on its own.`, REPLAY).detail,
        "held",
      );
    }
    if (!result.ok) {
      const note = await relayOnlyNote(deps, actor);
      throw new ToolError(withNote(`Forward ${input.deliveryId} cannot be retried: ${removed(note)} its events, so only its metadata remains.`, note), "redacted");
    }
    const previousStatus = result.previousStatus as string;
    trail.detail(previousStatus);
    const fact = "Queued for another attempt.";
    return {
      status: "queued" as const,
      wabaId: waba.wabaId,
      deliveryId: input.deliveryId,
      previousStatus,
      ...offer(deps, actor, fact, { tool: "delivery_get", call: "Call delivery_get with this id in a minute to see whether it landed." }),
    };
  },
});

export const deliveriesRetryFailed = defineTool({
  name: "deliveries_retry_failed",
  action: "operate",
  stepUp: false,
  sensitive: true,
  title: "Retry failed webhook forwards",
  description: [
    `Queues again every failed forward of one WABA queued between from and to (at most ${MAX_RETRY_WINDOW_DAYS} days apart), after the webhook was fixed. Each goes out with the same`,
    "x-idempotency-key; old events reach the customer's system late, so pick the window with the person.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput, from: timeInput, to: timeInput }),
  outputSchema: z.object({
    status: z.literal("queued"),
    wabaId: z.string(),
    requeued: z.number(),
    skippedRedacted: z.number().describe("Failures whose events are gone; left as they are."),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  audit: (input, output) => ({ wabaId: output?.wabaId ?? input.wabaId ?? null, from: isoInput(input.from), to: isoInput(input.to) }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("operate");
    const from = Date.parse(input.from);
    const to = Date.parse(input.to);
    if (from > to) throw new ToolError("from is after to. Call again with from before to.", "invalid_window");
    if (to - from > MAX_RETRY_WINDOW_DAYS * 86_400_000) {
      throw new ToolError(
        `The window spans more than ${MAX_RETRY_WINDOW_DAYS} days. Call again with at most ${MAX_RETRY_WINDOW_DAYS} days between from and to, one window at a time.`,
        "window_too_long",
      );
    }
    const waba = await trafficWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    const { requeued, skippedRedacted } = await gateway.retryFailedDeliveries({ from, to }, waba.wabaId, actor.accountId);
    trail.note({ requeued, skippedRedacted });
    const note = skippedRedacted > 0 ? await relayOnlyNote(deps, actor) : "";
    const skipped = skippedRedacted > 0 ? `; ${skippedRedacted} could not be, as ${removed(note)} their events` : "";
    const fact = withNote(`${requeued} failed forward${requeued === 1 ? "" : "s"} queued again${skipped}.`, note);
    return {
      status: "queued" as const,
      wabaId: waba.wabaId,
      requeued,
      skippedRedacted,
      ...(requeued > 0
        ? offer(deps, actor, fact, { tool: "deliveries_list", call: "Call deliveries_list in a minute to see them land." })
        : { detail: fact, nextTool: null }),
    };
  },
});

export const heldEventsReplay = defineTool({
  name: "held_events_replay",
  action: "administer",
  stepUp: false,
  sensitive: true,
  title: "Forward the events held while paused",
  description: [
    "Forwards, oldest first, the events every WABA kept while the workspace was paused for billing. A late backlog can make the customer's",
    "system answer people hours later: confirm with the person first.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({ status: z.literal("queued"), replayed: z.number(), detail: z.string(), nextTool: z.string().nullable() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  reads: [],
  audit: (_input, output) => ({ replayed: output?.replayed ?? null }),
  run: async (_input, actor, deps, trail) => {
    const result = await deps.for("administer").gateway.replayHeldEvents(actor.accountId);
    if (!result.ok && result.code === "subscription_required") {
      throw new ToolError(
        subscriptionNeeded(deps, actor, "The workspace is still paused for billing, so held events would only be held again.").detail,
        result.code,
      );
    }
    if (!result.ok) throw new ToolError("Eccos suspended this workspace, so nothing is forwarded. The person should contact Eccos support.", result.code);
    trail.note({ replayed: result.replayed });
    const note = result.replayed === 0 && deps.can("view") ? await relayOnlyNote(deps, actor) : "";
    return {
      status: "queued" as const,
      replayed: result.replayed,
      detail: result.replayed === 0 ? withNote("Nothing was held.", note) : `${result.replayed} held event${result.replayed === 1 ? "" : "s"} queued for the webhook.`,
      nextTool: null,
    };
  },
});

export const DELIVERY_TOOLS = [deliveriesList, deliveryGet, deliveryRetry, deliveriesRetryFailed, heldEventsReplay] as const;
