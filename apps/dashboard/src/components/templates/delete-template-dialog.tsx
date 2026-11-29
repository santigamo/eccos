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
import { deleteTemplate } from "../../server/gateway";
import { useMessages } from "../../i18n/context";
import { failureCopy } from "../../lib/failure";
import { errors } from "../../messages/errors";
import { type TemplatesCopy, en } from "../../messages/templates/en";
import { templates } from "../../messages/templates";

/**
 * What deleting THIS row actually costs, in Meta's own terms.
 *
 * Status-dependent because the consequence is: deleting an APPROVED template
 * blocks its name from being reused for 30 days — documented by Meta for
 * approved templates only. For a pending or rejected draft no such lock is
 * documented, and inventing a hedge ("this may block the name…") would be the
 * console guessing out loud. Exported so the wording is asserted directly.
 */
export function deleteConfirmCopy(status: string | undefined, m: TemplatesCopy = en): string {
  return status?.toUpperCase() === "APPROVED" ? m.deleteDialog.approved : m.deleteDialog.other;
}

/** The one template translation the dialog is open for. */
export interface DeleteTarget {
  templateId: string;
  name: string;
  language: string;
  status: string | undefined;
}

interface DeleteTemplateDialogProps {
  wabaId: string;
  target: DeleteTarget;
  onOpenChange: (open: boolean) => void;
  /** Called once Meta has removed it, so the route can re-read the list. */
  onDeleted?: () => void;
}

/**
 * Confirm and delete ONE translation of a template.
 *
 * The row carries a name AND a language, so the delete carries the Graph id
 * (`hsm_id`) that identifies that pair — Meta's name-only form would take every
 * language of the template with it, which is never what a row-level button
 * should do.
 */
export function DeleteTemplateDialog({
  wabaId,
  target,
  onOpenChange,
  onDeleted,
}: DeleteTemplateDialogProps) {
  const copy = useMessages(templates);
  const m = copy.deleteDialog;
  const e = useMessages(errors);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<{ title: string; detail: string } | null>(null);

  async function onConfirm() {
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteTemplate({
        data: { wabaId, name: target.name, templateId: target.templateId },
      });
      if (!result.ok) {
        // A boundary failure (unreachable / unauthenticated / forbidden) keeps
        // its own mapping — a role without `configure` lands here and reads as
        // "Not available to your role", not as a dead gateway.
        const failure = failureCopy(result, e.failure);
        setError({ title: failure.title, detail: failure.detail });
        return;
      }
      if (!result.data.ok) {
        setError({
          title: m.refused,
          detail: result.data.detail ?? m.refusedNoReason,
        });
        return;
      }
      onDeleted?.();
      onOpenChange(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.title}</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="block font-mono text-[11px] break-all text-foreground">
              {target.name} {"·"} {target.language}
            </span>
            <span className="mt-1 block">{deleteConfirmCopy(target.status, copy)}</span>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Mounted even when empty: a live region that appears with its message
            is not reliably announced, one that fills up is. */}
        <output aria-live="polite" aria-atomic="true">
          {error ? (
            <span className="block">
              <span className="block text-xs text-destructive-foreground">{error.title}</span>
              <span className="block text-xs text-muted-foreground">{error.detail}</span>
            </span>
          ) : null}
        </output>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{m.cancel}</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            onClick={onConfirm}
            aria-busy={deleting}
            disabled={deleting}
          >
            {deleting ? m.busy : m.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
