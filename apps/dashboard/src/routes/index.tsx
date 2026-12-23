import { createFileRoute, Link, useLoaderData } from "@tanstack/react-router";
import { useFreshRootOnMount } from "../hooks/use-root-refresh";
import type { ReactNode } from "react";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "../components/reui/frame";
import { cn } from "@/lib/utils";
import { healthReading, type HealthBanner, type HealthReading } from "../lib/health";
import { useMessages, useTimes } from "../i18n/context";
import { status as statusMessages } from "../messages/status";
import { humanMessageCount } from "../lib/setup-checklist";
import { knownMetaError } from "../lib/failure";
import { useRelay, waitingDays } from "../lib/storage-mode";
import { errors } from "../messages/errors";
import type { RecentSends } from "@eccos/gateway-contract";
import type { DashboardScope, GatewayStatus } from "../server/gateway";
import {
  COUNT_LINK,
  countTotal,
  INLINE_LINK,
  FactCell,
  FactsStrip,
  Page,
  StatusCounts,
  StatusTag,
  Time,
} from "../ui";
import { FailureView } from "../components/dashboard/failure";

export const Route = createFileRoute("/")({
  component: StatusPage,
});

/* What each health state says lives in `lib/health.ts`, pure. */

function StatusPage() {
  const result = useLoaderData({ from: "__root__" });
  const messages = useMessages(statusMessages);
  const times = useTimes();
  const { page: m } = messages;
  const relay = useRelay();
  useFreshRootOnMount();

  if (!result.ok) {
    // Standalone main wrapper: the app shell only mounts for a ready gateway,
    // so this branch renders bare — give it the same page padding as the shell.
    return (
      <main id="main-content" className="min-h-svh px-4 py-6 md:px-8 md:py-8">
        <Page title={m.title} kicker={m.kicker}>
          <FailureView failure={result} />
        </Page>
      </main>
    );
  }

  if (result.data.stage !== "ready") return null;

  const { scope } = result.data;
  const reading = healthReading(
    result.data.status,
    result.hasForwardingTarget,
    waitingDays(relay, result.deployment.contentRetentionDays),
    scope.resources.wabas.find((waba) => waba.wabaId === scope.selectedWabaId)?.readiness,
    messages,
    (at) => times.clock(at),
  );

  return (
    <Page title={m.title} kicker={m.kicker} actions={<HealthBadge reading={reading} />}>
      <StatusBanner banners={reading.banners} wabaId={result.data.scope.selectedWabaId} />
      <StatusView status={result.data.status} scope={result.data.scope} />
    </Page>
  );
}

/**
 * The live region is always mounted and renders nothing while healthy: an
 * element that appears and disappears is not reliably announced, an empty one
 * that fills up is. Healthy therefore costs no pixels — no banner, no margin.
 */
function StatusBanner({ banners, wabaId }: { banners: HealthBanner[]; wabaId: string }) {
  return (
    <output className={banners.length > 0 ? "mb-4 flex flex-col gap-2" : undefined} aria-live="polite">
      {banners.map((banner) => (
        <span key={banner.detail} className={cn("block border-l-2 px-3 py-2 text-sm text-foreground", banner.rail)}>
          {banner.detail}
          {/* Data rule 2, applied to a state instead of a number: a line naming a
              state the operator can resolve carries the door to it. The scope
              rides along, like every other link on this page. */}
          {banner.action ? (
            <>
              {" "}
              <Link to={banner.action.to} search={{ wabaId, ...banner.action.search }} className={INLINE_LINK}>
                {banner.action.label}
              </Link>
            </>
          ) : null}
        </span>
      ))}
    </output>
  );
}

function HealthBadge({ reading }: { reading: HealthReading }) {
  const { page: m } = useMessages(statusMessages);
  return (
    <div className="flex items-center">
      <span className="sr-only">{m.gatewayStatus}</span>
      <StatusTag status={reading.label} />
    </div>
  );
}

function StatusView({ status, scope }: { status: GatewayStatus; scope: DashboardScope }) {
  const { connection, counts } = status;
  const { connection: m } = useMessages(statusMessages).page;
  return (
    <>
      <FactsStripSection
        counts={counts}
        selectedWabaId={scope.selectedWabaId}
        phones={scope.resources.wabas.find((waba) => waba.wabaId === scope.selectedWabaId)?.phones ?? []}
        quiet={status.health === "healthy"}
      />

      {/* `fit`: the connection panel sizes to its four fields. Without it the
          panel grows to fill its frame and opens a hole under the list. */}
      <StatusPanel title={m.title} fit className="mt-6">
        <dl className="m-0 divide-y divide-(--frame-panel-border-color)">
          <Field label={m.wabaId} value={connection.wabaId} />
          <Field label={m.phoneNumberId} value={connection.phoneNumberId} />
          <Field label={m.displayPhone} value={connection.displayPhone} />
          <Field label={m.connectedAt} value={connection.connectedAt ? <Time at={connection.connectedAt} /> : null} />
        </dl>
      </StatusPanel>

      <ScopePanel scope={scope} />

      <p className="mt-auto pt-8 text-muted-foreground text-xs">
        {status.name} · v{status.version}
      </p>
    </>
  );
}

function ScopePanel({ scope }: { scope: DashboardScope }) {
  const account = scope.resources.account;
  const { scope: m } = useMessages(statusMessages).page;
  return (
    <StatusPanel title={m.title} fit className="mt-6">
      <dl className="m-0 divide-y divide-(--frame-panel-border-color)">
        <Field label={m.mode} value={m.accountScoped} />
        <Field label={m.account} value={account?.name || null} />
        <Field label={m.accountId} value={account?.accountId || scope.accountId} />
        <Field label={m.selectedWaba} value={scope.selectedWabaId} />
      </dl>
      <div className="border-t border-(--frame-panel-border-color) pt-3">
        <p className="text-muted-foreground text-xs uppercase tracking-wider">{m.registered}</p>
        <ul className="m-0 mt-3 list-none space-y-3 p-0">
          {scope.resources.wabas.map((waba) => (
            <li key={waba.wabaId}>
              <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground">
                <span className="font-mono text-xs">{waba.wabaId}</span>
                {waba.wabaId === scope.selectedWabaId ? (
                  <span className="text-muted-foreground text-[11px] uppercase tracking-wider">{m.selected}</span>
                ) : null}
              </p>
              <ul className="m-0 mt-1 list-none space-y-1 border-l border-(--line) pl-3 text-muted-foreground text-xs">
                {waba.phones.map((phone) => (
                  <li key={phone.phoneNumberId}>
                    <span className="font-mono">{phone.phoneNumberId}</span>
                    <span className="ml-2">{phone.displayPhoneNumber || m.notLabelled}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </StatusPanel>
  );
}

/**
 * The strip that opens the page: hatch then facts, the landing's chapter
 * opening — the pulse first, reference details after. The cells themselves are
 * the shared house idiom (`FactCell` in `src/ui.tsx`); every figure is a door
 * into the log that proves it.
 */
function FactsStripSection({
  counts,
  selectedWabaId,
  phones,
  quiet,
}: {
  counts: GatewayStatus["counts"];
  selectedWabaId: string;
  phones: { phoneNumberId: string; displayPhoneNumber: string }[];
  /** A healthy gateway's failed counts are history: muted ink, not red. */
  quiet: boolean;
}) {
  const outbound = countTotal(counts.outbound);
  const deliveries = countTotal(counts.deliveries);
  const byType = counts.inboundByType ?? {};
  const humanEvents = humanMessageCount(byType);
  const m = useMessages(statusMessages).page;
  return (
    <FactsStrip label={m.traffic} columns={counts.recent ? 4 : 3}>
      <FactCell
        kicker={m.events.kicker}
        caption={m.events.caption}
        value={
          <Link
            to="/events"
            search={{ wabaId: selectedWabaId }}
            aria-label={m.events.aria(counts.inbound)}
            className={COUNT_LINK}
          >
            {counts.inbound}
          </Link>
        }
      >
        {/* The caption says CALLBACKS, not messages, and the sub-line says how
            many were a human. This cell used to be "Inbound / events received",
            which on a workspace whose only traffic was its own delivery
            receipts read as inbound customer messages that did not exist. */}
        <p className="mt-3 text-muted-foreground text-sm">{m.events.fromPeople(humanEvents)}</p>
      </FactCell>
      <FactCell
        kicker={m.messages.kicker}
        caption={m.messages.caption}
        value={
          <Link
            to="/messages"
            search={{ wabaId: selectedWabaId }}
            aria-label={m.messages.aria(outbound)}
            className={COUNT_LINK}
          >
            {outbound}
          </Link>
        }
      >
        <StatusCounts
          label="messages"
          counts={counts.outbound}
          target="messages"
          wabaId={selectedWabaId}
          quiet={quiet}
          undelivered={counts.undelivered ?? 0}
        />
      </FactCell>
      <FactCell
        kicker={m.forwards.kicker}
        caption={m.forwards.caption}
        value={
          <Link
            to="/deliveries"
            search={{ wabaId: selectedWabaId }}
            aria-label={m.forwards.aria(deliveries)}
            className={COUNT_LINK}
          >
            {deliveries}
          </Link>
        }
      >
        <StatusCounts
          label="deliveries"
          counts={counts.deliveries}
          target="deliveries"
          wabaId={selectedWabaId}
          quiet={quiet}
        />
      </FactCell>
      {counts.recent ? <RecentUndelivered recent={counts.recent} selectedWabaId={selectedWabaId} phones={phones} /> : null}
    </FactsStrip>
  );
}

/**
 * The last 24 hours of sends Meta accepted and then failed to deliver, so a wave (a coexistence
 * switch, a template that breaks) shows here without anyone opening the log. Recent by
 * construction, so it keeps its red under a healthy gateway (data rule 1). Reasons in words; by
 * line only when more than one line sent.
 */
export function RecentUndelivered({
  recent,
  selectedWabaId,
  phones,
}: {
  recent: RecentSends;
  selectedWabaId: string;
  phones: { phoneNumberId: string; displayPhoneNumber: string }[];
}) {
  const m = useMessages(statusMessages).page.undelivered;
  const meta = useMessages(errors).meta;
  const reasons = new Map<string, number>();
  for (const [code, n] of Object.entries(recent.byCode)) {
    const reason = knownMetaError(code || null, meta)?.title ?? m.otherReason;
    reasons.set(reason, (reasons.get(reason) ?? 0) + n);
  }
  // Every line that sent today, the WABA's own numbers first, so the lines add up to the figure.
  const ids = Object.keys(recent.byPhone);
  const known = phones.filter((phone) => phone.phoneNumberId in recent.byPhone).map((phone) => phone.phoneNumberId);
  const lines = ids.length > 1 ? [...known, ...ids.filter((id) => !known.includes(id))] : [];
  const label = (id: string) =>
    phones.find((phone) => phone.phoneNumberId === id)?.displayPhoneNumber || id || m.noNumber;
  return (
    <FactCell
      kicker={m.kicker}
      caption={m.caption(recent.sends)}
      value={
        <Link
          to="/messages"
          search={{ outcome: "undelivered", wabaId: selectedWabaId }}
          aria-label={m.aria(recent.undelivered, recent.sends)}
          className={cn(COUNT_LINK, recent.undelivered > 0 && "text-destructive-foreground")}
        >
          {recent.undelivered}
        </Link>
      }
    >
      {reasons.size > 0 ? (
        <ul aria-label={m.byReason} className="m-0 mt-3 list-none space-y-1 p-0 text-sm">
          {[...reasons].sort((a, b) => b[1] - a[1]).map(([reason, n]) => (
            <li key={reason} className="flex justify-between gap-3">
              <span className="text-foreground/80">{reason}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{n}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {lines.length > 0 ? (
        <ul aria-label={m.byNumber} className="m-0 mt-3 list-none space-y-1 border-t border-(--line) p-0 pt-3 text-xs">
          {lines.map((id) => {
            const line = recent.byPhone[id] ?? { sends: 0, undelivered: 0 };
            return (
              <li key={id} className="flex justify-between gap-3">
                <span className={cn("min-w-0 truncate text-muted-foreground", id && "font-mono")}>{label(id)}</span>
                <span
                  className={cn(
                    "shrink-0 whitespace-nowrap tabular-nums",
                    line.undelivered > 0 ? "text-destructive-foreground" : "text-muted-foreground",
                  )}
                >
                  {m.ratio(line.undelivered, line.sends)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </FactCell>
  );
}

function StatusPanel({
  title,
  fit,
  className,
  children,
}: {
  title: string;
  fit?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Frame variant="default" spacing="sm" className={className}>
      <FramePanel fit={fit}>
        <FrameHeader>
          <FrameTitle className="text-[11px] font-medium tracking-wider uppercase text-muted-foreground">
            {title}
          </FrameTitle>
        </FrameHeader>
        {children}
      </FramePanel>
    </Frame>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-right text-foreground text-sm break-all">{value ?? "\u2014"}</dd>
    </div>
  );
}
