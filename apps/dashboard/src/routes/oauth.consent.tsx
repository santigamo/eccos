import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthSplitShell } from "../components/blocks/auth-13/components/auth";
import { OAuthConsentView } from "../components/blocks/auth-13/oauth-consent-view";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { useMessages } from "../i18n/context";
import { agents } from "../messages/agents";
import { getOAuthConsent } from "../oauth-consent";

type ConsentSearch = { client_id?: string; redirect_uri?: string; scope?: string };

/**
 * Display copies of three signed parameters. The page sends the raw signed
 * query back with its answer (`oauthProviderClient`), and Better Auth refuses
 * it if any of them was changed, so what is shown is what is answered.
 */
const text = (value: unknown) => (value === undefined || value === null ? undefined : String(value));

export const Route = createFileRoute("/oauth/consent")({
  validateSearch: (search: Record<string, unknown>): ConsentSearch => ({
    client_id: text(search.client_id),
    redirect_uri: text(search.redirect_uri),
    scope: text(search.scope),
  }),
  loaderDeps: ({ search }) => ({ clientId: search.client_id }),
  loader: ({ deps }) => (deps.clientId ? getOAuthConsent({ data: { clientId: deps.clientId } }) : null),
  pendingComponent: ConsentPending,
  component: ConsentPage,
});

/**
 * Where the answer goes: the host of a web URI; a native app's scheme, with its authority when it
 * has one (`com.example.app://callback`), since the authority alone names no app.
 */
export function hostOf(uri: string | undefined): string | null {
  if (!uri || !URL.canParse(uri)) return null;
  const url = new URL(uri);
  if (url.protocol === "https:" || url.protocol === "http:") return url.host || null;
  return url.host ? `${url.protocol}//${url.host}` : url.protocol.slice(0, -1) || null;
}

function ConsentPage() {
  const m = useMessages(agents).consent;
  const details = Route.useLoaderData();
  const { redirect_uri, scope } = Route.useSearch();
  const redirectHost = hostOf(redirect_uri);
  if (!details?.clientName || !redirectHost || !scope) {
    return <ConsentNotice title={m.nothing} body={m.expired} />;
  }
  if (!details.workspace) {
    return (
      <ConsentNotice
        title={m.chooseFirst.title}
        body={m.chooseFirst.body}
        action={
          <Button type="button" onClick={() => window.location.assign(`/oauth/workspace${window.location.search}`)}>
            {m.chooseFirst.action}
          </Button>
        }
      />
    );
  }
  return (
    <OAuthConsentView
      clientName={details.clientName}
      redirectHost={redirectHost}
      workspaceId={details.workspace.id}
      workspaceName={details.workspace.name || details.workspace.id}
      scope={scope}
    />
  );
}

function ConsentNotice({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl leading-tight font-semibold text-balance">{title}</h1>
          <p className="text-muted-foreground text-base text-pretty">{body}</p>
        </div>
        {action}
      </div>
    </AuthSplitShell>
  );
}

function ConsentPending() {
  const m = useMessages(agents).consent;
  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <h1 className="text-3xl leading-tight font-semibold text-balance">{m.title}</h1>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </AuthSplitShell>
  );
}
