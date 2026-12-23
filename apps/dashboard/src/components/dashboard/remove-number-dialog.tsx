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
import { removeNumber, type AccountResources, type Failure } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { removeNumberCopy } from "../../lib/provisioning-copy";
import { withStepUp } from "../../lib/step-up";
import { useRelay } from "../../lib/storage-mode";
import { wabaLabel } from "../../lib/wabas";
import { StepUpSheet } from "./step-up-sheet";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { numbers } from "../../messages/numbers";

/** Kept as what went wrong, worded at render so a language switch rewords it. */
type RemoveError = "provisioning" | "retry" | Failure;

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
  const [error, setError] = useState<RemoveError | null>(null);
  const m = useMessages(numbers);
  const e = useMessages(errors);
  const relay = useRelay();

  async function onConfirm() {
    setRemoving(true);
    setError(null);
    try {
      const result = await withStepUp(() => removeNumber({ data: { wabaId: waba.wabaId } }));
      if (!result.ok) setError(result);
      else if (result.data.ok || result.data.code === "not_found") {
        onOpenChange(false);
        await onRemoved();
      } else setError("provisioning");
    } catch (err) {
      if (!followSignIn(err)) setError("retry");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={(next) => (removing ? undefined : onOpenChange(next))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.remove.title(wabaLabel(waba))}</AlertDialogTitle>
          <AlertDialogDescription>
            {removeNumberCopy(waba, m, relay).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <output aria-live="polite" aria-atomic="true" className={error ? "block text-xs text-destructive-foreground" : undefined}>
          {error === null ? null : typeof error === "string" ? m.remove[error] : failureCopy(error, e.failure).detail}
        </output>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removing}>{m.remove.cancel}</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm} aria-busy={removing} disabled={removing}>
            {removing ? m.remove.removing : m.remove.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </AlertDialogContent>
    </AlertDialog>
  );
}
