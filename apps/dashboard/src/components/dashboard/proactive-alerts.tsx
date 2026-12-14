import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMessages } from "@/i18n/context";
import { alerts as alertsMessages } from "@/messages/alerts";
import { capabilities } from "@/messages/capabilities";
import { alertCopy, alertKey, alertLink } from "../../lib/proactive-alerts";
import { CopilotEntry } from "../copilot";

/** A secondary text action, as beside the blocked number's fix (`check-result.tsx`). */
const TEXT_ACTION = "text-sm text-foreground underline underline-offset-4 hover:text-ink";

/** A blocker stops sending or receiving; the other two leave the number working. */
const STOPS = new Set<ProactiveAlert["category"]>(["send_blocked", "access_denied", "waba_disconnected"]);

/**
 * Above every page while a proactive alert is open: what Eccos noticed, the way to its fix, the
 * copilot once its widget is ready, and, for a member who may operate, a dismiss that holds
 * until the gateway raises it again.
 */
export function ProactiveAlerts({
  alerts,
  dismiss,
}: {
  alerts: ProactiveAlert[];
  /** Settles true once the gateway took the request; null hides the dismiss. */
  dismiss: ((alert: ProactiveAlert) => Promise<boolean>) | null;
}) {
  const m = useMessages(alertsMessages);
  const cap = useMessages(capabilities);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = alerts.filter((alert) => !hidden.has(alertKey(alert)));
  if (shown.length === 0) return null;
  const hide = (alert: ProactiveAlert, on: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (on) next.add(alertKey(alert));
      else next.delete(alertKey(alert));
      return next;
    });
  const onDismiss = (alert: ProactiveAlert, send: (alert: ProactiveAlert) => Promise<boolean>) => {
    hide(alert, true);
    // A refused dismiss shows the alert again rather than pretending it is gone.
    void send(alert).then(
      (held) => {
        if (!held) hide(alert, false);
      },
      () => hide(alert, false),
    );
  };
  return (
    <section className="mb-4 flex flex-col gap-2" aria-label={m.label}>
      {shown.map((alert) => {
        const copy = alertCopy(alert, m, cap);
        const link = alertLink(alert);
        return (
          <div
            key={alertKey(alert)}
            data-alert={alert.category}
            className={cn(
              "flex flex-col gap-3 border-l-2 bg-card px-4 py-3 lg:flex-row lg:items-center lg:justify-between",
              STOPS.has(alert.category) ? "border-l-destructive" : "border-l-warning",
            )}
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="m-0 text-sm font-semibold text-foreground">{copy.title}</p>
              <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{copy.line}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:shrink-0">
              <Link to={link.to} search={link.search} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {copy.action}
              </Link>
              <CopilotEntry className={TEXT_ACTION} />
              {dismiss ? (
                <Button type="button" variant="ghost" size="icon-sm" aria-label={m.dismiss} onClick={() => onDismiss(alert, dismiss)}>
                  <XIcon aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </section>
  );
}
