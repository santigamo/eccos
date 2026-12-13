import { useId, useState, type FormEvent } from "react";

import { AUTH_ERROR_BANNER_CLASS } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/auth/auth-client";
import { twoFactorErrorMessage } from "@/lib/two-factor";
import { useMessages } from "@/i18n/context";
import { type TwoFactorCopy, twoFactor } from "@/messages/two-factor";
import { MACHINE_CLASS } from "@/components/dashboard/plain-table";
import { ArrowRightIcon } from "lucide-react";

/**
 * Check a code through Better Auth's own endpoints: against a sign-in's
 * pending challenge, or as the first code of an enrollment.
 */
export async function verifyChallenge(code: string, backup: boolean, m: TwoFactorCopy["errors"]): Promise<string | null> {
  const result = await (
    backup
      ? authClient.twoFactor.verifyBackupCode({ code })
      : authClient.twoFactor.verifyTotp({ code })
  ).catch(() => null);
  if (!result) return m.unavailable;
  return result.error ? twoFactorErrorMessage(result.error.code, m) : null;
}

/**
 * The authenticator code, or a backup code. `verify` says what the code is
 * checked against (a sign-in's challenge, or the current session for step-up)
 * and returns the message to show (in the messages it is given), or null when it passed.
 */
export function TwoFactorCodeForm({
  verify,
  onVerified,
  enrolling = false,
}: {
  verify: (code: string, backup: boolean, m: TwoFactorCopy["errors"]) => Promise<string | null>;
  onVerified: () => void;
  /** The first code of an enrollment: no backup codes exist yet, and the
   * button is a ghost because it sits on a page with its own primary. */
  enrolling?: boolean;
}) {
  // Not a fixed id: Settings and the step-up sheet can both be on screen.
  const id = useId();
  const m = useMessages(twoFactor);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const refusal = await verify(code.trim(), backup, m.errors);
    setPending(false);
    if (refusal) setError(refusal);
    else onVerified();
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
      <p className="text-muted-foreground m-0 text-sm text-pretty">
        {backup ? m.code.backupHint : m.code.appHint}
      </p>
      <Field className="gap-2">
        <FieldLabel htmlFor={id} className={MACHINE_CLASS}>
          {backup ? m.code.backupLabel : m.code.codeLabel}
        </FieldLabel>
        <Input
          id={id}
          data-avisso-mask
          autoComplete="one-time-code"
          inputMode={backup ? "text" : "numeric"}
          autoFocus
          value={code}
          onChange={(event) => setCode(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </Field>

      {error ? (
        <p id={`${id}-error`} className={AUTH_ERROR_BANNER_CLASS} role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button
          type="submit"
          variant={enrolling ? "outline" : "default"}
          disabled={pending || !code.trim()}
        >
          {pending ? m.code.verifying : enrolling ? m.code.turnOn : m.code.verify}
          {enrolling ? null : <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />}
        </Button>
        {enrolling ? null : (
          <button
            type="button"
            className="text-muted-foreground text-xs underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => {
              setBackup((value) => !value);
              setCode("");
              setError(null);
            }}
          >
            {backup ? m.code.useApp : m.code.useBackup}
          </button>
        )}
      </div>
    </form>
  );
}
