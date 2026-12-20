import { createFileRoute, useLoaderData } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { type ApprovalView, type ApproveResult, approveAgentRequest, getAgentApproval } from "../agent-access";
import { SectionFrame, SectionsSkeleton } from "../components/dashboard/settings-section";
import { ERROR_CLASS, MACHINE_CLASS } from "../components/dashboard/plain-table";
import { Button } from "../components/ui/button";
import { useMessages, useTimes } from "../i18n/context";
import { followSignIn } from "../lib/follow-sign-in";
import { withStepUp } from "../lib/step-up";
import { agents } from "../messages/agents";
import { Page } from "../ui";

/**
 * The approval page an agent's step-up tool links to (design § 3.3): the grant's own user, still
 * owner or admin, confirms (with their second factor, if they set one up) and allows that agent's sensitive actions for 24
 * hours. A request for anyone else reads as gone.
 */
export const Route = createFileRoute("/agents/approve")({
  validateSearch: (search: Record<string, unknown>) => ({ request: typeof search.request === "string" ? search.request : "" }),
  loaderDeps: ({ search }) => ({ request: search.request }),
  // A malformed or unknown request id reads as gone, like one for another account.
  loader: ({ deps }): Promise<ApprovalView> => getAgentApproval({ data: { requestId: deps.request } }).catch(() => ({ state: "gone" })),
  component: ApprovePage,
  pendingComponent: ApprovePending,
});

function ApprovePending() {
  const m = useMessages(agents).approve;
  return (
    <Page title={m.title}>
      <SectionsSkeleton heights={["h-40"]} />
    </Page>
  );
}

function ApprovePage() {
  const view = Route.useLoaderData();
  const { request } = Route.useSearch();
  const twoFactorEnabled = useLoaderData({ from: "__root__" }).user?.twoFactorEnabled === true;
  return (
    <ApproveView
      view={view}
      twoFactorEnabled={twoFactorEnabled}
      approve={() => approveAgentRequest({ data: { requestId: request } })}
    />
  );
}

export function ApproveView({
  view,
  approve,
  twoFactorEnabled = false,
}: {
  view: ApprovalView;
  approve: () => Promise<ApproveResult>;
  /** Only an enrolled user is asked for a code. */
  twoFactorEnabled?: boolean;
}) {
  const m = useMessages(agents).approve;
  const times = useTimes();
  const [pending, setPending] = useState(false);
  const [until, setUntil] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = m.tab;
  }, [m]);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const result = await withStepUp(approve);
      if (result.ok) setUntil(result.until);
      else setError(result.reason === "forbidden" ? m.forbidden : result.reason === "gone" ? m.gone.body : m.failed);
    } catch (err) {
      if (!followSignIn(err)) setError(m.failed);
    } finally {
      setPending(false);
    }
  }

  if (until !== null) {
    const when = times.dateTime(until);
    return (
      <Page title={m.done.title}>
        <SectionFrame>
          <p className="m-0 text-pretty">{m.done.body(when)}</p>
        </SectionFrame>
      </Page>
    );
  }
  if (view.state === "gone") {
    return (
      <Page title={m.gone.title}>
        <SectionFrame>
          <p className="m-0 text-pretty">{m.gone.body}</p>
        </SectionFrame>
      </Page>
    );
  }
  return (
    <Page title={m.title}>
      <SectionFrame>
        <div className="flex max-w-prose flex-col gap-4">
          <p className="m-0 text-pretty">{m.asked(view.clientName, view.tool, view.workspaceName)}</p>
          <p className="m-0 text-pretty text-muted-foreground">{m.scope}</p>
          {twoFactorEnabled ? <p className={`m-0 ${MACHINE_CLASS}`}>{m.stepUp}</p> : null}
          {error ? (
            <p className={ERROR_CLASS} role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="button" disabled={pending} onClick={() => void submit()}>
              {pending ? m.pending : m.submit}
            </Button>
          </div>
        </div>
      </SectionFrame>
    </Page>
  );
}
