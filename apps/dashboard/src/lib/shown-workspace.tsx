import { type ReactNode, createContext, useContext, useState } from "react";

/** The workspace the page shows; null when the root read none. */
export const ShownWorkspaceContext = createContext<string | null>(null);

/**
 * Keeps the first workspace the document loaded with. Coming back to the tab refreshes the root alone, which then
 * says another tab's workspace over a page that still shows this one's. A real change is a full load (`leaveScope`).
 */
export function ShownWorkspaceProvider({ current, children }: { current: string | null; children: ReactNode }) {
  const [shown, setShown] = useState(current);
  if (shown === null && current !== null) setShown(current);
  return <ShownWorkspaceContext.Provider value={shown}>{children}</ShownWorkspaceContext.Provider>;
}

/**
 * What a write to the whole workspace sends besides its input. The server takes the workspace from the session,
 * which another tab may have moved to another one, and refuses when they differ (`requireShownWorkspace`).
 */
export function useShownWorkspace(): { organizationId: string | null } {
  return { organizationId: useContext(ShownWorkspaceContext) };
}
