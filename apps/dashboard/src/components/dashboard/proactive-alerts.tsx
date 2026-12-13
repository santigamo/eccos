import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMessages } from "@/i18n/context";
import { alerts as alertsMessages } from "@/messages/alerts";
import { capabilities } from "@/messages/capabilities";
import { alertCopy, alertKey, alertLink, alertPlaybook, openCopilot } from "../../lib/proactive-alerts";

/** A blocker stops sending or receiving; the other two leave the number working. */
const STOPS = new Set<ProactiveAlert["category"]>(["send_blocked", "access_denied", "waba_disconnected"]);

/**
 * Above every page while a proactive alert is open: what Eccos noticed, the way to its fix,
 * the copilot when it is on, and a dismiss that holds until the gateway raises it again.
 */
export function ProactiveAlerts({
  alerts,
  copilot,
  dismiss,
}: {
  alerts: ProactiveAlert[];
  copilot: boolean;
  /** Settles true once the gateway holds the dismissal. */
  dismiss: (alert: ProactiveAlert) => Promise<boolean>;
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
  const onDismiss = (alert: ProactiveAlert) => {
    hide(alert, true);
    // A refused dismiss shows the alert again rather than pretending it is gone.
    void dismiss(alert).then(
      (held) => {
        if (!held) hide(alert, false);
      },
      () => hide(alert, false),
    );
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a live region holding text and actions; <output> takes phrasing content only.
    <div className="mb-4 flex flex-col gap-2" role="status">
      {shown.map((alert) => {
        const copy = alertCopy(alert, m, cap);
        const link = alertLink(alert);
        const playbook = copilot ? alertPlaybook(alert) : null;
        return (
          <div
            key={alertKey(alert)}
            data-alert={alert.category}
            className={cn(
              "flex flex-col gap-3 border-l-2 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
              STOPS.has(alert.category) ? "border-l-destructive" : "border-l-warning",
            )}
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="m-0 text-sm font-semibold text-foreground">{copy.title}</p>
              <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{copy.line}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link to={link.to} search={link.search} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {copy.action}
              </Link>
              {playbook ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => openCopilot(playbook)}>
                  {m.copilot}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" size="icon-sm" aria-label={m.dismiss} onClick={() => onDismiss(alert)}>
                <XIcon aria-hidden="true" />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
