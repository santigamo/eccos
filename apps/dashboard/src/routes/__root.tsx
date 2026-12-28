import { useCallback, useEffect, type ReactNode } from "react"
import {
  Outlet,
  createRootRouteWithContext,
  rootRouteId,
  HeadContent,
  Scripts,
  redirect,
  useLocation,
  useRouter,
} from "@tanstack/react-router"
import { AppShell } from "../components/blocks/app-shell-7/components/app-shell"
import { RouteProgress } from "../components/dashboard/route-progress"
import { SendingNotice } from "../components/dashboard/subscription-notice"
import { ProactiveAlerts } from "../components/dashboard/proactive-alerts"
import { alertRef } from "../lib/proactive-alerts"
import { HealthDataNotice } from "../components/dashboard/health-data-notice"
import { asksHealthData } from "../lib/health-data"
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts"
import { SetupWindowStrip } from "../components/dashboard/setup-window-strip"
import { setupWindowOf, type SetupWindow } from "../lib/setup-window"
import { PageNotice } from "../ui"
import { sendingPaused } from "../lib/sends-paused"
import { BackupCodesSheet } from "../components/dashboard/backup-codes-sheet"
import { StepUpSheet } from "../components/dashboard/step-up-sheet"
import { ActivationDialog } from "../components/setup-paths/activation-dialog"
import { ContractDialog } from "../components/dashboard/contract-dialog"
import { ContractContext } from "../components/dashboard/contract-notice"
import { getContract } from "../server/contract"
import { invalidateRoutes } from "../lib/invalidate"
import { Toaster } from "../components/ui/sonner"
import { AnalyticsScripts } from "../components/analytics"
import { getAnalyticsConfig } from "../server/analytics"
import { CopilotWidget } from "../components/copilot"
import { loadCopilotWidget } from "../lib/copilot"
import { type Deployment, type getDashboardState, dismissProactiveAlert, getDeployment, getHealthData, getHeldEvents, getStorageMode, hasAccountWebhook, hasForwardingTarget, type DashboardState } from "../server/gateway"
import { getSessionUser } from "../organizations"
import { useRootRefresh } from "../hooks/use-root-refresh"
import { watchUnhandledSignIn } from "../lib/follow-sign-in"
import { BEARER_LINK_PATHS, PUBLIC_PATHS } from "../auth/redirect-target"
import { OAUTH_PAGES } from "../auth/pending-authorization"
import { type AnalyticsConfig, analyticsFor } from "../lib/analytics"
import { normalizeSearchWabaId } from "../lib/search"
import { PRE_WORKSPACE_ROUTES, hasWabaScope, requirementSatisfied } from "../lib/scope-requirements"
import type { Bootstrap } from "../lib/bootstrap"
import { rootRole } from "../lib/root-role"
import { ShownWorkspaceContext, sameWorkspace, sessionMoved, showRoot } from "../lib/shown-workspace"
import { StorageModeContext } from "../lib/storage-mode"
import { THEME_STORAGE_KEY, syncThemeColor } from "../lib/theme"
import { SupportEmail } from "../components/dashboard/failure-action"
import { LocaleProvider, TimeZoneProvider, useLocale, useMessages } from "../i18n/context"
import { shell } from "../messages/shell"
import { browserLocale, type Locale } from "../i18n/locales"
import { getRequestLocale, getRequestTimeZone } from "../server/locale"
import { cookieTimeZone } from "../i18n/time-zones"
import { rememberUserTimeZone } from "../server/user-time-zone"
import { rememberUserLocale } from "../server/user-locale"
import appCss from "../app.css?url"

type ScopeSearch = { wabaId?: string }

let documentAnalytics: Promise<AnalyticsConfig | null> | undefined

/**
 * Once per document: the session only changes across full page loads, so
 * client navigations reuse the answer. Failures are not cached and never fail
 * the loader.
 */
function loadAnalyticsConfig(): Promise<AnalyticsConfig | null> {
  if (typeof window === "undefined") return getAnalyticsConfig().catch(() => null)
  documentAnalytics ??= getAnalyticsConfig().catch(() => {
    documentAnalytics = undefined
    return null
  })
  return documentAnalytics
}

const NO_DEPLOYMENT: Deployment = { supportEmail: null, contentRetentionDays: null }
let documentDeployment: Promise<Deployment> | undefined

/**
 * Once per document, like the analytics config: deployment facts do not change
 * under a page. Only a read that got the retention window is kept, so a failed
 * one is asked again on the next load.
 */
async function loadDeployment(): Promise<Deployment> {
  if (typeof window !== "undefined" && documentDeployment) return documentDeployment
  const read = getDeployment().catch(() => NO_DEPLOYMENT)
  if (typeof window === "undefined") return read
  documentDeployment = read
  const deployment = await read
  if (deployment.contentRetentionDays === null && documentDeployment === read) documentDeployment = undefined
  return deployment
}

type RootState = Awaited<ReturnType<typeof getDashboardState>>

export const Route = createRootRouteWithContext<{ bootstrap: Bootstrap<RootState> }>()({
  validateSearch: (search: Record<string, unknown>): ScopeSearch => {
    const wabaId = normalizeSearchWabaId(search.wabaId)
    return wabaId ? { wabaId } : {}
  },
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId }),
  // The root is reused across navigations: scope changes and `invalidate`
  // reload it, a pathname change does not. The pathname-dependent redirects
  // therefore run in `beforeLoad`, per navigation, against the bootstrap the
  // root already holds for the requested scope (no request); only a new scope
  // or an invalidated root awaits a read, which the loader then takes.
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  beforeLoad: ({ context, location, matches, search }) => {
    // Page-level auth gate lives in the SERVER ENTRY (src/server.ts): it runs
    // before routing for every request, so anonymous page loads are redirected
    // to /signin before this runs. Server functions fail closed in
    // src/auth/server-auth.ts. Public routes are also handled there.
    //
    // After another tab's switch nothing loads into this page, nor redirects it by the other
    // workspace: the document loads again. Without the hash, which alone would not load it.
    if (sessionMoved()) throw redirect({ href: location.pathname + location.searchStr, reloadDocument: true })
    const root = matches.find((m) => m.routeId === rootRouteId)
    const held = root?.status === "success" && !root.invalid ? (root.loaderData as RootState | undefined) : undefined
    if (held) return redirectFor(location, held)
    return context.bootstrap.read(search.wabaId).then((state) => redirectFor(location, state))
  },
  loader: async ({ deps, context, location }) => {
    const state = await context.bootstrap.take(deps.wabaId)
    // Display identity for the sidebar's account section, and the one setup
    // fact the state above does not carry (whether a forwarding target is
    // configured — `lib/setup-checklist.ts`). Both are deduped with the
    // loader's own session read by the request-scoped memo, and they run
    // together because they do not depend on each other: two sequential awaits
    // here would add a round trip to every navigation.
    //
    // The checklist read is deliberately NOT folded into `getDashboardState`:
    // that shape drives the root redirect and the stage machine, and display
    // data has no business deciding where an operator lands.
    const [user, forwardingTarget, analytics, deployment, heldMessages, storageMode, healthData, locale, timeZone, copilot, contract] = await Promise.all([
      getSessionUser(),
      // Without a workspace there is no target, without asking the gateway; before the
      // first number it is the account's. `null` is a read that failed: unknown, never "no target".
      state.ok && hasWabaScope(state.data)
        ? hasForwardingTarget({ data: { wabaId: deps.wabaId } })
        : state.ok && state.data.stage === "account-ready"
          ? hasAccountWebhook()
          : Promise.resolve(false),
      loadAnalyticsConfig(),
      loadDeployment(),
      // Only a paused workspace's banner counts what is held; null is a read that failed.
      state.ok && sendingPaused(state.data)
        ? getHeldEvents().then((held) => (held.ok ? held.data.messages : null), () => null)
        : Promise.resolve(null),
      // Once an account exists; null is a read that failed.
      rootRole(state)
        ? getStorageMode().then((mode) => (mode.ok ? mode.data : null), () => null)
        : Promise.resolve(null),
      // The same, and null too with a gateway that does not know the question yet: nobody is asked.
      rootRole(state)
        ? getHealthData().then((health) => (health.ok ? health.data : null), () => null)
        : Promise.resolve(null),
      // Read from the request on the server so the first paint is in it; the browser has the same cookie.
      typeof window === "undefined" ? getRequestLocale().catch(() => "en" as const) : browserLocale(),
      typeof window === "undefined" ? getRequestTimeZone().catch(() => null) : (cookieTimeZone(document.cookie) ?? null),
      // The support widget, behind COPILOT_ENABLED, only where it mounts: the workspace chrome.
      rootChrome(state, location.pathname) === "tenant" ? loadCopilotWidget() : Promise.resolve(null),
      // A failed read asks nobody to accept, and never blocks the console.
      getContract().catch(() => null),
    ])
    return sameWorkspace({ ...state, user, hasForwardingTarget: forwardingTarget, analytics, deployment, heldMessages, storageMode, healthData, locale, timeZone, copilot, contract })
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Eccos — Operator Console" },
      // Everything below is for LINK UNFURLS — what Slack, iMessage, WhatsApp
      // and the like render when someone pastes a console URL. Without
      // a description and an og:image the unfurl is a bare hostname, which
      // reads as a broken or untrusted link precisely where an operator is
      // sharing the console with a colleague.
      //
      // Safe to serve on every route because it is STATIC: the same four
      // strings on /signin and on a deep tenant page. No loader data reaches
      // this head, so an unfurl can never leak a workspace name, a number, or
      // anything else scoped to whoever happened to render the page — and an
      // unfurler is unauthenticated anyway, so it only ever sees the sign-in
      // shell.
      {
        name: "description",
        content:
          "Connect WhatsApp numbers, follow deliveries, and manage templates and keys for your Eccos gateway.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Eccos" },
      { property: "og:title", content: "Eccos — Operator Console" },
      {
        property: "og:description",
        content:
          "Connect WhatsApp numbers, follow deliveries, and manage templates and keys for your Eccos gateway.",
      },
      { property: "og:url", content: "/" },
      // Served from THIS origin rather than pointing at the landing's copy, and
      // made absolute per request in src/server/unfurl.ts: an unfurler
      // resolves og:image on its own, and a
      // cross-host reference would make the console's preview break silently
      // whenever the site reorganises its assets.
      { property: "og:image", content: "/assets/banner.jpg" },
      { property: "og:image:alt", content: "Eccos" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      {
        rel: "preload",
        href: "/assets/fonts/InterVariable.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: "/assets/fonts/GeistPixel-Square.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "icon", href: "/assets/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/assets/favicon-32.png", type: "image/png", sizes: "32x32" },
      { rel: "icon", href: "/assets/favicon-16.png", type: "image/png", sizes: "16x16" },
      // 180x180 and at the WELL-KNOWN ROOT PATH, together with /favicon.ico.
      // Both are real files in public/ for one reason: this is a single-page
      // app whose catch-all answers unmatched paths with the HTML shell, so a
      // fetcher asking for /apple-touch-icon.png used to get 200 text/html —
      // an image request satisfied with a document, which is worse than the
      // 404 it expects. Naive fetchers that probe the root paths without
      // parsing the head are the ones this is for; browsers were always fine,
      // because the link tags here are enough for them.
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
    ],
  }),
  component: RootComponent,
})

/**
 * The /onboarding guard's whole decision, extracted out of the loader so the
 * three stages can be pinned without a browser (tests/root-onboarding-guard.test.ts).
 *
 * /onboarding is FIRST RUN, and stays that way: an account that already has a
 * workspace must not land back on the step it completed — in `account-ready`
 * (a workspace exists, no active number yet) just as in `ready`. Creating an
 * ADDITIONAL workspace is a different conversation and has its own in-shell
 * entry point (/workspaces/new) — see that route for the argument.
 *
 * `unassigned` is a stage the gateway never returns today (getDashboardState
 * resolves to no-organization / account-ready / ready); it counts as a
 * workspace existing only because it is, by construction, not
 * `no-organization`. The three stages the loader actually produces are pinned
 * in the test file.
 */
export function onboardingWorkspaceCreated(stage: DashboardState["stage"]): boolean {
  return stage !== "no-organization"
}

/**
 * The root's pathname guards as a pure decision, so they run against a held
 * snapshot as well as a fresh read (tests/root-guard.test.ts).
 *
 * The OAuth steps (`OAUTH_PAGES`) are never redirected: a person authorizing an
 * agent may have no workspace yet, and naming the first one is that page's job.
 *
 * /onboarding is FIRST RUN and stays that way (`onboardingWorkspaceCreated`
 * below). Creating an ADDITIONAL workspace is a different conversation with its
 * own in-shell entry point (/workspaces/new) — see that route for the argument.
 *
 * An account that cannot yet resolve what a route needs stays inside the app
 * chrome and lands on /numbers, whose empty state is the connect flow, rather
 * than a "gateway unreachable" card that would blame the wrong thing. What each
 * route needs lives in `lib/scope-requirements.ts`, shared with the sidebar so
 * the lock and the bounce cannot disagree.
 */
export function rootRedirect(pathname: string, state: RootState): "/onboarding" | "/" | "/numbers" | undefined {
  if (!state.ok || BEARER_LINK_PATHS.has(pathname) || OAUTH_PAGES.has(pathname)) return undefined
  const created = onboardingWorkspaceCreated(state.data.stage)
  if (!created && !PRE_WORKSPACE_ROUTES.has(pathname)) return "/onboarding"
  if (created && pathname === "/onboarding") return "/"
  if (state.data.stage !== "no-organization" && !requirementSatisfied(pathname, state.data)) return "/numbers"
  return undefined
}

function redirectFor(location: { pathname: string }, state: RootState): void {
  const to = rootRedirect(location.pathname, state)
  if (to) throw redirect({ to })
}

/** The setup window's timers while billing is on and the workspace has not subscribed; null otherwise. */
export function setupWindowFor(state: DashboardState): { window: SetupWindow; canManage: boolean } | null {
  if (!("billing" in state) || !state.billing) return null
  const resources =
    state.stage === "ready" ? state.scope.resources : state.stage === "account-ready" ? state.resources : null
  const window = setupWindowOf(resources?.account)
  if (resources?.account?.billingStatus !== "setup" && window.pauseReason !== "early_access_ended") return null
  return { window, canManage: state.billing.canManage }
}

/** Mail is written in the language the user last chose; a failed save changes nothing on screen. */
function rememberLocale(locale: Locale) {
  void rememberUserLocale({ data: { locale } }).catch(() => {})
}

/** Mail and agents write times in the zone stored here; a failed save changes nothing on screen. */
function rememberTimeZone(timeZone: string) {
  void rememberUserTimeZone({ data: { timeZone } }).catch(() => {})
}

/**
 * What wraps the page: the tenant chrome for a session with a workspace; else the bare page,
 * which still carries the step-up and backup-code sheets for a signed-in user, so a page
 * outside the chrome (approving an agent with no active workspace) can ask for a second factor.
 */
export function rootChrome(state: { ok: boolean; data?: { stage: string }; user?: unknown }, pathname: string): "tenant" | "signed-in" | "bare" {
  if (state.ok && state.data?.stage !== "no-organization" && !BEARER_LINK_PATHS.has(pathname) && !OAUTH_PAGES.has(pathname)) return "tenant"
  return state.user ? "signed-in" : "bare"
}

function RootComponent() {
  const state = Route.useLoaderData()
  const pathname = useLocation({ select: (l) => l.pathname })
  const paused = state.ok ? sendingPaused(state.data) : null
  const setupWindow = state.ok ? setupWindowFor(state.data) : null
  const chrome = rootChrome(state, pathname)
  const router = useRouter()
  const organizationId = state.user?.activeWorkspaceId
  // Held by the gateway, then the root reloads so the next page's banner agrees.
  const dismissAlert = async (alert: ProactiveAlert) => {
    const result = await dismissProactiveAlert({ data: { ...alertRef(alert), organizationId } })
    if (result.ok) void router.invalidate()
    // `false` from the gateway means it was already gone (cleared, or dismissed elsewhere): stays hidden.
    return result.ok
  }
  const alerts = state.ok && "alerts" in state.data ? (state.data.alerts ?? []) : []
  const canDismiss = state.ok && "canOperate" in state.data && state.data.canOperate
  const health = asksHealthData(state.healthData) && organizationId ? <HealthDataNotice viewer={state.healthData.viewer} organizationId={organizationId} /> : null
  const notice =
    paused || alerts.length || health ? (
      <>
        {paused ? <SendingNotice {...paused} heldMessages={state.heldMessages} /> : null}
        {alerts.length ? <ProactiveAlerts alerts={alerts} dismiss={canDismiss ? dismissAlert : null} /> : null}
        {health}
      </>
    ) : null
  useRootRefresh()
  useEffect(() => showRoot(state), [state])
  useEffect(() => watchUnhandledSignIn(window), [])
  const storedZone = state.user ? state.user.timeZone : undefined
  const detectZone = useCallback(
    (zone: string) => {
      if (storedZone !== undefined && storedZone !== zone) rememberTimeZone(zone)
    },
    [storedZone],
  )
  return (
    <LocaleProvider initial={state.locale} onChange={state.user ? rememberLocale : undefined}>
    <TimeZoneProvider initial={state.timeZone} onDetect={detectZone}>
    <SupportEmail.Provider value={state.deployment.supportEmail}>
    <ShownWorkspaceContext.Provider value={organizationId ?? null}>
    <StorageModeContext.Provider value={state.storageMode}>
    <ContractContext.Provider value={state.contract}>
    <RootDocument
      lanternExempt={LANTERN_EXEMPT_PATHS.has(pathname)}
      analytics={analyticsFor(pathname, state.analytics)}
    >
      {chrome === "tenant" ? (
        // Authenticated tenant context. The chrome wraps every state that has
        // an organization, including the one with no WABA yet: the user is
        // signed in, so they must be able to see who they are and sign out.
        <>
          <PageNotice.Provider value={notice}>
            <AppShell strip={setupWindow ? <SetupWindowStrip {...setupWindow} /> : null} />
          </PageNotice.Provider>
          <StepUpSheet />
          <BackupCodesSheet />
          <ContractDialog
            contract={state.contract}
            pathname={pathname}
            workspaces={state.user?.workspaces ?? []}
            refresh={() => invalidateRoutes(router, rootRouteId)}
          >
            <ActivationDialog />
          </ContractDialog>
          {state.copilot ? <CopilotWidget widget={state.copilot} /> : null}
        </>
      ) : (
        // Unauthenticated (or gateway-unreachable) root load: bare outlet so
        // the sign-in screen renders WITHOUT the app chrome around it.
        <>
          <Outlet />
          {chrome === "signed-in" ? (
            <>
              <StepUpSheet />
              <BackupCodesSheet />
            </>
          ) : null}
        </>
      )}
    </RootDocument>
    </ContractContext.Provider>
    </StorageModeContext.Provider>
    </ShownWorkspaceContext.Provider>
    </SupportEmail.Provider>
    </TimeZoneProvider>
    </LocaleProvider>
  )
}

/** Applies an explicit theme override before first paint. */
const THEME_BOOT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`

function RootDocument({
  children,
  lanternExempt,
  analytics,
}: Readonly<{
  children: ReactNode
  lanternExempt: boolean
  analytics: AnalyticsConfig | null
}>) {
  // An override changes what the browser chrome should show, and the metas'
  // own media queries cannot know about it.
  useEffect(() => syncThemeColor(), [])
  const { locale } = useLocale()
  const { skipToContent } = useMessages(shell)
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant from module code; no request data reaches it. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <HeadContent />
        <AnalyticsScripts analytics={analytics} />
        {/* Two metas, not head(): TanStack dedupes head meta by name, so a
            second theme-color entry there would be dropped. */}
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f9f8" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#070c0f" />
      </head>
      <body>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-background focus:text-foreground focus:border focus:border-ring focus:text-sm"
        >
          {skipToContent}
        </a>
        {/* Above the chrome and outside it: a navigation is an app-level
            event, and the pre-auth screens navigate too. */}
        <RouteProgress />
        {lanternExempt ? null : <CursorLight />}
        {children}
        <Toaster closeButton />
        <Scripts />
      </body>
    </html>
  )
}

/** Pre-auth brand surfaces — the silk owns the spectacle there. */
const LANTERN_EXEMPT_PATHS = new Set([...PUBLIC_PATHS, ...OAUTH_PAGES, "/invitations"])

/**
 * The lantern (see #cursor-light in app.css). The trailing lerp is what makes
 * it read as "lighting the way" rather than a cursor decoration. The rAF loop
 * parks itself while the light has caught up and the pointer is still.
 */
function CursorLight() {
  useEffect(() => {
    const el = document.getElementById("cursor-light")
    if (!el) return
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("(pointer: coarse)").matches
    ) {
      return
    }

    const HALF = 600 // half the element's 1200px box
    let targetX = 0
    let targetY = 0
    let x = 0
    let y = 0
    let raf = 0
    let running = false
    let lit = false

    const tick = () => {
      x += (targetX - x) * 0.08
      y += (targetY - y) * 0.08
      el.style.transform = `translate3d(${x - HALF}px, ${y - HALF}px, 0)`
      if (Math.abs(targetX - x) + Math.abs(targetY - y) < 0.5) {
        running = false
        return
      }
      raf = requestAnimationFrame(tick)
    }

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX
      targetY = e.clientY
      if (!lit) {
        lit = true
        x = targetX
        y = targetY
        el.style.opacity = "1"
      }
      if (!running) {
        running = true
        raf = requestAnimationFrame(tick)
      }
    }

    window.addEventListener("mousemove", onMove, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("mousemove", onMove)
    }
  }, [])

  return <div id="cursor-light" aria-hidden="true" />
}
