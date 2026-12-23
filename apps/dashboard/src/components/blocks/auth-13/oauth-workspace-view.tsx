import { useContext, useEffect, useRef, useState } from "react";
import { createOrganization, selectOrganization } from "@/organizations";
import type { Membership } from "@/auth/tenant";
import { Logo } from "@/components/blocks/app-shell-7/components/logo";
import { AUTH_ERROR_BANNER_CLASS } from "@/components/auth/auth-page";
import { ContractContext } from "@/components/dashboard/contract-notice";
import { MACHINE_CLASS } from "@/components/dashboard/plain-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMessages } from "@/i18n/context";
import { followSignIn } from "@/lib/follow-sign-in";
import { agents } from "@/messages/agents";
import { auth } from "@/messages/auth";
import { AuthSplitShell } from "./components/auth";
import { WorkspaceForm } from "./components/workspace-form";
import { followAuthorization } from "./oauth-consent-view";

/**
 * The workspace step of an agent's authorization (design §3.1, §3.5): a grant
 * acts in one workspace, so the person picks it, or names their first one with
 * the same form and provisioning as /onboarding. Either way the session's
 * active workspace is set server-side, only for a membership, and the
 * authorization continues to consent, which binds that workspace. A person
 * with one workspace has nothing to pick: it is selected for them.
 */
export function OAuthWorkspaceView({ workspaces }: { workspaces: Membership[] }) {
  const copy = useMessages(agents);
  const workspaceErrors = useMessages(auth).workspace.errors;
  const m = copy.workspace;
  const contract = useContext(ContractContext);
  const [name, setName] = useState("");
  const sole = workspaces.length === 1 ? workspaces[0] : undefined;
  const [pending, setPending] = useState<string | null>(sole?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const autoSelected = useRef(false);

  useEffect(() => {
    document.title = m.tab;
  }, [m]);

  async function proceed(choose: () => Promise<{ ok: true } | { ok: false; error: string }>, key: string, failure: (error: string) => string) {
    setPending(key);
    setError(null);
    let chosen: { ok: true } | { ok: false; error: string };
    try {
      chosen = await choose();
    } catch (err) {
      if (followSignIn(err)) return;
      chosen = { ok: false, error: m.retry };
    }
    if (chosen.ok && (await followAuthorization("/oauth2/continue", { postLogin: true })) === true) return;
    setPending(null);
    setError(chosen.ok ? copy.consent.expired : failure(chosen.error));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: chooses the sole workspace once, on arrival.
  useEffect(() => {
    if (!sole || autoSelected.current) return;
    autoSelected.current = true;
    void proceed(() => selectOrganization({ data: { organizationId: sole.id } }), sole.id, () => m.retry);
  }, [sole]);

  if (sole && pending === sole.id) {
    return (
      <AuthSplitShell>
        <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-6">
          <h1 className="text-3xl leading-tight font-semibold text-balance">{m.title}</h1>
          <Skeleton className="h-24 w-full" />
        </div>
      </AuthSplitShell>
    );
  }

  if (workspaces.length === 0) {
    return (
      <AuthSplitShell>
        <WorkspaceForm
          name={name}
          onNameChange={setName}
          error={error}
          pending={pending !== null}
          onSubmit={(event) => {
            event.preventDefault();
            void proceed(
              async () => {
                const created = await createOrganization({ data: { name: name.trim(), contractVersion: contract?.version } });
                return created.ok ? { ok: true } : { ok: false, error: workspaceErrors[created.code] };
              },
              "create",
              (message) => message,
            );
          }}
        />
      </AuthSplitShell>
    );
  }

  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-8">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="text-foreground text-sm font-semibold tracking-[0.18em] uppercase">Eccos</span>
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl leading-tight font-semibold text-balance">{m.title}</h1>
            <p className="text-muted-foreground text-base text-pretty">{m.intro}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className={MACHINE_CLASS}>{m.yours}</p>
          {workspaces.map((workspace) => (
            <Button
              key={workspace.id}
              type="button"
              variant="outline"
              disabled={pending !== null}
              onClick={() =>
                void proceed(() => selectOrganization({ data: { organizationId: workspace.id } }), workspace.id, () => m.retry)
              }
              className="w-full justify-start"
            >
              {workspace.name}
            </Button>
          ))}
        </div>
        {error ? (
          <p className={AUTH_ERROR_BANNER_CLASS} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </AuthSplitShell>
  );
}
