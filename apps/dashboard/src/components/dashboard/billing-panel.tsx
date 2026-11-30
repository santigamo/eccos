import type { BillingState } from "../../server/gateway";
import { useMessages } from "../../i18n/context";
import { type BillingCopy, en } from "../../messages/billing/en";
import { billing as billingMessages } from "../../messages/billing";
import { buttonVariants } from "@/components/ui/button";
import { Row, Rows, SectionFrame, SettingsSection } from "./settings-section";

/** No subscription is running: the page offers a checkout. */
export function needsSubscription({ billingStatus }: BillingState): boolean {
  return billingStatus === "setup" || billingStatus === "paused" || billingStatus === "closed";
}

export function billingStatusLabel(billing: BillingState, m: BillingCopy["status"] = en.status): string {
  if (billing.billingStatus !== "open") return m[billing.billingStatus];
  if (billing.hasCustomer) return m.active;
  // Opened by the operator with no Creem customer: someone else pays, e.g. a reseller.
  return billing.explicitStatus ? m.separate : m.notNeeded;
}

/** What /billing says on the way back from a Creem checkout, whose webhook may not have landed yet. */
export function checkoutReturnNote(billing: BillingState, m: BillingCopy["returned"] = en.returned): string {
  return needsSubscription(billing) ? m.confirming : m.active;
}

/** The billing summary on Settings; the subscription itself lives on /billing. */
export function BillingPanel({ billing }: { billing: BillingState }) {
  const all = useMessages(billingMessages);
  const m = all.panel;
  return (
    <SettingsSection id="billing" title={m.title} description={m.description}>
      <SectionFrame flush>
        <Rows>
          <Row
            label={m.status}
            action={
              <a href="/billing" className={buttonVariants({ variant: "outline" })}>
                {m.openBilling}
              </a>
            }
          >
            {billingStatusLabel(billing, all.status)}
          </Row>
          <Row label={m.connectedNumbers}>
            <span className="tabular-nums">{billing.numbers}</span>
          </Row>
        </Rows>
      </SectionFrame>
    </SettingsSection>
  );
}
