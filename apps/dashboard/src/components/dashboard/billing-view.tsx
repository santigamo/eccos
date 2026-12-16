import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CheckIcon, ClockIcon, CirclePauseIcon, ExternalLinkIcon, TriangleAlertIcon } from "lucide-react";
import { openPortal, startCheckout, type BillingPage } from "../../server/gateway";
import type { Payment } from "../../billing/creem";
import { formatEuros, formatPayment } from "../../billing/money";
import { nextNumberNote, numberPriceEuros, tierNote } from "../../billing/plan";
import { useLocale, useMessages, useTimes, useTimeZone } from "../../i18n/context";
import { longDate, weekdayDate, weekdayTime } from "../../i18n/format";
import { daysUntil } from "../../billing/dates";
import { countdown, earlyAccessEnding, windowOpen } from "../../lib/setup-window";
import { billing as billingMessages } from "../../messages/billing";
import { type BillingCopy, type Strong, en } from "../../messages/billing/en";
import { buttonVariants, Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { INLINE_LINK } from "../../ui";
import { MACHINE_CLASS } from "./plain-table";
import { BillingError, useBillingRedirect } from "./billing-redirect";

const BODY = "m-0 text-sm text-muted-foreground";
const STRONG = "font-medium text-foreground";
const MONO = "font-mono text-[13px] leading-5 text-foreground";
const BIG = "h-11 px-5 text-[15px] leading-5";

const strong: Strong = (text) => (
  <span key={text} className={STRONG}>
    {text}
  </span>
);

/** Which page the workspace reads; a pure function of the stored status and the setup timers. */
export type BillingStage =
  | "unconnected"
  | "not-activated"
  | "window"
  | "early-access"
  | "active"
  | "past_due"
  | "cancelled"
  | "paused"
  | "closed"
  | "separate";

export function billingStage({ billing, phones, window }: BillingPage, now: number): BillingStage {
  if (earlyAccessEnding(window, now)) return "early-access";
  switch (billing.billingStatus) {
    case "setup":
      if (phones.length === 0) return "unconnected";
      return windowOpen(window, now) ? "window" : "not-activated";
    case "open":
      // Opened by the operator with a Creem customer of its own is an ordinary subscription.
      return billing.hasCustomer ? "active" : "separate";
    default:
      return billing.billingStatus;
  }
}

const SUBSCRIBED: BillingStage[] = ["active", "past_due", "cancelled"];

/** A Creem transaction status in the console's words. */
export function paymentStatusWord(status: string, m: BillingCopy["payment"] = en.payment): { word: string; warn: boolean } {
  switch (status) {
    case "paid":
      return { word: m.paid, warn: false };
    case "pending":
      return { word: m.pending, warn: false };
    case "refunded":
      return { word: m.refunded, warn: false };
    case "partialRefund":
      return { word: m.partialRefund, warn: false };
    case "chargedBack":
      return { word: m.chargedBack, warn: true };
    case "canceled":
    case "void":
      return { word: m.cancelled, warn: false };
    default:
      return { word: m.notPaid, warn: true };
  }
}

/** The page under the header, free of router state so it renders directly in tests. */
export function BillingView({ page, now }: { page: BillingPage; now: number }) {
  const stage = billingStage(page, now);
  return (
    <div className="flex flex-col">
      <StatusBlock page={page} stage={stage} now={now} />
      <div className="h-8 shrink-0" />
      <PlanSection page={page} stage={stage} />
      {SUBSCRIBED.includes(stage) ? <NextChargeSection page={page} stage={stage} /> : null}
      {page.canManage ? <ManageSections page={page} stage={stage} /> : stage === "separate" ? null : <MemberSection />}
    </div>
  );
}

function ManageSections({ page, stage }: { page: BillingPage; stage: BillingStage }) {
  const m = useMessages(billingMessages).card;
  if (stage === "separate") return null;
  if (stage === "paused") return <AfterPaymentSection />;
  if (!SUBSCRIBED.includes(stage)) {
    return (
      <Section id="card-and-invoices" title={m.title} description={m.nothingYet}>
        <p className={BODY}>
          <span className={STRONG}>{m.appearOnSubscribe}</span>
          {m.appearBody}
        </p>
      </Section>
    );
  }
  return (
    <>
      <PaymentMethodSection />
      <InvoicesSection payments={page.payments} />
      <ChangeSection page={page} stage={stage} />
    </>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: ReactNode; children: ReactNode }) {
  const headingId = `billing-${id}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-t border-(--line) py-7 last:pb-0 lg:flex-row lg:gap-12">
      <div className="flex flex-col gap-2 lg:w-75 lg:shrink-0">
        <h2 id={headingId} className="m-0 text-[15px] leading-5 font-semibold text-foreground">
          {title}
        </h2>
        <p className={BODY}>{description}</p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
    </section>
  );
}

function PortalButton({ children, variant = "outline", big }: { children: string; variant?: "outline" | "default"; big?: boolean }) {
  const { busy, error, leaveTo } = useBillingRedirect();
  return (
    <div className="shrink-0">
      <Button
        type="button"
        variant={variant}
        disabled={busy}
        onClick={() => void leaveTo(() => openPortal())}
        className={big ? cn(BIG, variant === "default" && "font-semibold") : "h-9 px-3.5 text-sm"}
      >
        {children}
        <ExternalLinkIcon aria-hidden="true" data-icon="inline-end" />
      </Button>
      <BillingError error={error} />
    </div>
  );
}

function CheckoutButton({ euros }: { euros: number }) {
  const { locale } = useLocale();
  const m = useMessages(billingMessages).actions;
  const { busy, error, leaveTo } = useBillingRedirect();
  return (
    <div className="shrink-0">
      <Button type="button" disabled={busy} onClick={() => void leaveTo(() => startCheckout())} className={cn(BIG, "font-semibold")}>
        {m.startPrice(formatEuros(locale, euros))}
      </Button>
      <BillingError error={error} />
    </div>
  );
}

const TONES = {
  neutral: { rail: "border-l-(--line-strong)", ink: "text-foreground" },
  warning: { rail: "border-l-warning", ink: "text-warning-foreground" },
  paused: { rail: "border-l-destructive", ink: "text-destructive-foreground" },
};

function StatusBlock({ page, stage, now }: { page: BillingPage; stage: BillingStage; now: number }) {
  const { billing, window, charge, canManage } = page;
  const { locale } = useLocale();
  const zone = useTimeZone();
  const all = useMessages(billingMessages);
  const m = all.stages;
  const euros = billing.monthlyEuros;
  const ends = charge?.periodEndsAt ? longDate(locale, zone, charge.periodEndsAt) : null;
  const longTime = (at: number) => weekdayTime(locale, zone, at, (date, time) => `${date} ${all.at} ${time}`);
  const dayOf = (at: number) => weekdayDate(locale, zone, at);
  let tone: keyof typeof TONES = "neutral";
  let icon: ReactNode = null;
  let label: string;
  let count: string | null = null;
  let title: string;
  let body: ReactNode;
  let actions: ReactNode = null;

  switch (stage) {
    case "unconnected":
      icon = <ClockIcon />;
      label = m.unconnected.label;
      title = m.unconnected.title;
      body = m.unconnected.body;
      actions = <FinishSetup />;
      break;
    case "not-activated":
      icon = <ClockIcon />;
      label = m.notActivated.label;
      count = window.pausesAt && window.pausesAt > now ? all.daysLeft(daysUntil(window.pausesAt - now)) : null;
      title = m.notActivated.title;
      body = m.notActivated.body(window.pausesAt ? dayOf(window.pausesAt) : null, strong);
      actions = (
        <>
          <FinishSetup />
          <SecondaryCheckout />
          <Note lines={m.notActivated.notes} />
        </>
      );
      break;
    case "window":
      icon = <ClockIcon />;
      label = m.window.label;
      count = all.timeLeft(countdown((window.pausesAt ?? now) - now, all.units));
      title = m.window.title;
      body = m.window.body(longTime(window.activatedAt ?? now), longTime(window.pausesAt ?? now), strong);
      actions = (
        <>
          <CheckoutButton euros={euros} />
          <Note lines={[all.cardNote]} />
        </>
      );
      break;
    case "early-access":
      icon = <ClockIcon />;
      label = m.earlyAccess.label;
      count = all.daysLeft(daysUntil((window.pausesAt ?? now) - now));
      title = m.earlyAccess.title(daysUntil((window.pausesAt ?? now) - now));
      body = m.earlyAccess.body(dayOf(window.pausesAt ?? now), strong);
      actions = (
        <>
          <CheckoutButton euros={euros} />
          <Note lines={[all.cardNote]} />
        </>
      );
      break;
    case "active": {
      icon = <CheckIcon />;
      label = m.active.label;
      title = canManage ? m.active.titleManager : m.active.titleMember;
      body = m.active.body(billing.numbers, formatEuros(locale, euros), charge?.nextChargeAt ? longDate(locale, zone, charge.nextChargeAt) : null);
      break;
    }
    case "past_due":
      tone = "warning";
      icon = <TriangleAlertIcon />;
      label = m.pastDue.label;
      title = m.pastDue.title;
      body = m.pastDue.body(strong);
      actions = (
        <>
          <PortalButton variant="default" big>
            {m.pastDue.action}
          </PortalButton>
          <Note lines={[all.creemNote]} />
        </>
      );
      break;
    case "cancelled":
      label = m.cancelled.label;
      title = m.cancelled.title(ends);
      body = m.cancelled.body(ends);
      actions = (
        <>
          <PortalButton variant="default" big>
            {m.cancelled.action}
          </PortalButton>
          <Note lines={[m.cancelled.note, all.creemNote]} />
        </>
      );
      break;
    case "paused":
    case "closed": {
      const copy = m.pausedBody;
      tone = "paused";
      icon = <CirclePauseIcon />;
      label = stage === "paused" ? m.paused.label : m.closed.label;
      title = stage === "paused" ? m.paused.title : m.closed.title;
      body = (
        <>
          {window.pausesAt && window.pausesAt <= now ? (
            <>
              {copy.windowEnded(longTime(window.pausesAt))}
              <br />
            </>
          ) : null}
          <span className={STRONG}>{copy.stopped}</span>
          {copy.stoppedBody}
          <br />
          <span className={STRONG}>{copy.working}</span>
          {copy.workingBody}
        </>
      );
      actions = (
        <>
          <CheckoutButton euros={euros} />
          <Note lines={[copy.note, all.cardNote]} />
        </>
      );
      break;
    }
    case "separate":
      label = m.separate.label;
      title = m.separate.title;
      body = (
        <>
          {m.separate.body}
          <br />
          {m.separate.question}
        </>
      );
      break;
  }

  return (
    <div className={cn("flex flex-col gap-2 border-l-2 py-0.5 pl-5", TONES[tone].rail)}>
      <div className="flex items-center gap-2">
        {icon ? <span aria-hidden="true" className={cn("flex [&_svg]:size-3.5", TONES[tone].ink)}>{icon}</span> : null}
        <p className={cn("m-0 text-[11px] leading-3.5 font-semibold tracking-[0.08em] uppercase", stage === "cancelled" ? "text-muted-foreground" : TONES[tone].ink)}>
          {label}
          {canManage || stage === "separate" ? "" : all.viewOnly}
        </p>
        {count ? <span className="font-mono text-xs font-medium text-foreground">{count}</span> : null}
      </div>
      <p className="m-0 text-lg leading-6 font-semibold tracking-[-0.01em] text-foreground">{title}</p>
      <p className={cn(BODY, "max-w-170")}>
        {canManage || stage === "separate" ? body : all.memberOnly}
      </p>
      {canManage && actions ? <div className="flex flex-wrap items-center gap-4 pt-2">{actions}</div> : null}
    </div>
  );
}

function FinishSetup() {
  const m = useMessages(billingMessages).actions;
  return (
    <Link to="/numbers" className={cn(buttonVariants(), BIG, "font-semibold")}>
      {m.finishSetup}
    </Link>
  );
}

function SecondaryCheckout() {
  const m = useMessages(billingMessages).actions;
  const { busy, error, leaveTo } = useBillingRedirect();
  return (
    <div className="shrink-0">
      <Button type="button" variant="outline" disabled={busy} onClick={() => void leaveTo(() => startCheckout())} className={BIG}>
        {m.startSubscription}
      </Button>
      <BillingError error={error} />
    </div>
  );
}

function Note({ lines }: { lines: string[] }) {
  return (
    <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </p>
  );
}

function PlanSection({ page, stage }: { page: BillingPage; stage: BillingStage }) {
  const { billing, phones, canManage } = page;
  const { locale } = useLocale();
  const all = useMessages(billingMessages);
  const m = all.plan;
  const separate = stage === "separate";
  const n = phones.length;
  return (
    <Section id="plan" title={m.title} description={separate ? m.descriptionSeparate : m.description}>
      {n > 0 ? (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-(--line)">
              <th scope="col" className={cn(MACHINE_CLASS, "w-55 pb-2.5 font-medium")}>{m.number}</th>
              <th scope="col" className={cn(MACHINE_CLASS, "pb-2.5 font-medium")}>{m.countedAs}</th>
              <th scope="col" className={cn(MACHINE_CLASS, "w-40 pb-2.5 text-right font-medium")}>{m.perMonth}</th>
            </tr>
          </thead>
          <tbody>
            {phones.map((phone, index) => {
              const price = numberPriceEuros(index, n);
              return (
                <tr key={phone} className={cn("border-b", index === n - 1 && !separate ? "border-(--line-strong)" : "border-(--line)")}>
                  <td className={cn(MONO, "py-3.5")}>{phone}</td>
                  <td className="py-3.5 text-sm text-muted-foreground">{index === 0 ? m.firstNumber : m.extraNumber}</td>
                  <td className={cn(MONO, "py-3.5 text-right")}>
                    {separate ? m.billedSeparately : price === null ? m.included : formatEuros(locale, price)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {separate ? null : (
            <tfoot>
              <tr>
                <th scope="row" className="pt-3.5 text-[15px] leading-5 font-semibold text-foreground" colSpan={2}>
                  {m.totalPerMonth}
                </th>
                <td className="pt-3.5 text-right text-[15px] leading-5 font-semibold text-foreground">
                  {formatEuros(locale, billing.monthlyEuros)} <span className="font-normal text-muted-foreground">{m.vat}</span>
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-6 pt-1">
        <p className="m-0 flex-1 text-[13px] leading-5 text-muted-foreground">
          {separate ? (
            m.separateNote
          ) : (
            <>
              <span className="block text-foreground">{nextNumberNote(n, locale, m)}</span>
              {billing.canAddNumber || n === 0 ? tierNote(n, locale, m) : m.secondNeedsSubscription}
            </>
          )}
        </p>
        {canManage && billing.canAddNumber && n > 0 && !separate ? (
          <Link to="/numbers" className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3.5 text-sm")}>
            {all.actions.addNumber}
          </Link>
        ) : null}
      </div>
    </Section>
  );
}

function LabelRow({ label, children, first }: { label: string; children: ReactNode; first?: boolean }) {
  return (
    <div className={cn("flex items-center gap-4", first ? "border-b border-(--line) pb-3.5" : "pt-3.5")}>
      <dt className={cn(MACHINE_CLASS, "w-55 shrink-0")}>{label}</dt>
      <dd className="m-0 flex-1 text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

function NextChargeSection({ page, stage }: { page: BillingPage; stage: BillingStage }) {
  const times = useTimes();
  const { locale } = useLocale();
  const m = useMessages(billingMessages).nextCharge;
  const next = page.charge?.nextChargeAt;
  const ends = page.charge?.periodEndsAt;
  const amount = (
    <>
      <span className={MONO}>{formatEuros(locale, page.billing.monthlyEuros)}</span> {m.plusVat}
    </>
  );
  if (stage === "cancelled") {
    return (
      <Section id="next-charge" title={m.title} description={m.cancelledDescription}>
        <dl className="m-0 flex flex-col">
          <LabelRow label={m.date} first>
            <span className={STRONG}>{ends ? m.noneEnds(times.date(ends)) : m.none}</span>
          </LabelRow>
          <LabelRow label={m.amount}>{m.nothingMore}</LabelRow>
        </dl>
      </Section>
    );
  }
  const retrying = stage === "past_due";
  return (
    <Section id="next-charge" title={m.title} description={retrying ? m.retryingDescription : m.description}>
      <dl className="m-0 flex flex-col">
        <LabelRow label={m.date} first>
          {retrying ? (
            <span className={STRONG}>{m.retryDate}</span>
          ) : next ? (
            <span className={MONO}>{times.date(next)}</span>
          ) : (
            m.onSecurePage
          )}
        </LabelRow>
        <LabelRow label={m.amount}>{amount}</LabelRow>
      </dl>
    </Section>
  );
}

function PaymentMethodSection() {
  const all = useMessages(billingMessages);
  const m = all.paymentMethod;
  return (
    <Section id="payment-method" title={m.title} description={m.description}>
      <div className="flex flex-wrap items-center gap-4">
        <dl className="m-0 flex flex-1 items-center gap-4">
          <dt className={cn(MACHINE_CLASS, "w-55 shrink-0")}>{m.card}</dt>
          <dd className="m-0 text-sm font-medium text-foreground">{m.keptByCreem}</dd>
        </dl>
        <PortalButton>{m.update}</PortalButton>
      </div>
      <p className="m-0 text-[13px] leading-4.5 text-muted-foreground lg:text-right">{all.creemNote}</p>
    </Section>
  );
}

function InvoicesSection({ payments }: { payments: Payment[] | null }) {
  const times = useTimes();
  const { locale } = useLocale();
  const all = useMessages(billingMessages);
  const m = all.invoices;
  return (
    <Section id="invoices" title={m.title} description={m.description}>
      {payments === null ? null : payments.length === 0 ? (
        <p className={BODY}>{m.none}</p>
      ) : (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-(--line)">
              <th scope="col" className={cn(MACHINE_CLASS, "w-55 pb-2.5 font-medium")}>{m.date}</th>
              <th scope="col" className={cn(MACHINE_CLASS, "pb-2.5 font-medium")}>{m.status}</th>
              <th scope="col" className={cn(MACHINE_CLASS, "w-40 pb-2.5 text-right font-medium")}>{m.amount}</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const status = paymentStatusWord(payment.status, all.payment);
              return (
                <tr key={payment.id} className="border-b border-(--line)">
                  <td className={cn(MONO, "py-3.5")}>{times.date(payment.at)}</td>
                  <td className={cn("py-3.5 text-sm", status.warn ? "font-medium text-warning-foreground" : "text-foreground")}>
                    {status.word}
                  </td>
                  <td className={cn(MONO, "py-3.5 text-right")}>{formatPayment(locale, payment.amountCents, payment.currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <p className="m-0 flex-1 text-[13px] leading-4.5 text-muted-foreground">{m.pdf}</p>
        <PortalButton>{m.download}</PortalButton>
      </div>
    </Section>
  );
}

function ChangeSection({ page, stage }: { page: BillingPage; stage: BillingStage }) {
  const times = useTimes();
  const { locale } = useLocale();
  const m = useMessages(billingMessages).change;
  const follows = (
    <p className={BODY}>
      <span className={STRONG}>{m.follows}</span>
      {m.followsBody}
    </p>
  );
  if (stage === "cancelled") {
    return (
      <Section id="change" title={m.priceTitle} description={m.description}>
        {follows}
      </Section>
    );
  }
  const until = page.charge?.nextChargeAt ? m.untilDate(times.date(page.charge.nextChargeAt)) : m.untilEnd;
  return (
    <Section id="change" title={m.title} description={m.description}>
      {follows}
      <div className="flex flex-wrap items-start justify-between gap-6 border-t border-(--line) pt-5">
        <p className={cn(BODY, "flex-1")}>
          <span className={STRONG}>{m.ifYouCancel}</span>
          {m.ifYouCancelBody(until)}
        </p>
        <PortalButton>{m.cancel}</PortalButton>
      </div>
    </Section>
  );
}

function AfterPaymentSection() {
  const m = useMessages(billingMessages).afterPayment;
  return (
    <Section id="after-you-subscribe" title={m.title} description={m.description}>
      <p className={BODY}>
        <span className={STRONG}>{m.strong}</span>
        {m.before}
        <Link to="/numbers" className={INLINE_LINK}>
          {m.link}
        </Link>
        {m.after}
      </p>
    </Section>
  );
}

function MemberSection() {
  const m = useMessages(billingMessages).card;
  return (
    <Section id="card-and-invoices" title={m.title} description={m.memberDescription}>
      <p className={BODY}>
        <span className={STRONG}>{m.memberStrong}</span>
        {m.memberBody}
      </p>
    </Section>
  );
}
