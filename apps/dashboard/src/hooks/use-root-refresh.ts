"use client"

import { useEffect, useMemo } from "react"
import { useRouter } from "@tanstack/react-router"
import { OAUTH_PAGES } from "../auth/pending-authorization"
import { PUBLIC_PATHS } from "../auth/redirect-target"
import { invalidateRoutes, rootRouteId } from "../lib/invalidate"
import { WORKSPACE_KEY } from "../lib/shown-workspace"
import { singleFlight } from "./use-live-refresh"

/** How long the bootstrap display (stage, identity, flags) is trusted as-is. */
export const ROOT_STALE_MS = 30_000

/**
 * Refreshes the root when the tab comes back to the foreground after `staleMs`, or as
 * soon as it is seen once another tab shows another workspace.
 * Never on a public auth page: an anonymous visitor has nothing to refresh, and
 * the gate would answer the reads with a jump to bare /signin, wiping a
 * half-filled form, a reset-password token or a `?redirect=`. Nor on an OAuth step, which
 * compares the workspace itself (`CONSENT_WORKSPACE_HEADER`) and sends the person back to choose.
 */
export function watchRootFreshness(
  win: Pick<Window, "addEventListener" | "removeEventListener">,
  doc: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">,
  loadedAt: () => number,
  pathname: () => string,
  refresh: () => unknown,
  staleMs = ROOT_STALE_MS,
  now: () => number = Date.now,
): () => void {
  let moved = false
  const check = () => {
    if (PUBLIC_PATHS.has(pathname()) || OAUTH_PAGES.has(pathname())) return
    if (doc.visibilityState !== "visible" || !(moved || now() - loadedAt() > staleMs)) return
    moved = false
    void refresh()
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== WORKSPACE_KEY) return
    moved = true
    check()
  }
  win.addEventListener("focus", check)
  doc.addEventListener("visibilitychange", check)
  win.addEventListener("storage", onStorage)
  return () => {
    win.removeEventListener("focus", check)
    doc.removeEventListener("visibilitychange", check)
    win.removeEventListener("storage", onStorage)
  }
}

/** Status reads its counts from the root: entering it refreshes them in the background when older than `staleMs`. */
export function useFreshRootOnMount(staleMs = 5_000): void {
  const router = useRouter()
  useEffect(() => {
    const root = router.state.matches.find((m) => m.routeId === rootRouteId)
    if (root && Date.now() - root.updatedAt > staleMs) void invalidateRoutes(router, rootRouteId)
  }, [router, staleMs])
}

export function useRootRefresh(): void {
  const router = useRouter()
  const refresh = useMemo(() => singleFlight(() => invalidateRoutes(router, rootRouteId), () => {}), [router])
  useEffect(
    () =>
      watchRootFreshness(
        window,
        document,
        () => router.state.matches.find((m) => m.routeId === rootRouteId)?.updatedAt ?? Date.now(),
        () => router.state.location.pathname,
        refresh,
      ),
    [router, refresh],
  )
}
