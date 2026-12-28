import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { leaveScope, onClientReset } from "../src/hooks/client-state";

/**
 * A full load into another principal or workspace goes through `leaveScope`, so client-held data
 * and the support widget's Avisso contact never outlive the person or workspace they belonged to.
 */

const SRC = join(import.meta.dir, "../src");

/** Navigations that change who is signed in or which workspace is active: each must use `leaveScope`. */
const SCOPE_CHANGES = [
  "components/blocks/app-shell-7/components/nav-user.tsx",
  "components/dashboard/contract-dialog.tsx",
  "hooks/use-workspace-switch.ts",
  "routes/invitations.tsx",
  "routes/workspaces.new.tsx",
  "lib/follow-sign-in.ts",
  "lib/shown-workspace.ts",
];

/** Full navigations that keep the principal and the workspace, or leave a page the widget never loads on. */
const SAME_SCOPE: Record<string, string> = {
  "hooks/client-state.ts": "leaveScope itself",
  "components/blocks/auth-13/signin-view.tsx": "signing in: no session, so no widget, before it",
  "components/blocks/auth-13/signup-view.tsx": "signing up: no session before it",
  "components/blocks/auth-13/onboarding-view.tsx": "the first workspace: the widget mounts only inside one",
  "components/blocks/auth-13/oauth-consent-view.tsx": "an OAuth step: the widget never mounts there",
  "routes/oauth.consent.tsx": "an OAuth step: the widget never mounts there",
  "components/connect-wizard/connect-wizard.tsx": "a connected number: same person, same workspace",
  "components/dashboard/use-embedded-signup.ts": "a connected number: same person, same workspace",
  "components/dashboard/connect-token.tsx": "a connected number: same person, same workspace",
  "components/dashboard/two-factor.tsx": "a second factor turned on: same person",
  "components/dashboard/billing-redirect.tsx": "out to the checkout and back to the same workspace",
  "components/connect-link/landing.tsx": "a connect session's customer back to the platform: a public page, no widget",
};

const FULL_LOAD = /location\.(assign|reload|replace)\(|location\.href\s*=/;

describe("leaveScope", () => {
  test("resets client state, then loads the next page or reloads this one", () => {
    const calls: string[] = [];
    onClientReset(() => calls.push("reset"));
    const original = globalThis.window;
    globalThis.window = {
      location: { assign: (href: string) => calls.push(`assign ${href}`), reload: () => calls.push("reload") },
    } as unknown as typeof globalThis.window;
    try {
      leaveScope("/signin");
      leaveScope();
    } finally {
      globalThis.window = original;
    }
    expect(calls).toEqual(["reset", "assign /signin", "reset", "reload"]);
  });

  test("every principal or workspace change leaves through it", () => {
    for (const file of SCOPE_CHANGES) {
      const source = readFileSync(join(SRC, file), "utf8");
      expect([file, source.includes("leaveScope("), FULL_LOAD.test(source)]).toEqual([file, true, false]);
    }
  });

  test("any other full load is a reviewed same-scope navigation", () => {
    const unreviewed: string[] = [];
    for (const file of new Glob("**/*.{ts,tsx}").scanSync(SRC)) {
      if (FULL_LOAD.test(readFileSync(join(SRC, file), "utf8")) && !(file in SAME_SCOPE)) unreviewed.push(file);
    }
    expect(unreviewed).toEqual([]);
  });
});
