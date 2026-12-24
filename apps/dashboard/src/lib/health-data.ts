import { HEALTH_DATA_LIMIT } from "@eccos/gateway-contract/health-data";
import type { Failure, HealthDataView } from "../server/gateway";

/** The gateway refused a change that would keep a health workspace's history over the limit. */
export const isHealthLimit = (failure: Failure): boolean => failure.code === HEALTH_DATA_LIMIT;

/** Whether to ask on every page: an owner, a number in the health category and no answer yet. */
export function asksHealthData(view: HealthDataView | null | undefined): view is HealthDataView {
  return Boolean(view?.canAnswer && view.healthNumber && !view.answer);
}

const dismissedKey = (userId: string, organizationId: string) => `eccos:health-data-dismissed:${userId}:${organizationId}`;

/** Per person and workspace, in this browser: Settings keeps the question. */
export function healthNoticeDismissed(userId: string, organizationId: string): boolean {
  try {
    return window.localStorage.getItem(dismissedKey(userId, organizationId)) === "1";
  } catch {
    return false;
  }
}

export function dismissHealthNotice(userId: string, organizationId: string): void {
  try {
    window.localStorage.setItem(dismissedKey(userId, organizationId), "1");
  } catch {
    // Blocked storage: it is asked again on the next load.
  }
}
