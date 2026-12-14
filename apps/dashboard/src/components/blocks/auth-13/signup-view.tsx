import { useEffect, useRef, useState } from "react";
import { authClient } from "@/auth/auth-client";
import { AuthSplitShell } from "./components/auth";
import { Logo } from "@/components/blocks/app-shell-7/components/logo";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signInHref } from "@/auth/redirect-target";
import { pendingAuthorizationURL, withPendingAuthorization } from "@/auth/pending-authorization";
import {
  AddressReadback,
  AUTH_ERROR_BANNER_CLASS,
  authErrorMessage,
  mailUndeliverableMessage,
  ResendNote,
  type ResendOutcome,
  resendVerificationOutcome,
} from "@/components/auth/auth-page";
import { PasswordField } from "@/components/auth/password-field";
import { track } from "@/lib/analytics";
import { markVerified } from "@/components/analytics";
import { useMessages } from "@/i18n/context";
import { auth } from "@/messages/auth";
import type { FormSubmitEvent } from "./components/login-form";
import { GoogleSignIn } from "./components/google-sign-in";

/**
 * Sign-up view on the reui auth-13 split-screen skeleton, adapted to the
 * Eccos design contract (same shell as sign-in — machine-voice labels, the
 * real email+password flow, anti-enumeration posture, no external images).
 */
export function SignUpView({ redirectTo, google }: { redirectTo?: string; google: boolean }) {
  // Where the verification link lands: an invitee who signs up must end on the
  // invitation, not on /onboarding, and an agent's pending authorization resumes.
  const m = useMessages(auth);
  // A console landing is marked, so its first page can link the visit (LinkVerifiedVisit); an
  // authorization's signed URL is left as it is.
  const callbackURL = () => pendingAuthorizationURL(window.location.search) ?? markVerified(redirectTo ?? "/");
  // Read after mount: the server render has no query of its own to carry.
  const [search, setSearch] = useState("");
  const signIn = withPendingAuthorization(signInHref(redirectTo), search);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [resendOutcome, setResendOutcome] = useState<ResendOutcome | null>(null);
  const sentHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = m.signUp.tab;
    setSearch(window.location.search);
  }, [m]);

  // Move focus and announce the swap for assistive tech.
  useEffect(() => {
    if (sent) sentHeadingRef.current?.focus();
  }, [sent]);

  async function onSubmit(event: FormSubmitEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    track("signup_submit", { method: "email" });
    let result: Awaited<ReturnType<typeof authClient.signUp.email>>;
    try {
      result = await authClient.signUp.email({
        name,
        email,
        password,
        callbackURL: callbackURL(),
      });
    } catch {
      // Thrown client failure (network, non-JSON 5xx): reset pending and show
      // a generic error instead of a stuck button.
      setPending(false);
      setError(m.signUp.retry);
      return;
    }
    setPending(false);
    const next = (result.data as { url?: string } | null)?.url;
    if (next) return window.location.assign(next);
    // Anti-enumeration: duplicate email and success take the SAME path.
    if (
      result.error &&
      result.error.code !== "USER_ALREADY_EXISTS" &&
      result.error.status !== 422
    ) {
      // An address the mail provider says definitively cannot receive mail
      // (eccos-3ne). Surfacing it here is safe: an existing account
      // short-circuits above, so this is about a freshly typed address, not
      // about membership — and the dominant cause is the user's own typo,
      // which only they can fix. Without this branch the message collapses
      // into the generic failure and the person is told to try again with the
      // same unreachable address.
      const undeliverable = mailUndeliverableMessage(result.error, m.errors);
      if (undeliverable) {
        setError(undeliverable);
        return;
      }
      setError(authErrorMessage(result.error, m.signUp.failed, m.errors));
      return;
    }
    setSentEmail(email);
    setSent(true);
  }

  async function onResend() {
    // Anti-enumeration: an answered request always claims success, never
    // confirming whether the address is registered or already verified. The one
    // status that changes the wording is 429 — the resend rate limit
    // (auth.ts customRules), which is about this caller, not this address.
    // Reporting it is what keeps the button honest: it did not send, so the
    // screen must not say it did (eccos-hk5).
    setResendPending(true);
    setResendOutcome(null);
    let status: number | null = null;
    try {
      const result = await authClient.$fetch("/send-verification-email", {
        method: "POST",
        body: { email: sentEmail, callbackURL: callbackURL() },
      });
      // better-fetch resolves with { data, error } instead of throwing; an
      // answered request has a status either way, and only a transport failure
      // (below) leaves us without one.
      status = result.error?.status ?? 200;
    } catch {
      status = null;
    }
    setResendPending(false);
    setResendOutcome(resendVerificationOutcome(status, m.resend));
  }

  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-8">
        {sent ? (
          <>
            <div className="flex flex-col gap-6">
              <div className="flex items-center gap-3">
                <Logo />
                <span className="text-foreground text-sm font-semibold tracking-[0.18em] uppercase">
                  Eccos
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <h1
                  ref={sentHeadingRef}
                  tabIndex={-1}
                  className="text-3xl leading-tight font-semibold text-balance focus-visible:outline-none"
                >
                  {m.signUp.sentTitle}
                </h1>
                {/* <output> is the console's live-region element (see
                    numbers-table / connect-outcome): it maps to role="status"
                    but is inline by default, so it carries `block` to keep the
                    paragraph box it replaces. */}
                {/* The address is NOT named here: it renders below as a datum
                    the reader can check character by character (AddressReadback).
                    Naming it in both places would say it twice — and this
                    element is the live region, so it would also be announced
                    twice. */}
                <output
                  aria-live="polite"
                  aria-atomic="true"
                  className="text-muted-foreground block text-base text-pretty"
                >
                  {m.signUp.sentBody}
                </output>
              </div>
              <AddressReadback label={m.signUp.sentTo} email={sentEmail} />
            </div>
            {/* Explicit margins instead of a flex `gap`: the resend note's live
                region stays mounted while empty (so it can announce), and a gap
                would reserve space for it even when it has nothing to say. */}
            <div className="flex flex-col">
              <Button
                type="button"
                variant="outline"
                disabled={resendPending}
                onClick={() => void onResend()}
              >
                {resendPending ? m.signUp.resending : m.signUp.resend}
              </Button>
              <ResendNote outcome={resendOutcome} />
              <a
                href={signIn}
                className="text-muted-foreground mt-4 text-sm hover:text-foreground"
              >
                {m.signUp.backToSignIn}
              </a>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-6">
              <div className="flex items-center gap-3">
                <Logo />
                <span className="text-foreground text-sm font-semibold tracking-[0.18em] uppercase">
                  Eccos
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <h1 className="text-3xl leading-tight font-semibold text-balance">
                  {m.signUp.title}
                </h1>
                <p className="text-muted-foreground text-base text-pretty">
                  {m.signUp.intro}
                </p>
              </div>
            </div>

            <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
              <FieldGroup className="gap-4">
                <Field className="gap-2">
                  <FieldLabel
                    htmlFor="signup-name"
                    className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    {m.fields.name}
                  </FieldLabel>
                  <Input
                    id="signup-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                    required
                  />
                </Field>
                <Field className="gap-2">
                  <FieldLabel
                    htmlFor="signup-email"
                    className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                  >
                    {m.fields.email}
                  </FieldLabel>
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? "signup-error" : undefined}
                    required
                  />
                </Field>
                <PasswordField
                  id="signup-password"
                  label={m.fields.password}
                  value={password}
                  onChange={setPassword}
                  autoComplete="new-password"
                  minLength={10}
                  errorId={error ? "signup-error" : undefined}
                  hasError={Boolean(error)}
                  required
                />
              </FieldGroup>

              {error ? (
                <p
                  id="signup-error"
                  className={AUTH_ERROR_BANNER_CLASS}
                  role="alert"
                >
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={pending} className="w-full">
                {pending ? m.signUp.pending : m.signUp.submit}
              </Button>
            </form>

            {google ? <GoogleSignIn event="signup_submit" redirectTo={redirectTo ?? "/"} /> : null}

            <div className="text-muted-foreground text-sm">
              {m.signUp.haveAccount}{" "}
              <a
                href={signIn}
                className="text-foreground underline-offset-4 hover:underline"
              >
                {m.signUp.signIn}
              </a>
            </div>
          </>
        )}
      </div>
    </AuthSplitShell>
  );
}
