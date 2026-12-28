import { createContext, useContext } from "react";

/** The workspace the page shows, as the root read it; null when it read none. */
export const ShownWorkspaceContext = createContext<string | null>(null);

/**
 * What a write to the whole workspace sends besides its input. The server takes the workspace from the session,
 * which another tab may have moved to another one, and refuses when they differ (`requireShownWorkspace`).
 */
export function useShownWorkspace(): { organizationId: string | null } {
  return { organizationId: useContext(ShownWorkspaceContext) };
}
