import { useEffect, useState } from "react";
import { authClient } from "@/auth/auth-client";
import { Logo } from "@/components/blocks/app-shell-7/components/logo";
import { AUTH_ERROR_BANNER_CLASS } from "@/components/auth/auth-page";
import { MACHINE_CLASS } from "@/components/dashboard/plain-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { useMessages } from "@/i18n/context";
import { CONSENT_WORKSPACE_HEADER, OFFLINE_ACCESS, requestedScopes, WORKSPACE_CHANGED } from "@/lib/oauth-scopes";
import { agents } from "@/messages/agents";
import { AuthSplitShell } from "./components/auth";

/**
 * Asks Better Auth's `oauth2/continue` or `oauth2/consent` for the next step of
 * the authorization this page was opened for (`oauthProviderClient` adds the
 * page's signed query), and goes there: true. Otherwise the error description
 * it answered, if any.
 */
export async function followAuthorization(
  path: "/oauth2/continue" | "/oauth2/consent",
  body: object,
  headers?: Record<string, string>,
): Promise<true | { error?: string }> {
  const result = await authClient.$fetch<{ url?: string }>(path, { method: "POST", body, headers }).catch(() => null);
  const next = result?.data?.url;
  if (!next) return { error: (result?.error as { error_description?: string } | null | undefined)?.error_description };
  window.location.assign(next);
  return true;
}

/**
 * The consent page of an agent's authorization (design §3.2, §3.4): who is
 * asking, where the answer goes, which workspace it acts in, and each scope as
 * a choice the person can untick. The client's name is whatever its registrant
 * chose, so the host its answer is sent to sits next to it.
 */
export function OAuthConsentView({
  clientName,
  redirectHost,
  workspaceId,
  workspaceName,
  scope,
}: {
  clientName: string;
  redirectHost: string;
  /** The workspace shown: Allow is refused if the session moved to another since. */
  workspaceId: string;
  workspaceName: string;
  scope: string;
}) {
  const m = useMessages(agents).consent;
  const { choices, offlineAccess } = requestedScopes(scope);
  const [ticked, setTicked] = useState(() => new Set(choices));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = m.tab;
  }, [m]);

  function toggle(scope: string, checked: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (checked) next.add(scope);
      else next.delete(scope);
      return next;
    });
  }

  async function decide(accept: boolean) {
    setPending(true);
    setError(null);
    const granted = choices.filter((choice) => ticked.has(choice));
    const body = accept ? { accept, scope: [...granted, ...(offlineAccess ? [OFFLINE_ACCESS] : [])].join(" ") } : { accept };
    const result = await followAuthorization("/oauth2/consent", body, { [CONSENT_WORKSPACE_HEADER]: workspaceId });
    if (result === true) return;
    if (result.error === WORKSPACE_CHANGED) {
      window.location.assign(`/oauth/workspace${window.location.search}`);
      return;
    }
    setPending(false);
    setError(m.expired);
  }

  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-md flex-col gap-8">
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

        <dl className="flex flex-col border-y border-(--line)">
          <div className="flex items-baseline justify-between gap-4 border-b border-(--line) py-3">
            <dt className={MACHINE_CLASS}>{m.agent}</dt>
            <dd className="text-foreground text-sm font-medium wrap-anywhere text-right">{clientName}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-b border-(--line) py-3">
            <dt className={MACHINE_CLASS}>{m.returnsTo}</dt>
            <dd className="text-foreground font-mono text-sm wrap-anywhere text-right">{redirectHost}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className={MACHINE_CLASS}>{m.workspace}</dt>
            <dd className="text-foreground text-sm font-medium wrap-anywhere text-right">{workspaceName}</dd>
          </div>
        </dl>
        <p className="text-muted-foreground -mt-5 text-xs text-pretty">{m.nameNote}</p>

        <div className="flex flex-col gap-4">
          <p className={MACHINE_CLASS}>{m.mayLabel}</p>
          {choices.map((choice) => (
            <Field key={choice} orientation="horizontal" data-scope={choice}>
              <Checkbox
                id={`consent-${choice}`}
                checked={ticked.has(choice)}
                onCheckedChange={(checked) => toggle(choice, checked)}
                disabled={pending}
              />
              <FieldContent>
                <FieldLabel htmlFor={`consent-${choice}`} className="text-sm font-medium text-foreground">
                  {m.scopes[choice]?.title}
                </FieldLabel>
                <FieldDescription className="text-sm">{m.scopes[choice]?.detail}</FieldDescription>
              </FieldContent>
            </Field>
          ))}
          {offlineAccess ? <p className="text-muted-foreground text-sm text-pretty">{m.offline}</p> : null}
        </div>

        {error ? (
          <p className={AUTH_ERROR_BANNER_CLASS} role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col gap-3">
          <Button type="button" disabled={pending || ticked.size === 0} onClick={() => void decide(true)} className="w-full">
            {m.allow}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void decide(false)} className="w-full">
            {m.deny}
          </Button>
        </div>
      </div>
    </AuthSplitShell>
  );
}
