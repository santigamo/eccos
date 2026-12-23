import { type ReactNode, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronsUpDownIcon } from "lucide-react";
import { authClient } from "../../auth/auth-client";
import type { Membership } from "../../auth/tenant";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { leaveScope } from "../../hooks/client-state";
import { useWorkspaceSwitch } from "../../hooks/use-workspace-switch";
import { useLocale, useMessages } from "../../i18n/context";
import { longDate } from "../../i18n/format";
import { CONTRACT_FREE_PATHS, contractClosed, contractUrl, markContractClosed } from "../../lib/contract";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { duplicateWorkspaceLabels, workspaceLabel } from "../../lib/workspaces";
import { contract as contractMessages } from "../../messages/contract";
import { errors } from "../../messages/errors";
import { shell } from "../../messages/shell";
import { acceptContract, type ContractView } from "../../server/contract";
import { INLINE_LINK } from "../../ui";
import { WorkspaceOption } from "../blocks/app-shell-7/components/masthead-breadcrumb";
import { openAfterHydration } from "../setup-paths/activation-dialog";
import { MACHINE_CLASS } from "./plain-table";

const EXPORT_GUIDE_URL = "https://docs.eccos.chat/data-endpoints#data-endpoints";

/**
 * Asks an owner to accept the contract for the workspace. Until it applies it can be closed for the
 * visit; from then on only accepting or one of its exits leaves it (docs/DASHBOARD-DESIGN.md, "Overlays").
 * `children` is what else would open over the page: it waits while the contract is asked.
 */
export function ContractDialog({
  contract,
  pathname,
  workspaces,
  refresh,
  accept = acceptContract,
  children,
}: {
  contract: ContractView | null;
  pathname: string;
  workspaces: Membership[];
  /** Reloads the root, which reads again whether there is something to accept. */
  refresh: () => Promise<unknown>;
  /** Test seam. */
  accept?: typeof acceptContract;
  children?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  /** The workspace and version settled on this page, so a blocked sessionStorage does not ask on every page. */
  const [settled, setSettled] = useState<{ key: string; accepted: boolean } | null>(null);
  useEffect(() => openAfterHydration(() => setReady(true)), []);

  const pending = contract?.pending;
  if (!contract || !pending || CONTRACT_FREE_PATHS.has(pathname)) return children;
  const { workspace, inForce } = pending;
  const key = `${workspace.id}:${contract.version}`;
  const mine = settled?.key === key ? settled : null;
  if (mine?.accepted) return children;
  // Nothing opens until the page has hydrated, neither this nor what waits behind it.
  if (!ready) return null;
  if (!inForce && (mine || contractClosed(workspace.id, contract.version))) return children;

  return (
    <Ask
      contract={contract}
      workspace={workspace}
      inForce={inForce}
      others={workspaces.filter((other) => other.id !== workspace.id)}
      accept={accept}
      refresh={refresh}
      onAccepted={() => setSettled({ key, accepted: true })}
      onClose={() => {
        markContractClosed(workspace.id, contract.version);
        setSettled({ key, accepted: false });
      }}
    />
  );
}

function Ask({
  contract,
  workspace,
  inForce,
  others,
  accept,
  refresh,
  onAccepted,
  onClose,
}: {
  contract: ContractView;
  workspace: Membership;
  inForce: boolean;
  others: Membership[];
  accept: typeof acceptContract;
  refresh: () => Promise<unknown>;
  onAccepted: () => void;
  onClose: () => void;
}) {
  const m = useMessages(contractMessages).dialog;
  const e = useMessages(errors);
  const { locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The configured day is a UTC one: the viewer's zone would show the day before in the Americas.
  const date = longDate(locale, "UTC", contract.appliesFrom);
  const name = workspaceLabel(workspace);

  async function onAccept() {
    setBusy(true);
    setError(null);
    try {
      const result = await accept({ data: { organizationId: workspace.id, version: contract.version } });
      if (result.ok && result.data.recorded) onAccepted();
      else if (result.ok) setError(m.changed);
      else setError(result.kind === "unreachable" ? m.retry : failureCopy(result, e.failure).detail);
      // Whatever the server refused (a new version, a lost role), the root now reads what is true. Not after a
      // workspace switch in another tab: the page would keep the old workspace's data under the new one's header.
      if (result.ok || (result.kind === "forbidden" && result.reason !== "workspace-changed")) await refresh();
    } catch (err) {
      if (!followSignIn(err)) setError(m.retry);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      disablePointerDismissal={inForce || busy}
      onOpenChange={(next, details) => {
        if (next) return;
        if (inForce || (busy && details.reason !== "close-press")) details.cancel();
        else onClose();
      }}
    >
      <DialogContent showCloseButton={!inForce}>
        <DialogHeader className={inForce ? undefined : "pr-8"}>
          <DialogTitle>{inForce ? m.titleInForce : m.title(date)}</DialogTitle>
          <DialogDescription>{inForce ? m.bodyInForce(name, date) : m.body(name, date)}</DialogDescription>
        </DialogHeader>
        <p className="m-0 text-sm">
          <a href={contractUrl(contract, locale)} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
            {m.read}
          </a>
        </p>
        <output aria-live="polite" aria-atomic="true" className="block text-xs text-destructive-foreground empty:hidden">
          {error}
        </output>
        <DialogFooter>
          <Button type="button" onClick={() => void onAccept()} disabled={busy} aria-busy={busy}>
            {busy ? m.accepting : m.accept}
          </Button>
        </DialogFooter>
        <Exits others={others} />
      </DialogContent>
    </Dialog>
  );
}

/** What stays open without accepting: the data, billing, the person's other workspaces and signing out. */
function Exits({ others }: { others: Membership[] }) {
  const m = useMessages(contractMessages).dialog;
  const { user } = useMessages(shell);
  const e = useMessages(errors);
  const { pendingId, error, choose } = useWorkspaceSwitch();
  const [signingOut, setSigningOut] = useState(false);
  const duplicated = duplicateWorkspaceLabels(others);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      leaveScope("/signin");
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-(--line) pt-3">
      <p className={`m-0 ${MACHINE_CLASS}`}>{m.exits}</p>
      <p className="m-0 text-pretty text-muted-foreground">
        {m.exportHow}{" "}
        <a href={EXPORT_GUIDE_URL} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
          {m.exportGuide}
        </a>
      </p>
      <div className="flex flex-wrap gap-2">
        <Link to="/api-keys" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {m.apiKeys}
        </Link>
        <Link to="/billing" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {m.billing}
        </Link>
        {others.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" disabled={pendingId !== null} />}>
              {m.switchWorkspace}
              <ChevronsUpDownIcon aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-56">
              {others.map((other) => (
                <DropdownMenuItem key={other.id} onClick={() => choose(other.id)}>
                  <WorkspaceOption workspace={other} active={false} ambiguous={duplicated.has(workspaceLabel(other))} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button type="button" variant="outline" size="sm" disabled={signingOut} onClick={() => void signOut()}>
          {signingOut ? user.signingOut : user.signOut}
        </Button>
      </div>
      {error ? (
        <p className="m-0 text-destructive-foreground" role="alert">
          {error(e)}
        </p>
      ) : null}
    </div>
  );
}
