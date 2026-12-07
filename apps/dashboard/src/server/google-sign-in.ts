import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { googleClientFromEnv } from "../auth/config";

/** Whether this deployment offers "Continue with Google": both of its secrets are set. */
export const hasGoogleSignIn = createServerFn({ method: "GET" }).handler(() =>
  Boolean(googleClientFromEnv(env as Parameters<typeof googleClientFromEnv>[0])),
);

/** For the sign-in and sign-up loaders: rendered on the server, so a failure only hides the button. */
export function loadGoogleSignIn(): Promise<boolean> {
  return hasGoogleSignIn().catch(() => false);
}
