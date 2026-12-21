"use client"

import { useEffect, useState } from "react"
import { Link, useSearch } from "@tanstack/react-router"
import { ArrowRightIcon, SparklesIcon, XIcon } from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"
import { useMessages } from "@/i18n/context"
import { cn } from "@/lib/utils"
import { shell } from "@/messages/shell"

/** Hidden per viewer, like the setup companion: "I have seen this" is a fact about a person. */
const DISMISSED_KEY = "eccos:mcp-card-dismissed"

/**
 * The sidebar's invitation to run Eccos from an AI assistant over MCP; it opens /ai-agents.
 * The one accent glass panel in the shell: an emerald-to-teal wash and edge (`--glass-*`).
 * Its action is a ghost button, since the page under it owns the view's primary.
 */
export function NavMcp() {
  const { mcp: m, setup } = useMessages(shell)
  const { wabaId } = useSearch({ from: "__root__" })
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISSED_KEY) === "1") setDismissed(true)
    } catch {
      // Blocked storage: the card stays.
    }
  }, [])

  if (dismissed) return null

  function hide() {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1")
    } catch {
      // The session-local hide still worked.
    }
  }

  return (
    <section
      aria-label={m.label}
      className="in-data-[state=collapsed]:hidden flex shrink-0 flex-col border border-transparent bg-(image:--glass-wash) p-2.5 [border-image:var(--glass-edge)_1]"
    >
      <div className="flex items-start gap-1.5">
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center border border-(--tag-live-edge) bg-(--tint-live) text-ink"
        >
          <SparklesIcon className="size-3" />
        </span>
        <p className="m-0 min-w-0 flex-1 text-[13px] leading-5 font-semibold text-foreground">{m.title}</p>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={setup.hide}
          title={setup.hide}
          onClick={hide}
          className="-mt-2 -mr-2 text-muted-foreground"
        >
          <XIcon />
        </Button>
      </div>
      <p className="m-0 mt-1 text-[12px] leading-4 text-muted-foreground">{m.body}</p>
      <Link
        to="/ai-agents"
        search={{ wabaId }}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "group/door mt-2.5 w-full justify-between")}
      >
        {m.open}
        <ArrowRightIcon
          aria-hidden="true"
          className="transition-transform duration-200 ease-(--ease) group-hover/door:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
        />
      </Link>
    </section>
  )
}
