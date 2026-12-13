import type { AccountWabaResource, WabaDisconnectReason } from "@eccos/gateway-contract";
import { type Guidance, offer } from "./next";
import type { McpActor, ToolDeps } from "./registry";

/** The console's `disconnectedCopy` (lib/provisioning-copy.ts), for an agent. */
const DISCONNECT_REASON: Record<WabaDisconnectReason, string> = {
  account_deleted: "Meta reports the WhatsApp Business account was deleted.",
  partner_removed: "the business removed Eccos as a partner of the WhatsApp Business account.",
  app_uninstalled: "the business removed the Eccos app's access in Meta.",
  account_disabled: "Meta disabled the WhatsApp Business account.",
  not_found: "Meta no longer finds the WhatsApp Business account, or Eccos may not see it.",
  token_invalid: "Meta no longer accepts the access the business granted Eccos.",
  no_permission: "Eccos no longer has permission to use the WhatsApp Business account.",
};

/** Why Meta stopped letting Eccos use a disconnected WABA. */
export const whyDisconnected = (waba: AccountWabaResource) =>
  waba.disconnection ? DISCONNECT_REASON[waba.disconnection.reason] : "Meta stopped letting Eccos use it.";

/**
 * How a disconnected WABA comes back, after `fact`, by Meta's reason (docs: platforms.md,
 * `waba_disconnected`): a disabled account returns on its own when Meta lifts the ban, and a
 * deleted one cannot return.
 */
export function reconnectAdvice(waba: AccountWabaResource, actor: McpActor, deps: ToolDeps, fact: string): Guidance {
  const reason = waba.disconnection?.reason;
  if (reason === "account_disabled") {
    return {
      detail: `${fact} Reconnecting will not help: when Meta lifts the ban, Eccos reactivates it by itself. Do not ask the person to reconnect it.`,
      nextTool: null,
    };
  }
  if (reason === "account_deleted") {
    return { detail: `${fact} It cannot be reconnected; a workspace owner or admin removes it on the console's Numbers page.`, nextTool: null };
  }
  return offer(
    deps,
    actor,
    `${fact} If the account still exists, the person connects it again through a new connection link; otherwise a workspace owner or admin removes it on the console's Numbers page.`,
    { tool: "connect_link_create", call: "Call connect_link_create with replace: true and give them the link." },
  );
}
