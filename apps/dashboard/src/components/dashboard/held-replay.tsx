import { useState } from "react";
import { isRedirect } from "@tanstack/react-router";
import { RotateCcwIcon } from "lucide-react";
import type { HeldEvents } from "@eccos/gateway-contract";
import { Button } from "@/components/ui/button";
import { type Failure, replayHeldEvents } from "../../server/gateway";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { failureCopy } from "../../lib/failure";
import { BillingError } from "./billing-redirect";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { numbers } from "../../messages/numbers";

/**
 * After payment: the events stored while the workspace was paused wait for the
 * customer's decision. Never sent automatically, so nothing goes out until the
 * button is pressed; an owner or admin presses it.
 */
export function HeldReplay({
  held,
  canReplay,
  onReplayed,
}: {
  held: HeldEvents;
  canReplay: boolean;
  onReplayed?: () => void | Promise<void>;
}) {
  const shown = useShownWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"stillPaused" | "failed" | Failure | null>(null);
  const m = useMessages(numbers).held;
  const e = useMessages(errors);
  const n = held.events;

  async function replay() {
    setBusy(true);
    setError(null);
    try {
      const res = await replayHeldEvents({ data: shown });
      if (!res.ok) setError(res);
      else if (!res.data.ok) setError("stillPaused");
      else await onReplayed?.();
    } catch (thrown) {
      if (isRedirect(thrown)) throw thrown;
      setError("failed");
    }
    setBusy(false);
  }

  return (
    <section className="mb-6 flex max-w-3xl flex-col gap-2 border-b border-border pb-6">
      <h2 className="m-0 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{m.title}</h2>
      <p className="m-0 text-sm font-medium text-foreground">
        {m.stored(n)}
      </p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{m.lateReplies}</p>
      {canReplay ? (
        <div className="pt-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void replay()}>
            <RotateCcwIcon aria-hidden="true" />
            {m.replay(n)}
          </Button>
        </div>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{m.askAnAdmin}</p>
      )}
      <BillingError error={error === null ? null : typeof error === "string" ? m[error] : failureCopy(error, e.failure).detail} />
    </section>
  );
}
