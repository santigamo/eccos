"use client"

import { Link, useLoaderData, useLocation, useSearch } from "@tanstack/react-router"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { NAV_MAIN, type NavGroup } from "./data"
import { useIdlePrefetch } from "@/hooks/use-idle-prefetch"
import { hasNumberScope, hasWabaScope } from "@/lib/scope-requirements"
import { rootRole } from "@/lib/root-role"
import { useMessages } from "@/i18n/context"
import { shell } from "@/messages/shell"

export function NavMain() {
  const { pathname } = useLocation()
  const { wabaId } = useSearch({ from: "__root__" })
  const root = useLoaderData({ from: "__root__" })
  // A route that cannot resolve its scope server-side is not a destination yet:
  // rendering it enabled would send the operator to a redirect, rendering it
  // disabled says why, and /numbers stays live as the way out. The two levels
  // come from the same module the root loader redirects from, so the sidebar
  // and the bounce can never disagree.
  const scope = root.ok ? root.data : null
  const hasNumber = scope !== null && hasNumberScope(scope)
  const hasWaba = scope !== null && hasWabaScope(scope)
  const role = rootRole(root)
  const canAdminister = role?.canAdminister ?? false
  useIdlePrefetch({ hasNumber, hasWaba, canAdminister }, wabaId)

  return (
    <>
      {NAV_MAIN.map((group) => (
        <NavGroupSection
          key={group.id}
          group={{ ...group, items: navItems(group, { canAdminister, billing: role?.billing ?? false }) }}
          pathname={pathname}
          wabaId={wabaId}
          hasNumber={hasNumber}
          hasWaba={hasWaba}
        />
      ))}
    </>
  )
}

/** The items a role sees: admin-only rows for `administer`, billing rows while billing is on. */
export function navItems(group: NavGroup, { canAdminister, billing }: { canAdminister: boolean; billing: boolean }) {
  return group.items.filter((item) => (canAdminister || !item.adminOnly) && (billing || !item.billingOnly))
}

/**
 * One group. The heading is the machine voice (Inter 11px uppercase, wide
 * tracking) and goes with the rail: in the collapsed sidebar the labels would
 * be text over a 48px column, so they hide and the icon rows stand alone.
 */
function NavGroupSection({
  group,
  pathname,
  wabaId,
  hasNumber,
  hasWaba,
}: {
  group: NavGroup
  pathname: string
  wabaId?: string
  hasNumber: boolean
  hasWaba: boolean
}) {
  const { nav } = useMessages(shell)
  return (
    <SidebarGroup className="py-0">
      {group.id === "overview" ? null : (
        <SidebarGroupLabel className="text-muted-foreground text-[11px] font-medium tracking-wider uppercase in-data-[state=collapsed]:hidden">
          {nav.groups[group.id]}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.25">
          {group.items.map((item) => {
            // A page's sub-pages (/templates/new, /broadcasts/$id) keep its row active.
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`))
            const locked =
              item.requires === "number"
                ? !hasNumber
                : item.requires === "waba"
                  ? !hasWaba
                  : false
            const label = nav.items[item.id]
            return (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  // Two levels, two remedies: a WABA-level page waits on the connection, a data-plane page on its number.
                  tooltip={locked ? nav.locked[item.requires === "waba" ? "waba" : "number"](label) : label}
                  isActive={isActive}
                  aria-disabled={locked || undefined}
                  className={locked ? "pointer-events-none opacity-40" : undefined}
                  render={
                    locked ? (
                      <span />
                    ) : (
                      <Link to={item.href} search={{ wabaId }} />
                    )
                  }
                >
                  {item.icon}
                  <span>{label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
