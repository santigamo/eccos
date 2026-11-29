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
import { useMessages } from "../../i18n/context";
import { type TemplatesCopy, en } from "../../messages/templates/en";
import { templates } from "../../messages/templates";

/** What leaving costs, in the operator's terms; it costs something else mid-submit. */
export function discardDraftCopy(submitting: boolean, editing = false, m: TemplatesCopy = en): string {
  const d = m.discard;
  if (submitting) return editing ? d.submittingEdit : d.submittingCreate;
  return editing ? d.editBody : d.createBody;
}

/**
 * The one question between unsent work and an in-app navigation away from it.
 * Confirm register: Escape means Keep editing, and the draft survives.
 */
export function DiscardDraftDialog({
  submitting,
  editing,
  onKeep,
  onDiscard,
  copy,
}: {
  submitting: boolean;
  editing: boolean;
  onKeep: () => void;
  onDiscard: () => void;
  /** Another draft's own words (a broadcast's list, not a template's fields). */
  copy?: { title: string; description: string };
}) {
  const m = useMessages(templates);
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onKeep();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy?.title ?? (editing ? m.discard.editTitle : m.discard.createTitle)}</AlertDialogTitle>
          <AlertDialogDescription>{copy?.description ?? discardDraftCopy(submitting, editing, m)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.discard.keep}</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onDiscard}>
            {m.discard.discard}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
