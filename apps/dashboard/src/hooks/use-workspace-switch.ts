"use client"

import { followSignIn } from "../lib/follow-sign-in"
import { useState } from "react"

import type { ErrorCopy, Said } from "../messages/errors"
import { selectOrganization } from "../organizations"
import { resetClientState } from "./client-state"

/**
 * The one client path that changes which workspace this session is scoped to.
 *
 * There is deliberately no second one: the failure-state picker
 * (`components/dashboard/failure.tsx`) and the masthead's workspace crumb
 * (`blocks/app-shell-7/components/masthead-breadcrumb.tsx`) both go through here, so
 * the membership check on the server (`selectOrganization` →
 * `verifyMembership`) and the reload afterwards can never drift apart.
 *
 * What the reload buys: `selectOrganization` writes UX state
 * (`session.activeOrganizationId`) that every loader reads back server-side. A
 * router invalidation would re-run the loaders but leave the document's already
 * rendered tenant-scoped state around it; a full reload re-runs the whole tree
 * against the new scope, which is what "I switched workspace" has to mean.
 */
export interface WorkspaceSwitch {
  /** The workspace currently being switched to, or null when idle. */
  pendingId: string | null
  /** The refusal to show, worded at render so a language switch rewords it; the server's own sentence rides inside it. */
  error: Said | null
  /** Switch to `organizationId`. A no-op while another switch is in flight. */
  choose: (organizationId: string) => void
}

export function useWorkspaceSwitch(): WorkspaceSwitch {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<Said | null>(null)

  function choose(organizationId: string) {
    if (pendingId !== null) return
    setPendingId(organizationId)
    setError(null)
    void (async () => {
      try {
        const result = await selectOrganization({ data: { organizationId } })
        if (!result.ok) {
          const detail = result.error
          setError(() => (m: ErrorCopy) => m.workspaceSwitch(detail))
          setPendingId(null)
          return
        }
        resetClientState()
        // Full reload: the root loader re-resolves the tenant server-side.
        // Deliberately leaves `pendingId` set — the button stays busy until the
        // document goes away, instead of flashing back to idle.
        window.location.reload()
      } catch (err) {
        if (followSignIn(err)) return
        const detail = err instanceof Error ? err.message : String(err)
        setError(() => (m: ErrorCopy) => m.workspaceSwitch(detail))
        setPendingId(null)
      }
    })()
  }

  return { pendingId, error, choose }
}
