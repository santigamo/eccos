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

/** Where each tab leaves the workspace it shows, for the others. */
export const WORKSPACE_KEY = "eccos-workspace";
let shownRoot: RootRead | undefined;

/** What the browser shows now, from the root's component. */
export function showRoot(root: RootRead): void {
  // A user that could not be read is not another one.
  if (!root.user) return;
  shownRoot = root;
  try {
    if (root.user.activeWorkspaceId) localStorage.setItem(WORKSPACE_KEY, root.user.activeWorkspaceId);
  } catch {}
}

/** Another tab shows another workspace: the session's is no longer this page's. */
export function sessionMoved(): boolean {
  const shown = shownRoot?.user?.activeWorkspaceId;
  if (!shown) return false;
  try {
    return (localStorage.getItem(WORKSPACE_KEY) ?? shown) !== shown;
  } catch {
    return false;
  }
}

/**
 * The root never changes workspace under a page: this one loads again and keeps what it shows meanwhile. For what
 * `sessionMoved` could not tell the root's guard: no storage, or a switch still loading in the other tab.
 */
export function sameWorkspace<T extends RootRead>(read: T): T {
  const shown = shownRoot?.user?.activeWorkspaceId;
  const now = read.user?.activeWorkspaceId;
  if (!shown || !now || shown === now) return read;
  leaveScope();
  return shownRoot as T;
}
