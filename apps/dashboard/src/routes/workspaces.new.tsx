import { followSignIn } from "../lib/follow-sign-in";
import { leaveScope } from "../hooks/client-state";
import { useContext, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { createOrganization } from "../organizations";
import { ContractContext } from "../components/dashboard/contract-notice";
import { useMessages } from "../i18n/context";
import { auth } from "../messages/auth";
import type { CreateWorkspaceCode } from "../lib/auth-codes";
import { Page } from "../ui";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "../components/reui/frame";
import { WorkspaceFormFields } from "../components/blocks/auth-13/components/workspace-form";

/**
 * Creating an ADDITIONAL workspace, from inside the console.
 *
 * WHY THIS IS NOT `/onboarding`. `createOrganization` has always worked; its
 * only caller was the first-run onboarding screen, and the root loader
 * redirects `/onboarding` → `/` as soon as the account has a workspace. That
 * redirect is not a bug — it is what stops a half-onboarded session from
 * landing back on a step it already completed — so it stays exactly as it is.
 * What was missing is that "you have no workspace, go make one" and "you have
 * one and want another" are two different situations and were sharing one
 * route:
 *
 * - `/onboarding` is the FIRST RUN. There is no tenant yet, so there is no app
 *   chrome to render around it; it lives on the brand split-screen, it is the
 *   only place the account can go, and it must be unreachable afterwards.
 * - `/workspaces/new` is a DELIBERATE ACT from inside a working console. It has
 *   the shell around it — sidebar, current workspace, a way back — and it
 *   requires an existing membership; an account with none is redirected to
 *   `/onboarding` by the root loader before this component ever renders.
 *
 * Same server function, same provisioning saga, two entry points that mean
 * different things.
 */
export const Route = createFileRoute("/workspaces/new")({
  component: NewWorkspacePage,
});

function NewWorkspacePage() {
  const { workspace } = useMessages(auth);
  const contract = useContext(ContractContext);
  const [name, setName] = useState("");
  const [error, setError] = useState<CreateWorkspaceCode | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    let result: Awaited<ReturnType<typeof createOrganization>>;
    try {
      result = await createOrganization({ data: { name: name.trim(), contractVersion: contract?.version } });
    } catch (error) {
      if (followSignIn(error)) return;
      // Thrown client failure (network, non-JSON 5xx): reset pending and show
      // a generic error instead of a stuck button.
      setPending(false);
      setError("retry");
      return;
    }
    setPending(false);
    if (!result.ok) {
      setError(result.code);
      return;
    }
    // Better Auth makes a newly created organization the session's active one,
    // so the console is already scoped to the new workspace. A full navigation
    // (not a router push) is what re-runs the whole loader tree in that scope —
    // the same thing the switcher's reload does. It lands on /numbers, whose
    // empty state is the connect flow, because a fresh workspace has no WABA.
    leaveScope("/numbers");
  }

  return (
    <Page title={workspace.newTitle} kicker={workspace.newKicker}>
      {/* A single-form page, so the frame is centred and lifted ABOVE the
          optical centre rather than left-aligned at the top of a mostly empty
          column: on a tall viewport a top-anchored form leaves the eye and the
          cursor far apart. `pb-[10vh]` is what raises it — `items-center`
          alone would sink it to the true middle, which reads as floating. */}
      <div className="flex flex-1 items-center justify-center pb-[10vh]">
        <div className="flex w-full max-w-xl flex-col gap-4">
          <Frame variant="default" spacing="lg">
            <FramePanel fit>
              <FrameHeader className="gap-1.5 pt-0">
                <FrameTitle className="text-sm font-semibold">
                  {workspace.anotherTitle}
                </FrameTitle>
                <FrameDescription className="max-w-prose text-pretty">
                  {workspace.anotherBody}
                </FrameDescription>
              </FrameHeader>
              <div className="pt-5">
                <WorkspaceFormFields
                  idPrefix="new-workspace"
                  name={name}
                  onNameChange={setName}
                  error={error ? workspace.errors[error] : null}
                  pending={pending}
                  onSubmit={onSubmit}
                />
              </div>
            </FramePanel>
          </Frame>
        </div>
      </div>
    </Page>
  );
}
