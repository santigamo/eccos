import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { estimateMinutes, fmtMinutes } from "../../lib/broadcast-draft";
import { type ListCheck, skippedCount } from "../../lib/recipient-list";
import { categoryLabel } from "../../lib/template-view";
import { useMessages, useTimes } from "../../i18n/context";
import { formatNumber } from "../../i18n/format";
import { broadcasts } from "../../messages/broadcasts";
import { FactCell, FactsStrip, StatusTag } from "../../ui";
import {
  IDENTITY_TIER,
  SectionHeading,
  SUPPORT_TIER,
} from "../dashboard/plain-table";
import { Row, Rows, SectionFrame } from "../dashboard/settings-section";

const META_LIMITS =
  "https://developers.facebook.com/docs/whatsapp/messaging-limits";
const META_PRICING = "https://developers.facebook.com/docs/whatsapp/pricing";
/** Past this many recipients Meta's 24-hour messaging limit can bite a new account. */
const LIMIT_NOTE_FROM = 250;

function ExternalLink({
  href,
  children,
}: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground underline underline-offset-4"
    >
      {children} ↗
    </a>
  );
}

/** The counts the console derived, full width above the review's two columns. */
export function ReviewFacts({
  check,
  pacePerMinute,
  onDownload,
}: {
  check: ListCheck;
  pacePerMinute: number;
  onDownload: () => void;
}) {
  const messages = useMessages(broadcasts);
  const m = messages.review;
  const times = useTimes();
  const count = (value: number) => formatNumber(messages.locale, value);
  const recipients = check.counts.send;
  const skipped = skippedCount(check);
  const minutes = estimateMinutes(recipients, pacePerMinute);
  const doneAt = times.clock(Date.now() + minutes * 60_000);
  const reasons = [
    check.counts.duplicate ? m.reasons.duplicate(check.counts.duplicate) : null,
    check.counts.invalid ? m.reasons.invalid(check.counts.invalid) : null,
    check.counts.missing ? m.reasons.missing(check.counts.missing) : null,
    check.counts.too_long ? m.reasons.too_long(check.counts.too_long) : null,
  ].filter(Boolean);

  return (
    <FactsStrip label={m.summary}>
      <FactCell
        kicker={m.recipients}
        value={count(recipients)}
        caption={m.ofRows(check.rows.length)}
      />
      <FactCell
        kicker={m.skipped}
        value={count(skipped)}
        caption={skipped === 0 ? m.everyRow : `${reasons.join(" · ")}`}
      >
        {skipped > 0 ? (
          <button
            type="button"
            onClick={onDownload}
            className="text-sm text-foreground underline underline-offset-4"
          >
            {m.downloadCsv}
          </button>
        ) : null}
      </FactCell>
      <FactCell
        kicker={m.estimated}
        value={fmtMinutes(minutes, messages)}
        caption={m.pace(pacePerMinute, doneAt)}
      />
    </FactsStrip>
  );
}

/**
 * What the operator confirms beside the preview: the message's facts with each
 * caveat beside the fact it qualifies, and, for a marketing template, the
 * consent Meta's policy asks of them.
 */
export function BroadcastReview({
  check,
  label,
  templateName,
  language,
  category,
  sender,
  header,
  running,
  consent,
  onConsent,
}: {
  check: ListCheck;
  label: string;
  templateName: string;
  language: string;
  category: string | undefined;
  sender: string;
  /** The media header: what it is, and its file name or link. */
  header: { label: string; asset: string } | null;
  /** Broadcasts already running and the most that may, from the preflight. */
  running: { now: number; max: number };
  /** Null for a template that needs none (utility). */
  consent: boolean | null;
  onConsent: (consent: boolean) => void;
}) {
  const m = useMessages(broadcasts).review;
  const recipients = check.counts.send;
  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="review-message-title"
        className="flex flex-col gap-3"
      >
        <SectionHeading id="review-message-title" title={m.whatWillBeSent} />
        <SectionFrame flush>
          <Rows>
            {label.trim() ? <Row label={m.rows.name}>{label.trim()}</Row> : null}
            <Row label={m.rows.template}>
              <span className="inline-flex items-center gap-3">
                <span className="font-mono">
                  {templateName} · {language}
                </span>
                {category ? (
                  <StatusTag status={categoryLabel(category)} />
                ) : null}
              </span>
            </Row>
            <Row label={m.rows.from}>
              <span className="font-mono">{sender}</span>
            </Row>
            {header ? (
              <Row label={header.label}>
                <span className="break-all">{header.asset}</span>
              </Row>
            ) : null}
            <Row label={m.rows.starts}>
              <span className="flex flex-col gap-0.5 py-1">
                <span>{m.asSoon}</span>
                <span className={`font-normal ${SUPPORT_TIER}`}>
                  {m.cannotRecall}
                </span>
                {running.now >= running.max ? (
                  <span className="text-sm font-normal text-warning-foreground">
                    {m.tooManyRunning(running.now)}
                  </span>
                ) : null}
              </span>
            </Row>
            {check.cleaned > 0 ? (
              <Row label={m.rows.values}>
                <span className={`block py-1 font-normal ${SUPPORT_TIER}`}>
                  {m.cleaned(check.cleaned)}
                </span>
              </Row>
            ) : null}
            {recipients > LIMIT_NOTE_FROM ? (
              <Row label={m.rows.limit}>
                <span className={`block py-1 font-normal ${SUPPORT_TIER}`}>
                  {m.limit}{" "}
                  <ExternalLink href={META_LIMITS}>{m.limitLink}</ExternalLink>
                </span>
              </Row>
            ) : null}
            <Row label={m.rows.cost}>
              <span className={`block py-1 font-normal ${SUPPORT_TIER}`}>
                {m.cost}{" "}
                <ExternalLink href={META_PRICING}>{m.costLink}</ExternalLink>
              </span>
            </Row>
          </Rows>
        </SectionFrame>
      </section>

      {consent !== null ? (
        <section
          aria-labelledby="review-consent-title"
          className="flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1">
            <SectionHeading id="review-consent-title" title={m.consent.title} />
            <p className={`m-0 ${SUPPORT_TIER}`}>
              {m.consent.note}
            </p>
          </div>
          <SectionFrame flush>
            <div className="flex flex-col gap-2 border-b border-(--line) px-5 py-4 text-sm text-foreground">
              <p className="m-0">
                {m.consent.policy}
              </p>
              <p className="m-0">
                {m.consent.optOut}
              </p>
            </div>
            <div className="flex items-center gap-3 px-5 py-4">
              <Checkbox
                id="broadcast-consent"
                checked={consent}
                onCheckedChange={(value) => onConsent(value === true)}
              />
              <label
                htmlFor="broadcast-consent"
                className={`cursor-pointer ${IDENTITY_TIER}`}
              >
                {m.consent.label}
              </label>
            </div>
          </SectionFrame>
        </section>
      ) : null}
    </div>
  );
}
