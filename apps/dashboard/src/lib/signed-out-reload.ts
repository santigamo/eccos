import type { AnyRouter } from "@tanstack/react-router";
import { PUBLIC_PATHS } from "../auth/redirect-target";
import { resetClientState } from "../hooks/client-state";

/**
 * A redirect a loader or a server function throws on an expired session (`reloadDocument` to
 * /signin) is a full load the router makes itself, past `leaveScope`: the session is gone, so
 * client state and the support widget's contact are dropped first.
 */
export function resetOnSignedOutReload(router: Pick<AnyRouter, "navigate">): void {
  const navigate = router.navigate;
  router.navigate = ((options: { reloadDocument?: boolean; href?: string; to?: string }) => {
    if (options.reloadDocument && toPublicPage(options.href ?? options.to)) resetClientState();
    return navigate(options as never);
  }) as AnyRouter["navigate"];
}

/** Only the path decides; the base just lets a relative href parse. */
function toPublicPage(target: string | undefined): boolean {
  if (!target) return false;
  try {
    return PUBLIC_PATHS.has(new URL(target, "http://console.invalid").pathname);
  } catch {
    return false;
  }
}
