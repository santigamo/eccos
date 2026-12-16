import { isBsuid } from "@eccos/core/bsuid";
import type { ScheduledSend } from "@eccos/gateway-contract";
import { useMessages, useTimeZone } from "../../i18n/context";
import { cancelScheduled } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { formatCustomerId } from "../../lib/customer-id";
import { endedPhrase } from "../../lib/scheduled";
import { localTime } from "../../lib/send-at";
import { type ScheduledCopy, scheduled as scheduledMessages } from "../../messages/scheduled";
import { en } from "../../messages/scheduled/en";
import { errors } from "../../messages/errors";
import { CancelDialog } from "../sending/cancel-dialog";

/**
 * What cancelling THIS scheduled send costs. Opened only by a click, so it reads the
 * time in the viewer's zone, as the pending row did.
 */
export function cancelScheduledCopy(
  row: Pick<ScheduledSend, "to" | "sendAt">,
  timeZone?: string,
  m: ScheduledCopy = en,
): string {
  const at = localTime(row.sendAt, timeZone, "short", m.locale);
  // Stored as the caller wrote it: a number may carry its own `+` and spaces.
  const to = isBsuid(row.to) ? row.to : row.to.replace(/\D/g, "");
  return m.cancelDialog.copy(formatCustomerId(to), at.day, at.clock, at.zone);
}

/** Confirm and cancel a pending scheduled send. A send claimed meanwhile reads "Too late to cancel". */
export function CancelScheduledDialog({
  wabaId,
  scheduled,
  onOpenChange,
  onCancelled,
}: {
  wabaId: string;
  scheduled: ScheduledSend;
  onOpenChange: (open: boolean) => void;
  /** Called once the dialog is done, so the route re-reads. */
  onCancelled: () => void;
}) {
  const m = useMessages(scheduledMessages);
  const errorMessages = useMessages(errors);
  const zone = useTimeZone();
  return (
    <CancelDialog
      title={m.cancelDialog.title}
      description={
        <>
          <span className="block font-mono text-[11px] break-all text-foreground">
            {scheduled.key} {"·"} {scheduled.template.name} {"·"} {scheduled.template.language}
          </span>
          <span className="mt-1 block">{cancelScheduledCopy(scheduled, zone, m)}</span>
        </>
      }
      keepLabel={m.cancelDialog.keep}
      confirmLabel={m.cancelDialog.confirm}
      busyLabel={m.cancelDialog.busy}
      onConfirm={async () => {
        const result = await cancelScheduled({ data: { wabaId, key: scheduled.key } });
        if (!result.ok) return failureCopy(result, errorMessages.failure);
        const { state, scheduled: current } = result.data;
        if (state === "not_pending" || (state === "unchanged" && current?.status !== "cancelled")) {
          onCancelled();
          return {
            title: m.cancelDialog.tooLate,
            detail: m.cancelDialog.alreadyEnded(current ? endedPhrase(current, m) : m.cancelDialog.ended.sending),
          };
        }
        return null;
      }}
      onOpenChange={onOpenChange}
      onDone={onCancelled}
    />
  );
}
