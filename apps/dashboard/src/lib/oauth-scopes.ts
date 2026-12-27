import { AGENT_SCOPES, OFFLINE_ACCESS } from "@eccos/console-contract";

export { OFFLINE_ACCESS };

/**
 * The scopes an agent may ask for, in the order the consent page lists them (design §3.2,
 * contract §4 "Agents act through an OAuth grant"); their words live in messages/agents.
 *
 * `offline_access` is not among them: it only lets the agent renew its 10-minute access without
 * asking again, so the page states it instead of offering a checkbox that would break the agent.
 */
export const CONSENT_SCOPES: readonly string[] = Object.keys(AGENT_SCOPES);

/** The scopes of a requested `scope` string the person chooses among, and whether a refresh token was asked for. */
export function requestedScopes(scope: string): { choices: string[]; offlineAccess: boolean } {
  const requested = new Set(scope.split(" ").filter(Boolean));
  return {
    choices: CONSENT_SCOPES.filter((name) => requested.has(name)),
    offlineAccess: requested.has(OFFLINE_ACCESS),
  };
}

/**
 * The workspace the consent page showed, sent with Allow. The authorization server refuses the
 * consent when the session's workspace has since changed (another tab), instead of binding that one.
 */
export const CONSENT_WORKSPACE_HEADER = "x-eccos-workspace";
export const WORKSPACE_CHANGED = "workspace_changed";
