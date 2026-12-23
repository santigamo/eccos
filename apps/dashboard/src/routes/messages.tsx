import { useMemo } from "react";
import { createFileRoute, useLoaderData } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import { usePageTurning } from "../components/dashboard/route-progress";
import { LogPager } from "../components/logs/log-pager";
import { targetMissing } from "../lib/forwarding";
import { normalizeSearchTrail, pageOfRows, type PageTrail } from "../lib/page-trail";
import { RefreshControls } from "../components/logs/refresh-controls";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import { awaitingMeta } from "../lib/awaiting-meta";
import { MessageSheet } from "../components/logs/message-sheet";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { FailureView } from "../components/dashboard/failure";
import { RelayNotice } from "../components/dashboard/relay-notice";
import { loaderFailure, outboundErrorReading } from "../lib/failure";
import { listOutbound } from "../server/gateway";
import { useAddressedRow } from "../lib/addressed-row";
import { NOTHING_YET, useSearchedRows } from "../lib/searched-rows";
import type { OutboundRow, OutboundTrailEvent } from "../server/gateway";
import { normalizeSearchRowId, normalizeSearchStatus, normalizeSearchWabaId } from "../lib/search";
import { normalizeNumberSearch } from "../lib/customer-id";
import { NumberContext, NumberLink, NumberSearch, numberNoMatches } from "../components/logs/number-search";
import { EMPTY_CELL, eventKindNoun, messageSummary, messageSummaryText } from "../lib/logs";
import { COUNT_LINK, FILTER_BAR, Page, StatusCounts, StatusTag, Time, statusWord } from "../ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LIVE_STALE_MS } from "../lib/route-stale";
import { useRelay } from "../lib/storage-mode";
import { useMessages, useTimes } from "../i18n/context";
import { type ErrorCopy, errors } from "../messages/errors";
import { en as enErrors } from "../messages/errors/en";
import { status as statusMessages } from "../messages/status";
import { type LogsCopy, logs } from "../messages/logs";

/**
 * ── MESSAGES ────────────────────────────────────────────────────────────────
 * What Eccos sent, and what came back about it.
 *
 * This is the old /outbound, renamed for what it holds. The rename is not
 * cosmetic: the log beside it was called "Inbound" and held every callback —
 * including the `delivered` receipts for the rows on THIS page — so the two
 * names described the same happening twice and neither said which hop it meant.
 *
 * The unit is the MESSAGE. One send is one row, and everything Meta later said
 * about it hangs off that row as its TRAIL instead of appearing as separate
 * events in a second log. Two template sends used to produce nine rows across
 * three pages; they now produce two rows here and two events next door.
 *
 * The vocabulary is fixed and narrow: this page speaks Eccos → Meta (`sent` /
 * `failed`) in the META column and Meta → phone (`delivered` / `read` /
 * `failed`) in TRAIL. It never says a forward state — that hop belongs to the
 * events and to the queue.
 */

const PAGE_SIZE = 50;
/** What Meta can answer. Listed rather than derived so the filter offers both
 * words on a workspace that has only ever seen one of them. */
const META_STATUSES = ["sent", "failed"] as const;

/** `outcome=undelivered`: sends Meta accepted and later reported failed. Their `status` stays `sent`. */
type MessagesSearch = {
  status?: string;
  outcome?: "undelivered";
  before?: number;
  trail?: PageTrail;
  message?: number;
  wabaId?: string;
  to?: string;
};

function readMessages(query: Pick<MessagesSearch, "status" | "outcome" | "before" | "wabaId" | "to">) {
  return listOutbound({ data: { ...query, limit: PAGE_SIZE + 1 } }).catch(loaderFailure);
}

export const Route = createFileRoute("/messages")({
  staleTime: LIVE_STALE_MS,
  validateSearch: (search: Record<string, unknown>): MessagesSearch => {
    // `status=undelivered` is the guess a reader makes from every other filter here.
    const status = normalizeSearchStatus(search.status);
    const outcome = search.outcome === "undelivered" || status === "undelivered" ? "undelivered" : undefined;
    return {
      status: outcome ? undefined : status,
      outcome,
      before: normalizeSearchRowId(search.before),
      trail: normalizeSearchTrail(search.trail, search.before),
      message: normalizeSearchRowId(search.message),
      wabaId: normalizeSearchWabaId(search.wabaId),
      to: normalizeNumberSearch(search.to),
    };
  },
  // `message` is deliberately NOT a loader dep: opening the inspection sheet
  // reads a row the page already has, so addressing one must not re-run the
  // loader and re-paint the list underneath it. Neither is the number search:
  // the page reads it (`useSearchedRows`), so typing or clearing it never re-runs
  // this, and the unfiltered page is in hand when it clears.
  loaderDeps: ({ search }) => ({
    status: search.status,
    outcome: search.outcome,
    before: search.before,
    wabaId: search.wabaId,
  }),
  loader: ({ deps }) => readMessages(deps),
  component: MessagesPage,
  pendingComponent: MessagesPending,
});

function MessagesPending() {
  const m = useMessages(logs);
  return <GridPending title={m.messages.title} kicker={m.kicker} columns={messageColumns(m)} />;
}

const columnHelper = createColumnHelper<DataGridFeatures, OutboundRow>();

/**
 * The MESSAGE cell — the row's door into its own sheet.
 *
 * The console's existing door anatomy (`COUNT_LINK`), same as the template name
 * on /templates and for the same reason: `LogGrid` hangs `onRowClick` off a
 * bare `<tr>` with no role and no tab stop, so a row-only affordance is
 * unreachable by keyboard and invisible until a pointer guesses. The row click
 * is the wide target over a control that already exists.
 *
 * WHAT IT SAYS is the point. The column it replaces printed the wamid — sixty
 * characters of base64 that identify the message at Meta and nowhere else. This
 * reads `#1042 · template cita_encontrada · es`: the id an operator can quote,
 * the kind, and the template. The wamid still exists, in full, inside the
 * sheet, where there is room for it.
 *
 * `onOpen` is optional because the same column draws the pending view's header,
 * where there is no row to open.
 */
function messageColumn(m: LogsCopy, onOpen?: (row: OutboundRow) => void) {
  return columnHelper.accessor("request", {
    id: "message",
    header: m.messages.columns.message,
    cell: (info) => {
      const row = info.row.original;
      const label = messageSummaryText(messageSummary(row.id, row.request));
      if (!onOpen) return <span className="font-mono text-xs">{label}</span>;
      return (
        <button
          type="button"
          // Stops here: the row handles the same click, and letting it through
          // would open the sheet twice.
          onClick={(event) => {
            event.stopPropagation();
            onOpen(row);
          }}
          aria-label={m.messages.inspect(row.id)}
          className={`font-mono text-xs text-foreground ${COUNT_LINK} hover:text-ink`}
        >
          {label}
        </button>
      );
    },
    meta: { cellClassName: "whitespace-nowrap" },
  });
}

/**
 * TRAIL — what Meta reported back, oldest first.
 *
 * `—` on a refused send is a FACT, not a gap: without a wamid there is nothing
 * a status callback can be about, so the column is empty by construction rather
 * than by delay. The trail's own `failed` takes red; `delivered` and `read` are
 * ordinary progress and stay muted (data rule 1).
 */
/** One step of the trail, its moment on hover. */
function TrailWord({ event, m }: { event: OutboundTrailEvent; m: LogsCopy }) {
  const times = useTimes();
  return (
    <span
      className={event.type === "failed" ? "text-destructive-foreground" : "text-muted-foreground"}
      title={times.dateTime(event.at, true)}
    >
      {eventKindNoun(event.type, 1, m.kinds)}
    </span>
  );
}

const trailColumn = (m: LogsCopy) => columnHelper.accessor("trail", {
  id: "trail",
  header: m.messages.columns.trail,
  cell: (info) => {
    const trail = info.getValue() ?? [];
    if (trail.length === 0) return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {trail.map((event: OutboundTrailEvent, index: number) => (
          <span key={event.type} className="flex items-center gap-1.5">
            {index > 0 ? (
              <span aria-hidden="true" className="text-muted-foreground/50">
                ·
              </span>
            ) : null}
            <TrailWord event={event} m={m} />
          </span>
        ))}
      </span>
    );
  },
  meta: { cellClassName: "whitespace-nowrap" },
});

function failedEvent(row: OutboundRow): OutboundTrailEvent | undefined {
  return row.trail?.find((event) => event.type === "failed");
}

const phoneColumn = (m: LogsCopy) => columnHelper.accessor("phone_number_id", {
  id: "phone_number_id",
  header: m.messages.columns.phone,
  cell: (info) => <span className="font-mono text-xs">{info.getValue() ?? EMPTY_CELL}</span>,
  meta: { cellClassName: "text-foreground/80 break-all" },
});

/**
 * Module-level so the route's `pendingComponent` can draw the real headers
 * while the loader runs.
 *
 * PHONE IS A COLUMN THAT DISAPPEARS, not one that was deleted. On a
 * single-number WABA it repeats the same id on every row — the workspace's own
 * `phone_number_id`, which is not information about the message. On a WABA with
 * two numbers it is the first thing an operator needs. Column visibility, so
 * both accounts get the table they need; the pending view shows it because it
 * cannot know yet.
 */
function messageColumns(
  m: LogsCopy,
  onOpen?: (row: OutboundRow) => void,
  showPhone = true,
  meta: ErrorCopy["meta"] = enErrors.meta,
  undelivered = false,
) {
  return [
    // The undelivered view is ordered by when each failure arrived, so that moment leads.
    ...(undelivered
      ? [
          columnHelper.display({
            id: "failed_at",
            header: m.messages.columns.failedAt,
            cell: (info) => {
              const failed = failedEvent(info.row.original);
              return failed ? <Time at={failed.at} seconds className="font-mono text-xs" /> : EMPTY_CELL;
            },
            meta: { cellClassName: "align-top whitespace-nowrap" },
          }),
        ]
      : []),
    columnHelper.accessor("created_at", {
      id: "created_at",
      header: m.messages.columns.created,
      cell: (info) => <Time at={info.getValue()} seconds className="font-mono text-xs" />,
      meta: { cellClassName: "align-top whitespace-nowrap" },
    }),
    columnHelper.accessor("recipient", {
      id: "recipient",
      header: m.messages.columns.to,
      cell: (info) => {
        const recipient = info.row.original.recipient_wa_id ?? info.getValue();
        return recipient ? <NumberLink value={recipient} log="/messages" /> : EMPTY_CELL;
      },
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    messageColumn(m, onOpen),
    columnHelper.accessor("status", {
      id: "status",
      header: m.messages.columns.meta,
      cell: (info) => <StatusTag status={info.getValue()} />,
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    trailColumn(m),
    columnHelper.accessor("error", {
      id: "error",
      header: m.messages.columns.error,
      cell: (info) => {
        const error = outboundErrorReading(info.getValue(), failedEvent(info.row.original), meta);
        if (!error) return EMPTY_CELL;
        const line = [error.code, error.title ? `${error.title}. ${error.detail}` : error.detail]
          .filter(Boolean)
          .join(" · ");
        return (
          <span className="line-clamp-2 max-w-sm [overflow-wrap:anywhere]" title={line}>
            {error.reason}
          </span>
        );
      },
      meta: { cellClassName: "text-foreground/80" },
    }),
    ...(showPhone ? [phoneColumn(m)] : []),
  ];
}

function MessagesPage() {
  const result = Route.useLoaderData();
  const m = useMessages(logs);
  const meta = useMessages(errors).meta;
  const relay = useRelay();
  const sw = useMessages(statusMessages).words;
  const { status, outcome, before, trail, message, wabaId, to } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const navigate = Route.useNavigate();
  const turning = usePageTurning();
  const searched = useSearchedRows(to, JSON.stringify([status, outcome, before, wabaId]), result, (needle) =>
    readMessages({ status, outcome, before, wabaId, to: needle }),
  );
  const shown = to === undefined ? result : searched.result ?? NOTHING_YET;
  const { rows, nextCursor } = useMemo(
    () => pageOfRows(shown.ok ? shown.data : [], PAGE_SIZE, outcome ? (row) => row.failed_event_id ?? row.id : undefined),
    [shown, outcome],
  );
  // The id is the page cursor's bound, so the read is that one row through the primary key.
  const addressed = useAddressedRow(shown.ok ? message : undefined, rows, (id) => listOutbound({ data: { wabaId, before: id + 1, limit: 1 } }));
  const liveRefresh = useLiveRefresh("messages", awaitingMeta(rows, Date.now()));
  const refreshControls = <RefreshControls {...liveRefresh} />;

  if (!shown.ok) {
    return (
      <Page title={m.messages.title} kicker={m.kicker} actions={refreshControls}>
        <FailureView failure={shown} />
      </Page>
    );
  }

  const ready = root.ok && root.data.stage === "ready" ? root.data : null;
  const selectedWabaId = wabaId ?? ready?.scope.selectedWabaId;
  const phones =
    ready?.scope.resources.wabas.find((waba) => waba.wabaId === selectedWabaId)?.phones ?? [];
  const counts = ready?.status.counts.outbound ?? {};
  const hasForwardingTarget = !targetMissing(root.ok ? root.hasForwardingTarget : null);

  const openMessage = (row: OutboundRow) =>
    navigate({ search: (prev) => ({ ...prev, message: row.id }) });
  const closeMessage = () => navigate({ search: (prev) => ({ ...prev, message: undefined }) });

  const columns = messageColumns(m, openMessage, phones.length > 1, meta, outcome === "undelivered");
  const activeFilter = outcome ?? status ?? "all";
  const statuses = Array.from(
    new Set<string>([...META_STATUSES, ...rows.map((row) => row.status), ...(status ? [status] : [])]),
  ).sort();

  const isNarrowed = status !== undefined || outcome !== undefined || before !== undefined || to !== undefined;
  const searchNumber = (number: string | undefined, replace = false) =>
    navigate({ replace, search: (prev) => ({ ...prev, to: number, before: undefined, message: undefined }) });

  const filterBar = (
    <div className={FILTER_BAR}>
      <div className="flex items-center gap-2">
        {/* No number is stored to search by. */}
        {relay ? null : <NumberSearch to={to} onSearch={(number) => searchNumber(number, true)} />}
        <label className="sr-only" htmlFor="message-status-filter">
          {m.messages.filterLabel}
        </label>
        {/* The fixed width and the label-rendering `SelectValue` are the house
            idiom from the forwarding queue — see the comments there for why each
            exists. */}
        <Select
          value={activeFilter}
          onValueChange={(value) =>
            navigate({
              search: (prev) => ({
                ...prev,
                status: !value || value === "all" || value === "undelivered" ? undefined : value,
                outcome: value === "undelivered" ? "undelivered" : undefined,
                before: undefined,
              }),
            })
          }
        >
          <SelectTrigger id="message-status-filter" size="sm" className="w-36">
            <SelectValue>
              {(value: string | null) => (value === "all" ? m.messages.all : statusWord(sw, value ?? ""))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="start">
            <SelectItem value="all">{m.messages.all}</SelectItem>
            {statuses.map((value) => (
              <SelectItem key={value} value={value}>
                {statusWord(sw, value)}
              </SelectItem>
            ))}
            <SelectItem value="undelivered">{statusWord(sw, "undelivered")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {to ? <NumberContext to={to} wabaId={selectedWabaId} onClear={() => searchNumber(undefined)} /> : null}
    </div>
  );

  const emptyState = isNarrowed ? (
    <GridEmptyState
      label={m.noMatches}
      description={to && !status && !outcome && !before ? numberNoMatches(m, to) : m.messages.noMatches}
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
      label={m.messages.emptyLabel}
      description={m.messages.empty}
    />
  );

  return (
    <Page title={m.messages.title} kicker={m.kicker} actions={refreshControls}>
      <RelayNotice screen="messages" />
      {/* Data rule 3's count row, above the evidence it counts. Every entry is
          a door into this same page, filtered — the counts and the rows can
          never disagree because they are the same list. */}
      <StatusCounts
        label="messages"
        counts={counts}
        target="messages"
        wabaId={selectedWabaId}
        undelivered={ready?.status.counts.undelivered ?? 0}
      />
      <div className="mt-4">
        {filterBar}
        <LogGrid
          busy={turning || searched.loading}
          isLoading={shown === NOTHING_YET}
          key={before ?? "first"}
          columns={columns}
          data={rows}
          emptyMessage={emptyState}
          getRowId={(row) => String(row.id)}
          onRowClick={openMessage}
        />
      </div>
      <LogPager cursor={before} trail={trail} nextCursor={nextCursor} />
      {message !== undefined ? (
        <MessageSheet
          // Remounted per row, so one message's trail never renders over
          // another's.
          key={`message:${message}`}
          open
          onOpenChange={(open) => {
            if (!open) closeMessage();
          }}
          addressed={addressed}
          hasForwardingTarget={hasForwardingTarget}
          wabaId={selectedWabaId}
        />
      ) : null}
    </Page>
  );
}
