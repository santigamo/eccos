import { startCheckout } from "../../server/gateway";
import { closedNotice, sendingPausedNotice } from "../../billing/notice";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMessages } from "@/i18n/context";
import { billingNotice } from "@/messages/billing-notice";
import type { BillingNoticeCopy } from "@/messages/billing-notice/en";
import { BillingError, useBillingRedirect } from "./billing-redirect";

/** `startCheckout` opens the portal while a subscription still exists, so the button says which. */
function billingActionLabel(subscribed: boolean, m: BillingNoticeCopy): string {
  return subscribed ? m.manage : m.start;
}

/**
 * The warning a closed workspace reads beside the connect fork. With billing on
 * it offers the way out; the gateway refuses a new number either way with
 * `subscription_required`.
 */
export function SubscriptionNotice({
  billing,
  subscribed = false,
  canManage = true,
  numbers,
  reconnect,
  canSend = true,
  className,
}: {
  billing: boolean;
  subscribed?: boolean;
  /** The member may start or manage the subscription (admin and above). */
  canManage?: boolean;
  /** Billable numbers the workspace has now: what a checkout would charge for. */
  numbers: number;
  /** The workspace owns a WABA, so the fork can still re-register what it has. */
  reconnect: boolean;
  /** False while the billing status blocks sends: the numbers here keep receiving only. */
  canSend?: boolean;
  className?: string;
}) {
  const { busy, error, leaveTo } = useBillingRedirect();
  const m = useMessages(billingNotice);
  return (
    <div className={cn("mb-4 border-l-2 border-l-warning px-3 py-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-prose text-sm text-pretty text-foreground">
          {closedNotice(billing, numbers, canManage, m)}
          {reconnect ? ` ${m.reconnect(billing, canSend)}` : null}
        </p>
        {billing && canManage ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void leaveTo(() => startCheckout())}>
            {billingActionLabel(subscribed, m)}
          </Button>
        ) : null}
      </div>
      <BillingError error={error} />
    </div>
  );
}

/**
 * Above every page of a workspace whose billing status blocks sends: the gateway
 * refuses sends with `subscription_required` and holds forwarding, storing what arrives.
 */
export function SendingNotice({
  billing,
  subscribed = false,
  canManage = true,
  heldMessages,
}: {
  billing: boolean;
  subscribed?: boolean;
  canManage?: boolean;
  /** Incoming messages stored since the pause; unknown when the read failed. */
  heldMessages?: number | null;
}) {
  const { busy, error, leaveTo } = useBillingRedirect();
  const m = useMessages(billingNotice);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a live region holding a paragraph and a button; <output> takes phrasing content only.
    <div className="mb-4 border-l-2 border-l-warning px-3 py-2" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-prose text-sm text-pretty text-foreground">
          {sendingPausedNotice(billing, canManage, heldMessages, m)}
        </p>
        {billing && canManage ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void leaveTo(() => startCheckout())}>
            {billingActionLabel(subscribed, m)}
          </Button>
        ) : null}
      </div>
      <BillingError error={error} />
    </div>
  );
}

/**
 * First run on a closed workspace with billing on: there is nothing to
 * reconnect, so this stands where the connect fork would, before Meta's window.
 */
export function SubscriptionGate({
  subscribed = false,
  canManage = true,
}: {
  subscribed?: boolean;
  canManage?: boolean;
}) {
  const { busy, error, leaveTo } = useBillingRedirect();
  const m = useMessages(billingNotice);
  return (
    <Frame variant="default" spacing="lg" className="max-w-3xl">
      <FramePanel fit>
        <FrameHeader className="gap-1.5 pt-0">
          <FrameTitle className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {m.gateTitle}
          </FrameTitle>
          <FrameDescription className="max-w-prose text-pretty">
            {closedNotice(true, 0, canManage, m)}
            {canManage ? m.noPerMessage : ""}
            {m.comeBack}
          </FrameDescription>
        </FrameHeader>
        {canManage ? (
          <div className="pt-5">
            <Button type="button" disabled={busy} onClick={() => void leaveTo(() => startCheckout())}>
              {billingActionLabel(subscribed, m)}
            </Button>
          </div>
        ) : null}
        <BillingError error={error} />
      </FramePanel>
    </Frame>
  );
}
