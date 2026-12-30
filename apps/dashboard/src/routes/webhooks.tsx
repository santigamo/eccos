import { createFileRoute, Link, useLoaderData, useRouter } from "@tanstack/react-router";
import { invalidateRoutes, rootRouteId } from "../lib/invalidate";
import { useMessages } from "../i18n/context";
import { status as statusMessages } from "../messages/status";
import { webhooks } from "../messages/webhooks";
import type { ReactNode } from "react";
import type { SubscriberLatency } from "@eccos/gateway-contract";
import { getAccountWebhook, getPlatform, getSubscriberConfig } from "../server/gateway";
import type { OperatorCounts, SubscriberConfig } from "../server/gateway";
import {
  COUNT_LINK,
  FactCell,
  FactsStrip,
  INLINE_LINK,
  Page,
  StatusCounts,
  StatusTag,
  countTotal,
  Time,
  statusWord,
} from "../ui";
import { cn } from "@/lib/utils";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { FailureView } from "../components/dashboard/failure";
import { BesidesMessages } from "../components/dashboard/besides-messages";
import { ForwardingTargetPanel } from "../components/dashboard/forwarding-target";
import { ReturnOriginPanel } from "../components/dashboard/return-origin";
import { ResubscribeAction } from "../components/dashboard/resubscribe-action";
import { HeldNotice } from "../components/logs/held-notice";
import {
  SLOW_ANSWER_MS,
  circuitReading,
  fmtDuration,
  forwardingTag,
  readLastForward,
  slowAnswerMs,
} from "../lib/forwarding";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "../components/reui/frame";
import { CONFIG_STALE_MS } from "../lib/route-stale";
import { useRelay, waitingDays } from "../lib/storage-mode";
import { rootRole } from "../lib/root-role";
import { hasWabaScope } from "../lib/scope-requirements";

/**
 * Webhooks — both legs of the plumbing, on one page.
 *
 * Meta → Eccos is the callback URL and its subscription ("From Meta", below);
 * Eccos → you is the forwarding target. A developer who says "webhooks" means
 * whichever of the two is currently broken, so the page shows both, in that
 * order of ownership: the half they configure first, then the half Meta owns,
 * then the contract their receiver has to satisfy.
 *
 * `requires: "none"`: the forwarding target belongs to the workspace, and a
 * platform names it before its first number connects. With no number the page
 * is the target and the reference; the per-number facts and the Meta leg join
 * once a number exists, whatever its provisioning status. A platform also sets
 * its connect sessions' return origin here, under its target.
 */
export const Route = createFileRoute("/webhooks")({
  staleTime: CONFIG_STALE_MS,
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId }),
  // `readAt` is stamped with the read so SSR and hydration compare the breaker
  // against the same instant.
  // The number's own reading needs a number: the root says whether there is one.
  loader: async ({ deps, parentMatchPromise }) => {
    const root = (await parentMatchPromise).loaderData;
    const hasWaba = root?.ok === true && hasWabaScope(root.data);
    const [account, waba, platform] = await Promise.all([
      getAccountWebhook(),
      hasWaba ? getSubscriberConfig({ data: { wabaId: deps.wabaId } }) : Promise.resolve({ ok: true as const, data: null }),
      getPlatform(),
    ]);
    return { account, waba, platform, readAt: Date.now() };
  },
  component: WebhooksPage,
  pendingComponent: WebhooksPending,
});

const TAG_KEYS = { forwarding: "forwarding", paused: "paused", "no target": "noTarget" } as const;
const TAG_TONES = { forwarding: "success", paused: "warning", "no target": "warning" } as const;

/** The page's own title over its facts strip and target panel, still to be read. */
function WebhooksPending() {
  const m = useMessages(webhooks).page;
  return (
    <Page title={m.title} kicker={m.kicker}>
      <div aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </Page>
  );
}

function WebhooksPage() {
  const { account, waba, platform, readAt } = Route.useLoaderData();
  const { wabaId } = Route.useSearch();
  const root = useLoaderData({ from: "__root__" });
  const router = useRouter();
  const m = useMessages(webhooks);
  const relay = useRelay();

  const ready = root.ok && root.data.stage === "ready" ? root.data : null;
  const pending =
    root.ok && root.data.stage === "account-ready" ? root.data.resources : null;
  const selectedWabaId =
    wabaId ?? ready?.scope.selectedWabaId ?? pending?.wabas[0]?.wabaId;
  const wabas = ready?.scope.resources.wabas ?? pending?.wabas ?? [];
  const callbackUrl =
    wabas.find((waba) => waba.wabaId === selectedWabaId)?.callbackUrl ?? null;

  if (!account.ok || !waba.ok) {
    return (
      <Page title={m.page.title} kicker={m.page.kicker}>
        <FailureView failure={account.ok ? (waba as Extract<typeof waba, { ok: false }>) : account} />
      </Page>
    );
  }

  const config = waba.data;
  const webhook = account.data;
  const tag = forwardingTag(config ?? { ...webhook, lastForward: null });
  const override = config?.source === "waba" && config.url && selectedWabaId ? { wabaId: selectedWabaId, url: config.url } : null;
  const retentionDays = waitingDays(relay, root.ok ? root.deployment.contentRetentionDays : null);
  return (
    <Page
      title={m.page.title}
      kicker={m.page.kicker}
      // Data-derived, and never a control: the tag says whether a target is
      // configured and whether the gateway has paused it.
      actions={<StatusTag status={m.tag[TAG_KEYS[tag]]} tone={TAG_TONES[tag]} />}
    >
      {config ? (
        <>
          <HeldNotice
            pending={ready?.status.counts.deliveries.pending ?? 0}
            hasForwardingTarget={config.url !== null}
            countOnly
          />
          <ReceiverNotices config={config} now={readAt} retentionDays={retentionDays} />
          <ForwardingFacts
            config={config}
            counts={ready?.status.counts ?? null}
            selectedWabaId={selectedWabaId}
          />
        </>
      ) : null}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <div className={`flex flex-col gap-2 ${ready ? "" : "lg:col-span-2"}`}>
          <ForwardingTargetPanel
            config={webhook}
            override={override}
            retentionDays={retentionDays}
            // The route owns the data, so re-reading it after a write is the
            // route's job — which is also what keeps the panel router-free. The root
            // is included: it carries the forwarding flag the setup checklist reads.
            onSaved={() => void invalidateRoutes(router, "/webhooks", rootRouteId)}
          >
            <BesidesMessages
              notices={webhook.notices}
              platform={platform.ok ? platform.data !== null : null}
              history={webhook.history}
              undelivered={config?.undeliveredHistory ?? 0}
              canChange={rootRole(root)?.canAdminister ?? false}
              onSaved={() => void invalidateRoutes(router, "/webhooks")}
            />
          </ForwardingTargetPanel>
          {/* The model, stated plainly and in the functional register. It is
              the question every operator asks next ("per number, or per
              workspace?"), and the answer is how the gateway drains: the
              workspace's target, unless a number has its own. */}
          <p className="m-0 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            {m.oneTarget}
          </p>
          {/* A failed read hides the panel rather than the page: it is a platform's extra setting. */}
          <ReturnOriginPanel
            platform={platform.ok ? platform.data : null}
            onSaved={() => void invalidateRoutes(router, "/webhooks")}
          />
        </div>

        {/* Active WABA only: for one still awaiting a phone number the webhooks
            ARE subscribed, and the handshake needs a primary phone, so the
            action would mean nothing. */}
        {ready ? (
          <FromMetaPanel
            callbackUrl={callbackUrl}
            connectedAt={ready.status.connection.connectedAt}
            wabaId={selectedWabaId}
          />
        ) : null}

        <div className="lg:col-span-2">
          <ReceiverReference />
        </div>
      </div>
    </Page>
  );
}

/**
 * The strip that opens the page: is my receiver getting events, how has the
 * queue behaved, and is what it sends signed.
 *
 * Exported pieces are pure (`lib/forwarding.ts`); this section is not rendered
 * in tests because every figure in it is a router `Link` — which is also the
 * point of it (data rule 2: every metric is a door into the log that proves
 * it).
 */
function ForwardingFacts({
  config,
  counts,
  selectedWabaId,
}: {
  config: SubscriberConfig;
  /** Null while the WABA has no data plane yet — no counts exist to show. */
  counts: OperatorCounts | null;
  selectedWabaId?: string;
}) {
  const m = useMessages(webhooks).facts;
  const words = useMessages(statusMessages).words;
  const last = readLastForward(config.lastForward);
  const search = selectedWabaId ? { wabaId: selectedWabaId } : undefined;
  const deliveries = counts ? countTotal(counts.deliveries) : 0;
  // Absent on a gateway that predates the reading: the strip stays as it was.
  const timed = config.latency !== undefined;
  return (
    <FactsStrip label={m.label} columns={timed ? 4 : 3}>
      <FactCell
        kicker={m.lastForward}
        scale="word"
        caption={last ? m.newest : m.nothing}
        value={
          last ? (
            <Link
              to="/deliveries"
              search={{ status: last.status, ...search }}
              className={COUNT_LINK}
            >
              {statusWord(words, last.status)}
            </Link>
          ) : (
            "—"
          )
        }
      >
        {last ? (
          <div className="mt-3 flex flex-col gap-1">
            {/* Exact, never relative, and the full ISO on `title`: an operator
                comparing this against a log line needs the same string twice.
                `queued` and `finished` are DIFFERENT MOMENTS and the reading
                says which one this is — a row that has not finished has no
                completion time, and borrowing its arrival time would state
                something the gateway never recorded. */}
            <p className="m-0 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              {m.moment[last.moment]}{" "}
              <Time at={last.at} seconds />
              {" · "}
              <span className="tabular-nums">{last.attempts}</span>{" "}
              {m.attemptWord(last.attempts)}
              {last.durationMs !== null ? (
                <>
                  {m.took}
                  <span className="normal-case tabular-nums">{fmtDuration(last.durationMs)}</span>
                </>
              ) : null}
            </p>
            {last.lastError ? (
              <p className="m-0 text-xs break-words text-destructive-foreground">{last.lastError}</p>
            ) : null}
          </div>
        ) : null}
      </FactCell>

      <FactCell
        kicker={m.attemptsKicker}
        caption={m.attemptsCaption}
        value={
          counts ? (
            <Link
              to="/deliveries"
              search={search}
              aria-label={m.attemptsAria(deliveries)}
              className={COUNT_LINK}
            >
              {deliveries}
            </Link>
          ) : (
            "—"
          )
        }
      >
        {counts ? (
          <StatusCounts
            label="deliveries"
            counts={counts.deliveries}
            target="deliveries"
            wabaId={selectedWabaId}
          />
        ) : (
          <p className="mt-3 text-muted-foreground text-sm">
            {m.noDeliveries}
          </p>
        )}
      </FactCell>

      {timed ? <ResponseTimeCell latency={config.latency ?? null} /> : null}

      <FactCell
        kicker={m.signing}
        scale="word"
        value={config.hasSecret ? m.secretSet : m.noSecret}
        caption={config.hasSecret ? m.signed : m.unsigned}
      />
    </FactsStrip>
  );
}

/** The receiver's answer times over the newest tried deliveries. Exported, and
 * free of `Link`s, so it can be rendered in tests. */
export function ResponseTimeCell({ latency }: { latency: SubscriberLatency | null }) {
  const m = useMessages(webhooks).facts;
  const caption = latency ? m.typical : m.notTimed;
  return (
    <FactCell
      kicker={m.responseTime}
      value={
        <>
          {latency ? fmtDuration(latency.p50Ms) : "—"}
          {/* FactCell hides its caption from assistive tech; a bare value needs it said. */}
          <span className="sr-only"> {caption}</span>
        </>
      }
      caption={caption}
    >
      {latency ? (
        <p className="m-0 mt-3 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {m.p95}{" "}
          <span
            className={cn(
              "normal-case tabular-nums",
              latency.p95Ms > SLOW_ANSWER_MS && "text-warning-foreground",
            )}
          >
            {fmtDuration(latency.p95Ms)}
          </span>
          {" · "}
          <span className="tabular-nums">{latency.samples}</span>{" "}
          {m.deliveryWord(latency.samples)}
        </p>
      ) : null}
    </FactCell>
  );
}

const RECEIVER_GUIDE_URL = "https://docs.eccos.chat/webhooks#acknowledging-and-retrying";

/**
 * What is wrong with the receiver right now: forwarding paused by the circuit
 * breaker, or answers slow enough to hold up the queue. Says nothing on a
 * healthy receiver, and on a gateway that predates these fields; the live
 * region stays mounted so a change after a save is announced, as `HeldNotice`.
 */
export function ReceiverNotices({
  config,
  now,
  retentionDays,
}: {
  config: SubscriberConfig;
  now: number;
  retentionDays?: number | null;
}) {
  const m = useMessages(webhooks).notices;
  const circuit = circuitReading(config, now);
  const slow = slowAnswerMs(config);
  const waiting = m.waiting(retentionDays ? m.retentionDays(retentionDays) : m.retentionEnds);
  return (
    <output
      className={circuit || slow !== null ? "mb-4 flex flex-col gap-3" : undefined}
      aria-live="polite"
    >
      {circuit?.state === "paused" ? (
        <Callout tone="warning">
          {m.paused(
            <Time key="until" at={circuit.until} />,
            m.failedAttempts(circuit.failures),
            waiting,
          )}
        </Callout>
      ) : null}
      {circuit?.state === "testing" ? (
        <Callout tone="warning">{m.testing(m.failedAttempts(circuit.failures), waiting)}</Callout>
      ) : null}
      {slow !== null ? (
        <Callout tone="warning">
          {m.slow(fmtDuration(slow))}{" "}
          <a href={RECEIVER_GUIDE_URL} target="_blank" rel="noreferrer" className={INLINE_LINK}>
            {m.guide}
          </a>
        </Callout>
      ) : null}
    </output>
  );
}

/**
 * The other leg: what Meta sends Eccos, and the handshake behind it.
 *
 * Exported so its markup can be asserted (`tests/webhooks-screen.test.tsx`) —
 * the page itself cannot be rendered without a router.
 */
export function FromMetaPanel({
  callbackUrl,
  connectedAt,
  wabaId,
}: {
  callbackUrl: string | null;
  /** ISO string from the gateway's connection record, or null. */
  connectedAt: string | null;
  wabaId?: string;
}) {
  const m = useMessages(webhooks).fromMeta;
  return (
    <Frame variant="default" spacing="lg">
      <FramePanel fit>
        <FrameHeader className="gap-1.5 pt-0">
          <FrameTitle className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            {m.title}
          </FrameTitle>
          <FrameDescription className="max-w-prose text-pretty">{m.description}</FrameDescription>
        </FrameHeader>
        <dl className="my-0 -mx-(--frame-panel-px) mt-5 divide-y divide-(--line) border-y border-(--line)">
          <ReferenceRow label={m.callbackUrl} value={callbackUrl} mono />
          <ReferenceRow label={m.connectedAt} value={<Time at={connectedAt} />} mono />
        </dl>
        {wabaId ? (
          <div className="mt-5">
            <ResubscribeAction wabaId={wabaId} />
          </div>
        ) : null}
      </FramePanel>
    </Frame>
  );
}

/**
 * What a receiver has to implement, read out of the gateway's own forwarder
 * (`apps/gateway/src/gateway.ts`) rather than from documentation about it.
 *
 * Always rendered and deliberately quiet: it is reference, not state. It is the
 * page's last block because an operator needs it once, when they are writing
 * the endpoint — and never again after that.
 *
 * Every line below is a fact about the code as it stands:
 *  - the body is the stored `{ events }` batch with the WABA's id first (`forwardOne()`);
 *  - the signature header is only set when a secret is stored, and
 *    `signPayload` (packages/core/src/signature.ts) prefixes `sha256=`;
 *  - `x-webhook-event` is the FIRST event's type, falling back to the literal
 *    `events` when the batch cannot be parsed;
 *  - `x-idempotency-key` is `sha256Hex` of the stored batch, so it never changes between retries;
 *  - `FORWARD_MAX_ATTEMPTS` is 6 (wrangler.jsonc, and the code's own default),
 *    `backoffMs` is `min(5s · 5^(n-1), 1h)` and `withJitter` spreads it ±10%;
 *  - `FORWARD_FETCH_TIMEOUT_MS` is 5s and the fetch is `redirect: "manual"`
 *    (a 3xx comes back as the response and fails the attempt);
 *  - the docs ask for an answer in under 2s (`apps/docs/.../webhooks.md`);
 *  - `CIRCUIT_*` opens the breaker after 5 timeouts, network errors, 5xx or
 *    429 in a row, for 30s up to 10min, and spends no attempt while open.
 * If any of them changes there, it changes here.
 */
export function ReceiverReference() {
  const m = useMessages(webhooks).reference;
  return (
    <Frame variant="default" spacing="lg">
      <FramePanel fit>
        <FrameHeader className="gap-1.5 pt-0">
          <FrameTitle className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            {m.title}
          </FrameTitle>
          <FrameDescription className="max-w-prose text-pretty">{m.description}</FrameDescription>
        </FrameHeader>
        <dl className="my-0 -mx-(--frame-panel-px) mt-5 divide-y divide-(--line) border-y border-(--line)">
          <ReferenceRow label={m.request} value="POST · content-type: application/json" mono />
          <ReferenceRow label={m.body} value={'{ "wabaId": "…", "events": [ … ] }'} mono />
          <ReferenceRow label="x-eccos-signature" value={m.signatureValue} mono note={m.signatureNote} />
          <ReferenceRow label="x-webhook-event" value={m.firstEvent} note={m.firstEventNote} />
          <ReferenceRow label="x-idempotency-key" value={m.idempotencyValue} />
          <ReferenceRow label={m.accepted} value={m.acceptedValue} note={m.acceptedNote} />
          <ReferenceRow label={m.answerTime} value={m.answerValue} note={m.answerNote} />
          <ReferenceRow label={m.retries} value={m.retriesValue} />
          <ReferenceRow label={m.timeout} value={m.timeoutValue} />
          <ReferenceRow label={m.pauses} value={m.pausesValue} note={m.pausesNote} />
          <ReferenceRow label={m.redirects} value={m.redirectsValue} note={m.redirectsNote} />
        </dl>
      </FramePanel>
    </Frame>
  );
}

/** One `dt`/`dd` pair in the Workspace-panel anatomy: machine-voice label left,
 * value right, hairline between rows. */
function ReferenceRow({
  label,
  value,
  mono,
  note,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1 px-(--frame-panel-px) py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="m-0 sm:text-right">
        <span className={cn("break-all text-foreground", mono ? "font-mono text-xs" : "text-sm")}>
          {value ?? "—"}
        </span>
        {note ? <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span> : null}
      </dd>
    </div>
  );
}
