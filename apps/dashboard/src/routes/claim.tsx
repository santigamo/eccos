import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AUTH_ERROR_BANNER_CLASS } from "../components/auth/auth-page";
import { AuthSplitShell } from "../components/blocks/auth-13/components/auth";
import { CopyButton } from "../components/dashboard/copy-button";
import { Button } from "../components/ui/button";
import { useMessages } from "../i18n/context";
import { MACHINE_CLASS } from "../components/dashboard/plain-table";
import { CLAIM_API, takeClaimToken } from "../lib/claim";
import { type AgentsCopy, agents } from "../messages/agents";

export const Route = createFileRoute("/claim")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ClaimPage,
});

type Shown = { kind: "secret"; value: string } | { kind: "error"; message: string } | null;

const errorCopy = (error: unknown, m: AgentsCopy["claim"]) =>
  error === "cancelled" ? m.cancelled : error === "write_failed" ? m.writeFailed : error === "too_many" ? m.tooMany : error === "gone" ? m.gone : m.failed;

/**
 * Where a person reveals a secret an agent asked for (design § 3.6). The token sits in the URL
 * fragment, which reaches no server log and no Referer; opening the page spends nothing, and
 * Reveal posts it once.
 */
function ClaimPage() {
  const m = useMessages(agents).claim;
  // Undefined until the fragment is read after mount, so the page does not flash "incomplete".
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState<Shown>(null);

  useEffect(() => {
    document.title = m.tab;
  }, [m]);

  // StrictMode runs this twice; the second run finds the fragment already taken and keeps the token.
  useEffect(() => {
    const taken = takeClaimToken();
    setToken((current) => current ?? taken);
  }, []);

  async function reveal() {
    if (!token) return;
    setPending(true);
    try {
      const response = await fetch(CLAIM_API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      if (response.ok) {
        setShown({ kind: "secret", value: await response.text() });
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: unknown };
        setShown({ kind: "error", message: errorCopy(body.error, m) });
      }
    } catch {
      setShown({ kind: "error", message: m.failed });
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthSplitShell>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl leading-tight font-semibold text-balance">{m.title}</h1>
          <p className="text-muted-foreground text-base text-pretty">{m.intro}</p>
        </div>
        {shown?.kind === "secret" ? (
          <div className="flex flex-col gap-3">
            <p className={`m-0 ${MACHINE_CLASS}`}>{m.value}</p>
            <code data-avisso-mask className="block border border-(--line) px-3 py-2 font-mono text-sm break-all">{shown.value}</code>
            <div className="flex items-center gap-3">
              <CopyButton value={shown.value} labels={m.copy} variant="outline" size="sm" />
              <p className="text-muted-foreground m-0 text-sm text-pretty">{m.storeNow}</p>
            </div>
          </div>
        ) : (
          <>
            {shown?.kind === "error" || token === null ? (
              <p className={AUTH_ERROR_BANNER_CLASS} role="alert">
                {shown?.kind === "error" ? shown.message : m.noToken}
              </p>
            ) : null}
            <Button type="button" disabled={pending || !token} onClick={() => void reveal()} className="w-full">
              {pending ? m.pending : m.reveal}
            </Button>
          </>
        )}
      </div>
    </AuthSplitShell>
  );
}
