import type { BroadcastSummary } from "@eccos/gateway-contract";
import { useMessages } from "../../i18n/context";
import { cancelBroadcast } from "../../server/gateway";
import { broadcastStateLabel } from "../../lib/broadcasts";
import { failureCopy } from "../../lib/failure";
import { type BroadcastsCopy, broadcasts } from "../../messages/broadcasts";
import { en } from "../../messages/broadcasts/en";
import { errors } from "../../messages/errors";
import { CancelDialog } from "../sending/cancel-dialog";

/** What cancelling THIS broadcast costs, in the system's own terms. */
export function cancelConfirmCopy(counts: BroadcastSummary["counts"], m: BroadcastsCopy = en): string {
  return m.cancelDialog.confirmCopy(counts.queued, counts.sending, counts.sent);
}

/** Confirm and cancel a running broadcast. The server decides who may; a refusal reads in the dialog. */
export function CancelBroadcastDialog({
  wabaId,
  broadcast,
  onOpenChange,
  onCancelled,
}: {
  wabaId: string;
  broadcast: BroadcastSummary;
  onOpenChange: (open: boolean) => void;
  /** Called once the broadcast is stopped (or already gone), so the route re-reads it. */
  onCancelled: () => void;
}) {
  const m = useMessages(broadcasts);
  const e = useMessages(errors);
  return (
    <CancelDialog
      title={m.cancelDialog.title}
      description={
        <>
          <span className="block font-mono text-[11px] break-all text-foreground">
            {broadcast.template.name} {"·"} {broadcast.template.language}
          </span>
          <span className="mt-1 block">{cancelConfirmCopy(broadcast.counts, m)}</span>
        </>
      }
      keepLabel={m.cancelDialog.keep}
      confirmLabel={m.cancelDialog.confirm}
      busyLabel={m.cancelDialog.busy}
      onConfirm={async () => {
        const result = await cancelBroadcast({ data: { wabaId, broadcastId: broadcast.id } });
        if (!result.ok) return failureCopy(result, e.failure);
        if (result.data && result.data.status !== "cancelled") {
          onCancelled();
          return { title: m.cancelDialog.tooLate, detail: m.cancelDialog.alreadyEnded(broadcastStateLabel(result.data, m)) };
        }
        return null;
      }}
      onOpenChange={onOpenChange}
      onDone={onCancelled}
    />
  );
}
