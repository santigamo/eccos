import { useEffect, useId, useState, type FormEvent } from "react";
import { authClient } from "../../auth/auth-client";
import { useMessages } from "../../i18n/context";
import { type TwoFactorCopy, twoFactor } from "../../messages/two-factor";
import { showBackupCodes } from "../../lib/backup-codes";
import { totpSecret, twoFactorErrorMessage } from "../../lib/two-factor";
import { ERROR_CLASS, MACHINE_CLASS } from "./plain-table";
import { PasswordField } from "../auth/password-field";
import { TwoFactorCodeForm, verifyChallenge } from "../auth/two-factor-code-form";
import { QrCode } from "./qr-code";
import { SectionFrame, SettingsSection } from "./settings-section";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

interface Setup {
  totpURI: string;
  backupCodes: string[];
}

/**
 * Two-factor authentication (TOTP) for the signed-in user, on Settings.
 * Every control is a ghost.
 */
export function TwoFactorPanel({ enabled }: { enabled: boolean }) {
  const m = useMessages(twoFactor);
  return (
    <SettingsSection
      id="two-factor"
      title={m.panel.title}
      description={m.panel.description}
    >
      <SectionFrame>
        {enabled ? (
          <>
            <span className={`block ${MACHINE_CLASS}`}>{m.panel.on}</span>
            <p className="mt-1.5 mb-0 text-sm text-muted-foreground">{m.panel.onNote}</p>
          </>
        ) : (
          // A full load: enrolling re-issued the session, so the loaders re-run.
          <TwoFactorSetup onDone={() => window.location.assign("/settings")} />
        )}
      </SectionFrame>
    </SettingsSection>
  );
}

/**
 * Enrollment: password and a mailed code, then the QR code and the first
 * code. The backup codes then go to the app's own sheet
 * (`backup-codes-sheet.tsx`), which outlives whatever hosts this; `onDone`
 * fires when the operator has dealt with them.
 */
export function TwoFactorSetup({
  onEnrolled,
  onDone,
}: {
  /** The first code verified: the account is enrolled, whatever happens next. */
  onEnrolled?: () => void;
  onDone: () => void;
}) {
  const m = useMessages(twoFactor);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [verified, setVerified] = useState(false);
  if (!setup) return <StartStep onStarted={setSetup} />;
  if (!verified) {
    return (
      <VerifyStep
        totpURI={setup.totpURI}
        onVerified={() => {
          setVerified(true);
          onEnrolled?.();
          void showBackupCodes(setup.backupCodes).then(onDone);
        }}
      />
    );
  }
  return <span className={`block ${MACHINE_CLASS}`}>{m.panel.on}</span>;
}

function startError(code: string | undefined, fallback: string, m: TwoFactorCopy["errors"]): string {
  switch (code) {
    case "INVALID_PASSWORD":
      return twoFactorErrorMessage("INVALID_PASSWORD", m);
    case "ENABLE_CODE_JUST_SENT":
      return m.emailCodeJustSent;
    case "EMAIL_CODE_REQUIRED":
      return m.emailCodeWrong;
    default:
      return fallback;
  }
}

/**
 * The password, then the code mailed to the account's address, before any
 * secret exists. An account without a password (Google only) has the code alone.
 */
function StartStep({ onStarted }: { onStarted: (setup: Setup) => void }) {
  // Not fixed ids: the panel and the step-up sheet can be mounted together.
  const id = useId();
  const m = useMessages(twoFactor);
  const hasPassword = useHasPassword();
  const [password, setPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const result = await authClient.twoFactor
      .sendEnableCode(hasPassword ? { password } : {})
      .catch(() => null);
    setBusy(false);
    if (result && !result.error) {
      setEmailCode("");
      setSent(true);
      return;
    }
    setError(startError(result?.error?.code, m.errors.sendFailed, m.errors));
  }

  async function enable() {
    setBusy(true);
    setError(null);
    const result = await authClient
      .$fetch<Setup>("/two-factor/enable", {
        method: "POST",
        body: hasPassword ? { password, emailCode } : { emailCode },
      })
      .catch(() => null);
    setBusy(false);
    if (result?.data?.totpURI) {
      onStarted(result.data);
      return;
    }
    const code = (result?.error as { code?: string } | null | undefined)?.code;
    // A refused code is spent: a new one has to be sent. A wrong password
    // goes back to the password too, but the server put the code back, so it
    // is kept and tried again with the next password. Anything else, a
    // dropped connection or a rate limit, changes nothing on screen.
    if (code === "EMAIL_CODE_REQUIRED") setEmailCode("");
    if (code === "EMAIL_CODE_REQUIRED" || code === "INVALID_PASSWORD") setSent(false);
    setError(startError(code, m.errors.startFailed, m.errors));
  }

  /** On the password step with a code still in hand, the password is all that is missing. */
  const resuming = !sent && emailCode !== "";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void (sent || resuming ? enable() : sendCode());
  }

  return (
    <form onSubmit={onSubmit} aria-busy={busy} className="flex max-w-sm flex-col gap-3">
      {sent ? (
        <Field className="gap-2">
          <FieldLabel htmlFor={`${id}-email-code`} className={MACHINE_CLASS}>
            {m.setup.emailCode}
          </FieldLabel>
          <Input
            id={`${id}-email-code`}
            data-avisso-mask
            value={emailCode}
            onChange={(event) => setEmailCode(event.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono"
            autoFocus
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
          />
          <p id={`${id}-hint`} className="m-0 text-xs text-pretty text-muted-foreground">
            {m.setup.emailHint}
          </p>
        </Field>
      ) : hasPassword ? (
        <PasswordField
          id={`${id}-password`}
          label={m.setup.password}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          hasError={Boolean(error)}
          errorId={error ? `${id}-error` : undefined}
        />
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="outline" disabled={busy || !(sent ? emailCode.trim() : password || !hasPassword)}>
          {sent || resuming ? (busy ? m.setup.starting : m.setup.continue) : busy ? m.setup.sending : m.setup.emailMe}
        </Button>
        {sent ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void sendCode()}>
            {m.setup.sendNew}
          </Button>
        ) : null}
      </div>
      {error ? (
        <output id={`${id}-error`} aria-live="polite" className={ERROR_CLASS}>
          {error}
        </output>
      ) : null}
    </form>
  );
}

/** Whether the account has a password: assumed until the account list says it has none. */
function useHasPassword(): boolean {
  const [hasPassword, setHasPassword] = useState(true);
  useEffect(() => {
    void authClient
      .listAccounts()
      .then((result) => {
        if (result.data) setHasPassword(result.data.some((account) => account.providerId === "credential"));
      })
      .catch(() => {});
  }, []);
  return hasPassword;
}

/** Exported so its secret displays can be asserted in tests. */
export function VerifyStep({ totpURI, onVerified }: { totpURI: string; onVerified: () => void }) {
  const m = useMessages(twoFactor);
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div data-avisso-mask className="shrink-0">
        <QrCode value={totpURI} label={m.setup.qr} />
      </div>
      <div className="flex min-w-0 max-w-sm flex-1 flex-col gap-3">
        <p className="m-0 text-sm text-pretty text-muted-foreground">
          {m.setup.scan}
        </p>
        <code data-avisso-mask className="font-mono text-xs break-all text-foreground">{totpSecret(totpURI)}</code>
        <TwoFactorCodeForm enrolling verify={verifyChallenge} onVerified={onVerified} />
      </div>
    </div>
  );
}

type CopyState = "idle" | "copied" | "failed";

/** Shown once, after the first code verifies, by `backup-codes-sheet.tsx`. */
export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { backup } = useMessages(twoFactor);
  const [copy, setCopy] = useState<CopyState>("idle");
  return (
    <div className="border border-(--line-strong) bg-(--ghost-fill) p-3">
      <span className={`block ${MACHINE_CLASS}`}>{backup.title}</span>
      <ul data-avisso-mask className="mt-2 mb-0 grid list-none grid-cols-2 gap-x-6 gap-y-1 p-0 font-mono text-xs text-foreground">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <p className="mt-2 mb-0 text-xs text-warning-foreground">
        {backup.note}
      </p>
      <div className="mt-3 flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            // Absent outside a secure context, and it can refuse: both end in
            // the hint to copy by hand.
            const written = navigator.clipboard?.writeText(codes.join("\n"));
            if (!written) setCopy("failed");
            else void written.then(() => setCopy("copied"), () => setCopy("failed"));
          }}
        >
          {copy === "copied" ? backup.copied : backup.copy}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          {backup.done}
        </Button>
      </div>
      <output aria-live="polite" className={copy === "failed" ? ERROR_CLASS : undefined}>
        {copy === "failed" ? backup.copyFailed : null}
      </output>
    </div>
  );
}
