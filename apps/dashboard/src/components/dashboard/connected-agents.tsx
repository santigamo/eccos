import { useState } from "react";
import { type ConnectedAgent, endAgentElevation, revokeConnectedAgent } from "../../agent-access";
import { useLocale, useMessages } from "../../i18n/context";
import { formatDate } from "../../i18n/format";
import { followSignIn } from "../../lib/follow-sign-in";
import { agents } from "../../messages/agents";
import { Button } from "@/components/ui/button";
import { ERROR_CLASS, IDENTITY_TIER, SECONDARY_TIER, SUPPORT_TIER } from "./plain-table";
import { SectionFrame, SettingsSection } from "./settings-section";

/**
 * The agents the signed-in user connected to this workspace (task 1.4): when each was connected,
 * whether it may use sensitive actions and until when, and the two ways to stop it. Revoke ends
 * the grant; the agent's next request is refused.
 */
export function ConnectedAgentsPanel({ list, onChanged }: { list: ConnectedAgent[]; onChanged?: () => void }) {
  const m = useMessages(agents).connected;
  const { locale } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const when = (at: number) => formatDate(locale, at, { dateStyle: "medium", timeStyle: "short" });

  async function act(clientId: string, call: () => Promise<unknown>) {
    setBusy(clientId);
    setError(null);
    try {
      await call();
      onChanged?.();
    } catch (err) {
      if (!followSignIn(err)) setError(m.failed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsSection id="connected-agents" title={m.title} description={m.description}>
      <SectionFrame flush>
        {list.length === 0 ? (
          <p className={`m-0 px-5 py-4 ${SUPPORT_TIER}`}>{m.empty}</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-(--line) p-0">
            {list.map((agent) => (
              <li key={agent.clientId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`break-words ${IDENTITY_TIER}`}>{agent.name}</span>
                  <span className={SECONDARY_TIER}>{m.connectedOn(when(agent.connectedAt))}</span>
                  {agent.elevatedUntil ? <span className={SECONDARY_TIER}>{m.elevatedUntil(when(agent.elevatedUntil))}</span> : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  {agent.elevatedUntil ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void act(agent.clientId, () => endAgentElevation({ data: { clientId: agent.clientId } }))}
                    >
                      {m.end}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void act(agent.clientId, () => revokeConnectedAgent({ data: { clientId: agent.clientId } }))}
                  >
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
    </SettingsSection>
  );
}
