import { blocksSends } from "@eccos/gateway-contract/billing-status";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import type { DashboardState, DashboardStateResult } from "../server/gateway";
import { BULK_REFUSAL_LINE, bulkRefusal } from "./capabilities";

/**
 * A workspace whose billing status blocks sends and holds forwarding, said above
 * every page. Null when there is nothing to say.
 */
export function sendingPaused(
  state: DashboardState,
): { billing: boolean; subscribed: boolean; canManage: boolean } | null {
  const resources =
    state.stage === "ready" ? state.scope.resources : state.stage === "account-ready" ? state.resources : null;
  if (!resources?.account || !blocksSends(resources.account.billingStatus) || resources.wabas.length === 0) return null;
  const billing = "billing" in state ? state.billing : undefined;
  return { billing: billing !== undefined, subscribed: billing?.subscribed === true, canManage: billing?.canManage === true };
}

/** The same reading from the root loader's result, for a page that only needs yes or no. */
export function rootSendsPaused(root: DashboardStateResult | undefined): boolean {
  return root?.ok === true && sendingPaused(root.data) !== null;
}

/** The WABA a sending page works on: the URL's, else the scope's. */
export function scopedWaba(root: DashboardStateResult | undefined, wabaId?: string): AccountWabaResource | null {
  if (!root?.ok || root.data.stage !== "ready") return null;
  const { scope } = root.data;
  const id = wabaId ?? scope.selectedWabaId;
  return scope.resources.wabas.find((waba) => waba.wabaId === id) ?? null;
}

/**
 * Why a broadcast cannot start from the console now: sending paused, a workspace
 * in its unpaid setup window, or a number that may not send in bulk yet. Null when
 * it can. The server refuses either way.
 */
export function broadcastBlock(root: DashboardStateResult | undefined, wabaId?: string): string | null {
  if (!root?.ok) return null;
  if (sendingPaused(root.data)) return "Sending is paused for this workspace, so a broadcast cannot start.";
  const state = root.data;
  const resources = state.stage === "ready" ? state.scope.resources : state.stage === "account-ready" ? state.resources : null;
  if (resources?.account?.billingStatus === "setup") return "Broadcasts start from the console once this workspace is subscribed.";
  const refusal = bulkRefusal(scopedWaba(root, wabaId));
  return refusal ? BULK_REFUSAL_LINE[refusal] : null;
}
