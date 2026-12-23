import { useMemo, useState } from "react";
import { toast } from "sonner";
import { createFileRoute, useLoaderData, useRouter } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import type { BulkSendRefusal } from "@eccos/gateway-contract";

import { Button } from "@/components/ui/button";
import { MetaErrorCell } from "../components/broadcasts/meta-error-cell";
import { FailureView } from "../components/dashboard/failure";
import { RelayEmpty, RelayNotice } from "../components/dashboard/relay-notice";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import { usePageTurning } from "../components/dashboard/route-progress";
import { LogPager } from "../components/logs/log-pager";
import { normalizeSearchTrail, type PageTrail } from "../lib/page-trail";
import { RefreshControls } from "../components/logs/refresh-controls";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { CancelScheduledDialog } from "../components/scheduled/cancel-scheduled-dialog";
import { ScheduleSendSheet } from "../components/scheduled/schedule-send-sheet";
import { ScheduledExample } from "../components/scheduled/scheduled-example";
import { ScheduledStatusTabs } from "../components/scheduled/scheduled-status-tabs";
import { SendAtCell } from "../components/scheduled/send-at-cell";
import { FirstRun } from "../components/sending/first-run";
import { Callout } from "../components/ui/callout";
import { useLiveRefresh } from "../hooks/use-live-refresh";
import { useMessages, useTimes, useTimeZone } from "../i18n/context";
import { scheduledCurl, tomorrowAtNine } from "../lib/curl";
import { loaderFailure } from "../lib/failure";
import { invalidatePage } from "../lib/invalidate";
import { EMPTY_CELL, wamidTail } from "../lib/logs";
import { rootRole } from "../lib/root-role";
import { LIVE_STALE_MS } from "../lib/route-stale";
import {
  normalizeScheduledStatus,
  normalizeScheduleKey,
  readsSoonestFirst,
  scheduledEmpty,
  scheduledFirstRun,
  scheduledOutcome,
} from "../lib/scheduled";
import { shortWhen } from "../lib/schedule-draft";
import { normalizeSearchWabaId } from "../lib/search";
import { useRelay } from "../lib/storage-mode";
import { rootSendsPaused, scopedWaba } from "../lib/sends-paused";
import { bulkRefusal } from "../lib/capabilities";
import { BulkGateBanner } from "../components/numbers/bulk-gate-banner";
import { capabilities } from "../messages/capabilities";
import { type ScheduledCopy, scheduled as scheduledMessages } from "../messages/scheduled";
import { gatewayOriginOrNull, listScheduled } from "../server/gateway";
import type { ScheduledSend, ScheduledStatus } from "../server/gateway";
import { Page, StatusTag } from "../ui";

/**
 * ── SCHEDULED ───────────────────────────────────────────────────────────────
 * One approved template to one recipient at a set time, under the client's key.
 * One status at a time: pending reads soonest first, the ended ones newest first.
 * Outcomes speak the Eccos → Meta hop.
 */

type ScheduledSearch = { wabaId?: string; status?: ScheduledStatus; cursor?: string; trail?: PageTrail };

const GUIDE_HREF = "https://docs.eccos.chat/scheduled-sends";

export const Route = createFileRoute("/scheduled")({
  staleTime: LIVE_STALE_MS,
  validateSearch: (search: Record<string, unknown>): ScheduledSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    status: normalizeScheduledStatus(search.status),
    cursor: normalizeScheduleKey(search.cursor),
    trail: normalizeSearchTrail(search.trail, search.cursor),
  }),
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId, status: search.status, cursor: search.cursor }),
  loader: async ({ deps }) => {
    const list = await listScheduled({ data: deps }).catch(loaderFailure);
    // The origin only fills the first-run block's request.
    const firstRun = list.ok && scheduledFirstRun(list.data.counts);
    const origin = firstRun ? await gatewayOriginOrNull() : null;
    return { list, origin };
  },
  component: ScheduledPage,
  pendingComponent: ScheduledPending,
});

const columnHelper = createColumnHelper<DataGridFeatures, ScheduledSend>();

function ScheduledPending() {
  const m = useMessages(scheduledMessages);
  const held = useMessages(capabilities).held;
  return <GridPending title={m.title} kicker={m.kicker} columns={scheduledColumns(m, held)} />;
}

/** The idempotency key, with when it was created and last updated on hover. */
function KeyCell({ row, m }: { row: ScheduledSend; m: ScheduledCopy }) {
  const times = useTimes();
  return (
    <span className="font-mono text-xs break-all" title={m.keyTitle(times.dateTime(row.createdAt, true), times.dateTime(row.updatedAt, true))}>
      {row.key}
    </span>
  );
}

function scheduledColumns(
  m: ScheduledCopy,
  held: Record<BulkSendRefusal, string>,
  opts: { showPhone?: boolean; onCancel?: (row: ScheduledSend) => void } = {},
) {
  return [
    columnHelper.accessor("sendAt", {
      id: "send_at",
      header: m.columns.sendAt,
      cell: (info) => <SendAtCell row={info.row.original} />,
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("key", {
      id: "key",
      header: m.columns.key,
      cell: (info) => <KeyCell row={info.row.original} m={m} />,
    }),
    columnHelper.accessor("to", {
      id: "to",
      header: m.columns.to,
      cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span>,
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("template", {
      id: "template",
      header: m.columns.template,
      cell: (info) => (
        <>
          {info.getValue().name}
          <span className="text-muted-foreground"> · {info.getValue().language}</span>
        </>
      ),
      meta: { cellClassName: "whitespace-nowrap" },
    }),
    columnHelper.accessor("attempts", {
      id: "attempts",
      header: m.columns.attempts,
      cell: (info) =>
        info.getValue() === 0 ? (
          <span className="text-muted-foreground">{EMPTY_CELL}</span>
        ) : (
          <span className="font-mono text-xs tabular-nums">{info.getValue()}</span>
        ),
      meta: { headerClassName: "text-right", cellClassName: "text-right whitespace-nowrap" },
    }),
    columnHelper.display({
      id: "outcome",
      header: m.columns.outcome,
      cell: (info) => {
        const outcome = scheduledOutcome(info.row.original);
        if (!outcome) return <span className="text-muted-foreground">{EMPTY_CELL}</span>;
        switch (outcome.kind) {
          case "message":
            return (
              <span className="font-mono text-xs" title={outcome.messageId}>
                {wamidTail(outcome.messageId)}
              </span>
            );
          case "expired":
            return <span className="text-muted-foreground">{m.expired}</span>;
          case "error":
            return <MetaErrorCell raw={outcome.raw} />;
          case "unknown":
            return m.unknownOutcome;
          case "held":
            return (
              <span className="inline-flex items-center gap-2">
                <StatusTag status={m.states.held} tone="warning" />
                <span className="text-xs text-muted-foreground">{held[outcome.reason]}</span>
              </span>
            );
        }
      },
      meta: { cellClassName: "text-foreground/80" },
    }),
    ...(opts.showPhone
      ? [
          columnHelper.accessor("phoneNumberId", {
            id: "phone_number_id",
            header: m.columns.phone,
            cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span>,
            meta: { cellClassName: "text-foreground/80 break-all" },
          }),
        ]
      : []),
    ...(opts.onCancel
      ? [
          columnHelper.display({
            id: "actions",
            header: () => <span className="sr-only">{m.columns.actions}</span>,
            cell: (info) => (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  opts.onCancel?.(info.row.original);
                }}
              >
                {m.cancel}
              </Button>
            ),
            meta: { headerClassName: "text-right", cellClassName: "text-right whitespace-nowrap" },
          }),
        ]
      : []),
  ];
}

function ScheduledPage() {
  const { list: result, origin } = Route.useLoaderData();
  const { wabaId, status = "pending", cursor, trail } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const router = useRouter();
  const navigate = Route.useNavigate();
  const turning = usePageTurning();
  const m = useMessages(scheduledMessages);
  const zone = useTimeZone();
  const caps = useMessages(capabilities);
  const relay = useRelay();
  const liveRefresh = useLiveRefresh("scheduled");
  const refreshControls = <RefreshControls {...liveRefresh} />;
  const [cancelling, setCancelling] = useState<ScheduledSend | null>(null);
  const [scheduling, setScheduling] = useState(false);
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
  const { counts, nextCursor } = result.data;
  const canSchedule = Boolean(!relay && rootRole(root)?.canOperate && selectedWabaId && phones.length > 0);
  const waba = scopedWaba(root, wabaId);
  const refusal = bulkRefusal(waba);
  const gate = canSchedule ? <BulkGateBanner waba={waba} what="scheduled" /> : null;
  const guide = { href: GUIDE_HREF, label: m.guide };
  const scheduleButton = (variant: "default" | "outline") => (
    <Button
      type="button"
      variant={variant}
      size={variant === "outline" ? "sm" : "default"}
      disabled={refusal !== null}
      title={refusal ? caps.bulkRefusal[refusal] : undefined}
      onClick={() => setScheduling(true)}
    >
      {m.schedule}
    </Button>
  );
  const scheduleSheet =
    scheduling && selectedWabaId ? (
      <ScheduleSendSheet
        wabaId={selectedWabaId}
        phones={phones}
        onOpenChange={setScheduling}
        onScheduled={(created) => {
          setScheduling(false);
          toast(m.scheduledFor(shortWhen(created.sendAt, zone, m.locale)));
          // The new row is pending: show that tab from its first page, or re-read the one on screen.
          if (status !== "pending" || cursor !== undefined) navigate({ search: () => (wabaId ? { wabaId } : {}) });
          else void invalidatePage(router);
        }}
        onStale={() => void invalidatePage(router)}
      />
    ) : null;

  if (relay && scheduledFirstRun(counts)) {
    return (
      <Page title={m.title} kicker={m.kicker} actions={refreshControls}>
        <RelayEmpty screen="scheduled" />
      </Page>
    );
  }

  if (scheduledFirstRun(counts)) {
    const path = "…/scheduled/appt-8812";
    return (
      <Page title={m.title} kicker={m.kicker} actions={refreshControls}>
        {gate}
        <FirstRun
          label={m.firstRun.label}
          title={m.firstRun.title}
          lede={m.firstRun.lede}
          action={
            canSchedule ? (
              <>
                {scheduleButton(refusal ? "outline" : "default")}
                <span className="text-sm text-muted-foreground">
                  {refusal ? caps.bulkRefusal[refusal] : m.firstRun.hint}
                </span>
              </>
            ) : undefined
          }
          door={{
            sentence: m.firstRun.doorSentence,
            requests: [
              { method: "PUT", path, note: m.firstRun.schedule },
              { method: "PUT", path, note: m.firstRun.move },
              { method: "DELETE", path, note: m.firstRun.cancel },
            ],
            curl: scheduledCurl(selectedWabaId, origin, tomorrowAtNine(new Date())),
            guide,
            canCreateKey: rootRole(root)?.canAdminister ?? false,
          }}
          fullRequestLabel={m.firstRun.fullRequest}
          example={<ScheduledExample />}
          footnote={m.firstRun.footnote}
        />
        {scheduleSheet}
      </Page>
    );
  }

  const empty = scheduledEmpty(m)[status];
  const emptyState =
    cursor !== undefined ? (
      <GridEmptyState
        label={m.empty.noMatches.label}
        description={m.empty.noMatches.description}
        action={
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-sm"
            onClick={() => navigate({ search: (prev) => ({ ...prev, cursor: undefined }) })}
          >
            {m.empty.noMatches.back}
          </Button>
        }
      />
    ) : (
      <GridEmptyState
        label={empty.label}
        description={empty.description}
        action={
          status === "pending" ? undefined : (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-sm"
              onClick={() => navigate({ search: () => (wabaId ? { wabaId } : {}) })}
            >
              {m.showPending}
            </Button>
          )
        }
      />
    );

  return (
    <Page
      title={m.title}
      kicker={m.kicker}
      actions={
        <>
          {refreshControls}
          {canSchedule ? scheduleButton("outline") : null}
        </>
      }
      intro={
        <>
          {m.intro}{" "}
          <a href={guide.href} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">
            {guide.label} ↗
          </a>
        </>
      }
    >
      <RelayNotice screen="scheduled" />
      {rootSendsPaused(root) && counts.pending > 0 ? (
        <Callout tone="warning" className="mb-4">
          {m.pausedNote(counts.pending)}
        </Callout>
      ) : null}
      {gate}
      <ScheduledStatusTabs counts={counts} status={status} wabaId={wabaId} />
      <LogGrid
        busy={turning}
        key={cursor ?? "first"}
        columns={scheduledColumns(m, caps.held, {
          showPhone: phones.length > 1,
          onCancel: status === "pending" ? setCancelling : undefined,
        })}
        data={rows}
        emptyMessage={emptyState}
        getRowId={(row) => row.key}
      />
      <LogPager
        param="cursor"
        cursor={cursor}
        trail={trail}
        nextCursor={nextCursor}
        firstLabel={readsSoonestFirst(status) ? m.soonest : undefined}
      />
      {cancelling && selectedWabaId ? (
        <CancelScheduledDialog
          wabaId={selectedWabaId}
          scheduled={cancelling}
          onOpenChange={(open) => !open && setCancelling(null)}
          onCancelled={() => invalidatePage(router)}
        />
      ) : null}
      {scheduleSheet}
    </Page>
  );
}
