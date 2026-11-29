import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { updateMemberRole, type MemberRole, type MembersMutation, type MemberView } from "../../members";
import { useMessages } from "../../i18n/context";
import { roleLabel } from "../../lib/member-roles";
import { membersError } from "../../lib/members-error";
import { type MembersCopy, en } from "../../messages/members/en";
import { errors } from "../../messages/errors";
import { members } from "../../messages/members";
import { RoleChoices } from "./role-choices";
import { followSignIn } from "../../lib/follow-sign-in";
import { withStepUp } from "../../lib/step-up";
import { StepUpSheet } from "./step-up-sheet";

/** What moving from one role to another costs, or null when it costs nothing worth saying. */
export function roleChangeCost(from: string, to: MemberRole, m: MembersCopy["changeRole"] = en.changeRole): string | null {
  if (from === to) return null;
  if (from === "admin") return m.fromAdmin;
  if (to === "admin") return m.toAdmin;
  return null;
}

/**
 * Change one member's role. A decision read before it is written: the three
 * roles with their lines, the cost of the move, and nothing saved until
 * "Change role".
 */
export function ChangeRoleDialog({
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
  const m = all.changeRole;
  const [role, setRole] = useState<MemberRole | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cost = role ? roleChangeCost(target.role, role, m) : null;

  async function onConfirm() {
    if (!role) return;
    setSaving(true);
    setError(null);
    try {
      const result = await withStepUp(() => updateMemberRole({ data: { memberId: target.memberId, role } }));
      onResult(result);
      if (result.ok || result.gone) onOpenChange(false);
      else setError(membersError(result, all.errors, e.failure));
    } catch (err) {
      if (!followSignIn(err)) setError(all.errors.retry);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      disablePointerDismissal={saving}
      onOpenChange={(next, details) => {
        if (!next && saving && details.reason !== "close-press") {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.title}</DialogTitle>
          <DialogDescription>{all.roleSentence(target.name || target.email, roleLabel(target.role, all.roles))}</DialogDescription>
        </DialogHeader>
        <fieldset disabled={saving} className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">{m.newRole}</legend>
          <RoleChoices name="change-role" value={role} current={target.role} onChange={setRole} />
        </fieldset>
        <output aria-live="polite" aria-atomic="true" className="flex flex-col gap-1 empty:hidden">
          {cost ? <span className="block text-sm text-warning-foreground">{cost}</span> : null}
          {error ? <span className="block text-xs text-destructive-foreground">{error}</span> : null}
        </output>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            {m.cancel}
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            aria-busy={saving}
            disabled={saving || !role || role === target.role}
          >
            {saving ? m.saving : m.save}
          </Button>
        </DialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </DialogContent>
    </Dialog>
  );
}
