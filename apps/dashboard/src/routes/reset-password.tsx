import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { authClient } from "../auth/auth-client";
import { Button } from "../components/ui/button";
import {
  FrameDescription,
  FrameHeader,
  FrameTitle,
} from "../components/reui/frame";
import { AuthCard, authErrorMessage, authSearchError, AUTH_ERROR_BANNER_CLASS } from "../components/auth/auth-page";
import { useMessages } from "../i18n/context";
import { auth } from "../messages/auth";
import { PasswordField } from "../components/auth/password-field";

type ResetSearch = { token?: string; error?: string };

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): ResetSearch => {
    const token = typeof search.token === "string" ? search.token : undefined;
    const error = typeof search.error === "string" ? search.error : undefined;
    return {
      ...(token ? { token } : {}),
      ...(error ? { error } : {}),
    };
  },
  component: ResetPasswordPage,
});

/** Token errors Better Auth returns for stale/invalid reset tokens. */
const TOKEN_ERROR_CODES = new Set(["INVALID_TOKEN", "TOKEN_EXPIRED"]);

function ResetPasswordPage() {
  const m = useMessages(auth);
  const r = m.reset;
  const { token, error: searchError } = useSearch({ from: "/reset-password" });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(authSearchError(searchError, m.errors));
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [staleToken, setStaleToken] = useState(false);
  const doneHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = done ? r.tabDone : r.tabAsk;
  }, [done, r]);

  // Announce the success swap for assistive tech (eccos-qde).
  useEffect(() => {
    if (done) doneHeadingRef.current?.focus();
  }, [done]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setError(r.mismatch);
      return;
    }
    setPending(true);
    setError(null);
    const result = await authClient.resetPassword({
      newPassword: password,
      token: token ?? "",
    });
    setPending(false);
    if (result.error) {
      // There is no token-verify endpoint in better-auth 1.7.2, so a stale
      // token surfaces here: render the stale-token state instead of a bare
      // error, with the request-new-link action one click away.
      const code = (result.error as { code?: string } | null)?.code;
      if (code && TOKEN_ERROR_CODES.has(code)) {
        setStaleToken(true);
        return;
      }
      setError(authErrorMessage(result.error, r.failed, m.errors));
      return;
    }
    setDone(true);
  }

  return (
    <AuthCard title={r.title}>
      {done ? (
        <>
          <FrameHeader>
            <FrameTitle ref={doneHeadingRef} tabIndex={-1}>
              {r.doneTitle}
            </FrameTitle>
            <FrameDescription>{r.doneBody}</FrameDescription>
          </FrameHeader>
          {/* <output> is the console's live-region element; `block` keeps the
              div box it replaces (output is inline by default). */}
          <output aria-live="polite" aria-atomic="true" className="block">
            <a href="/signin" className="text-ink text-sm underline-offset-4 hover:underline">
              {r.goToSignIn}
            </a>
          </output>
        </>
      ) : staleToken || !token ? (
        <>
          <FrameHeader>
            <FrameTitle>
              {staleToken ? r.expiredTitle : r.missingTitle}
            </FrameTitle>
            <FrameDescription>
              {staleToken ? r.expiredBody : r.missingBody}
            </FrameDescription>
          </FrameHeader>
          <a href="/forgot-password" className="text-ink text-sm underline-offset-4 hover:underline">
            {r.requestNew}
          </a>
        </>
      ) : (
        <>
          <FrameHeader>
            <FrameTitle>{r.title}</FrameTitle>
            <FrameDescription>{r.intro}</FrameDescription>
          </FrameHeader>
          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <PasswordField
              id="reset-password"
              label={r.newPassword}
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              minLength={10}
              errorId={error ? "reset-error" : undefined}
              hasError={Boolean(error)}
              required
            />
            <PasswordField
              id="reset-confirm"
              label={r.confirmPassword}
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              minLength={10}
              errorId={error ? "reset-error" : undefined}
              hasError={Boolean(error)}
              required
            />
            {error ? (
              <p id="reset-error" className={AUTH_ERROR_BANNER_CLASS} role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={pending}>
              {pending ? r.pending : r.submit}
            </Button>
          </form>
        </>
      )}
    </AuthCard>
  );
}
