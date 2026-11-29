import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { removeNumber, type AccountResources } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { removeNumberCopy } from "../../lib/provisioning-copy";
import { withStepUp } from "../../lib/step-up";
import { wabaLabel } from "../../lib/wabas";
import { StepUpSheet } from "./step-up-sheet";

const PROVISIONING = "Eccos is setting this number up right now. Try again in a minute.";
const RETRY = "The number could not be removed. Try again.";

/** Confirm register: the operator pressed Remove on a row or note; this states what removing costs. */
export function RemoveNumberDialog({
  waba,
  onOpenChange,
  onRemoved,
}: {
  waba: AccountResources["wabas"][number];
  onOpenChange: (open: boolean) => void;
  /** The WABA is gone (removed now, or already): the page re-reads. */
  onRemoved: () => void | Promise<void>;
}) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onConfirm() {
    setRemoving(true);
    setError(null);
    try {
      const result = await withStepUp(() => removeNumber({ data: { wabaId: waba.wabaId } }));
      if (!result.ok) setError(failureCopy(result).detail);
      else if (result.data.ok || result.data.code === "not_found") {
        onOpenChange(false);
        await onRemoved();
      } else setError(PROVISIONING);
    } catch (err) {
      if (!followSignIn(err)) setError(RETRY);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={(next) => (removing ? undefined : onOpenChange(next))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {wabaLabel(waba)} from this workspace?</AlertDialogTitle>
          <AlertDialogDescription>
            {removeNumberCopy(waba).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <output aria-live="polite" aria-atomic="true" className={error ? "block text-xs text-destructive-foreground" : undefined}>
          {error}
        </output>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm} aria-busy={removing} disabled={removing}>
            {removing ? "Removing…" : "Remove number"}
          </AlertDialogAction>
        </AlertDialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </AlertDialogContent>
    </AlertDialog>
  );
}
