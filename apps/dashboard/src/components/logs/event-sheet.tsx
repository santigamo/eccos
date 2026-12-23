import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FactRow, MessagePanel, RawDisclosure, RowAbsent, SheetSection } from "./sheet-parts";
import type { InboundRow, Result } from "../../server/gateway";
import { formatCustomerId } from "../../lib/customer-id";
import { FORWARD_MAX_ATTEMPTS, deliveryMoment, forwardReading } from "../../lib/forwarding";
import {
  EMPTY_CELL,
  eventKindNoun,
  eventReading,
  messageRefText,
  messageSummary,
  prettyJson,
  wamidTail,
} from "../../lib/logs";
import { isCutEvent, useRelay } from "../../lib/storage-mode";
import { useMessages } from "../../i18n/context";
import { logs } from "../../messages/logs";
import { INLINE_LINK, StatusTag, Time } from "../../ui";

/**
 * ONE EVENT, AND WHAT THE RECEIVER GOT.
 *
 * The middle section says what the event ACTUALLY CARRIES, which is a short
 * list and always was: a reply or an echo has a party and a text, a status has
 * a message reference and Meta's own moment, a failure has a code and Meta's
 * sentence about it. All of that used to be legible only by reading JSON on a
 * console whose masthead says OPERATOR CONSOLE.
 *
 * The event JSON is still here, one disclosure down, and it is still the single
 * most valuable thing this console can show a DEVELOPER: byte for byte what
 * Eccos POSTed inside the batch envelope. Every argument about an integration
 * ends there — "my handler never saw the text" is answered by the text being in
 * the payload or not, not by a summary the console composed. That claim is why
 * the disclosure exists, so the claim is what its summary says.
 *
 * Below it, the forwarding state of the batch this event rode in, in the
 * forward hop's own vocabulary (`lib/forwarding.ts`): `held` is not `pending`,
 * `forwarded` is not `delivered`, and the moment is NAMED rather than printed
 * under a header that guesses which moment it is.
 *
 * Sheet register, and it carries exactly one act: Retry, on a failed batch.
 * That is the same act the row offers, placed where the operator has just read
 * the evidence for it — sending them back out to the row to press it would be
 * the interruption the register exists to avoid. Nothing else here writes.
 *
 * `EventDetail` is exported on its own for the same reason as
 * `TemplatePreview`: a closed Base UI dialog renders nothing, so a static
 * markup test asserts against the inner block.
 */

export interface EventDetailProps {
  row: InboundRow;
  hasForwardingTarget: boolean;
  /** The scope every link on the page carries. */
  wabaId?: string;
  /** Re-enqueue the batch. Present only when it is `failed`; absent otherwise,
   * so the section renders no dead control (data rule 5). */
  onRetry?: () => void;
  retrying?: boolean;
  /** Why the last retry of this batch did not go through: the page's own line is behind the sheet. */
  retryError?: string | null;
}

export function EventDetail({ row, hasForwardingTarget, wabaId, onRetry, retrying, retryError }: EventDetailProps) {
  const messages = useMessages(logs);
  const m = messages.eventSheet;
  const kind = eventKindNoun(row.type, 1, messages.kinds);
  const reading = eventReading(row.type, row.payload);
  const cut = isCutEvent(row, reading.party);
  // A status or a failure stored cut looks whole, so in this mode none claims to be what the server got.
  const kept = useRelay() || cut;
  const forward = forwardReading({
    status: row.delivery_status,
    attempts: row.delivery_attempts,
    hasForwardingTarget,
  });
  const moment =
    row.delivery_status == null
      ? null
      : deliveryMoment(
          {
            status: row.delivery_status,
            finished_at: row.delivery_finished_at ?? null,
            next_attempt_at: row.delivery_next_attempt_at ?? 0,
          },
          hasForwardingTarget,
        );
  const others = (row.delivery_event_count ?? 1) - 1;
  const message =
    row.outbound_id != null ? messageSummary(row.outbound_id, row.outbound_request ?? "") : null;

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <SheetSection label={m.facts}>
        <dl className="m-0">
          {/* TWO MOMENTS, NAMED. `at` is Meta's own timestamp — when the phone
              got it, when it was read, when the customer wrote — and
              `received_at` is when the callback reached Eccos. They differ by
              the callback's flight time, and the first is the one an operator
              compares against a customer's screenshot, so the sheet shows both
              rather than picking one and heading it "time". */}
          {reading.at !== null ? (
            <FactRow
              label={m.happenedAt}
              value={<Time at={reading.at} seconds />}
              mono
            />
          ) : null}
          <FactRow
            label={m.received}
            value={<Time at={row.received_at} seconds />}
            mono
          />
          <FactRow label={m.kind} value={kind} />
          {reading.party ? (
            <FactRow
              label={reading.party.direction === "from" ? m.from : m.to}
              value={formatCustomerId(reading.party.id)}
              mono
            />
          ) : null}
          {reading.party?.userId ? <FactRow label={m.bsuid} value={reading.party.userId} mono /> : null}
          <FactRow label={m.number} value={row.phone_number_id ?? EMPTY_CELL} mono />
          {/* A status event names a wamid; a reply or an echo names its own
              message id. Both are shown in full and both are labelled for what
              they are — the old log printed one of them under "Summary". */}
          {row.transport_message_id ? (
            <FactRow label={m.aboutMessageId} value={row.transport_message_id} mono />
          ) : null}
          {row.message_id ? <FactRow label={m.messageId} value={row.message_id} mono /> : null}
        </dl>
      </SheetSection>

      <SheetSection label={m.whatArrived}>
        {reading.text ? <MessagePanel>{reading.text}</MessagePanel> : null}

        {reading.errorCode || reading.errorMessage ? (
          <dl className="m-0">
            {/* Meta's code first, because that is what an operator searches for
                and quotes in a support case; Meta's sentence beside it, marked
                as Meta's in the section's own words rather than restated as if
                the console had diagnosed anything (data rule 7). */}
            <FactRow label={m.errorCode} value={reading.errorCode ?? EMPTY_CELL} mono tone="destructive" />
            {reading.errorMessage ? (
              <FactRow label={m.metaSays} value={reading.errorMessage} tone="destructive" />
            ) : null}
          </dl>
        ) : null}

        {!reading.text && !reading.errorCode && !reading.errorMessage ? (
          // A receipt with nothing in it is not a gap, and saying so beats an
          // empty section that reads as a parse failure. Grounded in what the
          // ROW carries rather than in the kind's name: an event type the
          // parser learns to emit later would otherwise inherit a sentence
          // about receipts that nobody checked.
          <p className="m-0 text-muted-foreground text-sm">
            {cut ? m.notKept : row.transport_message_id ? m.noTextAbout(kind) : m.noText}
          </p>
        ) : null}

        <RawDisclosure
          summary={kept ? m.keptSummary : m.rawSummary}
          json={prettyJson(row.payload)}
          note={kept ? undefined : m.rawNote(others)}
        />
      </SheetSection>

      <SheetSection
        label={m.forwarding}
        action={
          onRetry ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-none"
              disabled={retrying}
              onClick={onRetry}
              aria-label={messages.retry.batch(row.delivery_id ?? "")}
            >
              {retrying ? "…" : messages.retry.action}
            </Button>
          ) : null
        }
      >
        {retryError ? (
          <p className="m-0 border-l-2 border-destructive px-3 py-2 text-destructive-foreground text-sm" role="alert">
            {retryError}
          </p>
        ) : null}
        {forward === null ? (
          // No batch to describe. Never invent one: an event ingested before
          // the event→batch link existed, or one whose batch has aged out of
          // the delivery-audit window, genuinely has no forwarding record.
          <p className="m-0 text-muted-foreground text-sm">
            {m.noBatch}
          </p>
        ) : (
          <dl className="m-0">
            <FactRow label={m.batch} value={`#${row.delivery_id}`} mono />
            <FactRow label={m.state} value={<StatusTag status={forward.label} />} />
            <FactRow
              label={m.attempts}
              value={m.attemptsOf(row.delivery_attempts ?? 0, FORWARD_MAX_ATTEMPTS)}
              mono
            />
            {moment ? (
              <FactRow
                label={m.moment[moment.label]}
                // A held batch has no next time and the console does not invent
                // one: the label IS the answer.
                value={<Time at={moment.at} seconds />}
                mono
              />
            ) : null}
            {row.delivery_last_error ? (
              <FactRow label={m.lastError} value={row.delivery_last_error} tone="destructive" />
            ) : null}
          </dl>
        )}
      </SheetSection>

      {message ? (
        <SheetSection label={m.message}>
          <p className="m-0 text-sm">
            {/* Data rule 2 across logs, which is the join that did not exist:
                the wamid was printed in full on the event log and on the
                message log and was a door on neither. */}
            <Link
              to="/messages"
              search={{ message: row.outbound_id ?? undefined, ...(wabaId ? { wabaId } : {}) }}
              className={INLINE_LINK}
            >
              {m.openMessage(messageRefText(message))}
            </Link>
          </p>
        </SheetSection>
      ) : row.transport_message_id ? (
        <SheetSection label={m.message}>
          <p className="m-0 text-muted-foreground text-sm">
            {m.noMessage.before}{" "}
            <span className="font-mono text-xs">{wamidTail(row.transport_message_id)}</span> {m.noMessage.after}
          </p>
        </SheetSection>
      ) : null}
    </div>
  );
}

export function EventSheet({
  open,
  onOpenChange,
  addressed,
  ...detail
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The event the URL names (`useAddressedRow`). */
  addressed: Result<InboundRow | null> | undefined;
} & Omit<EventDetailProps, "row">) {
  const messages = useMessages(logs);
  const m = messages.eventSheet;
  const row = addressed?.ok ? addressed.data : null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-2">
          <SheetTitle className="text-sm break-all">
            {row ? m.title(eventKindNoun(row.type, 1, messages.kinds), row.id) : m.titleEmpty}
          </SheetTitle>
        </SheetHeader>
        {row ? (
          <EventDetail row={row} {...detail} />
        ) : (
          <div className="px-4 pb-4">
            <RowAbsent addressed={addressed} missing={m.notFound} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
