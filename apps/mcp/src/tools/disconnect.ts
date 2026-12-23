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
  coexistence_lapsed: "the number dropped off the WhatsApp Cloud API (likely because the WhatsApp Business app went unopened).",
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
  if (reason === "coexistence_lapsed") {
    return offer(
      deps,
      actor,
      `${fact} Ask the person to open the WhatsApp Business app on their phone first; Eccos re-checks automatically for 7 days and reactivates it once Meta reports it connected again. If it stays disconnected, they can connect it again through a new connection link.`,
      { tool: "connect_link_create", call: "If opening the app does not bring it back, call connect_link_create with replace: true and give them the link." },
    );
  }
  return offer(
    deps,
    actor,
    `${fact} If the account still exists, the person connects it again through a new connection link; otherwise a workspace owner or admin removes it on the console's Numbers page.`,
    { tool: "connect_link_create", call: "Call connect_link_create with replace: true and give them the link." },
  );
}
