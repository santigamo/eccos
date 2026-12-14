import { useState } from "react";
import { type ConnectedAgent, type ConnectedAgents, endAgentElevation, revokeConnectedAgent } from "../../agent-access";
import { useLocale, useMessages } from "../../i18n/context";
import { utcDateTime } from "../../i18n/format";
import { followSignIn } from "../../lib/follow-sign-in";
import { agents } from "../../messages/agents";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { INLINE_LINK } from "../../ui";
import { CopyButton } from "./copy-button";
import { ERROR_CLASS, IDENTITY_TIER, SECONDARY_TIER, SUPPORT_TIER } from "./plain-table";
import { Row, Rows, SectionFrame, SettingsSection } from "./settings-section";

const MCP_GUIDE_URL = "https://docs.eccos.chat/mcp";

/** The revoke dialog closes on Escape or Cancel, never while a revoke is in flight. */
export const revokeDialogChange = (busy: string | null, close: () => void) => (open: boolean) => {
  if (!open && busy === null) close();
};

/**
 * The agents the signed-in user connected to this workspace (task 1.4): when each was connected,
 * whether it may use sensitive actions and until when, and the two ways to stop it. Revoke ends
 * the grant, after a confirmation; the agent's next request is refused. Both name the workspace
 * listed, so a tab left on another workspace cannot act on the session's current one. Above the
 * list, always, the MCP server URL to connect another, with the guide.
 */
const ACTIONS = { end: endAgentElevation, revoke: revokeConnectedAgent };

export function ConnectedAgentsPanel({
  list,
  onChanged,
  actions = ACTIONS,
}: {
  list: ConnectedAgents;
  onChanged?: () => void;
  /** The server functions, replaceable in a test. */
  actions?: { end: (input: { data: { clientId: string; organizationId: string } }) => Promise<unknown>; revoke: (input: { data: { clientId: string; organizationId: string } }) => Promise<unknown> };
}) {
  const m = useMessages(agents).connected;
  const { locale } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ConnectedAgent | null>(null);
  const { organizationId } = list;

  async function act(clientId: string, call: () => Promise<unknown>): Promise<boolean> {
    setBusy(clientId);
    setError(null);
    try {
      await call();
      onChanged?.();
      return true;
    } catch (err) {
      if (!followSignIn(err)) setError(m.failed);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function revoke(agent: ConnectedAgent) {
    await act(agent.clientId, () => actions.revoke({ data: { clientId: agent.clientId, organizationId } }));
    setRevoking(null);
  }

  return (
    <SettingsSection
      id="connected-agents"
      title={m.title}
      description={
        <>
          {m.description} {m.howTo}{" "}
          <a href={MCP_GUIDE_URL} target="_blank" rel="noreferrer" className={INLINE_LINK}>
            {m.guide}
          </a>
        </>
      }
    >
      <SectionFrame flush>
        <Rows>
          <Row label={m.server} action={<CopyButton value={list.serverUrl} labels={m.copy} variant="outline" size="sm" />}>
            <span className="font-mono text-xs font-normal break-all">{list.serverUrl}</span>
          </Row>
        </Rows>
        {list.agents.length === 0 ? (
          <p className={`m-0 border-t border-(--line) px-5 py-4 ${SUPPORT_TIER}`}>{m.empty}</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-(--line) border-t border-(--line) p-0">
            {list.agents.map((agent) => (
              <li key={agent.clientId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`break-words ${IDENTITY_TIER}`}>{agent.name}</span>
                  <span className={SECONDARY_TIER}>{m.connectedOn(utcDateTime(locale, agent.connectedAt))}</span>
                  {agent.elevatedUntil ? <span className={SECONDARY_TIER}>{m.elevatedUntil(utcDateTime(locale, agent.elevatedUntil))}</span> : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  {agent.elevatedUntil ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void act(agent.clientId, () => actions.end({ data: { clientId: agent.clientId, organizationId } }))}
                    >
                      {m.end}
                    </Button>
                  ) : null}
                  <Button type="button" variant="destructive" size="sm" disabled={busy !== null} onClick={() => setRevoking(agent)}>
                    {m.revoke}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p className={`${ERROR_CLASS} mx-5 mb-4`} role="alert">
            {error}
          </p>
        ) : null}
      </SectionFrame>
      {revoking ? (
        <AlertDialog open onOpenChange={revokeDialogChange(busy, () => setRevoking(null))}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.revokeDialog.title}</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="block break-words text-foreground">{revoking.name}</span>
                <span className="mt-1 block">{m.revokeDialog.body}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy !== null}>{m.revokeDialog.cancel}</AlertDialogCancel>
              <AlertDialogAction type="button" onClick={() => void revoke(revoking)} aria-busy={busy !== null} disabled={busy !== null}>
                {busy ? m.revokeDialog.revoking : m.revokeDialog.confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </SettingsSection>
  );
}
