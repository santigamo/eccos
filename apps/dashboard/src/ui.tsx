import { createContext, useContext, type ComponentProps, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"

import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/reui/frame"
import { cn } from "@/lib/utils"
import { useMessages, useTimes } from "./i18n/context"
import { exactUtc } from "./i18n/format"
import { errors } from "./messages/errors"
import { shell } from "./messages/shell"
import { status as statusMessages, type StatusCopy } from "./messages/status"

/**
 * An instant as a person reads it: in their zone and language ("14 Dec 2026, 11:42"), the exact
 * UTC instant on hover and in `dateTime`, so a reading can still be matched against a log line.
 * `seconds` for evidence, `dateOnly` where the time adds nothing. A missing value reads as a dash.
 */
export function Time({
  at,
  seconds = false,
  dateOnly = false,
  className,
}: {
  at: number | string | null | undefined
  seconds?: boolean
  dateOnly?: boolean
  className?: string
}) {
  const times = useTimes()
  const ms = typeof at === "string" && !/^-?\d+$/.test(at) ? Date.parse(at) : at == null || at === "" ? Number.NaN : Number(at)
  if (!Number.isFinite(ms)) return <>{"\u2014"}</>
  const exact = exactUtc(ms)
  return (
    <time dateTime={exact} title={exact} className={cn("tabular-nums", className)}>
      {dateOnly ? times.date(ms) : times.dateTime(ms, seconds)}
    </time>
  )
}

/**
 * The width rule for a page that pairs a main column with an aside (authoring,
 * first run): 2/3 + 1/3 from `xl`, a fixed aside below it, capped at 80rem.
 * Lists and logs take the full width instead.
 */
export const SPLIT_GRID =
  "grid max-w-[80rem] gap-8 lg:items-start lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-3"
export const SPLIT_MAIN = "min-w-0 xl:col-span-2"

/**
 * Landing tag anatomy: square, 1px edge, machine voice. Four families only —
 * anything unmapped falls back to the neutral "soon" tone.
 */
export type StatusTone = "success" | "warning" | "destructive" | "neutral"

const STATUS_TONES: Record<string, StatusTone> = {
  healthy: "success",
  active: "success",
  delivered: "success",
  sent: "success",
  completed: "success",
  approved: "success",
  // The Webhooks page's own states. Each is a FACT, not a switch: `paused` is
  // the gateway's circuit breaker, which the operator does not toggle.
  forwarding: "success",
  paused: "warning",
  // ── The forward hop's own words (lib/forwarding.ts) ──────────────────────
  // `forwarded` exists so `delivered` never has to mean two things on one
  // screen: here it is Eccos → subscriber, and on the event log `delivered` is
  // Meta → the customer's phone.
  forwarded: "success",
  // Held is a CONFIGURATION state, not a fault: nothing has been attempted and
  // nothing has failed. Amber says "you have something to do", which is exactly
  // right — the something is naming a receiver.
  held: "warning",
  // Neutral, and deliberately not amber: a queued batch is the ordinary state
  // of a healthy queue for the few seconds before the alarm drains it. Colour
  // here would fire on every well-behaved gateway (data rule 1).
  queued: "neutral",
  retrying: "warning",
  degraded: "warning",
  pending: "warning",
  "no target": "warning",
  unhealthy: "destructive",
  unreachable: "destructive",
  failed: "destructive",
  // A number Meta stopped letting Eccos use (`lib/provisioning-copy.ts`).
  disconnected: "destructive",
  rejected: "destructive",
  // A template language Meta refused to create (the authoring page).
  "not created": "destructive",
  // A broadcast stopped on its own: its cause is stated beside the tag.
  halted: "destructive",
  // Meta may have sent it, and Eccos never retries it: the operator has to look.
  unknown: "warning",
  // A recipient list's skipped rows (/broadcasts/new). A duplicate is harmless and stays neutral.
  "invalid number": "destructive",
  "missing value": "warning",
  "too long": "destructive",
}

const TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "bg-(--tag-live-bg) text-(color:--tag-live-ink) border-(--tag-live-edge)",
  warning: "bg-warning/12 text-warning-foreground border-warning/30",
  destructive:
    "bg-destructive/12 text-destructive-foreground border-destructive/30",
  neutral: "bg-(--tag-soon-bg) text-muted-foreground border-(--line-strong)",
}

/**
 * Colored status label; unknown statuses render in the neutral tone.
 *
 * A label may carry a COUNT with its state word (`retrying 2/6`) — the ratio is
 * the reading on a retrying batch, and splitting it across two elements would
 * put the number outside the tag that gives it meaning. The tone then comes
 * from the first word, so a counted label cannot silently fall back to neutral
 * and lose the amber it was written for.
 */
export function StatusTag({ status, tone: given }: { status: string; tone?: StatusTone }) {
  const lower = status.toLowerCase()
  const tone = given ?? STATUS_TONES[lower] ?? STATUS_TONES[lower.split(" ")[0] ?? ""] ?? "neutral"
  const label = statusWord(useMessages(statusMessages).words, status)
  return (
    <span
      className={cn(
        "inline-flex items-center border px-2 py-[3px] text-[11px] leading-[1.1] font-medium tracking-wider uppercase",
        TONE_CLASSES[tone]
      )}
    >
      {label}
    </span>
  )
}

/**
 * What a status token reads as in the active language. The token (`failed`,
 * `retrying 2/6`) is what the data carries and what the tone is keyed on; a word
 * the catalog does not have, or one a caller already translated, shows as given.
 */
export function statusWord(words: StatusCopy["words"], status: string): string {
  const word = (key: string) => (Object.hasOwn(words, key) ? words[key] : undefined)
  const key = status.toLowerCase()
  const direct = word(key)
  // A word the catalog spells as the token itself (English) keeps the caller's own casing.
  if (direct) return direct === key ? status : direct
  const [first = "", ...rest] = status.split(" ")
  const lead = word(first.toLowerCase())
  if (!lead || rest.length === 0) return status
  return lead === first.toLowerCase() ? status : `${lead} ${rest.join(" ")}`
}

/**
 * Ink for a count entry. Colour is spent only on states an operator has to act
 * on, so the exceptions carry; everything else stays muted.
 */
const COUNT_INK: Record<string, string> = {
  failed: "text-destructive-foreground",
  undelivered: "text-destructive-foreground",
  rejected: "text-destructive-foreground",
  unhealthy: "text-destructive-foreground",
  pending: "text-warning-foreground",
  degraded: "text-warning-foreground",
}

/** Quiet at rest, underlined on hover — a count that admits it is a door. */
export const COUNT_LINK =
  "underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"

/** A link inside a sentence: green ink, underlined on hover, green ring on focus. */
export const INLINE_LINK = `text-ink ${COUNT_LINK}`

/** A log's filters, on their own row above its rows; the header keeps the page's own controls (refresh, live).
 * The bottom margin holds the number box's hint, which sits under the row. */
export const FILTER_BAR = "mb-5 flex flex-wrap items-center gap-x-4 gap-y-2"

/** Sum of a per-status count map — the headline number of a facts cell. */
export function countTotal(counts: Record<string, number>): number {
  let total = 0
  for (const n of Object.values(counts)) total += n
  return total
}

export function countInk(status: string, quiet = false): string {
  const key = status.toLowerCase()
  return (quiet && (key === "failed" || key === "undelivered") ? undefined : COUNT_INK[key]) ?? "text-muted-foreground hover:text-foreground"
}

/**
 * One machine-voice row of per-status counts, each linking into the log view
 * that holds the rows behind the number.
 */
export function StatusCounts({
  counts,
  label,
  target,
  wabaId,
  quiet = false,
  undelivered = 0,
}: {
  counts: Record<string, number>
  label: "messages" | "deliveries"
  /** Log view these counts are evidence for. */
  target: "deliveries" | "messages"
  wabaId?: string
  /** `failed` and `undelivered` in muted ink: past failures on a healthy gateway are not an incident. */
  quiet?: boolean
  /** Messages only: sends Meta accepted and later reported failed, a door to that view. */
  undelivered?: number
}) {
  const m = useMessages(statusMessages)
  const door = target === "messages" && undelivered > 0
  const entries = [...Object.entries(counts), ...(door ? [["undelivered", undelivered] as const] : [])]
  if (entries.length === 0) {
    return (
      <p className="mt-3 text-muted-foreground text-sm">{m.counts.empty[label]}</p>
    )
  }
  const search = wabaId ? { wabaId } : undefined
  return (
    <ul
      aria-label={m.counts.by[label]}
      className="mt-3 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0 text-[11px] font-medium tracking-wider uppercase"
    >
      {entries.map(([status, n], i) => {
        const className = cn(COUNT_LINK, countInk(status, quiet))
        const body = (
          <>
            {statusWord(m.words, status)} <span className="tabular-nums">{n}</span>
          </>
        )
        return (
          <li key={status} className="flex items-center gap-2">
            {i > 0 ? (
              <span aria-hidden="true" className="text-muted-foreground/50">
                ·
              </span>
            ) : null}
            {target === "deliveries" ? (
              <Link to="/deliveries" search={{ status, ...search }} className={className}>
                {body}
              </Link>
            ) : (
              // The status rides along here too now. It used to be dropped —
              // /outbound had no filter to land in, so `failed 1` opened an
              // unfiltered log and left the operator to find the row. /messages
              // has the filter, so the count reaches its own evidence (data
              // rule 2) instead of the neighbourhood of it.
              <Link
                to="/messages"
                search={status === "undelivered" ? { outcome: "undelivered", ...search } : { status, ...search }}
                className={className}
              >
                {body}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The landing's facts strip (data rule 3): no boxes, no shadows — cells that
 * share the page's rules and rails, so the figures sit in the structure instead
 * of floating above it.
 *
 * Shared rather than copied: /` and /webhooks both open with one, and two hand-
 * maintained copies of a house idiom are how a system drifts into two systems.
 */
export function FactsStrip({
  label,
  columns = 3,
  children,
}: {
  label: string
  columns?: 3 | 4
  children: ReactNode
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "grid grid-cols-1 border-y border-(--line)",
        columns === 4
          ? // Four cells are two rows of two until `xl`; `divide-*` only draws
            // between siblings, so the 2×2 hairlines are placed per cell.
            "[&>*]:border-(--line) [&>*:not(:last-child)]:border-b sm:grid-cols-2 sm:[&>*:nth-child(odd)]:border-r sm:[&>*:nth-child(n+3)]:border-b-0 xl:grid-cols-4 xl:[&>*:nth-child(-n+3)]:border-r xl:[&>*:nth-child(-n+2)]:border-b-0"
          : "divide-y divide-(--line) sm:grid-cols-3 sm:divide-x sm:divide-y-0",
      )}
    >
      {children}
    </section>
  )
}

/**
 * One cell of a facts strip.
 *
 * `caption` is hidden from assistive tech on purpose: the value above it
 * already carries the caption in its accessible name, so a screen reader hears
 * it once.
 *
 * `scale` exists because not every datum is a number. A count gets the big
 * pixel face; a short word (`DELIVERED`, `NO SECRET`) gets a smaller one —
 * eight pixel-face characters at `text-4xl` do not fit a third of the row, and
 * a pixel face that has to shrink below its 12px floor to fit would blur.
 */
export function FactCell({
  kicker,
  value,
  caption,
  scale = "number",
  children,
}: {
  kicker: string
  value: ReactNode
  caption: string
  scale?: "number" | "word"
  children?: ReactNode
}) {
  return (
    <div className="p-5">
      <p className="font-pixel text-xs tracking-[0.04em] uppercase text-muted-foreground">
        {kicker}
      </p>
      <p
        className={cn(
          "mt-2 font-pixel tabular-nums text-foreground",
          scale === "number" ? "text-4xl" : "text-2xl uppercase",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-muted-foreground text-sm" aria-hidden="true">
        {caption}
      </p>
      {children}
    </div>
  )
}

/**
 * Error card for a transport or RPC failure — and ONLY for that.
 *
 * This copy asserts a specific cause, so it may only render for
 * `kind: "unreachable"`, the one failure class where the console has
 * established that the gateway is the problem. Authorization refusals happen
 * before any RPC is attempted and render as themselves through
 * `components/dashboard/failure.tsx`; route it through `FailureView` rather
 * than reaching for this card directly (eccos-k5a).
 */
export function Unreachable({ error }: { error: string }) {
  const { gatewayCard: m } = useMessages(errors)
  return (
    <Frame variant="default" spacing="sm">
      <FramePanel fit>
        <FrameHeader>
          <FrameTitle>{m.title}</FrameTitle>
          <FrameDescription>
            {m.before} <code className="text-foreground bg-muted px-1 text-xs">GATEWAY</code> {m.after}
          </FrameDescription>
        </FrameHeader>
        <pre className="mt-2 overflow-auto rounded-(--frame-radius) border border-(--frame-panel-border-color) bg-muted/40 p-3 text-xs text-muted-foreground whitespace-pre-wrap break-words">
          {error}
        </pre>
        <p className="text-muted-foreground text-xs">{m.hint}</p>
      </FramePanel>
    </Frame>
  )
}

/** A workspace-wide warning the root sets, opening every page's content. */
export const PageNotice = createContext<ReactNode>(null)

/**
 * Page shell — the landing's chapter opening translated to a route:
 * pixel kicker + big light Inter heading on bare background, a hatch band
 * as the divider, then the content region. No outer panel: sections below
 * carry their own edges, so the page reads as structure, not as a card.
 */
export function Page({
  title,
  kicker,
  actions,
  intro,
  fill,
  children,
}: {
  title: string
  kicker?: string
  actions?: ReactNode
  /** One sentence saying what the page is for, opening its content. */
  intro?: ReactNode
  /** Takes the shell's height instead of at least that, for panes that scroll inside it. */
  fill?: boolean
  children: ReactNode
}) {
  const notice = useContext(PageNotice)
  const operatorConsole = useMessages(shell).console
  const kickerText = kicker ?? operatorConsole
  return (
    <div className={fill ? "flex min-h-0 flex-1 flex-col" : "flex min-h-full flex-col"}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          {kickerText ? (
            <span className="font-pixel text-xs tracking-[0.04em] uppercase text-muted-foreground">
              {kickerText}
            </span>
          ) : null}
          <h1 className="text-[1.75rem] font-normal tracking-[-0.012em] leading-[1.16] text-foreground [font-variation-settings:'opsz'_32]">
            {title}
          </h1>
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2 pb-1">{actions}</div>
        ) : null}
      </header>
      <div className="hatch-band" aria-hidden="true" />
      <div className="flex min-h-0 flex-1 flex-col pt-6">
        {intro ? <p className="m-0 mb-4 text-sm text-pretty text-muted-foreground">{intro}</p> : null}
        {notice}
        {children}
      </div>
    </div>
  )
}

/** An anchor that opens in a new tab: the `render` target for a menu item or sidebar row that leaves the console. */
export function NewTabAnchor(props: ComponentProps<"a">) {
  return <a target="_blank" rel="noreferrer" {...props} />
}
