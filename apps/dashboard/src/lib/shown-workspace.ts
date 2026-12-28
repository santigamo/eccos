import { createContext, useContext } from "react";
import { leaveScope } from "../hooks/client-state";

/** The workspace the page shows, as the root read it; null when it read none. */
export const ShownWorkspaceContext = createContext<string | null>(null);

/**
 * What a write to the whole workspace sends besides its input. The server takes the workspace from the session,
 * which another tab may have moved to another one, and refuses when they differ (`requireShownWorkspace`).
 */
export function useShownWorkspace(): { organizationId: string | null } {
  return { organizationId: useContext(ShownWorkspaceContext) };
}

interface RootRead {
  user?: { activeWorkspaceId: string | null } | null;
}

/** Where each tab leaves the workspace it shows, so the others look at once (`watchRootFreshness`). */
export const WORKSPACE_KEY = "eccos-workspace";
let shownRoot: RootRead | undefined;

/** What the browser shows now, from the root's component. */
export function showRoot(root: RootRead): void {
  shownRoot = root;
  try {
    if (root.user?.activeWorkspaceId) localStorage.setItem(WORKSPACE_KEY, root.user.activeWorkspaceId);
  } catch {}
}

/**
 * The root never changes workspace under a page: when another tab moved the session, this one loads again. The page
 * keeps what it shows meanwhile, and for good when the user stays to save a draft.
 */
export function sameWorkspace<T extends RootRead>(read: T): T {
  const shown = shownRoot?.user?.activeWorkspaceId;
  const now = read.user?.activeWorkspaceId;
  if (!shown || !now || shown === now) return read;
  leaveScope();
  return shownRoot as T;
}
