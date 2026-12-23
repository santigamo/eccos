import type { McpActor, ToolDeps } from "./registry";

export const RELAY_ONLY_NOTE =
  "This workspace is relay-only: Eccos keeps no conversations, contacts or message content beyond what forwarding to the webhook needs, and its owner can change this in the console's Settings.";

/** The sentence that explains what a relay-only workspace's results lack; empty in any other workspace. */
export async function relayOnlyNote(deps: ToolDeps, actor: McpActor): Promise<string> {
  const { mode } = await deps.for("view").gateway.getStorageMode(actor.accountId);
  return mode === "relay" ? RELAY_ONLY_NOTE : "";
}

/** `detail` followed by the note, if there is one. */
export const withNote = (detail: string, note: string) => (note ? `${detail} ${note}` : detail);
