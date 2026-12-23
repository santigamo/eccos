import { useMemo } from "react";
import { createFileRoute, Link, useLoaderData } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import { BroadcastExample } from "../components/broadcasts/broadcast-example";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import { usePageTurning } from "../components/dashboard/route-progress";
import { LogPager } from "../components/logs/log-pager";
import { normalizeSearchTrail, type PageTrail } from "../lib/page-trail";
import { RefreshControls } from "../components/logs/refresh-controls";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { FailureView } from "../components/dashboard/failure";
import { RelayEmpty, RelayNotice } from "../components/dashboard/relay-notice";
import { FirstRun } from "../components/sending/first-run";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import { formatNumber } from "../i18n/format";
import { useMessages } from "../i18n/context";
import { STATE_TONE, broadcastState, broadcastStateKey, broadcastsFirstRun, normalizeBroadcastId } from "../lib/broadcasts";
import { broadcastCurl, wabaPath } from "../lib/curl";
import { loaderFailure } from "../lib/failure";
import { rootRole } from "../lib/root-role";
import { LIVE_STALE_MS } from "../lib/route-stale";
import { normalizeSearchWabaId } from "../lib/search";
import { broadcastBlock, rootSendsPaused, scopedWaba } from "../lib/sends-paused";
import { useRelay } from "../lib/storage-mode";
import { BulkGateBanner } from "../components/numbers/bulk-gate-banner";
import { broadcasts, type BroadcastsCopy } from "../messages/broadcasts";
import { capabilities } from "../messages/capabilities";
import { gatewayOriginOrNull, listBroadcasts } from "../server/gateway";
import type { BroadcastSummary } from "../server/gateway";
import { COUNT_LINK, Page, StatusTag, Time } from "../ui";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * ── BROADCASTS ──────────────────────────────────────────────────────────────
 * One approved template sent to many recipients, paced by the gateway. The
 * list is the campaigns; the recipients live one click down. Counts speak the
 * Eccos → Meta hop (`sent` / `failed`); Delivered and Read are Meta's later
 * receipts for the messages that were sent.
 */

type BroadcastsSearch = { wabaId?: string; cursor?: string; trail?: PageTrail };

const GUIDE_HREF = "https://docs.eccos.chat/bulk-sending";

export const Route = createFileRoute("/broadcasts")({
  staleTime: LIVE_STALE_MS,
  validateSearch: (search: Record<string, unknown>): BroadcastsSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    cursor: normalizeBroadcastId(search.cursor),
    trail: normalizeSearchTrail(search.trail, search.cursor),
  }),
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId, cursor: search.cursor }),
  loader: async ({ deps }) => {
    const list = await listBroadcasts({ data: deps }).catch(loaderFailure);
    // The origin only fills the first-run block's request.
    const firstRun = list.ok && broadcastsFirstRun(list.data.items, deps.cursor);
    const origin = firstRun ? await gatewayOriginOrNull() : null;
    return { list, origin };
  },
  component: BroadcastsPage,
  pendingComponent: BroadcastsPending,
});

const columnHelper = createColumnHelper<DataGridFeatures, BroadcastSummary>();

const numeric = {
  headerClassName: "text-right",
  cellClassName: "text-right whitespace-nowrap",
};

const countCell = (m: BroadcastsCopy, value: number) => (
  <span className="font-mono text-xs tabular-nums">{formatNumber(m.locale, value)}</span>
);

function BroadcastsPending() {
  const m = useMessages(broadcasts);
  return <GridPending title={m.title} kicker={m.kicker} columns={broadcastColumns({ m, paused: false })} />;
}

function broadcastColumns({
  m,
  wabaId,
  showPhone = false,
  paused,
}: {
  m: BroadcastsCopy;
  wabaId?: string;
  showPhone?: boolean;
  paused: boolean;
}) {
  const columns = m.list.columns;
  return [
    // The row's door: the same anatomy as the MESSAGE cell on /messages.
    columnHelper.accessor("template", {
      id: "broadcast",
      header: columns.broadcast,
      cell: (info) => {
        const row = info.row.original;
        return (
          <Link
            to="/broadcasts/$broadcastId"
            params={{ broadcastId: row.id }}
            search={wabaId ? { wabaId } : {}}
            onClick={(event) => event.stopPropagation()}
            className={`text-foreground ${COUNT_LINK} hover:text-ink`}
          >
            {row.label ? (
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{row.label}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {row.template.name} · {row.template.language}
                </span>
              </span>
            ) : (
              <>
                {row.template.name}
                <span className="text-muted-foreground"> · {row.template.language}</span>
              </>
            )}
          </Link>
        );
      },
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("createdAt", {
      id: "created",
      header: columns.created,
      cell: (info) => <Time at={info.getValue()} seconds className="font-mono text-xs" />,
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("status", {
      id: "state",
      header: columns.state,
      cell: (info) => {
        const { label, reason } = broadcastState(info.row.original, paused, m);
        const tone = STATE_TONE[broadcastStateKey(info.row.original, paused)];
        return (
          <span className="inline-flex items-center gap-2">
            <StatusTag status={label} tone={tone} />
            {reason ? <span className="max-w-64 truncate text-xs text-muted-foreground" title={reason}>{reason}</span> : null}
          </span>
        );
      },
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("total", {
      id: "recipients",
      header: columns.recipients,
      cell: (info) => countCell(m, info.getValue()),
      meta: numeric,
    }),
    columnHelper.display({
      id: "sent",
      header: columns.sent,
      cell: (info) => countCell(m, info.row.original.counts.sent),
      meta: numeric,
    }),
    columnHelper.display({
      id: "delivered",
      header: columns.delivered,
      cell: (info) => countCell(m, info.row.original.delivery.delivered),
      meta: numeric,
    }),
    columnHelper.display({
      id: "read",
      header: columns.read,
      cell: (info) => countCell(m, info.row.original.delivery.read),
      meta: numeric,
    }),
    columnHelper.display({
      id: "failed",
      header: columns.failed,
      cell: (info) => {
        const { failed, unknown } = info.row.original.counts;
        if (failed + unknown === 0) return countCell(m, 0);
        return (
          <span className="inline-flex gap-2">
            {(
              [
                ["failed", failed],
                ["unknown", unknown],
              ] as const
            )
              .filter(([, count]) => count > 0)
              .map(([status, count]) => (
                <Link
                  key={status}
                  to="/broadcasts/$broadcastId"
                  params={{ broadcastId: info.row.original.id }}
                  search={{ status, ...(wabaId ? { wabaId } : {}) }}
                  onClick={(event) => event.stopPropagation()}
                  className={`font-mono text-xs tabular-nums text-destructive-foreground ${COUNT_LINK}`}
                >
                  {status === "unknown" ? m.list.unknownCount(count) : formatNumber(m.locale, count)}
                </Link>
              ))}
          </span>
        );
      },
      meta: numeric,
    }),
    ...(showPhone
      ? [
          columnHelper.accessor("phoneNumberId", {
            id: "phone_number_id",
            header: columns.phone,
            cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span>,
            meta: { cellClassName: "text-foreground/80 break-all" },
          }),
        ]
      : []),
  ];
}

function BroadcastsPage() {
  const { list: result, origin } = Route.useLoaderData();
  const { wabaId, cursor, trail } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const navigate = Route.useNavigate();
  const turning = usePageTurning();
  const m = useMessages(broadcasts);
  const caps = useMessages(capabilities);
  const liveRefresh = useLiveRefresh("broadcasts");
  const refreshControls = <RefreshControls {...liveRefresh} />;
  const relay = useRelay();
  const canOperate = !relay && (rootRole(root)?.canOperate ?? false);
  const newSearch = wabaId ? { wabaId } : {};
  const blocked = broadcastBlock(root, wabaId, m, caps.bulkRefusal);
  const newBroadcast = !canOperate ? null : blocked ? (
    <Button type="button" variant="outline" disabled title={blocked}>
      {m.newBroadcast}
    </Button>
  ) : (
    <Link to="/broadcasts/new" search={newSearch} className={buttonVariants()}>
      {m.newBroadcast}
    </Link>
  );
  const gate = canOperate ? <BulkGateBanner waba={scopedWaba(root, wabaId)} what="broadcast" /> : null;
  const rows = useMemo(() => (result.ok ? result.data.items : []), [result]);

  if (!result.ok) {
    return (
      <Page title={m.title} kicker={m.kicker} actions={refreshControls}>
        <FailureView failure={result} />
      </Page>
    );
  }

  const ready = root.ok && root.data.stage === "ready" ? root.data : null;
  const selectedWabaId = wabaId ?? ready?.scope.selectedWabaId;
  const phones =
    ready?.scope.resources.wabas.find((waba) => waba.wabaId === selectedWabaId)?.phones ?? [];
  const backSearch = selectedWabaId ? { wabaId: selectedWabaId } : {};
  const guide = { href: GUIDE_HREF, label: m.guide };

  if (relay && broadcastsFirstRun(rows, cursor)) {
    return (
      <Page title={m.title} kicker={m.kicker} actions={refreshControls}>
        <RelayEmpty screen="broadcasts" />
      </Page>
    );
  }

  if (broadcastsFirstRun(rows, cursor)) {
    return (
      <Page title={m.title} kicker={m.kicker} actions={refreshControls}>
        {gate}
        <FirstRun
          label={m.list.firstRun.label}
          title={m.list.firstRun.title}
          lede={m.list.firstRun.lede}
          door={{
            sentence: m.list.firstRun.doorSentence,
            requests: [{ method: "POST", path: wabaPath(selectedWabaId, "/broadcasts") }],
            curl: broadcastCurl(selectedWabaId, origin),
            guide,
            canCreateKey: rootRole(root)?.canAdminister ?? false,
          }}
          action={
            newBroadcast ? (
              <>
                {newBroadcast}
                <span className="text-sm text-muted-foreground">{blocked ?? m.list.firstRun.hint}</span>
              </>
            ) : undefined
          }
          fullRequestLabel={m.list.firstRun.fullRequest}
          example={<BroadcastExample />}
          footnote={m.list.firstRun.footnote}
        />
      </Page>
    );
  }

  return (
    <Page
      title={m.title}
      kicker={m.kicker}
      actions={
        <>
          {refreshControls}
          {newBroadcast}
        </>
      }
      intro={
        <>
          {m.list.intro}{" "}
          <a href={guide.href} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">
            {guide.label} ↗
          </a>
        </>
      }
    >
      <RelayNotice screen="broadcasts" />
      {gate}
      <LogGrid
        busy={turning}
        key={cursor ?? "first"}
        columns={broadcastColumns({ m, wabaId: selectedWabaId, showPhone: phones.length > 1, paused: rootSendsPaused(root) })}
        data={rows}
        emptyMessage={
          <GridEmptyState
            label={m.list.noMore.label}
            description={m.list.noMore.description}
            action={
              <Link to="/broadcasts" search={backSearch} className="text-sm underline underline-offset-4">
                {m.list.noMore.back}
              </Link>
            }
          />
        }
        getRowId={(row) => row.id}
        onRowClick={(row) =>
          navigate({
            to: "/broadcasts/$broadcastId",
            params: { broadcastId: row.id },
            search: backSearch,
          })
        }
      />
      <LogPager param="cursor" cursor={cursor} trail={trail} nextCursor={result.data.nextCursor} />
    </Page>
  );
}
