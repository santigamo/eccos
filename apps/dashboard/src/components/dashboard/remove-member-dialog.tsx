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
import { removeMember, type MembersMutation, type MemberView } from "../../members";
import { useMessages } from "../../i18n/context";
import { isOwnerRole } from "../../lib/member-roles";
import { membersError } from "../../lib/members-error";
import { followSignIn } from "../../lib/follow-sign-in";
import { withStepUp } from "../../lib/step-up";
import { type MembersCopy, en } from "../../messages/members/en";
import { errors } from "../../messages/errors";
import { members } from "../../messages/members";
import { StepUpSheet } from "./step-up-sheet";

/** What removing this member costs. Exported so the wording is asserted directly. */
export function removeMemberCopy(role: string, m: MembersCopy["remove"]["lines"] = en.remove.lines): string[] {
  return [m.access, m.keys, m.invitations, ...(role === "admin" || isOwnerRole(role) ? [m.link] : [])];
}

export function RemoveMemberDialog({
  target,
  onOpenChange,
  onResult,
}: {
  target: MemberView;
  onOpenChange: (open: boolean) => void;
  /** Every answer, so the page can re-read on success or on a member that is gone. */
  onResult: (result: MembersMutation) => void;
}) {
  const all = useMessages(members);
  const e = useMessages(errors);
  const m = all.remove;
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onConfirm() {
    setRemoving(true);
    setError(null);
    try {
      const result = await withStepUp(() => removeMember({ data: { memberId: target.memberId } }));
      onResult(result);
      if (result.ok || result.gone) onOpenChange(false);
      else setError(membersError(result, all.errors, e.failure));
    } catch (err) {
      if (!followSignIn(err)) setError(all.errors.retry);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={(next) => (removing ? undefined : onOpenChange(next))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.title(target.name || target.email)}</AlertDialogTitle>
          <AlertDialogDescription>
            {removeMemberCopy(target.role, m.lines).map((line) => (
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
          <AlertDialogCancel disabled={removing}>{m.cancel}</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm} aria-busy={removing} disabled={removing}>
            {removing ? m.removing : m.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </AlertDialogContent>
    </AlertDialog>
  );
}
