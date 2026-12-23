import type { StorageMode } from "@eccos/gateway-contract";
import { type McpActor, type ToolDeps, logFailure } from "./registry";

export const RELAY_ONLY_NOTE =
  "This workspace is relay-only: Eccos keeps no conversations, contacts or message content beyond what forwarding to the webhook needs, and its owner can change this in the console's Settings.";

/** Null when it cannot be read: it only explains a result, so it must not fail the call, least of all one that already acted. */
export async function storageMode(deps: ToolDeps, actor: McpActor): Promise<StorageMode | null> {
  try {
    return (await deps.for("view").gateway.getStorageMode(actor.accountId)).mode;
  } catch (error) {
    logFailure("storage_mode_failure", null, error);
    return null;
  }
}

/** The sentence that explains what a relay-only workspace's results lack; empty in any other workspace. */
export async function relayOnlyNote(deps: ToolDeps, actor: McpActor): Promise<string> {
  return (await storageMode(deps, actor)) === "relay" ? RELAY_ONLY_NOTE : "";
}

/** `detail` followed by the note, if there is one. */
export const withNote = (detail: string, note: string) => (note ? `${detail} ${note}` : detail);
