import { useState } from "react";
import { authClient } from "@/auth/auth-client";
import { pendingAuthorizationURL } from "@/auth/pending-authorization";
import { signInHref } from "@/auth/redirect-target";
import { AUTH_ERROR_BANNER_CLASS } from "@/components/auth/auth-page";
import { markVerified } from "@/components/analytics";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useMessages } from "@/i18n/context";
import { track } from "@/lib/analytics";
import { auth } from "@/messages/auth";

/**
 * "Continue with Google", for sign-in and sign-up alike: Better Auth creates
 * the account or joins the one with the same address. The callback signs in
 * on the server, so the landing page links the visit (`markVerified`), as a
 * verification link's does.
 */
export function GoogleSignIn({ event, redirectTo }: { event: "signin_submit" | "signup_submit"; redirectTo: string }) {
  const m = useMessages(auth);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function onClick() {
    setPending(true);
    setError(false);
    track(event, { method: "google" });
    const result = await authClient.signIn
      .social({
        provider: "google",
        callbackURL: pendingAuthorizationURL(window.location.search) ?? markVerified(redirectTo),
        errorCallbackURL: signInHref(redirectTo),
      })
      .catch(() => null);
    // On success the client is already leaving for Google.
    if (!result || result.error) {
      setPending(false);
      setError(true);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-muted-foreground text-xs uppercase tracking-wider">{m.google.or}</span>
        <Separator className="flex-1" />
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={pending}
        onClick={() => void onClick()}
        aria-describedby={error ? "google-error" : undefined}
      >
        <GoogleMark />
        {pending ? m.google.pending : m.google.continue}
      </Button>
      {error ? (
        <p id="google-error" className={AUTH_ERROR_BANNER_CLASS} role="alert">
          {m.google.failed}
        </p>
      ) : null}
    </div>
  );
}

/** Google's "G", in its own colours as its branding rules ask. */
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-4" data-icon="inline-start">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
