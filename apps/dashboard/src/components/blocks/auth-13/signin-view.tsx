import { useEffect, useState } from "react";
import { authClient } from "@/auth/auth-client";
import { signUpHref } from "@/auth/redirect-target";
import { AuthSplitShell } from "./components/auth";
import { LoginForm, type FormSubmitEvent } from "./components/login-form";
import { TwoFactorForm } from "./components/two-factor-form";
import { GoogleSignIn } from "./components/google-sign-in";
import { authErrorMessage, authSearchError } from "@/components/auth/auth-page";
import { useMessages } from "@/i18n/context";
import { auth } from "@/messages/auth";
import { validateEmail } from "./components/validation";
import { linkVisit, mayLinkVisit, track } from "@/lib/analytics";
import { getAnalyticsConfig } from "@/server/analytics";
import { signInHref } from "@/auth/redirect-target";
import { pendingAuthorizationURL, withPendingAuthorization } from "@/auth/pending-authorization";

/**
 * Sign-in view on the reui auth-13 split-screen skeleton, adapted to the
 * Eccos design contract. The owning route validates the redirect target and
 * passes it in; this view owns form state and the auth call.
 */
export function SignInView({
  redirectTo,
  searchError,
  google,
  twoFactorPending,
}: {
  redirectTo: string;
  searchError: string | null;
  google: boolean;
  /** A Google sign-in stopped for the account's second factor (`social-two-factor.ts`). */
  twoFactorPending: boolean;
}) {
  const m = useMessages(auth);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(authSearchError(searchError, m.errors));
  const [pending, setPending] = useState(false);
  const [challenged, setChallenged] = useState(twoFactorPending);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  // Read after mount: the server render has no query of its own to carry.
  const [search, setSearch] = useState("");

  useEffect(() => {
    document.title = m.signIn.tab;
    setSearch(window.location.search);
  }, [m]);

  function clearField(key: string) {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
  }

  async function onSubmit(event: FormSubmitEvent) {
    event.preventDefault();
    const errors: Record<string, string | null> = {
      email: validateEmail(email, m.validation),
      password: password ? null : m.validation.enterPassword,
    };
    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setPending(true);
    setError(null);
    track("signin_submit", { method: "email" });
    let result: Awaited<ReturnType<typeof authClient.signIn.email>>;
    try {
      result = await authClient.signIn.email({
        email,
        password,
        callbackURL: redirectTo || "/",
      });
    } catch {
      // Thrown client failure (network, non-JSON 5xx): reset pending and show
      // a generic error instead of a stuck button.
      setPending(false);
      setError(m.signIn.retry);
      return;
    }
    if (result.error) {
      setPending(false);
      // Anti-enumeration: EMAIL_NOT_VERIFIED maps to the verification
      // notice; other errors render a bounded message, never raw server text.
      setError(authErrorMessage(result.error, m.signIn.failed, m.errors));
      return;
    }
    if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      setPending(false);
      setChallenged(true);
      return;
    }
    if ((result.data as { token?: string | null } | null)?.token === null) {
      setPending(false);
      setError(m.errors.codes.EMAIL_NOT_VERIFIED as string);
      return;
    }
    // Inside an OAuth authorization, Better Auth answers with the next step.
    const next = (result.data as { url?: string } | null)?.url;
    if (next) return finishSignIn(next);
    enter();
  }

  // Full navigation so the root loader re-resolves the fresh session; a full
  // URL assignment preserves query-string targets like /inbound?wabaId=.
  function enter() {
    void finishSignIn(pendingAuthorizationURL(window.location.search) ?? (redirectTo || "/"));
  }

  if (challenged) {
    return (
      <AuthSplitShell>
        <TwoFactorForm onVerified={enter} restartHref={withPendingAuthorization(signInHref(redirectTo), search)} />
      </AuthSplitShell>
    );
  }

  return (
    <AuthSplitShell>
      <LoginForm
        onSubmit={onSubmit}
        error={error}
        pending={pending}
        email={email}
        password={password}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        signUpHref={withPendingAuthorization(signUpHref(redirectTo === "/" ? undefined : redirectTo), search)}
        google={google ? <GoogleSignIn event="signin_submit" redirectTo={redirectTo} /> : null}
      />
    </AuthSplitShell>
  );
}

/** Links this anonymous visit to the user, waiting at most 400 ms and only when the tracker loaded, then leaves. */
async function finishSignIn(destination: string): Promise<void> {
  if (mayLinkVisit()) {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 400));
    linkVisit(await Promise.race([getAnalyticsConfig().catch(() => null), timeout]));
  }
  window.location.assign(destination);
}
