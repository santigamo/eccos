import { Button } from "@/components/ui/button";
import { useWorkspaceSwitch } from "../../hooks/use-workspace-switch";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import type { OwnerWorkspace } from "../../lib/connect-result";

/**
 * The way out of an `owned` refusal when the user belongs to the workspace that
 * holds the number: switch to it.
 */
export function OpenWorkspace({ workspace, className }: { workspace: OwnerWorkspace; className?: string }) {
  const { pendingId, error, choose } = useWorkspaceSwitch();
  const m = useMessages(errors);
  return (
    <>
      <Button type="button" onClick={() => choose(workspace.id)} disabled={pendingId !== null} className={className}>
        {m.actions.openWorkspace(workspace.name)}
      </Button>
      {error ? <p className="m-0 text-sm text-destructive-foreground">{error(m)}</p> : null}
    </>
  );
}
