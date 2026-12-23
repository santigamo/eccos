import { followSignIn } from "../lib/follow-sign-in";
import { useMemo, useState } from "react";
import { Link, createFileRoute, useLoaderData } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import { usePageTurning } from "../components/dashboard/route-progress";
import { EventSheet } from "../components/logs/event-sheet";
import { HeldNotice } from "../components/logs/held-notice";
import { LogPager } from "../components/logs/log-pager";
import { normalizeSearchTrail, pageOfRows, type PageTrail } from "../lib/page-trail";
import { RefreshControls } from "../components/logs/refresh-controls";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { FailureView } from "../components/dashboard/failure";
import { RelayNotice } from "../components/dashboard/relay-notice";
import { loaderFailure, metaReason } from "../lib/failure";
import { listInbound, retryDelivery } from "../server/gateway";
import { useAddressedRow } from "../lib/addressed-row";
import { NOTHING_YET, useSearchedRows } from "../lib/searched-rows";
import type { InboundRow, Result } from "../server/gateway";
import { normalizeNumberSearch } from "../lib/customer-id";
import { NumberContext, NumberLink, NumberSearch, numberNoMatches } from "../components/logs/number-search";
import { forwardReading, targetMissing } from "../lib/forwarding";
import {
  EMPTY_CELL,
  eventCountEntries,
  eventKindNoun,
  eventReading,
  messageRefText,
  messageSummary,
  wamidTail,
} from "../lib/logs";
import { normalizeSearchRowId, normalizeSearchStatus, normalizeSearchWabaId } from "../lib/search";
import { COUNT_LINK, FILTER_BAR, Page, StatusTag, Time } from "../ui";
import { cn } from "@/lib/utils";
import { LIVE_STALE_MS } from "../lib/route-stale";
import { useRelay, waitingDays } from "../lib/storage-mode";
import { useMessages } from "../i18n/context";
import { errors } from "../messages/errors";
import { type LogsCopy, logs } from "../messages/logs";

/**
 * ── EVENTS ──────────────────────────────────────────────────────────────────
 * Every normalised callback Meta sent, and what Eccos did with each one.
 *
 * This is the old /inbound, and the rename is the bug fix. `inbound_events`
 * holds EVERY callback: `delivered` and `read` are Meta reporting on messages
 * WE sent, `failed` is one of our sends refused, and only the message kinds
 * (`reply` / `echo`, and `message` / `message_echo` for non-text) are a human
 * writing. A page called "Inbound" showing two `delivered` rows
 * said two customers had written in, on a workspace where nobody had.
 *
 * So the count row spells the split out — `2 events · replies 0 · echoes 0 ·
 * delivered 2` — and the KIND column says the event's own word with no
 * translation. Families are told apart by INK WEIGHT, not colour: a page of
 * status callbacks with one reply in it should let the reply stand out without
 * spending a semantic colour on ordinary traffic (data rule 1).
 *
 * The FORWARD column is the second hop, in the forward vocabulary
 * (`lib/forwarding.ts`), and it is where `held` finally has a word.
 */

const PAGE_SIZE = 50;

/**
 * The forward filter, in the console's words on the left and the database's on
 * the right. `waiting` covers all three readings of `pending` — held, queued
 * and retrying — because they are one row state and the filter follows the
 * data, not the label.
 */
const FORWARD_FILTERS: Record<string, string> = {
  waiting: "pending",
  forwarded: "delivered",
  failed: "failed",
};

type EventsSearch = {
  kind?: string;
  forward?: string;
  before?: number;
  trail?: PageTrail;
  event?: number;
  wabaId?: string;
  to?: string;
};

type EventsQuery = Pick<EventsSearch, "kind" | "forward" | "before" | "wabaId" | "to">;

function readEvents(query: EventsQuery): Promise<Result<InboundRow[]>> {
  return listInbound({
    data: {
      wabaId: query.wabaId,
      type: query.kind,
      deliveryStatus: query.forward ? FORWARD_FILTERS[query.forward] : undefined,
      before: query.before,
      to: query.to,
      limit: PAGE_SIZE + 1,
    },
  }).catch(loaderFailure);
}

export const Route = createFileRoute("/events")({
  staleTime: LIVE_STALE_MS,
  validateSearch: (search: Record<string, unknown>): EventsSearch => {
    const forward = normalizeSearchStatus(search.forward);
    return {
      kind: normalizeSearchStatus(search.kind),
      // An unknown word is dropped rather than passed on: the wire carries
      // database vocabulary, and a filter the console cannot name has no
      // translation to send.
      forward: forward && forward in FORWARD_FILTERS ? forward : undefined,
      before: normalizeSearchRowId(search.before),
      trail: normalizeSearchTrail(search.trail, search.before),
      event: normalizeSearchRowId(search.event),
      wabaId: normalizeSearchWabaId(search.wabaId),
      to: normalizeNumberSearch(search.to),
    };
  },
  // `event` stays out of the deps for the same reason `message` does on
  // /messages: opening a sheet reads a row the page already has. Neither is the
  // number search: the page reads it (`useSearchedRows`), so typing or clearing
  // it never re-runs this, and the unfiltered page is in hand when it clears.
  loaderDeps: ({ search }) => ({
    kind: search.kind,
    forward: search.forward,
    before: search.before,
    wabaId: search.wabaId,
  }),
  loader: ({ deps }) => readEvents(deps),
  component: EventsPage,
  pendingComponent: EventsPending,
});

function EventsPending() {
  const m = useMessages(logs);
  return <GridPending title={m.events.title} kicker={m.kicker} columns={eventColumns(m)} />;
}

const columnHelper = createColumnHelper<DataGridFeatures, InboundRow>();

/** Ink weight per family — the whole visual system of the KIND column. */
const FAMILY_INK: Record<string, string> = {
  message: "text-foreground",
  status: "text-muted-foreground",
  problem: "text-destructive-foreground",
};

/**
 * KIND — the event's own word, and the row's door into its sheet.
 *
 * The door has to be a real control (interaction contrast): `LogGrid` puts
 * `onRowClick` on a bare `<tr>` with no role and no tab stop, so without this
 * the sheet would be reachable only by a pointer that guessed. The row click
 * stays as the wide target over it.
 */
function kindColumn(m: LogsCopy, onOpen?: (row: InboundRow) => void) {
  return columnHelper.accessor("type", {
    id: "type",
    header: m.events.columns.kind,
    cell: (info) => {
      const row = info.row.original;
      const family = eventReading(row.type, row.payload).family;
      const ink = FAMILY_INK[family] ?? "text-muted-foreground";
      const kind = eventKindNoun(row.type, 1, m.kinds);
      if (!onOpen) return <span className={ink}>{kind}</span>;
      return (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpen(row);
          }}
          aria-label={m.events.inspect(row.id)}
          className={cn(ink, COUNT_LINK, "hover:text-ink")}
        >
          {kind}
        </button>
      );
    },
    meta: { cellClassName: "whitespace-nowrap" },
  });
}

/**
 * PARTY — who the event concerns.
 *
 * Three answers, and the third is the one that did not exist. A reply carries
 * `from` and an echo carries `to`, both real phone numbers. A status callback
 * carries neither: it is about one of OUR messages, so the cell names that
 * message's recipient and points at the message — the join the console never
 * made, even though the wamid was printed in full on both logs. When no message
 * matches the wamid (sent outside Eccos, or aged out) the tail of the wamid is
 * shown instead, muted, because a dead-end id is still better than a blank.
 *
 * The column this replaces was `Phone ID`: the workspace's own number, the same
 * value on every row of every page.
 */
function partyColumn(m: LogsCopy, wabaId?: string) {
  return columnHelper.display({
    id: "party",
    header: m.events.columns.party,
    cell: (info) => {
      const row = info.row.original;
      const reading = eventReading(row.type, row.payload);
      if (reading.party) {
        return (
          <span className="whitespace-nowrap">
            <span className="text-muted-foreground">{reading.party.direction === "from" ? m.events.from : m.events.to} </span>
            <NumberLink value={reading.party.id} log="/events" />
          </span>
        );
      }
      const ref =
        row.outbound_id != null ? (
          <Link
            to="/messages"
            search={{ message: row.outbound_id, ...(wabaId ? { wabaId } : {}) }}
            // Stops here: this link goes to the MESSAGE sheet on another page,
            // while the row underneath opens this event's own sheet.
            onClick={(event) => event.stopPropagation()}
            className={cn("font-mono text-xs text-foreground hover:text-ink", COUNT_LINK)}
          >
            ↳ {messageRefText(messageSummary(row.outbound_id, row.outbound_request ?? ""))}
          </Link>
        ) : row.transport_message_id ? (
          <span className="font-mono text-muted-foreground text-xs" title={row.transport_message_id}>
            {wamidTail(row.transport_message_id)}
          </span>
        ) : null;
      if (!ref) return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
      if (!row.outbound_recipient) return ref;
      return (
        <span className="flex flex-col items-start whitespace-nowrap">
          <span>
            <span className="text-muted-foreground">{m.events.to} </span>
            <NumberLink value={row.outbound_recipient} log="/events" />
          </span>
          {ref}
        </span>
      );
    },
    meta: { cellClassName: "whitespace-nowrap" },
  });
}

/**
 * DETAIL — the row's content, and never a wamid.
 *
 * The column it replaces was headed "Summary" and fell back to
 * `transportMessageId` whenever an event had no text — which is every status
 * callback, i.e. most rows on most workspaces. Sixty characters of base64 under
 * a header promising a summary.
 *
 * Clamped to two lines: a long reply is a paragraph, and one row of a log is
 * not where it gets read. The sheet holds the whole of it. A failure reads as
 * the console's reason in words; Meta's code and sentence stay in the hover.
 */
const detailColumn = (m: LogsCopy) => columnHelper.accessor("payload", {
  id: "detail",
  header: m.events.columns.detail,
  cell: (info) => <EventDetailCell row={info.row.original} />,
  meta: { cellClassName: "max-w-md break-words" },
});

function EventDetailCell({ row }: { row: InboundRow }) {
  const meta = useMessages(errors).meta;
  const reading = eventReading(row.type, row.payload);
  if (!reading.detail) return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
  const problem = reading.family === "problem";
  const text = problem ? metaReason(reading.errorCode, reading.errorMessage, meta) : reading.detail;
  return (
    <span
      className={cn("line-clamp-2", problem ? "text-destructive-foreground" : "text-foreground/80")}
      title={reading.detail}
    >
      {text}
    </span>
  );
}

function forwardColumn(m: LogsCopy, hasForwardingTarget: boolean) {
  return columnHelper.accessor("delivery_status", {
    id: "forward",
    header: m.events.columns.forward,
    cell: (info) => {
      const row = info.row.original;
      const reading = forwardReading({
        status: row.delivery_status,
        attempts: row.delivery_attempts,
        hasForwardingTarget,
      });
      if (!reading) return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
      return <StatusTag status={reading.label} />;
    },
    meta: { cellClassName: "whitespace-nowrap" },
  });
}

const phoneColumn = (m: LogsCopy) => columnHelper.accessor("phone_number_id", {
  id: "phone_number_id",
  header: m.events.columns.phone,
  cell: (info) => <span className="font-mono text-xs">{info.getValue() ?? EMPTY_CELL}</span>,
  meta: { cellClassName: "text-foreground/80 break-all" },
});

/** Module-level for the pending view; PHONE appears only on a WABA with more
 * than one number (see the same note on /messages). */
function eventColumns(m: LogsCopy, options?: {
  onOpen?: (row: InboundRow) => void;
  hasForwardingTarget?: boolean;
  wabaId?: string;
  showPhone?: boolean;
}) {
  return [
    columnHelper.accessor("received_at", {
      id: "received_at",
      header: m.events.columns.received,
      cell: (info) => <Time at={info.getValue()} seconds className="font-mono text-xs" />,
      meta: { cellClassName: "align-top whitespace-nowrap" },
    }),
    kindColumn(m, options?.onOpen),
    partyColumn(m, options?.wabaId),
    detailColumn(m),
    forwardColumn(m, options?.hasForwardingTarget ?? false),
    ...(options?.showPhone ?? true ? [phoneColumn(m)] : []),
  ];
}

function EventsPage() {
  const result = Route.useLoaderData();
  const m = useMessages(logs);
  const relay = useRelay();
  const { kind, forward, before, trail, event, wabaId, to } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const navigate = Route.useNavigate();
  const turning = usePageTurning();
  const liveRefresh = useLiveRefresh("events");
  const refreshControls = <RefreshControls {...liveRefresh} />;
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<{ deliveryId: number; message: string } | null>(null);
  const searched = useSearchedRows(to, JSON.stringify([kind, forward, before, wabaId]), result, (needle) =>
    readEvents({ kind, forward, before, wabaId, to: needle }),
  );
  const shown = to === undefined ? result : searched.result ?? NOTHING_YET;
  const { rows, nextCursor } = useMemo(
    () => pageOfRows(shown.ok ? shown.data : [], PAGE_SIZE),
    [shown],
  );
  // The id is the page cursor's bound, so the read is that one row through the primary key.
  const addressed = useAddressedRow(shown.ok ? event : undefined, rows, (id) => listInbound({ data: { wabaId, before: id + 1, limit: 1 } }));

  if (!shown.ok) {
    return (
      <Page title={m.events.title} kicker={m.kicker} actions={refreshControls}>
        <FailureView failure={shown} />
      </Page>
    );
  }

  const ready = root.ok && root.data.stage === "ready" ? root.data : null;
  const selectedWabaId = wabaId ?? ready?.scope.selectedWabaId;
  const phones =
    ready?.scope.resources.wabas.find((waba) => waba.wabaId === selectedWabaId)?.phones ?? [];
  const target = root.ok ? root.hasForwardingTarget : null;
  const hasForwardingTarget = !targetMissing(target);
  const counts = ready?.status.counts;
  const pending = counts?.deliveries.pending ?? 0;

  const openEvent = (row: InboundRow) =>
    navigate({ search: (prev) => ({ ...prev, event: row.id }) });

  async function onRetry(deliveryId: number) {
    const fail = (message: string) => setRetryError({ deliveryId, message });
    setRetrying(deliveryId);
    setRetryError(null);
    try {
      const retry = await retryDelivery({
        data: { id: deliveryId, wabaId: selectedWabaId ?? "" },
      });
      if (!retry.ok) {
        fail(retry.error);
        return;
      }
      if (!retry.data.ok && retry.data.previousStatus !== "held") fail(m.retry.notKept);
      await liveRefresh.refresh();
    } catch (error) {
      if (followSignIn(error)) return;
      // A THROW, not a `{ ok: false }`: the server function's own validator and
      // the network are the two things that raise here, and without this the
      // spinner would reset with nothing said and the rejection would go
      // unhandled. Data rule 7 — name what is known, which is the message.
      fail(error instanceof Error ? error.message : String(error));
    } finally {
      setRetrying(null);
    }
  }

  // Data rule 5: Retry exists only on a batch that actually failed. A waiting
  // batch is already queued (or held, which retrying would not release), and a
  // forwarded one would DUPLICATE into the customer's system.
  const actionColumn = columnHelper.display({
    id: "action",
    header: () => <span className="sr-only">{m.events.columns.actions}</span>,
    cell: (info) => {
      const row = info.row.original;
      if (row.delivery_status !== "failed" || row.delivery_id == null) {
        return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
      }
      const deliveryId = row.delivery_id;
      return (
        // Covers only itself: a shield across this cell would swallow every row
        // click landing in the column's slack.
        // biome-ignore lint/a11y/useKeyWithClickEvents: not a control — a shield over one, with no role and no tab stop.
        <span className="inline-flex" onClick={(clicked) => clicked.stopPropagation()}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-none"
            aria-label={m.retry.batch(deliveryId)}
            disabled={retrying === deliveryId}
            onClick={() => onRetry(deliveryId)}
          >
            {retrying === deliveryId ? "…" : m.retry.action}
          </Button>
        </span>
      );
    },
    meta: {
      headerClassName: "text-right",
      cellClassName: "text-right whitespace-nowrap",
    },
  });

  const columns = [
    ...eventColumns(m, {
      onOpen: openEvent,
      hasForwardingTarget,
      wabaId: selectedWabaId,
      showPhone: phones.length > 1,
    }),
    actionColumn,
  ];

  const isNarrowed = kind !== undefined || forward !== undefined || before !== undefined || to !== undefined;
  const searchNumber = (number: string | undefined, replace = false) =>
    navigate({ replace, search: (prev) => ({ ...prev, to: number, before: undefined, event: undefined }) });
  const activeForward = forward ?? "all";

  const addressedRow = addressed?.ok ? addressed.data : null;
  const retryableBatch =
    addressedRow?.delivery_status === "failed" ? addressedRow.delivery_id ?? null : null;

  const filterBar = (
    <div className={FILTER_BAR}>
      <div className="flex items-center gap-2">
        {/* No number is stored to search by. */}
        {relay ? null : <NumberSearch to={to} onSearch={(number) => searchNumber(number, true)} />}
        <label className="sr-only" htmlFor="event-forward-filter">
          {m.events.filterLabel}
        </label>
        <Select
          value={activeForward}
          onValueChange={(value) =>
            navigate({
              search: (prev) => ({
                ...prev,
                forward: !value || value === "all" ? undefined : value,
                before: undefined,
              }),
            })
          }
        >
          <SelectTrigger id="event-forward-filter" size="sm" className="w-36">
            <SelectValue>
              {(value: string | null) => (value === "all" ? m.events.allForwards : (m.states as Record<string, string>)[value ?? ""] ?? value)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="start">
            <SelectItem value="all">{m.events.allForwards}</SelectItem>
            {Object.keys(FORWARD_FILTERS).map((value) => (
              <SelectItem key={value} value={value}>
                {m.states[value as keyof typeof m.states]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {to ? <NumberContext to={to} wabaId={selectedWabaId} onClear={() => searchNumber(undefined)} /> : null}
    </div>
  );

  const emptyState = isNarrowed ? (
    <GridEmptyState
      label={m.noMatches}
      description={to && !kind && !forward && !before ? numberNoMatches(m, to) : m.events.noMatches}
      action={
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0 text-sm"
          onClick={() => navigate({ search: () => (wabaId ? { wabaId } : {}) })}
        >
          {m.clearFilters}
        </Button>
      }
    />
  ) : (
    <GridEmptyState
      label={m.events.emptyLabel}
      description={m.events.empty}
    />
  );

  return (
    <Page title={m.events.title} kicker={m.kicker} actions={refreshControls}>
      <RelayNotice screen="events" />
      <EventCounts
        byType={counts?.inboundByType ?? {}}
        total={counts?.inbound ?? 0}
        activeKind={kind}
        wabaId={selectedWabaId}
      />
      {/* Always mounted, and silent unless it has something to say — the
          component owns that decision so the queue and the event log cannot
          disagree about when forwarding is held. */}
      <HeldNotice
        pending={pending}
        hasForwardingTarget={target}
        wabaId={selectedWabaId}
        retentionDays={waitingDays(relay, root.ok ? root.deployment.contentRetentionDays : null)}
      />
      {retryError && event === undefined ? (
        <p
          className="mb-4 border-l-2 border-destructive px-3 py-2 text-destructive-foreground text-sm"
          role="alert"
        >
          {retryError.message}
        </p>
      ) : null}
      {filterBar}
      <LogGrid
        busy={turning || searched.loading}
        isLoading={shown === NOTHING_YET}
        key={before ?? "first"}
        columns={columns}
        data={rows}
        emptyMessage={emptyState}
        getRowId={(row) => String(row.id)}
        onRowClick={openEvent}
      />
      <LogPager cursor={before} trail={trail} nextCursor={nextCursor} />
      {event !== undefined ? (
        <EventSheet
          // Remounted per row, so one event's payload never renders over
          // another's.
          key={`event:${event}`}
          open
          onOpenChange={(open) => {
            if (!open) navigate({ search: (prev) => ({ ...prev, event: undefined }) });
          }}
          addressed={addressed}
          hasForwardingTarget={hasForwardingTarget}
          wabaId={selectedWabaId}
          retryError={retryError && retryError.deliveryId === addressedRow?.delivery_id ? retryError.message : null}
          // Passed only when there is something to retry, so the sheet renders
          // no control at all otherwise (data rule 5).
          {...(retryableBatch == null
            ? {}
            : { onRetry: () => onRetry(retryableBatch), retrying: retrying === retryableBatch })}
        />
      ) : null}
    </Page>
  );
}

/**
 * The count row, and the sentence it exists to make unmisreadable.
 *
 * Ink follows family, not magnitude (`lib/logs.ts` decides which is which):
 * messages and echoes are what a human did and read at full strength; the status
 * kinds are traffic and stay muted; `failed` takes the one semantic colour on
 * the row. Every entry is a door into this page filtered to it — including the
 * total, which is the door back out of a filter.
 */
function EventCounts({
  byType,
  total,
  activeKind,
  wabaId,
}: {
  byType: Record<string, number>;
  total: number;
  activeKind?: string;
  wabaId?: string;
}) {
  const m = useMessages(logs);
  const entries = eventCountEntries(byType, m.kinds);
  const search = wabaId ? { wabaId } : {};
  return (
    <ul
      aria-label={m.events.byKind}
      className="mb-4 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0 text-[11px] font-medium tracking-wider uppercase"
    >
      <li>
        <Link
          to="/events"
          search={search}
          className={cn(
            COUNT_LINK,
            activeKind === undefined ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span className="tabular-nums">{total}</span> {m.events.total(total)}
        </Link>
      </li>
      {entries.map((entry) => (
        <li key={entry.kind} className="flex items-center gap-2">
          <span aria-hidden="true" className="text-muted-foreground/50">
            ·
          </span>
          <Link
            to="/events"
            search={{ kind: entry.kind, ...search }}
            className={cn(
              COUNT_LINK,
              entry.family === "problem"
                ? "text-destructive-foreground"
                : entry.family === "message"
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
            )}
          >
            {entry.label} <span className="tabular-nums">{entry.n}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
