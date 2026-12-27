import type { ProactiveAlert, ProactiveAlertRef } from "./proactive-alerts";
import type { BillingStatus } from "./billing-status";
import type { BroadcastPreflight, CreateBroadcastInput, CreateBroadcastResult } from "./broadcast-create";
import type { CopilotDiagnosis } from "./copilot-diagnosis";
import type { HealthDataAnswer, HealthDataState } from "./health-data";

export type * from "./broadcast-create";
export type * from "./copilot-diagnosis";

/**
 * Single source of truth for the Eccos gateway operator RPC surface.
 *
 * Both the gateway Worker (which `implements GatewayApi` on its `GatewayRPC`
 * entrypoint) and the dashboard Worker (which calls the `GATEWAY` service
 * binding) depend on this types-only package, so the contract can never drift
 * between the two. No runtime code, no dependencies.
 */

export type Health = "healthy" | "degraded" | "unhealthy";

/**
 * One normalised callback as it was stored — and, since eccos-9ty, the two
 * things it is joined to.
 *
 * The joined fields are all OPTIONAL and all nullable. Optional because a
 * caller compiled against an older contract still type-checks, and nullable
 * because the joins genuinely miss: a row ingested before `delivery_id`
 * existed has no batch, and a status event whose wamid has no outbound row
 * (sent from outside Eccos, or aged out of the content window) has no message.
 * A reader must render the absence, never invent the link.
 */
export interface InboundRow {
  id: number;
  type: string;
  transport_message_id: string | null;
  message_id: string | null;
  phone_number_id: string | null;
  payload: string;
  received_at: number;
  /**
   * The forwarding batch this event was enqueued in — the EVENT→BATCH KEY.
   *
   * Before it existed the only thing tying an event to its delivery was that
   * `ingest()` stamped both with the same `now`, which is a coincidence and not
   * a key: two callbacks arriving in the same millisecond produce two batches
   * with identical timestamps, and a retention sweep can delete one side.
   * Null on rows written before the column, and on rows whose batch has since
   * been deleted (delivery-audit retention).
   */
  delivery_id?: number | null;
  /** `deliveries.status` of {@link InboundRow.delivery_id}: `pending`,
   * `delivered` or `failed`. The console TRANSLATES it — see
   * `lib/forwarding.ts`; `delivered` here means the SUBSCRIBER got the batch,
   * never that the customer's phone got a message. */
  delivery_status?: string | null;
  /** Forward attempts spent on the batch. `0` with `pending` is a row nothing
   * has been tried against — queued, or held for want of a target. */
  delivery_attempts?: number | null;
  delivery_created_at?: number | null;
  /** Null while the batch has not finished. Never substitute `created_at` —
   * see {@link DeliveryRecord.finished_at}. */
  delivery_finished_at?: number | null;
  delivery_next_attempt_at?: number | null;
  delivery_last_error?: string | null;
  /** How many events the batch carries in total, this one included. The sheet
   * says "+N other events in this batch" from it, so the operator knows what
   * else rode along with what their receiver got. */
  delivery_event_count?: number | null;
  /**
   * The outbound message this event is ABOUT, joined on the wamid.
   *
   * Only ever set for a status kind (`delivered` / `read` / `failed`), which is
   * the only kind that carries `transport_message_id`. A reply or an echo is
   * not about one of our sends and must never show one.
   */
  outbound_id?: number | null;
  /** `outbound_messages.request` — the Meta body as sent. Carried raw so the
   * console derives its one-line label with the SAME function the message log
   * uses (`lib/messages.ts`), instead of a second summary written here. */
  outbound_request?: string | null;
  /** Who that message went to: Meta's `wa_id` when the conversation store still has it, else
   * the recipient as the caller sent it. */
  outbound_recipient?: string | null;
}

/**
 * One status callback about an outbound message, in the order Meta sent it —
 * the message's TRAIL.
 *
 * This is the join the console could not make before: the wamid was printed in
 * full on two different pages and was a door on neither. Populated per page of
 * {@link OutboundRow}, so a list read costs one extra query and not one per row.
 */
export interface OutboundTrailEvent {
  /** `sent` · `delivered` · `read` · `failed`. Meta→phone vocabulary, never a forward. */
  type: string;
  /** The event's OWN timestamp (Meta's `at`), falling back to when Eccos
   * received it. The two differ by the callback's flight time, and the first is
   * the one an operator compares against a customer's screenshot. */
  at: number;
  /** Graph error code on a `failed` status, e.g. `131047`. Null otherwise. */
  errorCode: string | null;
  /** Meta's sentence for that code, when it sent one. */
  errorMessage?: string | null;
  /** `deliveries.status` of the batch that carried this event, or null when it
   * has none. Translated by the console, exactly like
   * {@link InboundRow.delivery_status}. */
  deliveryStatus: string | null;
  deliveryAttempts: number | null;
}

export interface OutboundRow {
  id: number;
  transport_message_id: string | null;
  recipient: string;
  phone_number_id: string | null;
  request: string;
  status: string;
  error: string | null;
  created_at: number;
  /**
   * What came back from Meta about this message, oldest first. Optional for the
   * same reason as {@link InboundRow}'s joined fields; an EMPTY array is a fact
   * (nothing has come back yet), `undefined` only means the caller did not ask.
   *
   * Always empty when `status` is `failed`: a refused send has no wamid, so
   * there is nothing for a status callback to be about.
   */
  trail?: OutboundTrailEvent[];
  /** The `failed` event's id in the undelivered view, that view's page cursor. */
  failed_event_id?: number;
  /** Meta's `wa_id` for the recipient, when the send's conversation message still exists. */
  recipient_wa_id?: string | null;
}

// --- Conversation store (eccos-yqbz.2): every message in and out, per customer number ---

export type MessageDirection = "in" | "out" | "echo";
export type MessageOrigin = "live" | "history";
export type MessageStatus = "sent" | "delivered" | "read" | "failed";

/**
 * One message of a conversation, normalized. `direction` is from the business's
 * point of view: `in` is the customer writing, `out` a send through Eccos, and
 * `echo` a message the staff sent from the WhatsApp Business app. `status` moves
 * forward only (sent → delivered → read) and `failed` is terminal.
 *
 * Edits and revokes come back as their own rows: `targetId` names the message
 * they act on, and the reader resolves it. A reaction's `targetId` is the message
 * it reacts to, and a reply's is the message it quotes.
 */
export interface MessageRecord {
  id: string;
  waId: string;
  direction: MessageDirection;
  origin: MessageOrigin;
  type: string;
  text: string | null;
  /** The remaining normalized fields (media ref, location, reaction, ...) as JSON text,
   * carried raw like `InboundRow.payload`; the reader parses it. */
  content: string | null;
  /** Meta's timestamp in epoch ms. */
  at: number;
  /** Null for `in` messages; for `out` and `echo` the latest status Meta reported. */
  status: MessageStatus | null;
  error: string | null;
  targetId: string | null;
  phoneNumberId: string | null;
}

export interface ContactRecord {
  waId: string;
  /** Null until a name arrives from history or app-state sync. */
  name: string | null;
  source: string;
  updatedAt: number;
}

/** A BSUID Meta has paired with a customer's phone number (`waId`, digits). */
export interface CustomerIdRecord {
  userId: string;
  waId: string;
}

/** One conversation: a customer number, its latest message and its size. */
export interface ConversationSummary {
  waId: string;
  name: string | null;
  messageCount: number;
  /** Inbound live messages after the workspace's read point (system, reaction and edit notices excluded). */
  unreadCount: number;
  /** The operator flagged the conversation unread, to come back to it. */
  markedUnread: boolean;
  lastMessage: { type: string; text: string | null; direction: MessageDirection; at: number };
}

/** One page of a conversation read. Pass `nextCursor` back as `cursor` for the next
 * page; null means there is no further page. The cursor is opaque. */
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export type BroadcastStatus = "running" | "completed" | "cancelled" | "halted";
export type BroadcastRecipientStatus = "queued" | "sending" | "sent" | "failed" | "unknown" | "cancelled";

export interface BroadcastSummary {
  id: string;
  status: BroadcastStatus;
  phoneNumberId: string;
  template: { name: string; language: string };
  /** The team's own name for it; null when none was given. */
  label: string | null;
  total: number;
  duplicatesSkipped: number;
  ratePerMinute: number;
  counts: Record<BroadcastRecipientStatus, number>;
  /** Meta's later receipts for the messages that were sent. */
  delivery: { delivered: number; read: number; failed: number };
  haltReason: string | null;
  createdAt: number;
  finishedAt: number | null;
}

export interface BroadcastRecipientRow {
  seq: number;
  to: string;
  status: BroadcastRecipientStatus;
  messageId: string | null;
  /** Meta's error envelope as stored (JSON text); the route parses it. */
  error: string | null;
  attempts: number;
}

export interface BroadcastListOpts {
  limit?: number;
  /** The `nextCursor` of the previous page. */
  cursor?: string;
}

export interface BroadcastOpts {
  broadcastId: string;
  status?: BroadcastRecipientStatus;
  /** The `nextCursor` of the previous page (the last seq it held). */
  cursor?: string;
  limit?: number;
}

export interface BroadcastDetail {
  broadcast: BroadcastSummary;
  recipients: CursorPage<BroadcastRecipientRow>;
}

export type ScheduledStatus = "pending" | "sending" | "sent" | "failed" | "unknown" | "cancelled";
export type ScheduledFailure = "rejected" | "expired" | "unknown";

export interface ScheduledSend {
  key: string;
  status: ScheduledStatus;
  phoneNumberId: string;
  to: string;
  template: { name: string; language: string };
  sendAt: number;
  expiresAt: number;
  attempts: number;
  messageId: string | null;
  failureReason: ScheduledFailure | null;
  /** Due but held until the number may send in bulk, and why; it expires at `expiresAt` if that never comes. */
  heldReason: BulkSendRefusal | null;
  /** Meta's error envelope as stored (JSON text); the route parses it. */
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ScheduledListOpts {
  /** Default `pending`. */
  status?: ScheduledStatus;
  /** The `nextCursor` of the previous page (the last key it held). */
  cursor?: string;
  limit?: number;
}

export interface ScheduledPage extends CursorPage<ScheduledSend> {
  /** Every status of the account's scheduled sends on this WABA, zeros included. */
  counts: Record<ScheduledStatus, number>;
}

export type ScheduledCancelState = "cancelled" | "unchanged" | "not_pending" | "missing";
export interface ScheduledCancelResult {
  state: ScheduledCancelState;
  scheduled: ScheduledSend | null;
}

/** One send scheduled from the console: the template fields of {@link SendTemplateTestInput}, a key and a time. */
export interface ScheduleSendInput extends Omit<SendTemplateTestInput, "idempotencyKey"> {
  /** 1 to 128 letters, digits and `. _ : -`. Create-only: an existing key is refused, never replaced. */
  key: string;
  /** Epoch ms; the same limits as `PUT /scheduled/:key`. */
  sendAt: number;
  expiresAt: number;
}

export type ScheduleSendFailureCode =
  | "subscription_required"
  /** The operator suspended the account; nothing is sent. */
  | "account_suspended"
  /** The operator suspended this WABA alone; nothing is sent from it. */
  | "waba_suspended"
  /** The WABA's bulk sends are paused; `detail` is the {@link BulkPauseReason}. */
  | "bulk_paused"
  /** The account keeps no message content, which this would have to store. */
  | "relay_only"
  | "no_phone"
  /** The key is taken in any status; `existing` is that send. */
  | "key_exists"
  | "too_many_pending"
  /** `detail` names the broken time rule. */
  | "invalid_time"
  /** Any other refusal of the request (the recipient, the template's size); `detail` says which. */
  | "invalid_request"
  | "template_not_found"
  /** `templateStatus` is Meta's status for it. */
  | "template_not_approved"
  /** Meta could not be asked about the template; nothing was scheduled. */
  | "templates_unreachable"
  | BulkSendRefusal;

export type ScheduleSendResult =
  | { ok: true; scheduled: ScheduledSend }
  | {
      ok: false;
      code: ScheduleSendFailureCode;
      detail: string | null;
      existing?: ScheduledSend;
      templateStatus?: string;
    };

/**
 * Which failed deliveries a bulk retry re-enqueues: those ENQUEUED inside
 * [from, to] (epoch ms, both inclusive). The window is always explicit because
 * a replayed event can be days old and only the subscriber can say how late is
 * too late.
 */
export interface RetryFailedWindow {
  from: number;
  to: number;
}

/** Events stored while the account was paused, which no one has forwarded (`held` deliveries). */
export interface HeldEvents {
  events: number;
  /** The incoming messages among them. */
  messages: number;
}

/** A replay of the held backlog; refused while the account is still paused. */
export type ReplayHeldResult = { ok: true; replayed: number } | { ok: false; code: "subscription_required" | "account_suspended" };

/**
 * `previousStatus` null: no such delivery. Not ok with a status: retention emptied its payload, or
 * `code: "held"`, a delivery held while the account was paused, which only `replayHeldEvents` releases.
 */
export interface RetryDeliveryResult {
  ok: boolean;
  previousStatus: string | null;
  code?: "held";
}

export interface RetryFailedResult {
  /** Rows moved back to `pending`, attempts reset. */
  requeued: number;
  /** Failed rows inside the window whose payload retention already emptied; left alone. */
  skippedRedacted: number;
}

export interface DeliveryRecord {
  id: number;
  phone_number_id: string | null;
  status: string;
  attempts: number;
  last_error: string | null;
  next_attempt_at: number;
  created_at: number;
  /**
   * Epoch ms of the terminal transition (`delivered` or `failed`), or null when
   * the row has not finished — queued, held because no forwarding target is
   * configured, or waiting between retries. Rows written before the column
   * existed are also null. NEVER substitute `created_at` for it: that is the
   * moment the batch ARRIVED, and reporting it as the moment it landed is the
   * exact confusion this column was added to end.
   */
  finished_at: number | null;
  /** The forwarded `{ events: [...] }` JSON. An empty string means the payload was
   * REDACTED (content retention expiry or erasure): only metadata remains and the
   * row can no longer be replayed. */
  payload: string;
}

export interface OperatorCounts {
  inbound: number;
  /**
   * The same total, split by event kind — `reply` / `echo` (a human wrote) and
   * `delivered` / `read` / `failed` (Meta reporting on OUR sends).
   *
   * The flat `inbound` above cannot tell those apart, and that is the bug this
   * exists for: two template sends produce two `delivered` rows, and a console
   * that reads "2 inbound events" says two customers wrote in when nobody did.
   * Optional so an older caller still type-checks; readers treat a missing key
   * as zero, never as unknown.
   */
  inboundByType?: Record<string, number>;
  outbound: Record<string, number>;
  /** Sends Meta accepted and later reported `failed`; their `outbound` status stays `sent`. */
  undelivered?: number;
  deliveries: Record<string, number>;
  /** The last 24 hours of sends Meta accepted, and how many of them it later reported `failed`. */
  recent?: RecentSends;
}

export interface RecentSends {
  sends: number;
  undelivered: number;
  /** Undelivered sends by Meta's error code; `""` when the callback carried none. */
  byCode: Record<string, number>;
  /** By the `phone_number_id` that sent them; `""` for sends without one. */
  byPhone: Record<string, { sends: number; undelivered: number }>;
}

/** Why `health` is not `healthy`, first match wins: see `apps/gateway/src/health.ts`. */
export type HealthReason = "circuit_open" | "batch_failed" | "forwarding_delayed" | "sends_failing";

/** The live signals behind `health`, for the console's banners. */
export interface HealthSignals {
  /** Null while healthy. */
  reason: HealthReason | null;
  /** Unix ms the failed batch behind `batch_failed` finished; null otherwise. */
  failedBatchAt: number | null;
  /** Sends that failed in the last hour for a transport or Meta-side reason. */
  transientFailedLastHour: number;
  /** Failed forwards whose payload is kept, so they can still be retried. */
  retryableFailed: number;
}

export interface GatewayStatus {
  name: string;
  version: string;
  health: Health;
  connection: { wabaId: string | null; phoneNumberId: string | null; displayPhone: string | null; connectedAt: string | null };
  counts: OperatorCounts;
  /** Optional so an older gateway still type-checks. */
  signals?: HealthSignals;
}

export type TemplatesResult = { ok: true; data: unknown } | { ok: false; error: unknown };

export type ListOpts = { wabaId: string; limit?: number; before?: number };

export type DeliveryListOpts = ListOpts & { status?: string };

/**
 * Narrowing for the event log. Both filters speak the DATABASE's vocabulary,
 * not the console's: `type` is an `inbound_events.type` value and
 * `deliveryStatus` a `deliveries.status` value. The console owns the
 * translation (`waiting` → `pending`, `forwarded` → `delivered`) and the
 * gateway stays free of console words — a filter that spoke UI would have to
 * change every time the UI renames something.
 */
/** `to`: the traffic of every number containing these digits (3 or more, any format), or of one BSUID. */
export type InboundListOpts = ListOpts & { type?: string; deliveryStatus?: string; to?: string };

/** `status` is an `outbound_messages.status` value (`sent` / `failed`) — what
 * META answered, never a forward state. */
/** `outcome: "undelivered"`: sends Meta accepted and later reported `failed`, newest failure first,
 * paged on {@link OutboundRow.failed_event_id}. It ignores `status`. */
export type OutboundListOpts = ListOpts & { status?: string; outcome?: "undelivered"; to?: string };

/** `cursor` is the `nextCursor` of the previous page; omit it for the first page. */
export type ConversationListOpts = Omit<ListOpts, "before"> & { cursor?: string; q?: string };

/** `waId` is the customer's number; digits or formatted, the gateway normalizes it. */
export type ConversationOpts = Omit<ConversationListOpts, "q"> & { waId: string };

/** Where a reply to a thread goes out from, and the newest inbound that opens its window. */
export interface ThreadReply {
  /** The number the reply goes out from; null when the thread names none. */
  phoneNumberId: string | null;
  /** `at` of the newest window-opening inbound (customer, not system) on that number; null when there is none. */
  lastInboundAt: number | null;
}

/** One local read to open a thread: a message page, the stored contact name and the reply line. */
export interface ThreadView {
  page: CursorPage<MessageRecord>;
  contactName: string | null;
  reply: ThreadReply;
}

/**
 * The newest forwarding attempt on a WABA — the answer to the only question the
 * Webhooks page really asks: "is my receiver getting events?".
 *
 * Deliberately the LAST delivery row and not an aggregate: aggregates say how
 * the queue has behaved over its whole retained history, and an operator who
 * just changed something wants to know what happened afterwards. The totals
 * remain available in {@link OperatorCounts}.
 */
export interface LastForward {
  /** The delivery row's own status: `pending`, `delivered` or `failed`. A row
   * held because no target is configured is `pending` with `attempts: 0` — it
   * has not been tried, not failed. */
  status: string;
  /** Forward attempts spent so far; `0` on a row nothing has been tried on. */
  attempts: number;
  /** Epoch ms the batch was enqueued: when the event ARRIVED, never when it landed. */
  createdAt: number;
  /**
   * Epoch ms of the terminal transition, or null when the row has not finished
   * (queued, held for want of a target, or between retries). Null is a fact, not
   * a gap to fill: a reader that falls back to {@link LastForward.createdAt}
   * turns "queued 15 days ago" into "delivered 15 days ago" and states something
   * it does not know.
   */
  finishedAt: number | null;
  /** Why the last attempt failed, verbatim from `deliveries.last_error`. Null on
   * success, and on a row no attempt has been made against. */
  lastError: string | null;
  /** How long the subscriber took to answer the last attempt, in ms. Null on a row
   * no attempt has been made against; absent from a gateway that predates it. */
  durationMs?: number | null;
}

/** The subscriber's answer times: one sample per delivery row (its last attempt),
 * over the rows tried among the newest 50. */
export interface SubscriberLatency {
  p50Ms: number;
  p95Ms: number;
  samples: number;
}

/** Outbound-forwarding target as seen by the operator. The secret is NEVER exposed. */
export interface SubscriberConfig {
  url: string | null;
  hasSecret: boolean;
  /**
   * The newest delivery row, or null when nothing has ever been enqueued. It
   * rides this read instead of owning an RPC method of its own: inside the
   * Durable Object it is one primary-key-ordered `LIMIT 1`, which costs far less
   * than a second round-trip over the service binding.
   */
  lastForward: LastForward | null;
  /** Null when no attempt has been timed yet; absent from a gateway that predates it. */
  latency?: SubscriberLatency | null;
  /**
   * Set while the circuit breaker is open: after repeated timeouts, network
   * errors, 5xx or 429 answers, forwarding is paused until this epoch ms. From
   * then on a single delivery goes out as a probe, and the value stays set until
   * an answer closes the circuit. Null when closed; absent from a gateway that
   * predates it.
   */
  circuitOpenUntil?: number | null;
  /** Timeouts, network errors, 5xx and 429 answers in a row since the last answer. */
  consecutiveFailures?: number;
  /**
   * Where `url` and `hasSecret` come from: this WABA's own target, which overrides the
   * account's, or the account's. Null with no target. Absent from a gateway that predates it.
   */
  source?: "waba" | "account" | null;
  /**
   * Imported messages the subscriber did not take, and that wait for a retry (`GatewayApi.setAccountHistory`).
   * Absent from a gateway that predates it.
   */
  undeliveredHistory?: number;
}

/** An account the operator enabled as a platform. `returnOrigin` is where its connect sessions return, null until it sets one. */
export interface PlatformSettings {
  returnOrigin: string | null;
}

/** The account's forwarding target, used by every WABA without its own. The secret is NEVER exposed. */
export interface AccountWebhook {
  url: string | null;
  hasSecret: boolean;
  /** Whether the chat history imported with coexistence is forwarded too. Absent from a gateway that predates it. */
  history?: boolean;
  /**
   * Whether the account asked for Eccos's notices (`template_status` and the `waba_*` ones) besides
   * messages. A platform gets them whatever this says. Absent from a gateway that predates it.
   */
  notices?: boolean;
}

/**
 * Write the forwarding target.
 *
 * Every field states one intention and only one, because the console renders one
 * control per intention and an operator cannot undo a state that meant something
 * else than they read into it.
 *
 * `url`
 *  - a string — store it (https, no credentials, no private host);
 *  - `null` — REMOVE the target. Nothing is forwarded afterwards; new events are
 *    held in the queue rather than failed against a destination that is gone.
 *
 * `secret` — the HMAC key behind `x-eccos-signature`
 *  - omitted — keep whatever is stored. That is what an untouched password field
 *    means, and it is now the only thing it can mean;
 *  - a non-empty string — replace it. An empty string is REFUSED, not silently
 *    read as "keep": clearing has its own spelling, so the ambiguity is gone;
 *  - `null` — REMOVE it. Deliveries then forward unsigned.
 *
 * The two are independent on purpose. Removing a target keeps the secret, so
 * re-pointing at a receiver does not quietly change what that receiver must
 * verify; a caller that wants removal to forget everything says both out loud
 * (`{ url: null, secret: null }`).
 *
 * The secret VALUE never comes back out — see {@link SubscriberConfig}, where
 * `hasSecret` is its only trace. That is a stated property of the operator API
 * (`docs/threat-model.md`), not an omission.
 */
export interface SetSubscriberConfigInput {
  url: string | null;
  secret?: string | null;
}

/**
 * Write one WABA's own target. `messagesOnly` is a fact about that target: whatever listens there
 * takes every POST for a customer's message, so nothing else is sent to it. Every write states it:
 * absent or `false` clears it, and so does removing the target.
 */
export interface SetWabaSubscriberInput extends SetSubscriberConfigInput {
  messagesOnly?: boolean;
}

export type ResubscribeResult = { ok: true } | { ok: false; error: string };

/**
 * Outcome of removing a WABA from the account. `unsubscribed`: Meta accepted the
 * removal of this app's webhook subscription (best effort, never blocks the removal).
 * `provisioning`: an attempt holds the WABA right now; nothing changed.
 */
export type RemoveWabaResult =
  | { ok: true; phoneNumberIds: string[]; unsubscribed: boolean }
  | { ok: false; code: "not_found" | "provisioning" };

/**
 * Outcome of an operator-triggered provisioning re-check (eccos-lpk).
 *
 * Two layers, because "the attempt ran" and "the WABA is connected" are
 * different facts: `ok` reports that the account owns the WABA and the
 * reconciler ran, `status` is where the WABA stands afterwards, and `error` is
 * the saga's own reason when it is not `active` yet. A `pending` status with a
 * null error is the normal answer while an attempt is still backing off.
 */
export type ReconcileWabaResult =
  | { ok: true; status: ProvisioningStatus; error: string | null }
  /** `subscription_required`: a disconnected number cannot come back on the plan (`mayAddNumber`). */
  | { ok: false; error: string; code?: "subscription_required" };

/** Per-table effect counts of an erasure request — returned so the operator can
 * evidence the deletion towards the data subject / client. */
export interface ErasureCounts {
  inboundEventsDeleted: number;
  outboundMessagesDeleted: number;
  /** Delivery rows whose payload was rewritten (matching events removed) or fully redacted. */
  deliveriesRedacted: number;
  /** Pending delivery rows deleted because no events remained to forward. */
  deliveriesDeleted: number;
  /** Conversation messages to or from the number. */
  messagesDeleted: number;
  contactsDeleted: number;
}

/** `phone` echoes the key the match ran against: a number as digits only, or the BSUID. */
export type EraseByPhoneResult =
  | { ok: true; phone: string; counts: ErasureCounts }
  /** `retryable`: the erasure is safe to repeat and finishes the work left (media R2 refused). */
  | { ok: false; error: string; retryable?: true };

// --- Account resources (account-scoped operator surface) --------------------

export type { BillingStatus } from "./billing-status";

export interface AccountSummary {
  accountId: string;
  name: string;
  createdAt: number;
  billingStatus: BillingStatus;
  /** The gateway would register one more number now (`mayAddNumber`). */
  canAddNumber: boolean;
  /** Absent from an older gateway. */
  funnel?: AccountFunnel;
}

/**
 * Why a `setup` account pauses: `window_ended` once its 72 hours after activation
 * run out, `never_activated` 14 days after it connected without activating.
 */
/** `early_access_ended`: an operator-scheduled deadline, which replaces the funnel clock while set. */
export type PauseReason = "window_ended" | "never_activated" | "early_access_ended";

/**
 * Where an account stands in the pay-after-first-success funnel. Only an account
 * that connected its first number under the funnel has a clock; every time is
 * epoch milliseconds.
 */
export interface AccountFunnel {
  /** When it connected its first number; null for one that connected before the funnel. */
  connectedAt: number | null;
  /** First 2xx forward to its target, or first send of its own Meta delivered. */
  activatedAt: number | null;
  /** When the account pauses unless it pays (a `setup` timer or a scheduled end of early access); null when none runs. */
  pausesAt: number | null;
  /** Why it pauses at `pausesAt`, or why a timer paused it. */
  pauseReason: PauseReason | null;
  /** When the pause warning fell due (24h before the window ends, or day 12 without activation); null until then. A timer pause comes at least 24h after it. */
  warningDueAt: number | null;
}

/** Billing state of one account. The ids belong to the billing provider; the gateway only stores them. */
export interface AccountBilling {
  billingStatus: BillingStatus;
  /** The status is stored on the account, not inherited from CONNECT_POLICY_DEFAULT. */
  explicitStatus: boolean;
  customerId: string | null;
  subscriptionId: string | null;
}

export interface AccountBillingInput {
  billingStatus: BillingStatus;
  /** Omitted keeps the stored id. */
  customerId?: string;
  /** Omitted keeps the stored id; null clears it. */
  subscriptionId?: string | null;
  /** Write only while the stored subscription id is still this one. */
  ifSubscriptionId?: string | null;
}

/** One account with a stored subscription. `billableNumbers` counts phones on active WABAs. */
export interface BilledAccount {
  accountId: string;
  subscriptionId: string;
  billableNumbers: number;
}

export interface AccountKeyResource {
  keyId: string;
  label: string | null;
  createdAt: number;
  revokedAt: number | null;
}

/** A freshly issued account key. `apiKey` exists only in this value: the gateway
 * stores its hash and can never return it again. */
export interface IssuedApiKey {
  keyId: string;
  apiKey: string;
}

export interface AccountPhoneResource {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
}

/** `disconnected`: the WABA was active, then Meta removed Eccos's access to it or the WABA is gone. */
export type ProvisioningStatus = "pending" | "active" | "failed" | "disconnected";

/**
 * Why a WABA is `disconnected`. The first four come from Meta's `account_update`
 * webhook; the next three from the daily Graph read failing twice in a row;
 * `coexistence_lapsed` when every registered number dropped off the Cloud API twice in a row.
 */
export type WabaDisconnectReason =
  | "account_deleted"
  | "partner_removed"
  | "app_uninstalled"
  | "account_disabled"
  | "not_found"
  | "token_invalid"
  | "no_permission"
  | "coexistence_lapsed";

/** Present only while the WABA is `disconnected`. `at` is Unix ms. */
export interface WabaDisconnection {
  reason: WabaDisconnectReason;
  at: number;
}

/** How a WABA was onboarded: `coexistence` is the WhatsApp Business app flow. */
export type WabaOnboardingType = "standard" | "coexistence";

/**
 * Where a WABA stands on the synchronisation Meta requires after a WhatsApp
 * Business app (coexistence) onboarding.
 *
 * - `not_applicable` — not a coexistence onboarding; nothing is owed.
 * - `pending` — owed, not yet initiated, window still open.
 * - `initiated` — contacts and message history have both been requested.
 * - `unconfirmed` — a request was issued and Meta never confirmed it. Terminal:
 *   each sync is allowed once, so it cannot be safely retried.
 * - `unavailable` — every sync is settled and at least one was refused: already
 *   performed, history sharing off, or a permission error an operator recorded. Terminal, and not a failure;
 *   `error` says which sync and why.
 * - `not_coexistence` — Eccos recorded a coexistence onboarding and Meta reports
 *   the number is not one, so nothing was issued. Terminal, and not a failure.
 * - `expired` — the 24-hour window closed with the history sync not initiated.
 *   Terminal: Meta's remedy is offboarding the customer.
 */
export type CoexistenceSyncStatus =
  | "not_applicable"
  | "pending"
  | "initiated"
  | "unconfirmed"
  | "unavailable"
  | "not_coexistence"
  | "expired";

/**
 * Coexistence obligations of one WABA as the console sees them.
 *
 * `onboardingType` is what Eccos *asked* Meta for; `verifiedOnboardingType` is
 * what Meta reported the number actually is, read back from the phone number
 * itself, or null while it has not been established. The two disagreeing is the
 * case the console has to be able to show, because the syncs are then never
 * issued — deliberately, and once only ever.
 */
export interface CoexistenceResource {
  onboardingType: WabaOnboardingType;
  verifiedOnboardingType: WabaOnboardingType | null;
  status: CoexistenceSyncStatus;
  /** Epoch ms by which message history must have been initiated; null when nothing is owed. */
  deadlineAt: number | null;
  contactsStartedAt: number | null;
  /**
   * Meta's request id for the sync, or a placeholder: `accepted` when Meta
   * confirmed without one, `unavailable:<reason>` (then `|<Meta's code and message>`) when it refused the sync.
   */
  contactsRequestId: string | null;
  historyStartedAt: number | null;
  /** Same shape as `contactsRequestId`. */
  historyRequestId: string | null;
  /** Why the sync step did not complete, in words meant for an operator. */
  error: string | null;
}

/** The business portfolio that owns a WABA, as Meta last reported it (`owner_business_info`). */
export interface OwnerBusiness {
  id: string;
  name: string | null;
}

export interface AccountWabaResource {
  accountId: string;
  wabaId: string;
  callbackUrl: string | null;
  createdAt: number;
  provisionedAt: number | null;
  /** When its last successful connection finished, a reconnect of an active WABA included. Absent from an older gateway. */
  lastConnectedAt?: number | null;
  status: ProvisioningStatus;
  provisioningError: string | null;
  /** The platform's own id for this WABA, set once through `PATCH /v1/wabas/{wabaId}`. */
  reference: string | null;
  /** Unix ms of the Meta token's expiry as last read: 0 never expires, null never read. */
  tokenExpiresAt: number | null;
  phones: Omit<AccountPhoneResource, "wabaId">[];
  /** Coexistence state (eccos-vss). Already travelled over the binding before it
   * was declared here; declaring it is what lets the console read it. */
  coexistence: CoexistenceResource;
  disconnection: WabaDisconnection | null;
  readiness: WabaReadiness;
  capabilities: WabaCapabilities;
  /** Where its billing is fixed; null until read from Meta, absent from an older gateway. */
  ownerBusiness?: OwnerBusiness | null;
}

/** Whether Meta lets this number send, as Eccos last saw it: `verified` only once Meta
 * delivered one of its own sends, `blocked` after an account or billing refusal. */
export type SendState = "unverified" | "verified" | "blocked";

/** Why a broadcast or scheduled send cannot start: bulk sending needs a `verified` number. */
export type BulkSendRefusal = "send_not_verified" | "send_blocked";

/** Why the WABA's broadcasts and scheduled sends are paused: a number Meta rates RED, or Meta's error 368. */
export type BulkPauseReason = "quality_red" | "meta_368";

/** While set, new broadcasts and scheduled sends are refused (`bulk_paused`) and running ones wait. */
export interface BulkPause {
  reason: BulkPauseReason;
  /** Unix ms. */
  at: number;
}

/** One number as the daily Meta check last read it. */
export interface PhoneQuality {
  phoneNumberId: string;
  /** Meta's `quality_rating`: `GREEN`, `YELLOW`, `RED` or `UNKNOWN`; null when Meta gave none. */
  rating: string | null;
  /** Meta's `whatsapp_business_manager_messaging_limit`, the portfolio's tier (`TIER_250`...); null when Meta gave none. */
  limit: string | null;
  /** Unix ms of the read. */
  updatedAt: number;
  /** Meta's phone `status` (e.g. `CONNECTED`, `DISCONNECTED`), when read. */
  status?: string | null;
  /** Meta's `platform_type` (e.g. `CLOUD_API`, `ON_PREMISE`), when read. */
  platformType?: string | null;
  /** Meta's `is_on_biz_app`, when read. */
  isOnBizApp?: boolean | null;
}

/** Why a WABA is not set up, as `GET /v1/wabas` states it. `setup_failed` covers every other cause. */
export type ProvisioningReason =
  | "awaiting_phone_number"
  | "meta_subscription_failed"
  | "coexistence_failed"
  | "coexistence_expired"
  | "coexistence_unconfirmed"
  | "reconnect_required"
  | "setup_failed";

/** A WABA as `GET /v1/wabas` lists it. */
export interface PlatformWaba {
  wabaId: string;
  reference: string | null;
  status: ProvisioningStatus;
  /** Present only while Eccos suspends this WABA: it receives, but cannot send. */
  suspended?: true;
  reason?: WabaDisconnectReason | ProvisioningReason;
  sessionId?: string;
  phones: Omit<AccountPhoneResource, "wabaId">[];
}

/** `PATCH /v1/wabas/{wabaId}`: a reference is set once; the same one again changes nothing. */
export type SetWabaReferenceResult =
  | { ok: true; waba: PlatformWaba }
  | { ok: false; code: "invalid_reference" | "not_found" | "reference_conflict" };

/** `POST /v1/connect-sessions`. `connect_unconfigured` carries the operator's configuration error. */
export type ConnectSessionResult =
  | { ok: true; url: string; sessionId: string; expiresAt: number }
  | {
      ok: false;
      code: "invalid_reference" | "return_url_not_allowed" | "return_origin_not_set" | "platform_not_enabled" | "account_suspended";
    }
  | { ok: false; code: "connect_unconfigured"; detail: string };

/** `GET /v1/wabas/{wabaId}/health`'s reasons: the relay's, then the connection's, the suspensions', the account's billing's, the bulk pause's and the target's. */
export type WabaHealthReason =
  | HealthReason
  | "setting_up"
  | "not_connected"
  | "account_suspended"
  | "waba_suspended"
  | "forwarding_held"
  | "bulk_paused"
  | "no_target";

/** Why the newest forward failed, as a short code: the stored sentence stays internal. */
export type ForwardError = "http_error" | "timeout" | "unreachable";

/** `GET /v1/wabas/{wabaId}/health`, from stored state only. Never a URL or a secret. */
export interface WabaHealthReport {
  wabaId: string;
  health: Health;
  reason: WabaHealthReason | null;
  status: ProvisioningStatus;
  /** Where its events go: its own webhook, the account's, or nowhere. */
  target: "waba" | "account" | null;
  lastForward: {
    status: string;
    ok: boolean;
    queuedAt: number;
    finishedAt: number | null;
    httpStatus: number | null;
    error: ForwardError | null;
  } | null;
  held: number;
  sendState: SendState;
  blockCode: string | null;
  bulkPause: BulkPause | null;
  quality: PhoneQuality[] | null;
}

/** The connection status first, then whether the number may send. */
export type WabaReadiness = "pending" | "failed" | "disconnected" | "send_blocked" | "send_unverified" | "ready";

/** What Eccos has seen this number do. `import` restates `coexistence` in one word. */
export interface WabaCapabilities {
  receive: { status: "unverified" | "verified"; verifiedAt: number | null };
  send: {
    status: SendState;
    /** Unix ms of the last change; null when it has not changed since the number connected. */
    changedAt: number | null;
    /** Meta's code that blocked it (`10`, `2593184`, `131042`, `131031` or `368`), null otherwise. */
    blockCode: string | null;
    /** A coexistence sync was refused with a permission error: sending may be refused too. */
    suspect: boolean;
  };
  import: "not_applicable" | "pending" | "imported" | "partial" | "not_imported";
}

/** Enumeration of an account's durable resources as seen by the operator.
 * Credentials are never exposed (no API-key hashes, no Meta tokens). */
export interface AccountResources {
  account: AccountSummary | null;
  keys: AccountKeyResource[];
  wabas: AccountWabaResource[];
  phones: AccountPhoneResource[];
}

/** What the console needs to scope a request to an organization: the linked
 * account and its credential-free resources, resolved in one control-plane hop. */
export interface OrganizationAccountContext {
  accountId: string;
  resources: AccountResources;
}

/** Organization-scoped read selector. `organizationId` is the one the console's
 * auth layer validated; the gateway resolves the account and enforces WABA
 * ownership itself with `selectWaba` (`@eccos/gateway-contract/select-waba`). */
export interface ScopedOrg {
  organizationId: string;
  wabaId?: string;
  /** Refuse a WABA the account does not own instead of falling back. */
  rejectUnknown?: boolean;
  /** Defaults to `"active"`. */
  mode?: "active" | "any";
}

/** A read result plus the scope the gateway resolved for it. */
export interface ScopedRead<T> {
  scope: { accountId: string; wabaId: string; resources: AccountResources };
  data: T;
}

export interface ConnectStartResult {
  url: string;
  state: string;
  expiresAt: number;
}

/**
 * Why Embedded Signup did not connect a number, as carried back to the console
 * in the return URL. Only this closed vocabulary travels in the query string —
 * a raw Graph error message never lands in browser history. The console owns
 * the operator-facing wording for each code.
 */
export type ConnectFailureCode =
  /** The OAuth state expired or did not match; nothing was exchanged. */
  | "state"
  /** Meta ended the flow without a code (operator cancelled, or app denied). */
  | "denied"
  /** Every candidate WABA already belongs to a different Eccos account. */
  | "owned"
  /** The Meta login exposed no WhatsApp Business Account at all. */
  | "no_waba"
  /** The account may not add numbers; nothing new was registered. */
  | "subscription_required"
  /** Anything else, including Graph failures during the exchange. */
  | "failed";

/**
 * Query parameters the gateway sets on the console return URL. Success is
 * silent: the console shows the connected numbers in its own table, so only a
 * failure or a partial result carries a parameter.
 */
export interface ConnectReturnParams {
  connectError?: ConnectFailureCode;
  /** WABAs the token could see that belong to another account and were skipped. */
  connectSkipped?: number;
}

/** One phone number a completed Embedded Signup handoff connected. */
export interface ConnectedPhoneResource {
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string;
}

/**
 * Outcome of exchanging an Embedded Signup authorization code and registering
 * everything it unlocked.
 *
 * Shared by both entry points: the gateway's own `POST /connect/exchange` and
 * the dashboard's JavaScript-SDK page, which posts the code to a server
 * function that forwards it over this binding — so the browser never holds an
 * account API key.
 */
export type ConnectExchangeResult =
  | {
      ok: true;
      waba_id: string;
      /** Empty when the flow completed without a business phone number (v4). */
      phone_number_id: string;
      display_phone_number: string;
      connected: ConnectedPhoneResource[];
      status: ProvisioningStatus;
      /** WABAs the token could see but that belong to another account. */
      warnings?: string[];
      /** Some numbers were new and the account may not add numbers; they were left out. */
      subscriptionRequired?: true;
    }
  | {
      ok: false;
      error: string;
      code: ConnectFailureCode;
      /** The failure came after registrations were written: something may be connected, so a retry is not safe. */
      partial?: true;
      /**
       * With `owned`: the organizations that hold the WABA. Other customers'
       * ids, so the console server keeps only the ones the user belongs to and
       * never sends these to the browser.
       */
      ownerOrganizationIds?: string[];
    };

/**
 * Where a workspace's connection link stands, for the admin who made it.
 * `unconfirmed`: an exchange broke off where it may already have registered
 * something, so the link is spent and Numbers holds the truth.
 */
export type ConnectLinkState = "pending" | "opened" | "connected" | "unconfirmed" | "expired";

export interface ConnectLinkSummary {
  state: ConnectLinkState;
  expiresAt: number;
  /** The number the link connected, once it has. */
  connectedPhone: string | null;
  creatorUserId: string;
}

/** The raw token exists only here: the gateway keeps its hash. */
export interface IssuedConnectLink {
  token: string;
  expiresAt: number;
}

/** What a link token resolves to. Only `active` may start or finish a connection. */
export interface ConnectLinkGrant {
  /** Names the link to the gateway and in idempotency keys. It cannot open the link, and never reaches a browser. */
  linkId: string;
  accountId: string;
  organizationId: string;
  creatorUserId: string;
  state: "active" | "expired" | "used" | "revoked";
  /** The account would register one more number now. */
  canAddNumber: boolean;
}

/** A link taken for one exchange. `claimId` is null when the link is not active: nothing was taken. */
export interface ConnectLinkClaim {
  grant: ConnectLinkGrant;
  claimId: string | null;
}

/** How a claimed exchange ended. */
export type ConnectLinkSettlement =
  | { kind: "connected"; phone: string | null }
  | { kind: "failed"; code: ConnectFailureCode }
  /** The exchange broke off where a registration may already have run. */
  | { kind: "unknown" }
  /** Nothing was attempted. */
  | { kind: "released" };

export interface ConnectLinkSettled {
  /** Whether the link's creator should be told about this outcome. */
  notify: boolean;
  /** Where the link stands after it. */
  state: ConnectLinkState | "revoked";
}

/** A live connect session's link, as the console's connect page opens it: the state is the capability. */
export interface ConnectSessionGrant {
  accountId: string;
  organizationId: string;
  /** The account would register one more number now. */
  canAddNumber: boolean;
  /** The platform's return URL for a customer who gives up (`connectError=denied`); null once it no longer returns. */
  back: string | null;
}

/** An exchange under a connect session, and where its browser goes next. */
export interface ConnectSessionExchange {
  /** Never carries `ownerOrganizationIds`: the session's customer is not a member of anything. */
  result: ConnectExchangeResult;
  /** The platform's return URL with the session and the outcome; null once it no longer returns. */
  back: string | null;
}

/** What a secret claim mints when it is redeemed. */
export type SecretClaimRequest = { kind: "api_key"; label?: string } | { kind: "subscriber_secret"; wabaId: string };

/** Who asked for a claim: the user and the OAuth client (an id or a client metadata URL). */
export interface SecretClaimCreator {
  userId: string;
  clientId: string;
}

/** The raw token exists only here: the gateway keeps its hash. `claimId` names the claim without opening it. */
export interface IssuedSecretClaim {
  claimId: string;
  token: string;
  expiresAt: number;
}

interface SecretClaimBase {
  claimId: string;
  accountId: string;
  organizationId: string;
  creatorUserId: string;
  clientId: string;
  createdAt: number;
  expiresAt: number;
}

/** A pending claim: nothing it mints exists yet. */
export type SecretClaim = SecretClaimBase &
  ({ kind: "api_key"; label: string | null } | { kind: "subscriber_secret"; wabaId: string });

/** A spent claim and the secret it minted. The secret exists only in this value. */
export type RedeemedSecretClaim =
  | { claim: SecretClaim & { kind: "api_key" }; keyId: string; secret: string }
  | { claim: SecretClaim & { kind: "subscriber_secret" }; secret: string };

/**
 * Why a known token mints nothing.
 * - `gone`: already claimed or expired (410), or the claim no longer resolves.
 * - `cancelled`: superseded by a newer secret or a newer claim for the same WABA.
 * - `write_failed`: nothing changed and the previous secret is still in force; create a new claim.
 */
export type SecretClaimRefusal = "gone" | "cancelled" | "write_failed";

/**
 * One WhatsApp Business Account a pasted token can reach, offered to the
 * operator as a choice.
 *
 * Returned ONLY with {@link ManualConnectFailureCode} `multiple`, and nothing
 * is registered when it is: a system-user token can see every WABA a business
 * manages, and registering all of them on one paste would mass-attach an
 * agency's clients. Ambiguity is answered with a question, not a guess.
 */
export interface TokenWabaCandidate {
  wabaId: string;
  phones: Omit<AccountPhoneResource, "wabaId">[];
}

/**
 * Why a pasted Meta token did not connect a number, in the console's closed
 * vocabulary (same design as {@link ConnectFailureCode}; raw Graph errors never
 * drive UI).
 *
 * Deliberately a SEPARATE vocabulary rather than a widened
 * `ConnectFailureCode`: that one also travels in the Embedded Signup return
 * URL's query string, and a code that can never appear there does not belong
 * in it.
 */
export type ManualConnectFailureCode =
  /**
   * Meta says this token was issued by another app, so this deployment cannot
   * introspect it — and therefore cannot trust it. The remedy is Embedded
   * Signup, which is how a business connects a WABA it owns.
   */
  | "foreign_app"
  /** An own-app token that Meta reports expired or revoked. Paste a fresh one. */
  | "invalid_token"
  /**
   * Nothing was named and discovery found nothing: the token's `debug_token`
   * answer listed no WhatsApp Business Account (Meta returns
   * `granular_scopes[].target_ids` nullable, and a System User token routinely
   * comes back without it), or every listed one had no phone number. Nothing
   * was registered. This is a QUESTION, not a verdict: the console answers it
   * by asking for the WABA id, which then seeds discovery directly. Returned
   * only when no `wabaId` was supplied — a named WABA always resolves to
   * `no_access`, `no_phone`, `owned`, success, or `failed`.
   */
  | "no_waba"
  /**
   * Meta refused to let this token read the WABA the operator named
   * (`GET /<waba_id>/phone_numbers` answered 4xx). Covers a mistyped id and a
   * WABA not assigned to the token's system user alike: Graph answers both
   * with the same "does not exist or cannot be loaded" refusal, so the console
   * names both remedies. `detail` carries Meta's sentence. Nothing registered.
   */
  | "no_access"
  /**
   * Meta let this token read the named WABA and it has no phone number.
   * Nothing to register — the same rule discovery applies to an unnamed one —
   * but distinguished from `no_waba` so the console does not ask for the id
   * it was just given.
   */
  | "no_phone"
  /** The token reaches several WABAs and none was chosen; nothing was registered. */
  | "multiple"
  /** The chosen WABA already belongs to a different Eccos account. */
  | "owned"
  /** The account may not add numbers; nothing new was registered. */
  | "subscription_required"
  /** Anything else, including Graph failures during discovery or registration. */
  | "failed";

/**
 * Outcome of connecting a WABA from a token the operator pasted (eccos-up9).
 *
 * The success branch mirrors {@link ConnectExchangeResult}'s: the same
 * registration path produced it, so the console renders both the same way. The
 * failure branch carries the closed code plus, for `multiple`, the choice that
 * resolves it.
 *
 * The pasted token is NEVER part of this shape — not echoed, not fingerprinted,
 * not summarised. It goes in and only identifiers come back.
 */
export type ManualConnectResult =
  | {
      ok: true;
      waba_id: string;
      phone_number_id: string;
      display_phone_number: string;
      connected: ConnectedPhoneResource[];
      status: ProvisioningStatus;
      /** WABAs the token could see but that belong to another account. */
      warnings?: string[];
      /** Some numbers were new and the account may not add numbers; they were left out. */
      subscriptionRequired?: true;
    }
  | {
      ok: false;
      code: ManualConnectFailureCode;
      /** Meta's own sentence where it explains (for `no_access`, the refusal it
       * answered the read with); never a discriminator. */
      detail: string | null;
      /** The WABAs to choose between. Present only for `multiple`. */
      candidates?: TokenWabaCandidate[];
    };

/** One variable's fill for a DYNAMIC URL button, at send time. */
export interface ButtonUrlParam {
  /** 0-based slot of the URL button in the template's BUTTONS component. */
  index: number;
  /** Substitution for the placeholder (`{{n}}`) inside that button's URL. */
  text: string;
  /** A NAMED template's placeholder name (`order_id` for `{{order_id}}`), sent
   * as `parameter_name`. Absent for a positional `{{1}}`. */
  parameterName?: string;
}

/**
 * One console-originated template send (the "Send test" sheet).
 *
 * Deliberately NOT a generic "send any Meta body over the binding": the gateway
 * builds the Meta message itself from these validated fields, so a compromised
 * console session can only ever produce a template send, never a freeform spam
 * pipe. Widening this shape is a security decision, not a convenience one.
 */
/**
 * Where a send came from, stored on its outbound row for the operator's usage read
 * (`bun run ops:usage`). Never sent to Meta nor forwarded.
 */
export type OutboundSource = "api" | "console_reply" | "console_test" | "mcp" | "broadcast" | "scheduled";

export interface SendTemplateTestInput {
  wabaId: string;
  phoneNumberId: string;
  /** A phone number as digits only (the console normalizes before it ever reaches
   * the binding), or a BSUID (`US.1349…`), which the gateway sends as Meta's `recipient`. */
  to: string;
  templateName: string;
  languageCode: string;
  /** Positional {{1}}..{{n}} body values, in order. */
  bodyParams?: string[];
  /** A NAMED template's body values by parameter name (`{ customer_name: "Ana" }`);
   * each is sent with its `parameter_name`. Never together with `bodyParams`. */
  bodyValues?: Record<string, string>;
  /** One entry per DYNAMIC URL button the template carries. `index` is the
   * 0-based slot of that URL button in the template's BUTTONS component;
   * `text` fills its `{{n}}` placeholder. Typed only, never a passthrough:
   * the gateway builds Meta's button payload itself, so a compromised
   * console session can still only produce a template send, never a
   * freeform component. Widening this shape is a security decision, not a
   * convenience one. */
  buttonParams?: ButtonUrlParam[];
  /** The asset for a template whose HEADER is IMAGE, VIDEO or DOCUMENT.
   * Required for such a template and forbidden for any other: Meta answers
   * 132000 either way round.
   *
   * Typed like {@link buttonParams} and for the same reason — a closed set of
   * formats and one https link or uploaded file, never a passthrough component.
   * `link` is a public URL that **Meta** fetches at send time. Eccos never
   * dereferences it, so there is no request Eccos can be talked into making on
   * someone's behalf. */
  headerMedia?: TemplateHeaderMedia;
  /** One per send intent: a retry with the same key never sends twice (24 h). */
  idempotencyKey?: string;
  /** `mcp` for the MCP server. Absent means `console_test`. */
  source?: "mcp";
}

/** The header formats the console can fill from a link. LOCATION is not one of
 * them: it carries latitude/longitude/name/address rather than an asset. */
export type TemplateHeaderMediaFormat = "image" | "video" | "document";

export type TemplateHeaderMedia =
  /** Public `https://` URL. Fetched by Meta, never by Eccos. */
  | { format: TemplateHeaderMediaFormat; link: string }
  /** From {@link GatewayApi.uploadHeaderMedia}, for the same number. `filename` is what a document shows in the chat. */
  | { format: TemplateHeaderMediaFormat; id: string; filename?: string };

/**
 * Closed failure vocabulary for a test send — the console owns the wording per
 * code (same design as {@link ConnectFailureCode}; raw Graph errors never drive
 * UI). An unmapped Graph code degrades to `graph`, which is legible rather than
 * wrong.
 */
export type SendTestFailureCode =
  /** The account's billing status refuses sends (closed or paused); Meta was never called. */
  | "subscription_required"
  /** The operator suspended the account; Meta was never called. */
  | "account_suspended"
  /** The operator suspended this WABA alone; Meta was never called. */
  | "waba_suspended"
  /** Eccos' own limiter refused; Meta was never called. */
  | "rate_limited"
  /** The requested phone is not registered on the WABA. */
  | "no_phone"
  /** Graph 131030 — the Cloud API test number's recipient allowlist. */
  | "recipient_not_allowlisted"
  /** Graph 132001 — no approved translation for this name + language. */
  | "template_not_found"
  /** Graph 132000 — the template expects different parameters. */
  | "parameter_mismatch"
  /** An earlier request with the same idempotency key has not settled, or its outcome is unknown; nothing was sent now. */
  | "in_progress"
  /** No answer from Meta (network, timeout, 5xx): the message may have been sent. The key stays pending. */
  | "unknown"
  /** The idempotency key was already used for a different message; nothing was sent. */
  | "key_reused"
  /** Anything else; `detail` carries Meta's own message text. */
  | "graph";

export type SendTemplateTestResult =
  | { ok: true; messageId: string; sendState?: SendState }
  | { ok: false; code: SendTestFailureCode; detail: string | null };

/**
 * One free-text message from the console's conversation composer.
 *
 * Only ever sent inside the customer service window (24 h after their last
 * inbound message); outside it Meta refuses with 131047 and the console offers
 * a template instead. The gateway builds the Meta body itself, a plain `text`
 * message and nothing else, so no caller can smuggle another message type
 * through this door.
 */
export interface SendTextInput {
  wabaId: string;
  phoneNumberId: string;
  /** A phone number as digits only (the console normalizes before it ever reaches
   * the binding), or a BSUID (`US.1349…`), which the gateway sends as Meta's `recipient`. */
  to: string;
  /** 1 to 4096 characters, Meta's own body ceiling. */
  text: string;
  /** The id (wamid) of the message this one quotes, sent as Meta's `context`. */
  replyToMessageId?: string;
  /** One per send intent: a retry with the same key never sends twice (24 h). */
  idempotencyKey?: string;
  /** A test send, not a reply. Absent means `console_reply`. */
  source?: "console_test";
}

/**
 * One emoji reaction from the conversation, sent to a message in the thread.
 * An empty `emoji` removes the business's reaction, as it does in WhatsApp.
 */
export interface SendReactionInput {
  wabaId: string;
  phoneNumberId: string;
  /** Digits for a phone number, or a BSUID, as {@link SendTextInput.to}. */
  to: string;
  /** The id (wamid) of the message reacted to. */
  messageId: string;
  /** One emoji, or "" to remove the reaction. */
  emoji: string;
  /** One per send intent, as {@link SendTextInput.idempotencyKey}. */
  idempotencyKey?: string;
}

/** Closed failure vocabulary for a free-text send. Same design as {@link SendTestFailureCode}. */
export type SendTextFailureCode =
  /** The account's billing status refuses sends (closed or paused); Meta was never called. */
  | "subscription_required"
  /** The operator suspended the account; Meta was never called. */
  | "account_suspended"
  /** The operator suspended this WABA alone; Meta was never called. */
  | "waba_suspended"
  /** Eccos' own limiter refused; Meta was never called. */
  | "rate_limited"
  /** The requested phone is not registered on the WABA. */
  | "no_phone"
  /** Graph 131047 — the 24-hour customer service window is closed; only a template can be sent. */
  | "window_closed"
  /** An earlier request with the same idempotency key has not settled, or its outcome is unknown; nothing was sent now. */
  | "in_progress"
  /** No answer from Meta (network, timeout, 5xx): the message may have been sent. The key stays pending. */
  | "unknown"
  /** The idempotency key was already used for a different message; nothing was sent. */
  | "key_reused"
  /** Graph 131030 — the Cloud API test number's recipient allowlist. */
  | "recipient_not_allowlisted"
  /** Anything else; `detail` carries Meta's own message text. */
  | "graph";

export type SendTextResult =
  | { ok: true; messageId: string; sendState?: SendState }
  | { ok: false; code: SendTextFailureCode; detail: string | null };

/** A media header with its review sample: a handle from {@link GatewayApi.uploadTemplateSample}, or
 * the sample a template of the same WABA already has, which the gateway copies. */
export type TemplateHeaderInput =
  | { format: TemplateHeaderMediaFormat; handle: string }
  | { format: TemplateHeaderMediaFormat; sampleOf: { name: string; language: string } };

export interface UploadTemplateSampleInput {
  wabaId: string;
  format: TemplateHeaderMediaFormat;
  mimeType: string;
  bytes: ArrayBuffer;
}

/** `detail` is null when Meta did not answer. */
export type UploadTemplateSampleResult = { ok: true; handle: string } | { ok: false; detail: string | null };

/**
 * One console-authored message template (the "New template" sheet).
 *
 * Narrow for the same reason as {@link SendTemplateTestInput}: the gateway
 * builds the Graph `components[]` itself from these validated fields, so a
 * compromised console session can only ever author an optional media header, a
 * body, an optional static footer, and up to three URL buttons with their
 * example URLs — never a quick-reply, an OTP, a carousel or an authentication
 * template. Widening this shape is a security decision,
 * not a convenience one.
 *
 * The scope is also the intersection with what the console can SEND: every
 * draft this accepts must come back from Meta as a row `analyzeTemplate`
 * classifies `ready`, or the console would author templates its own "Send test"
 * sheet refuses.
 */
export interface UploadHeaderMediaInput extends UploadTemplateSampleInput {
  /** The number that will send it. */
  phoneNumberId: string;
}

/** Meta keeps the file 30 days (`HEADER_MEDIA_DAYS`). `detail` is null when Meta did not answer;
 * `code` says why this account may not send, and nothing was uploaded. */
export type UploadHeaderMediaResult =
  | { ok: true; id: string }
  | { ok: false; detail: string | null; code?: "account_suspended" | "waba_suspended" | "subscription_required" };

export interface CreateTemplateInput {
  wabaId: string;
  /** Meta's charset: `^[a-z0-9_]{1,512}$`. Names are unique per name+language. */
  name: string;
  /** `en` / `es` / `en_US` / `pt_BR`. */
  language: string;
  /** AUTHENTICATION is deliberately absent: it is preset content plus OTP
   * buttons, a different creation shape entirely. */
  category: "MARKETING" | "UTILITY";
  header?: TemplateHeaderInput;
  /** 1..1024 characters, positional `{{1}}..{{n}}` placeholders only. */
  bodyText: string;
  /** One example value per `{{n}}`, in order. Meta requires an example for
   * every parameter, and they are what its reviewers read. */
  bodyExamples?: string[];
  /** Static footer shown under the body. Text only — no placeholders. */
  footerText?: string;
  /** URL buttons only, in order (one `BUTTONS` component, at most three).
   * A URL that carries a `{{n}}` placeholder is dynamic and REQUIRES
   * `exampleUrl`; a static URL needs no example. */
  buttons?: { text: string; url: string; exampleUrl?: string }[];
}

/**
 * Closed failure vocabulary for a refused template creation — the console owns
 * the wording per code (same design as {@link SendTestFailureCode}; raw Graph
 * errors never drive UI).
 */
export type CreateTemplateFailureCode =
  /** Graph 100 / subcode 2388024 — this name already exists for this language.
   * The 30-day post-deletion name lock also lands here. */
  | "name_taken"
  /** Graph 100 without a matching subcode — Meta refused the shape. */
  | "invalid"
  /** Graph 80008 — Meta is rate-limiting template creation for this account. */
  | "rate_limited"
  /** The header's `sampleOf` sample could not be read back from Meta: it needs a new file. */
  | "sample_unavailable"
  /** Anything else; `detail` carries Meta's own message text. */
  | "graph";

/**
 * `status` and `category` are plain strings, not enums: they are Meta's answer,
 * not the console's request. Creation returns `PENDING`, and the returned
 * category may DIFFER from the one asked for — Meta recategorises on its own
 * (`allow_category_change` is now the default behaviour), and the console says
 * so rather than pretending it got what it asked for.
 */
export type CreateTemplateResult =
  | { ok: true; id: string; status: string; category: string }
  | { ok: false; code: CreateTemplateFailureCode; detail: string | null };

/**
 * Replace the content of one template ("Edit").
 *
 * The same narrow content as {@link CreateTemplateInput}, for the same reason:
 * the gateway builds the Graph `components[]` itself. `name` and `language`
 * cannot change (Meta does not allow it); they identify the translation, and
 * the gateway checks that `templateId` is that translation on this WABA before
 * editing, because Meta's edit call is addressed to the template id alone.
 */
export interface EditTemplateInput extends Omit<CreateTemplateInput, "category"> {
  /** Graph template id (`hsm_id`), digits only. */
  templateId: string;
  /** Omit to keep the category. Meta refuses a category change on an APPROVED template. */
  category?: CreateTemplateInput["category"];
}

export type EditTemplateFailureCode =
  /** No translation with this id, name and language exists on this WABA. */
  | "not_found"
  /** Graph 100 — Meta refused the shape, or the template cannot be edited in its current status. */
  | "invalid"
  /** Graph 80008 — Meta is rate-limiting template management for this account. */
  | "rate_limited"
  /** See {@link CreateTemplateFailureCode}. */
  | "sample_unavailable"
  /** Anything else, including Meta's edit allowance; `detail` carries Meta's own message text. */
  | "graph";

export type EditTemplateResult =
  | { ok: true }
  | { ok: false; code: EditTemplateFailureCode; detail: string | null };

/**
 * Delete ONE translation of a template.
 *
 * `templateId` (Meta's `hsm_id`) is required, never a bare name: the name-only
 * form of Meta's DELETE removes **every language** of that template, and the
 * row the operator clicked is one name+language pair. The button must do what
 * the row shows.
 */
export interface DeleteTemplateInput {
  wabaId: string;
  name: string;
  /** Graph template id (`hsm_id`), digits only. */
  templateId: string;
}

export type DeleteTemplateResult =
  | { ok: true }
  | { ok: false; code: "graph"; detail: string | null };

/** A webhook batch held while its WABA was not active yet; `events` is the raw JSON array. */
export interface HeldWebhookRow {
  id: number;
  phone_number_id: string | null;
  events: string;
  event_count: number;
  held_at: number;
}

export interface GatewayExport {
  inbound: InboundRow[];
  outbound: OutboundRow[];
  deliveries: DeliveryRecord[];
  messages: MessageRecord[];
  contacts: ContactRecord[];
  held: HeldWebhookRow[];
  customerIds: CustomerIdRecord[];
  config: Record<string, string>;
}

/** A byte range of a stored object: `offset` (and `length`, else to the end), or the last `suffix` bytes. */
export type MediaRange = { offset: number; length?: number } | { suffix: number };

/** Names one stored media object: the WABA it belongs to, its Meta media id, and an optional byte range. */
export interface MediaRequest {
  wabaId: string;
  mediaId: string;
  range?: MediaRange;
}

/** A stored media object, streamed. The body is a read-once stream: the caller owns it.
 * `size` is the whole object; `range` is set when the body is only that part of it. */
export interface MediaObject {
  body: ReadableStream<Uint8Array>;
  contentType: string;
  size: number;
  range?: { offset: number; length: number };
}

/** `relay` keeps no conversation, contact or media: events are forwarded and sends go out. */
export type StorageMode = "full" | "relay";

export interface StorageModeState {
  mode: StorageMode;
  /** `pending` until every WABA has deleted what relay-only does not keep. */
  purge: "done" | "pending";
}

export interface StorageModePreview {
  scheduledSends: number;
  runningBroadcasts: number;
}

export interface GatewayApi {
  /** Every method requires the owning account's id: the gateway is unconditionally
   * account-scoped and fails closed when the WABA is not owned by the account. */
  getStatus(wabaId: string, accountId: string): Promise<GatewayStatus>;
  getConfig(wabaId: string, accountId: string): Promise<Record<string, string>>;
  listInbound(opts: InboundListOpts, accountId: string): Promise<InboundRow[]>;
  listOutbound(opts: OutboundListOpts, accountId: string): Promise<OutboundRow[]>;
  // Conversation store (eccos-yqbz.2): read models over `messages`, account-scoped.
  /** Conversations of one WABA, most recent first. */
  listConversations(opts: ConversationListOpts, accountId: string): Promise<CursorPage<ConversationSummary>>;
  /** Messages with one customer number, oldest first within a page; `nextCursor` leads to older messages. */
  getConversation(opts: ConversationOpts, accountId: string): Promise<CursorPage<MessageRecord>>;
  listDeliveries(opts: DeliveryListOpts, accountId: string): Promise<DeliveryRecord[]>;
  getDelivery(id: number, wabaId: string, accountId: string): Promise<DeliveryRecord | null>;
  retryDelivery(id: number, wabaId: string, accountId: string): Promise<RetryDeliveryResult>;
  /** Re-enqueue every failed delivery enqueued inside the window (eccos-r92o). */
  retryFailedDeliveries(
    window: RetryFailedWindow,
    wabaId: string,
    accountId: string,
  ): Promise<RetryFailedResult>;
  /** Events held across the account's WABAs while it was paused. */
  getHeldEvents(accountId: string): Promise<HeldEvents>;
  /** Queues the held backlog for forwarding, oldest first. The console allows it to owners and admins. */
  replayHeldEvents(accountId: string): Promise<ReplayHeldResult>;
  /** Hides one raised alert for the whole workspace until it is raised again. False when it is not open. */
  dismissProactiveAlert(accountId: string, alert: ProactiveAlertRef): Promise<boolean>;
  /** A connect attempt Meta answered with an error code: counted towards `connect_failed`, once per start and Meta session. */
  recordConnectFailure(accountId: string, code: string, sessionId: string | null): Promise<void>;
  /** One page of Meta's templates; `after` is the cursor of the next page, `name` Meta's substring filter. */
  listTemplates(
    wabaId: string,
    limit: number | undefined,
    accountId: string,
    options?: { after?: string; name?: string },
  ): Promise<TemplatesResult>;
  getSubscriberConfig(wabaId: string, accountId: string): Promise<SubscriberConfig>;
  /** Whether the WABA has a forwarding target, and nothing else: the view-level
   * fact behind a setup checklist. Same ownership check as getSubscriberConfig. */
  hasSubscriber(wabaId: string, accountId: string): Promise<boolean>;
  /** `savedAt` is the gateway's clock after the write, comparable with `InboundRow.received_at`. */
  setSubscriberConfig(
    input: SetWabaSubscriberInput,
    wabaId: string,
    accountId: string,
  ): Promise<{ ok: true; savedAt: number }>;
  /** The account's forwarding target. Console-only: no `/v1` route reads or writes it. */
  getAccountWebhook(accountId: string): Promise<AccountWebhook>;
  /** Whether the account has a forwarding target, and nothing else: the view-level fact behind
   * a setup checklist before any WABA. */
  hasAccountWebhook(accountId: string): Promise<boolean>;
  /**
   * Write the account's forwarding target, with {@link SetSubscriberConfigInput}'s meaning per
   * field. `changed` is false when it already held exactly this; a change wakes the account's
   * WABAs that forward to it.
   */
  setAccountWebhook(
    input: SetSubscriberConfigInput,
    accountId: string,
  ): Promise<{ ok: true; savedAt: number; changed: boolean }>;
  /**
   * Turn the forwarding of imported history on or off ({@link AccountWebhook.history}). On, it also sends what is
   * already stored, and again what the subscriber did not take ({@link SubscriberConfig.undeliveredHistory}).
   * Console-only. Returns what is stored.
   */
  setAccountHistory(accountId: string, enabled: boolean): Promise<boolean>;
  /**
   * Turn the account's notices on or off ({@link AccountWebhook.notices}), from now on: the ones
   * already queued still go out. Console-only. Returns what is stored.
   */
  setAccountNotices(accountId: string, enabled: boolean): Promise<boolean>;
  /** The account's platform settings; null when the operator has not enabled it as a platform. */
  getPlatform(accountId: string): Promise<PlatformSettings | null>;
  /**
   * The platform's return origin, exactly `https://host[:port]`; null clears it. Console-only, like
   * the forwarding target. Throws when the account is not a platform or the origin is invalid.
   */
  setPlatformReturnOrigin(accountId: string, origin: string | null): Promise<string | null>;
  resubscribe(wabaId: string, accountId: string): Promise<ResubscribeResult>;
  /**
   * Send one template message from the console ("Send test").
   *
   * Narrow on purpose (see {@link SendTemplateTestInput}): the caller names a
   * template, a language and positional body values, and the gateway builds the
   * Meta body. Fail-closed on a non-active WABA, exactly like the HTTP send
   * path, and rate-limited through the SAME limiter and the SAME
   * `accountId:wabaId` key as `POST /v1/wabas/:wabaId/messages` — a console
   * session must never hold a bigger send budget than a stolen API key.
   */
  sendTemplateTest(input: SendTemplateTestInput, accountId: string): Promise<SendTemplateTestResult>;
  /**
   * Send one free-text message from the conversation composer. Same ownership,
   * fail-closed, rate-limit and audit-trail rules as {@link sendTemplateTest};
   * the window itself is Meta's to enforce, surfaced as `window_closed`.
   */
  sendText(input: SendTextInput, accountId: string): Promise<SendTextResult>;
  /**
   * React to one message from the conversation. Same rules as {@link sendText}:
   * ownership, rate limit, idempotency and the audit-trail row all apply.
   */
  sendReaction(input: SendReactionInput, accountId: string): Promise<SendTextResult>;
  /**
   * Create one message template on the WABA ("New template").
   *
   * Narrow on purpose (see {@link CreateTemplateInput}): the caller names a
   * template and a body, and the gateway builds the Graph `components[]`.
   * WABA-level like `listTemplates` / `setSubscriberConfig` — it needs only the
   * WABA id and its stored token — so it works on a connected WABA that is
   * still waiting for its phone number: authoring precedes provisioning.
   * Ownership is enforced either way.
   */
  createTemplate(input: CreateTemplateInput, accountId: string): Promise<CreateTemplateResult>;
  /** Upload the sample of a media header to Meta. Same reachability as {@link GatewayApi.createTemplate}. */
  uploadTemplateSample(input: UploadTemplateSampleInput, accountId: string): Promise<UploadTemplateSampleResult>;
  /** Upload a file to send in a media header. It goes to Meta and is not kept here. */
  uploadHeaderMedia(input: UploadHeaderMediaInput, accountId: string): Promise<UploadHeaderMediaResult>;
  /** Replace one template translation's content. Same reachability and role as
   * {@link GatewayApi.createTemplate}. */
  editTemplate(input: EditTemplateInput, accountId: string): Promise<EditTemplateResult>;
  /** Delete one translation of a template (by `hsm_id`, never by bare name).
   * WABA-level, same reachability as {@link GatewayApi.createTemplate}. */
  deleteTemplate(input: DeleteTemplateInput, accountId: string): Promise<DeleteTemplateResult>;
  /** Re-run the provisioning saga for one WABA the account owns, whatever its
   * status (a `pending` WABA is precisely the one worth re-checking, so this is
   * the one operator method that does not require an already-active WABA).
   * Idempotent and lease-guarded: it never provisions alongside the cron. */
  reconcileWaba(wabaId: string, accountId: string): Promise<ReconcileWabaResult>;
  /** Remove a WABA and its numbers from the account, whatever its status; the data plane keeps
   * its history. Same removal as the operator's `removeWaba`; see docs/operations.md, "Removing a WABA". */
  removeAccountWaba(wabaId: string, accountId: string): Promise<RemoveWabaResult>;
  /** Right-to-erasure (GDPR Art. 17): delete/redact every stored trace of a customer,
   * named by phone number or by BSUID, across the gateway tables. */
  eraseByPhone(phone: string, wabaId: string, accountId: string): Promise<EraseByPhoneResult>;
  exportData(wabaId: string, accountId: string): Promise<GatewayExport>;
  /** One stored media object of the account's WABA, or null when it is not stored (yet,
   * or any more). The bytes are streamed from R2; nothing is buffered in the gateway. */
  getMedia(input: MediaRequest, accountId: string): Promise<MediaObject | null>;
  /**
   * Start a broadcast from the console. Runs the same checks, replay and queueing as
   * `POST /v1/wabas/:wabaId/broadcasts`; every refusal is a closed code.
   */
  createBroadcast(input: CreateBroadcastInput, accountId: string): Promise<CreateBroadcastResult>;
  /** Stop a running broadcast; recipients not yet attempted are cancelled. Null when it is not found. */
  cancelBroadcast(input: { wabaId: string; broadcastId: string }, accountId: string): Promise<BroadcastSummary | null>;
  /** Cancel a pending scheduled send. not_pending once it is sending or ended; missing when the key is not this account's. */
  cancelScheduled(input: { wabaId: string; key: string }, accountId: string): Promise<ScheduledCancelResult>;
  /** Schedule one template send, create-only: never replaces a key an integration holds. */
  scheduleSend(input: ScheduleSendInput, accountId: string): Promise<ScheduleSendResult>;
  /**
   * Resolve an organization to its account in ONE control-plane hop: link
   * (reconciling a missing one, contract §2), refusal of a pending/disabled link
   * or an unconfigured account, and the account's resources.
   */
  resolveOrganizationScope(organizationId: string): Promise<OrganizationAccountContext>;
  /**
   * Organization-scoped reads: ONE control-plane hop resolves the context, the
   * gateway selects and ownership-checks the WABA, then one data-DO read runs.
   * No token is decrypted. Each returns the resolved scope with the data.
   */
  readStatus(org: ScopedOrg): Promise<ScopedRead<GatewayStatus>>;
  readInbound(org: ScopedOrg, opts: Omit<InboundListOpts, "wabaId">): Promise<ScopedRead<InboundRow[]>>;
  readOutbound(org: ScopedOrg, opts: Omit<OutboundListOpts, "wabaId">): Promise<ScopedRead<OutboundRow[]>>;
  /** One outbound row by the id Meta returned for it (wamid); null when the WABA has none. Refuses a WABA the account does not own. */
  readOutboundMessage(org: ScopedOrg & { wabaId: string }, opts: { messageId: string }): Promise<ScopedRead<OutboundRow | null>>;
  readDeliveries(org: ScopedOrg, opts: Omit<DeliveryListOpts, "wabaId">): Promise<ScopedRead<DeliveryRecord[]>>;
  /** Broadcasts of the selected WABA, newest first. */
  readBroadcasts(org: ScopedOrg, opts: BroadcastListOpts): Promise<ScopedRead<CursorPage<BroadcastSummary>>>;
  /** One broadcast and one page of its recipients (seq order); null when it is not this account's. */
  readBroadcast(org: ScopedOrg, opts: BroadcastOpts): Promise<ScopedRead<BroadcastDetail | null>>;
  /** The pace and the running count a new broadcast on the selected WABA would meet. */
  readBroadcastPreflight(org: ScopedOrg): Promise<ScopedRead<BroadcastPreflight>>;
  /** Scheduled sends of the selected WABA in one status (default pending), with per-status counts. */
  readScheduled(org: ScopedOrg, opts: ScheduledListOpts): Promise<ScopedRead<ScheduledPage>>;
  readConversations(
    org: ScopedOrg,
    opts: Omit<ConversationListOpts, "wabaId">,
  ): Promise<ScopedRead<CursorPage<ConversationSummary>>>;
  readConversation(
    org: ScopedOrg,
    opts: Omit<ConversationOpts, "wabaId">,
  ): Promise<ScopedRead<CursorPage<MessageRecord>>>;
  readThreadView(org: ScopedOrg, opts: Omit<ConversationOpts, "wabaId">): Promise<ScopedRead<ThreadView>>;
  markConversation(org: ScopedOrg, opts: { waId: string; read: boolean }): Promise<ScopedRead<void>>;
  readSubscriberConfig(org: ScopedOrg): Promise<ScopedRead<SubscriberConfig>>;
  /**
   * The root loader's read: the account context, plus the status of the
   * selected WABA when one is active (`status` is null while every WABA is
   * still awaiting its phone number, or there is none). `alerts`: the open, undismissed
   * proactive alerts, empty while `PROACTIVE_ALERTS_ENABLED` is off.
   */
  readDashboardState(
    org: Pick<ScopedOrg, "organizationId" | "wabaId">,
  ): Promise<{ accountId: string; resources: AccountResources; status: ScopedRead<GatewayStatus> | null; alerts: ProactiveAlert[] }>;
  /** Enumerate the durable resources owned by one account. */
  listAccountResources(accountId: string): Promise<AccountResources>;
  /** The account's WABAs as `GET /v1/wabas` lists them. */
  listWabas(accountId: string): Promise<PlatformWaba[]>;
  /** `PATCH /v1/wabas/{wabaId}`'s rule. */
  setWabaReference(wabaId: string, reference: string, accountId: string): Promise<SetWabaReferenceResult>;
  /** `GET /v1/wabas/{wabaId}/health`; null when the account does not own the WABA. */
  getWabaHealth(wabaId: string, accountId: string): Promise<WabaHealthReport | null>;
  /** The support copilot's view of the WABA: codes and booleans only. Refuses a WABA the account does not own. */
  getCopilotDiagnosis(wabaId: string, accountId: string): Promise<CopilotDiagnosis>;
  /** `POST /v1/connect-sessions`'s rules, on the gateway's public origin. */
  startConnectSession(accountId: string, input: { reference: string; returnUrl: string }): Promise<ConnectSessionResult>;
  /** The gateway's public HTTPS origin (`GATEWAY_PUBLIC_URL`), null when unset. */
  getPublicOrigin(): Promise<string | null>;
  /** Days the deployment keeps message content (`CONTENT_RETENTION_DAYS`, clamped); held events age out with it. */
  getContentRetentionDays(): Promise<number>;
  /** The account's API keys, metadata only (never the secret or its hash). */
  listApiKeys(accountId: string): Promise<AccountKeyResource[]>;
  /** Issue an `ek_` key for the account; the raw key is returned once, here. */
  issueApiKey(accountId: string, label?: string): Promise<IssuedApiKey>;
  /** Revoke one of the account's keys. False when the key is not the account's
   * or is already revoked. */
  revokeApiKey(accountId: string, keyId: string): Promise<boolean>;
  /**
   * Records a one-time claim on an API key or a WABA's subscriber secret,
   * valid for 10 minutes. Mints nothing: the secret is made when the claim is
   * redeemed. A subscriber claim cancels the WABA's older pending ones.
   * `too_many_pending` when the account already holds 20 pending claims;
   * nothing is stored then. Throws for an unknown account, a bad label or
   * creator, or a WABA the account does not own.
   */
  createSecretClaim(
    accountId: string,
    request: SecretClaimRequest,
    creator: SecretClaimCreator,
  ): Promise<IssuedSecretClaim | "too_many_pending">;
  /**
   * The pending claim a token opens; null for a token that opens no claim; for
   * a known one that cannot be redeemed, the refusal redeeming it would give:
   * `write_failed`, `cancelled`, or `gone` (spent, expired, its account has no
   * active organization, or its WABA is no longer the account's). Changes nothing.
   */
  resolveSecretClaim(token: string): Promise<SecretClaim | SecretClaimRefusal | null>;
  /**
   * Spends the claim and mints its secret, once. Null for a wrong token, which
   * counts toward the wrong-token limit; a {@link SecretClaimRefusal} for a
   * known token that mints nothing. A subscriber secret is stored after the
   * claim is spent, and only if no other secret was written since the claim
   * was made.
   */
  redeemSecretClaim(token: string): Promise<RedeemedSecretClaim | SecretClaimRefusal | null>;
  /** The account's pending claims, newest first. */
  listSecretClaims(accountId: string): Promise<SecretClaim[]>;
  /** Start Embedded Signup for one already-resolved account id (the dashboard
   * resolves it from the organization link; never a browser-supplied id).
   *
   * `returnTo` is the console URL the gateway hands the operator back to once
   * Meta's callback is handled. It is only accepted here, never on the public
   * `POST /connect/start`: this entrypoint is reachable solely over the service
   * binding, so the value comes from the console's own canonical origin rather
   * than from a browser. */
  startConnectForAccountId(accountId: string, returnTo?: string): Promise<ConnectStartResult>;
  /**
   * Exchange an Embedded Signup authorization code for a resolved account and
   * register everything it unlocks.
   *
   * This is the JavaScript-SDK half of Embedded Signup: `FB.login()` hands the
   * code to the page, the page posts it to the dashboard, and the dashboard
   * forwards it here. The code's TTL is **30 seconds**, so callers must not
   * buffer it. `state` is the one minted by `startConnectForAccountId` and is
   * consumed here; it must belong to the same account.
   *
   * There is no `redirect_uri`: a code from `FB.login()` was never bound to
   * one, and sending one would fail the exchange.
   */
  exchangeConnectCodeForAccountId(
    accountId: string,
    code: string,
    state: string,
    wabaId?: string,
  ): Promise<ConnectExchangeResult>;
  /**
   * Connect a WABA from a Meta access token an operator pasted into the console
   * (eccos-up9).
   *
   * This exists because Embedded Signup onboards BUSINESSES and therefore never
   * surfaces Meta's own Cloud API test WABA — the number App Review filming
   * runs on. Pasting its token is the only way to attach it.
   *
   * The token is classified before anything is written: `debug_token` can only
   * introspect tokens issued by this deployment's own Meta app, so a customer's
   * own-app token comes back `foreign_app` and is pointed at Embedded Signup
   * rather than half-registered. When the token reaches several WABAs and
   * `wabaId` names none of them, NOTHING is registered and the candidates come
   * back for the operator to choose from.
   *
   * `wabaId` is a SEED, not a filter. When it is named, discovery over
   * `debug_token`'s `target_ids` is skipped and the token is proven against
   * that WABA directly — `GET /<waba_id>/phone_numbers` is Meta's live answer
   * to "may this token read this account", which is stronger than the
   * issuance-time `target_ids` that Meta may simply omit (measured on a
   * System User token with the WABA assigned as an asset). Meta refusing the
   * read fails closed as `no_access`; a WABA another account already holds
   * still fails closed as `owned`. When nothing is named and discovery finds
   * nothing, `no_waba` is the question the console answers by asking for the
   * id.
   */
  connectWabaWithToken(
    accountId: string,
    token: string,
    wabaId?: string,
  ): Promise<ManualConnectResult>;
  /** The account's current connection link, or null when none was ever made. */
  getConnectLink(accountId: string): Promise<ConnectLinkSummary | null>;
  /**
   * Makes the account's one connection link, valid for 7 days. Without
   * `replace` a live link is kept and the answer is `exists`, so two callers
   * racing to make the first link end up with one. With it the previous link
   * is revoked; an exchange already running on it still records its result.
   */
  issueConnectLink(accountId: string, creatorUserId: string, replace?: boolean): Promise<IssuedConnectLink | "exists">;
  /** Null for a token that is unknown or whose account has no active organization. Changes nothing. */
  resolveConnectLink(token: string): Promise<ConnectLinkGrant | null>;
  /** Records that the link's page was opened. For a link the caller has resolved in full. */
  markConnectLinkOpened(linkId: string): Promise<void>;
  /**
   * Takes the link for one exchange, so two bearers cannot both spend it:
   * `busy` while another exchange holds it, null as `resolveConnectLink`.
   */
  claimConnectLink(token: string): Promise<ConnectLinkClaim | "busy" | null>;
  /**
   * `exchangeConnectCodeForAccountId` for a claim, settled before it answers:
   * a registration spends the link, a failure frees it, and a failure once the
   * registration write has started spends it as unconfirmed (`result: null`).
   * Null for a claim that does not exist.
   */
  exchangeConnectCodeForClaim(
    claimId: string,
    code: string,
    state: string,
  ): Promise<(ConnectLinkSettled & { result: ConnectExchangeResult | null }) | null>;
  /** Ends a claim without an exchange result. Null for a claim that does not exist. */
  settleConnectLink(claimId: string, outcome: ConnectLinkSettlement): Promise<ConnectLinkSettled | null>;
  /** Null unless `state` is a connect session's, unused and unexpired, on an account with an active organization. Changes nothing. */
  resolveConnectSession(state: string): Promise<ConnectSessionGrant | null>;
  /**
   * Finishes a connect session with a code from Meta's JavaScript SDK: the state is spent, and the
   * WABAs are filed under the session's reference. Null for a state that never was a session's.
   */
  exchangeConnectSessionCode(state: string, code: string): Promise<ConnectSessionExchange | null>;
  /** Idempotent one-to-one organization→account provisioning saga (contract
   * §2). Creates the Eccos account and the active link atomically; no API key. */
  ensureOrganizationAccount(
    organizationId: string,
    name?: string,
  ): Promise<{ accountId: string; status: "active" | "existing" }>;
  /** Renames the account, following a workspace rename. */
  setAccountName(accountId: string, name: string): Promise<void>;
  /** Read the one-to-one organization→account link (contract §2). Unknown
   * organization → null; `pending`/`disabled` links fail closed upstream. */
  getOrganizationAccountLink(
    organizationId: string,
  ): Promise<{ accountId: string; status: "active" | "pending" | "disabled" } | null>;

  /** Conversation retention in days for the account; null keeps them forever. */
  getConversationRetention(accountId: string): Promise<number | null>;
  /** Sets the account's conversation retention (null = keep forever, otherwise
   * 30 to 3650 days). Returns the stored value. Only the conversation history
   * follows this setting; the short relay buffer keeps its own windows.
   * Throws `HEALTH_DATA_LIMIT` (`./health-data`) over 90 days while the account handles health data. */
  setConversationRetention(accountId: string, days: number | null): Promise<number | null>;

  getStorageMode(accountId: string): Promise<StorageModeState>;
  /** What turning relay-only on would stop now. */
  previewStorageMode(accountId: string): Promise<StorageModePreview>;
  /**
   * Turns relay-only storage on or off, whatever the billing status. On, everything stored that the
   * mode does not keep is deleted and nothing brings it back; off, content is stored again from
   * then on. Setting the mode the account already has changes nothing. Turning it off throws
   * `HEALTH_DATA_LIMIT` when the account handles health data and its window is over 90 days.
   */
  setStorageMode(accountId: string, mode: StorageMode): Promise<StorageModeState>;

  getHealthData(accountId: string): Promise<HealthDataState>;
  /**
   * Stores the answer and, for a yes that needs one, the window, both or neither. Throws `HEALTH_DATA_LIMIT` for a
   * yes that would leave a longer window. A no leaves the window as it is. Returns the stored window.
   */
  setHealthData(accountId: string, answer: HealthDataAnswer): Promise<{ retentionDays: number | null }>;

  /** Null for an account that does not exist. */
  getAccountBilling(accountId: string): Promise<AccountBilling | null>;
  /** Returns the billing state after the call, written or not (`ifSubscriptionId`). */
  setAccountBilling(accountId: string, billing: AccountBillingInput): Promise<AccountBilling>;
  listBilledAccounts(): Promise<BilledAccount[]>;
}
