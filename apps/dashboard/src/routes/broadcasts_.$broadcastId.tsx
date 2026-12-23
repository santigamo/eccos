import { useMemo, useState } from "react";
import { createFileRoute, Link, useLoaderData, useRouter } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MetaErrorCell } from "../components/broadcasts/meta-error-cell";
import { CancelBroadcastDialog } from "../components/broadcasts/cancel-broadcast-dialog";
import { RecipientCounts } from "../components/broadcasts/recipient-counts";
import { FailureView } from "../components/dashboard/failure";
import { RelayEmpty, RelayNotice } from "../components/dashboard/relay-notice";
import { SectionHeading } from "../components/dashboard/plain-table";
import { Callout } from "../components/ui/callout";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import { usePageTurning } from "../components/dashboard/route-progress";
import { LogPager } from "../components/logs/log-pager";
import { normalizeSearchTrail, type PageTrail } from "../lib/page-trail";
import { RefreshControls } from "../components/logs/refresh-controls";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import { useMessages } from "../i18n/context";
import {
  RECIPIENT_STATUSES,
  STATE_TONE,
  broadcastPace,
  broadcastState,
  broadcastStateKey,
  normalizeBroadcastId,
  normalizeRecipientStatus,
  normalizeSeqCursor,
  recipientStateLabel,
} from "../lib/broadcasts";
import { loaderFailure } from "../lib/failure";
import { invalidatePage } from "../lib/invalidate";
import { EMPTY_CELL, wamidTail } from "../lib/logs";
import { LIVE_STALE_MS } from "../lib/route-stale";
import { normalizeSearchWabaId } from "../lib/search";
import { rootSendsPaused } from "../lib/sends-paused";
import { useRelay } from "../lib/storage-mode";
import { broadcasts, type BroadcastsCopy } from "../messages/broadcasts";
import { getBroadcast } from "../server/gateway";
import type { BroadcastRecipientRow } from "../server/gateway";
import { FactCell, FactsStrip, Page, StatusTag, Time } from "../ui";

/**
 * ── ONE BROADCAST ───────────────────────────────────────────────────────────
 * The campaign's summary, then its recipients in request order (seq), so a page
 * of them is the same page whenever it is loaded. Cancel is the one act.
 */

type BroadcastSearch = { wabaId?: string; status?: string; cursor?: string; trail?: PageTrail };

export const Route = createFileRoute("/broadcasts_/$broadcastId")({
  staleTime: LIVE_STALE_MS,
  validateSearch: (search: Record<string, unknown>): BroadcastSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    status: normalizeRecipientStatus(search.status),
    cursor: normalizeSeqCursor(search.cursor),
    trail: normalizeSearchTrail(search.trail, search.cursor),
  }),
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId, status: search.status, cursor: search.cursor }),
  loader: ({ deps, params }) => {
    const broadcastId = normalizeBroadcastId(params.broadcastId);
    // A malformed id is just a broadcast that is not there.
    if (!broadcastId) return Promise.resolve({ ok: true as const, data: null });
    return getBroadcast({ data: { broadcastId, ...deps } }).catch(loaderFailure);
  },
  component: BroadcastPage,
  pendingComponent: BroadcastPending,
});

const columnHelper = createColumnHelper<DataGridFeatures, BroadcastRecipientRow>();

function BroadcastPending() {
  const m = useMessages(broadcasts);
  return <GridPending title={m.detailTitle} kicker={m.kicker} columns={recipientColumns(m)} />;
}

function recipientColumns(m: BroadcastsCopy) {
  const columns = m.detail.columns;
  return [
    columnHelper.accessor("seq", {
      id: "seq",
      header: columns.seq,
      cell: (info) => <span className="font-mono text-xs tabular-nums">{info.getValue() + 1}</span>,
      meta: { headerClassName: "text-right", cellClassName: "text-right whitespace-nowrap" },
    }),
    columnHelper.accessor("to", {
      id: "to",
      header: columns.to,
      cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span>,
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("status", {
      id: "state",
      header: columns.state,
      cell: (info) => (
        <StatusTag status={recipientStateLabel(info.row.original, m)} tone={STATE_TONE[info.row.original.status]} />
      ),
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("attempts", {
      id: "attempts",
      header: columns.attempts,
      cell: (info) =>
        info.getValue() === 0 ? (
          <span className="text-muted-foreground">{EMPTY_CELL}</span>
        ) : (
          <span className="font-mono text-xs tabular-nums">{info.getValue()}</span>
        ),
      meta: { headerClassName: "text-right", cellClassName: "text-right whitespace-nowrap" },
    }),
    columnHelper.accessor("messageId", {
      id: "message",
      header: columns.message,
      cell: (info) => {
        const id = info.getValue();
        return id ? (
          <span className="font-mono text-xs" title={id}>
            {wamidTail(id)}
          </span>
        ) : (
          <span className="text-muted-foreground">{EMPTY_CELL}</span>
        );
      },
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("error", {
      id: "error",
      header: columns.error,
      cell: (info) => <MetaErrorCell raw={info.getValue()} />,
      meta: { cellClassName: "text-foreground/80" },
    }),
  ];
}

function BroadcastPage() {
  const result = Route.useLoaderData();
  const { wabaId, status, cursor, trail } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const navigate = Route.useNavigate();
  const turning = usePageTurning();
  const router = useRouter();
  const m = useMessages(broadcasts);
  const d = m.detail;
  const relay = useRelay();
  const liveRefresh = useLiveRefresh("broadcast");
  const [cancelOpen, setCancelOpen] = useState(false);
  const rows = useMemo(() => (result.ok && result.data ? result.data.recipients.items : []), [result]);

  const ready = root.ok && root.data.stage === "ready" ? root.data : null;
  const selectedWabaId = wabaId ?? ready?.scope.selectedWabaId;
  const backSearch = selectedWabaId ? { wabaId: selectedWabaId } : {};
  const refreshControls = <RefreshControls {...liveRefresh} />;

  if (!result.ok) {
    return (
      <Page title={m.detailTitle} kicker={m.kicker} actions={refreshControls}>
        <FailureView failure={result} />
      </Page>
    );
  }

  if (relay && result.data === null) {
    return (
      <Page title={m.detailTitle} kicker={m.kicker}>
        <RelayEmpty screen="broadcasts" />
      </Page>
    );
  }

  if (result.data === null) {
    return (
      <Page title={m.detailTitle} kicker={m.kicker}>
        <GridEmptyState
          label={d.notFound.label}
          description={d.notFound.description}
          action={
            <Link to="/broadcasts" search={backSearch} className="text-sm underline underline-offset-4">
              {d.notFound.back}
            </Link>
          }
        />
      </Page>
    );
  }

  const { broadcast, recipients } = result.data;
  const { counts, delivery } = broadcast;
  const running = broadcast.status === "running";
  const paused = rootSendsPaused(root);
  const state = broadcastState(broadcast, paused, m);
  const stateKey = broadcastStateKey(broadcast, paused);
  const nextCursor = recipients.nextCursor;

  const filter = (
    <>
      <label className="sr-only" htmlFor="recipient-status-filter">
        {d.filterLabel}
      </label>
      <Select
        value={status ?? "all"}
        onValueChange={(value) =>
          navigate({
            search: (prev) => ({
              ...prev,
              status: !value || value === "all" ? undefined : value,
              cursor: undefined,
            }),
          })
        }
      >
        <SelectTrigger id="recipient-status-filter" size="sm" className="w-36">
          <SelectValue>
            {(value: string | null) =>
              value === "all" ? d.allRecipients : (m.states[value as keyof typeof m.states] ?? value)
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value="all">{d.allRecipients}</SelectItem>
          {RECIPIENT_STATUSES.map((value) => (
            <SelectItem key={value} value={value}>
              {m.states[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );

  const emptyState =
    status !== undefined || cursor !== undefined ? (
      <GridEmptyState
        label={d.noMatches.label}
        description={d.noMatches.description}
        action={
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-sm"
            onClick={() => navigate({ search: () => (wabaId ? { wabaId } : {}) })}
          >
            {d.noMatches.clear}
          </Button>
        }
      />
    ) : (
      <GridEmptyState label={d.noRecipients.label} description={d.noRecipients.description} />
    );

  return (
    <Page
      title={broadcast.label ?? `${broadcast.template.name} · ${broadcast.template.language}`}
      kicker={m.kicker}
      actions={
        <>
          <Link
            to="/broadcasts"
            search={backSearch}
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {m.back}
          </Link>
          {refreshControls}
          {running ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setCancelOpen(true)}>
              {d.cancel}
            </Button>
          ) : null}
        </>
      }
    >
      <RelayNotice screen="broadcasts" />
      <div className="mb-3 flex items-center gap-2">
        <StatusTag status={state.label} tone={STATE_TONE[stateKey]} />
        {broadcast.label ? (
          <span className="font-mono text-xs text-muted-foreground">
            {broadcast.template.name} · {broadcast.template.language}
          </span>
        ) : null}
        {stateKey === "paused" ? <span className="text-xs text-muted-foreground">{state.reason}</span> : null}
      </div>
      {broadcast.status === "halted" ? (
        <Callout tone="error" className="mb-4">
          {d.stopped(broadcast.haltReason)}
        </Callout>
      ) : stateKey === "paused" ? (
        <Callout tone="warning" className="mb-4">
          {d.pausedNote(counts.queued)}
        </Callout>
      ) : null}

      <FactsStrip label={d.totals}>
        <FactCell
          kicker={d.recipientsKicker}
          value={broadcast.total}
          caption={
            broadcast.duplicatesSkipped === 0 ? d.noDuplicates : d.duplicatesSkipped(broadcast.duplicatesSkipped)
          }
        >
          <RecipientCounts
            broadcastId={broadcast.id}
            counts={counts}
            wabaId={selectedWabaId}
          />
        </FactCell>
        <FactCell kicker={d.sentKicker} value={counts.sent} caption={d.sentCaption} />
        <FactCell
          kicker={d.deliveredKicker}
          value={delivery.delivered}
          caption={d.deliveredCaption(delivery.read, delivery.failed)}
        />
      </FactsStrip>
      <p className="mt-3 text-sm text-muted-foreground">
        {d.created} <Time at={broadcast.createdAt} seconds className="font-mono text-xs" /> ·{" "}
        {d.paced(broadcastPace(broadcast.ratePerMinute))} · {d.finished}{" "}
        <Time at={broadcast.finishedAt} seconds className="font-mono text-xs" />{" "}
        · {d.phone} <span className="font-mono text-xs">{broadcast.phoneNumberId}</span> · {d.id}{" "}
        <span className="font-mono text-xs select-all">{broadcast.id}</span>
      </p>

      <div className="mt-6 flex items-center justify-between gap-3 pb-3">
        <SectionHeading title={d.recipients} />
        {filter}
      </div>
      <LogGrid
        busy={turning}
        key={cursor ?? "first"}
        columns={recipientColumns(m)}
        data={rows}
        emptyMessage={emptyState}
        getRowId={(row) => String(row.seq)}
      />
      <LogPager param="cursor" cursor={cursor} trail={trail} nextCursor={nextCursor} firstLabel={d.first} />

      {cancelOpen && selectedWabaId ? (
        <CancelBroadcastDialog
          wabaId={selectedWabaId}
          broadcast={broadcast}
          onOpenChange={setCancelOpen}
          onCancelled={() => invalidatePage(router)}
        />
      ) : null}
    </Page>
  );
}
