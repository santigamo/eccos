import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { inviteMember, memberEmail, type MemberRole } from "../../members";
import { useMessages } from "../../i18n/context";
import { INVITATION_LIFETIME_DAYS } from "../../lib/invitation-expiry";
import { membersError } from "../../lib/members-error";
import { type MembersCopy, en } from "../../messages/members/en";
import { errors } from "../../messages/errors";
import { members } from "../../messages/members";
import { followSignIn } from "../../lib/follow-sign-in";
import { withStepUp } from "../../lib/step-up";
import { StepUpSheet } from "./step-up-sheet";
import { RoleChoices } from "./role-choices";

/** The server's own rule for the address, so the form refuses what the server would. */
export function inviteEmailProblem(value: string, m: MembersCopy["invite"] = en.invite): string | null {
  return value.trim() === "" || memberEmail.safeParse(value).success ? null : m.emailProblem;
}

const LABEL = "mb-1 block text-[11px] font-medium tracking-wider text-muted-foreground uppercase";

/**
 * The invite form, router-free so tests render it without the sheet's dialog
 * context. The role is three radio cards, each with the one line that says
 * what the role can do.
 */
export function InviteMemberForm({
  organizationId,
  onBusyChange,
  onDirtyChange,
  onInvited,
}: {
  /** The workspace the page shows; the server refuses if the session has moved to another. */
  organizationId: string;
  onBusyChange?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onInvited?: () => void;
}) {
  const all = useMessages(members);
  const e = useMessages(errors);
  const m = all.invite;
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("operator");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const result = await withStepUp(() => inviteMember({ data: { email, role, organizationId } }));
      if (!result.ok) {
        setError(membersError(result, all.errors, e.failure));
        return;
      }
      onInvited?.();
    } catch (err) {
      if (!followSignIn(err)) setError(all.errors.retry);
    } finally {
      setSending(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form onSubmit={onSubmit} aria-busy={sending} className="flex flex-col gap-5 px-4 pb-4">
      <fieldset disabled={sending} className="contents">
        <div>
          <label htmlFor="invite-email" className={LABEL}>
            {m.email}
          </label>
          <Input
            id="invite-email"
            type="email"
            required
            autoComplete="off"
            maxLength={320}
            value={email}
            onChange={(event) => {
              event.target.setCustomValidity(inviteEmailProblem(event.target.value, m) ?? "");
              setEmail(event.target.value);
              onDirtyChange?.(event.target.value.trim() !== "");
            }}
            placeholder={m.emailPlaceholder}
          />
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className={LABEL}>{m.role}</legend>
          <RoleChoices name="invite-role" value={role} onChange={setRole} />
        </fieldset>
        <div>
          <Button type="submit">{sending ? m.sending : m.send}</Button>
        </div>
      </fieldset>
      {/* Mounted even when empty: a live region that fills up is announced. */}
      <output aria-live="polite" aria-atomic="true" className={error ? "block text-xs text-destructive-foreground" : undefined}>
        {error}
      </output>
    </form>
  );
}

/**
 * Invite a person, in the task register: a form beside the members list. A
 * typed address or a send in flight refuses backdrop and Escape; the X always
 * closes.
 */
export function InviteMemberSheet({
  organizationId,
  onOpenChange,
  onInvited,
}: {
  organizationId: string;
  onOpenChange: (open: boolean) => void;
  onInvited: () => void;
}) {
  const m = useMessages(members).invite;
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const guarded = busy || dirty;
  return (
    <Sheet
      open
      disablePointerDismissal={guarded}
      onOpenChange={(next, details) => {
        if (!next && guarded && details.reason !== "close-press") {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-2">
          <SheetTitle className="text-sm">{m.title}</SheetTitle>
          <SheetDescription>{m.description(INVITATION_LIFETIME_DAYS)}</SheetDescription>
        </SheetHeader>
        <InviteMemberForm organizationId={organizationId} onBusyChange={setBusy} onDirtyChange={setDirty} onInvited={onInvited} />
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </SheetContent>
    </Sheet>
  );
}
