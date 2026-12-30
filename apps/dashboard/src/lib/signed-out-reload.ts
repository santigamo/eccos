import type { AnyRouter } from "@tanstack/react-router";
import { PUBLIC_PATHS } from "../auth/redirect-target";
import { resetClientState } from "../hooks/client-state";
import { sessionMoved } from "./shown-workspace";

/**
 * A redirect a loader or a server function throws on an expired session (`reloadDocument` to
 * /signin) is a full load the router makes itself, past `leaveScope`: the session is gone, so
 * client state and the support widget's contact are dropped first. So is the root's, after
 * another tab's workspace switch.
 */
export function resetOnSignedOutReload(router: Pick<AnyRouter, "navigate">): void {
  const navigate = router.navigate;
  router.navigate = ((options: { reloadDocument?: boolean; href?: string; to?: string }) => {
    if (options.reloadDocument && (toPublicPage(options.href ?? options.to) || sessionMoved())) resetClientState();
    return navigate(options as never);
  }) as AnyRouter["navigate"];
}

const RELATIVE = "http://console.invalid";

/** A public auth page of this console: a relative href, or an absolute one on this origin. */
function toPublicPage(target: string | undefined): boolean {
  if (!target) return false;
  try {
    const url = new URL(target, RELATIVE);
    return (url.origin === RELATIVE || url.origin === window.location.origin) && PUBLIC_PATHS.has(url.pathname);
  } catch {
    return false;
  }
}
