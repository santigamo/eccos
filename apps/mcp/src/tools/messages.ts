import type { InboundRow, OutboundRow } from "@eccos/gateway-contract";
import { z } from "zod";
import { FORWARD_STATUSES } from "./deliveries";
import { metaErrorTitle } from "./meta-errors";
import { offer } from "./next";
import { ToolError, defineTool } from "./registry";
import { cursorInput, cursorOf, timeInput, trafficWaba, wabaIdInput } from "./scope";
import { relayOnlyNote, withNote } from "./storage";
import { isoAt } from "./time";

const DIRECTIONS = ["inbound", "outbound"] as const;
const OUTBOUND_STATUSES = ["sent", "failed"] as const;
/** Rows read per gateway call while filtering here, and how many calls one page may take. */
const SCAN_PAGE = 100;
const SCAN_PAGES = 5;

const messageRow = z.object({
  id: z.number(),
  direction: z.enum(DIRECTIONS),
  type: z.string(),
  messageId: z.string().nullable().describe("The wamid; on an inbound sent/delivered/read/failed event, the send's it is about."),
  phoneNumberId: z.string().nullable(),
  contact: z.string().nullable().describe("The customer's number or BSUID."),
  at: z.string().describe("When Eccos stored it."),
  status: z.string().nullable().describe("Outbound: sent or failed, Meta's answer to the send."),
  errorCode: z.string().nullable(),
  errorTitle: z.string().nullable().describe("Meta's title for errorCode, when known."),
  template: z.string().nullable(),
  trail: z
    .array(z.object({ type: z.string(), at: z.string(), errorCode: z.string().nullable() }))
    .nullable()
    .describe("Outbound: Meta's receipts, oldest first."),
  deliveryId: z.number().nullable().describe("Inbound: the forward that carried it to the webhook."),
  forwardStatus: z.string().nullable(),
});

type MessageRow = z.infer<typeof messageRow>;

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const text = (value: unknown): string | null => (typeof value === "string" ? value : typeof value === "number" ? String(value) : null);


function parsed(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    return record(JSON.parse(json));
  } catch {
    return null;
  }
}

/**
 * Ids, kinds, times and the counterpart only: the event's text, media and payloads never leave here,
 * nor its errorMessage, which carries Meta's error details.
 */
function inbound(row: InboundRow, zone: string | null): MessageRow {
  const event = parsed(row.payload);
  const failed = row.type === "failed" || row.type === "scheduled_failed";
  const errorCode = failed ? text(event?.errorCode) : null;
  return {
    id: row.id,
    direction: "inbound",
    type: row.type,
    messageId: row.message_id ?? row.transport_message_id,
    phoneNumberId: row.phone_number_id,
    contact: text(event?.from) ?? text(event?.to),
    at: isoAt(row.received_at, zone),
    status: null,
    errorCode,
    errorTitle: metaErrorTitle(errorCode),
    template: null,
    trail: null,
    deliveryId: row.delivery_id ?? null,
    forwardStatus: row.delivery_status ?? null,
  };
}

/** Meta's clock has seconds, so a sent and a delivered can tie, and either may arrive first. */
const RECEIPTS = ["sent", "delivered", "read", "failed"];
const byReceipt = (a: { at: number; type: string }, b: { at: number; type: string }) => a.at - b.at || RECEIPTS.indexOf(a.type) - RECEIPTS.indexOf(b.type);

/** The request's type and template name, never its parameters; Meta's error code and title, never its message or details. */
function outbound(row: OutboundRow, zone: string | null): MessageRow {
  const request = parsed(row.request);
  const template = record(request?.template);
  const error = record(parsed(row.error)?.error);
  const errorCode = text(error?.code);
  return {
    id: row.id,
    direction: "outbound",
    type: text(request?.type) ?? "unknown",
    messageId: row.transport_message_id,
    phoneNumberId: row.phone_number_id,
    // Stored empty in a relay-only workspace.
    contact: row.recipient || null,
    at: isoAt(row.created_at, zone),
    status: row.status,
    errorCode,
    errorTitle: metaErrorTitle(errorCode),
    template: text(template?.name),
    trail: [...(row.trail ?? [])].sort(byReceipt).map((event) => ({ type: event.type, at: isoAt(event.at, zone), errorCode: event.errorCode })),
    deliveryId: null,
    forwardStatus: null,
  };
}

const digits = (value: string) => value.replace(/[\s+()-]/g, "");

/**
 * Newest first from `before`, keeping the rows `keep` accepts, until `limit` are kept, a row is
 * older than `since`, or {@link SCAN_PAGES} reads are spent. `next` is where to go on, or null at the end.
 */
async function scan<R extends { id: number }>(
  read: (before: number | undefined, limit: number) => Promise<R[]>,
  { keep, at, since, limit, before, filtered }: { keep(row: R): boolean; at(row: R): number; since?: number; limit: number; before?: number; filtered: boolean },
): Promise<{ rows: R[]; next: number | null; scanned: boolean }> {
  const page = filtered ? SCAN_PAGE : limit;
  const kept: R[] = [];
  let cursor = before;
  for (let reads = 0; reads < SCAN_PAGES; reads++) {
    const rows = await read(cursor, page);
    const last = rows.length < page;
    for (const [index, row] of rows.entries()) {
      cursor = row.id;
      if (since !== undefined && at(row) < since) return { rows: kept, next: null, scanned: false };
      if (keep(row)) kept.push(row);
      if (kept.length === limit) return { rows: kept, next: last && index === rows.length - 1 ? null : row.id, scanned: false };
    }
    if (last) return { rows: kept, next: null, scanned: false };
  }
  return { rows: kept, next: cursor ?? null, scanned: true };
}

export const messagesList = defineTool({
  name: "messages_list",
  action: "view",
  stepUp: false,
  title: "List messages and their status",
  description: [
    "Lists one WABA's inbound events or outbound sends, newest first: type, wamid, the customer's number, Meta's status trail and errors,",
    "and for inbound events the forward to the webhook. Metadata only: no message text, media or payloads. Direction outbound with a",
    "messageId follows the delivery of one send.",
  ].join(" "),
  inputSchema: z.object({
    wabaId: wabaIdInput,
    direction: z.enum(DIRECTIONS),
    messageId: z.string().trim().min(1).max(200).optional().describe("One wamid."),
    status: z
      .enum([...OUTBOUND_STATUSES, ...FORWARD_STATUSES])
      .optional()
      .describe("Outbound: sent or failed. Inbound: the forward's pending, delivered, failed or held."),
    type: z.string().trim().min(1).max(40).optional().describe("Inbound: message, reply, delivered, failed... Outbound: template, text..."),
    phoneNumberId: z.string().trim().min(1).max(64).optional(),
    contact: z.string().trim().min(1).max(160).optional().describe("The customer's number or BSUID."),
    since: timeInput.optional(),
    until: timeInput.optional(),
    cursor: cursorInput,
    limit: z.number().int().min(1).max(50).default(20),
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    messages: z.array(messageRow),
    nextCursor: z.string().nullable(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const [waba, note] = await Promise.all([trafficWaba(deps, actor, input.wabaId), relayOnlyNote(deps, actor)]);
    const inboundCall = input.direction === "inbound";
    const allowed: readonly string[] = inboundCall ? FORWARD_STATUSES : OUTBOUND_STATUSES;
    if (input.status !== undefined && !allowed.includes(input.status)) {
      throw new ToolError(`status "${input.status}" does not apply to ${input.direction} messages; use one of ${allowed.join(", ")}.`);
    }
    // Neither is stored in a relay-only workspace, so the filter would match nothing.
    const unstored = [input.contact !== undefined && "contact", !inboundCall && input.type !== undefined && "type"].filter(Boolean).join(" or ");
    if (note && unstored) {
      throw new ToolError(`${note} So ${input.direction} messages cannot be filtered by ${unstored}; call again without ${unstored.includes(" or ") ? "them" : "it"}.`, "relay_only");
    }
    const since = input.since === undefined ? undefined : Date.parse(input.since);
    const until = input.until === undefined ? undefined : Date.parse(input.until);
    if (since !== undefined && until !== undefined && since > until) {
      throw new ToolError("since is after until. Call again with since before until.", "invalid_window");
    }
    const matches = (row: MessageRow) =>
      (input.messageId === undefined || row.messageId === input.messageId) &&
      (input.phoneNumberId === undefined || row.phoneNumberId === input.phoneNumberId) &&
      (input.contact === undefined || (row.contact !== null && digits(row.contact) === digits(input.contact))) &&
      (inboundCall || input.type === undefined || row.type === input.type) &&
      (until === undefined || Date.parse(row.at) <= until);
    const result = (messages: MessageRow[], next: number | null, scanned = false) => {
      const more = next === null ? "" : scanned ? " More rows were checked than one call reads; pass nextCursor to keep looking." : " Pass nextCursor for older ones.";
      const failedForward = messages.some((row) => row.forwardStatus === "failed");
      const fact = withNote(`${messages.length} ${input.direction} message${messages.length === 1 ? "" : "s"} on WABA ${waba.wabaId}.${more}`, note);
      return {
        wabaId: waba.wabaId,
        messages,
        nextCursor: next === null ? null : String(next),
        ...(failedForward
          ? offer(deps, actor, `${fact} Some were not forwarded to the webhook.`, {
              tool: "deliveries_list",
              call: "Call deliveries_list with status failed to see why and retry them.",
            })
          : { detail: fact, nextTool: null }),
      };
    };

    if (!inboundCall && input.messageId !== undefined) {
      const read = await gateway.readOutboundMessage({ organizationId: actor.organizationId, wabaId: waba.wabaId }, { messageId: input.messageId });
      if (read.scope.accountId !== actor.accountId) throw new Error("the outbound read resolved another account");
      const row = read.data && outbound(read.data, actor.timeZone);
      // The other filters still apply to the one send this wamid names.
      const kept =
        row &&
        matches(row) &&
        (since === undefined || Date.parse(row.at) >= since) &&
        (input.status === undefined || row.status === input.status);
      if (!kept) {
        const others = row ? " that matches the other filters" : "";
        const detail = withNote(`WABA ${waba.wabaId} has no send with messageId ${input.messageId}${others}.`, note);
        return { wabaId: waba.wabaId, messages: [], nextCursor: null, detail, nextTool: null };
      }
      const last = row.trail?.at(-1);
      const detail =
        row.status === "failed"
          ? `Meta refused this send${row.errorCode ? ` (error ${row.errorCode})` : ""}; nothing reached the phone.`
          : last
            ? `Latest receipt: ${last.type} at ${last.at}.`
            : "Meta accepted it and no receipt has arrived yet. Call again in a minute.";
      return { wabaId: waba.wabaId, messages: [row], nextCursor: null, detail: withNote(detail, note), nextTool: null };
    }

    const before = cursorOf(input.cursor);
    const filtered =
      input.messageId !== undefined || input.phoneNumberId !== undefined || input.contact !== undefined || until !== undefined || (!inboundCall && input.type !== undefined);
    const options = { keep: matches, at: (row: MessageRow) => Date.parse(row.at), since, limit: input.limit, before, filtered };
    const page = inboundCall
      ? await scan(
          async (cursor, limit) =>
            (await gateway.listInbound({ wabaId: waba.wabaId, before: cursor, limit, type: input.type, deliveryStatus: input.status }, actor.accountId)).map((row) => inbound(row, actor.timeZone)),
          options,
        )
      : await scan(
          async (cursor, limit) =>
            (await gateway.listOutbound({ wabaId: waba.wabaId, before: cursor, limit, status: input.status }, actor.accountId)).map((row) => outbound(row, actor.timeZone)),
          options,
        );
    return result(page.rows, page.next, page.scanned);
  },
});
