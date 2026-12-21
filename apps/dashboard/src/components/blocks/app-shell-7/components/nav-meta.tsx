"use client"

import { useLoaderData } from "@tanstack/react-router"
import { BriefcaseBusinessIcon, ExternalLinkIcon, LayoutGridIcon } from "lucide-react"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { useMessages } from "@/i18n/context"
import { META_BUSINESS_SETTINGS, whatsappManagerUrl } from "@/lib/meta-links"
import { hasWabaScope } from "@/lib/scope-requirements"
import { shell } from "@/messages/shell"
import { NewTabAnchor } from "@/ui"

/**
 * Doors into Meta's consoles, opened in a new tab; WhatsApp Manager opens on the selected WABA.
 * Hidden until the workspace has a WhatsApp account: before that the connect flow links to the
 * exact Meta screen each check needs, and a generic door only distracts.
 */
export function NavMeta() {
  const { meta } = useMessages(shell).nav
  const root = useLoaderData({ from: "__root__" })
  if (!root.ok || !hasWabaScope(root.data)) return null
  const scope = root.ok && root.data.stage === "ready" ? root.data.scope : null
  const wabaId = scope?.selectedWabaId
  const links = [
    { href: whatsappManagerUrl(wabaId), label: meta.manager, icon: <LayoutGridIcon aria-hidden="true" /> },
    { href: META_BUSINESS_SETTINGS, label: meta.businessSettings, icon: <BriefcaseBusinessIcon aria-hidden="true" /> },
  ]

  return (
    <SidebarGroup className="py-0">
      <SidebarGroupLabel className="text-muted-foreground text-[11px] font-medium tracking-wider uppercase in-data-[state=collapsed]:hidden">
        {meta.group}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.25">
          {links.map((link) => (
            <SidebarMenuItem key={link.href}>
              <SidebarMenuButton tooltip={link.label} render={<NewTabAnchor href={link.href} />}>
                {link.icon}
                <span className="truncate">{link.label}</span>
                <ExternalLinkIcon aria-hidden="true" className="ml-auto opacity-60" />
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
