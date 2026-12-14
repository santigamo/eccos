import { createFileRoute, useLoaderData, useSearch } from "@tanstack/react-router";
import { SignInView } from "../components/blocks/auth-13/signin-view";
import { safeRedirectTarget, TWO_FACTOR_PARAM } from "../auth/redirect-target";
import { loadGoogleSignIn } from "../server/google-sign-in";

type SigninSearch = { redirect?: string; error?: string; [TWO_FACTOR_PARAM]?: "1" };

export const Route = createFileRoute("/signin")({
  validateSearch: (search: Record<string, unknown>): SigninSearch => {
    const redirect = safeRedirectTarget(
      typeof search.redirect === "string" ? search.redirect : undefined,
    );
    const error = typeof search.error === "string" ? search.error : undefined;
    return {
      ...(redirect ? { redirect } : {}),
      ...(error ? { error } : {}),
      ...(String(search[TWO_FACTOR_PARAM]) === "1" ? { [TWO_FACTOR_PARAM]: "1" as const } : {}),
    };
  },
  loader: loadGoogleSignIn,
  component: SignInPage,
});

function SignInPage() {
  const { redirect: rawRedirect, error: searchError, [TWO_FACTOR_PARAM]: twoFactor } = useSearch({ from: "/signin" });
  const google = useLoaderData({ from: "/signin" });
  // Re-validate: useSearch can also feed from internal navigation states.
  const redirectTo = safeRedirectTarget(rawRedirect) ?? "/";
  return (
    <SignInView
      redirectTo={redirectTo}
      searchError={searchError ?? null}
      google={google}
      twoFactorPending={twoFactor === "1"}
    />
  );
}
