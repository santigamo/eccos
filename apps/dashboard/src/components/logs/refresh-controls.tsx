import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LiveRefresh } from "../../hooks/use-live-refresh";
import { useMessages } from "../../i18n/context";
import { type LogsCopy, logs } from "../../messages/logs";

/** Refresh and the live toggle, for a log page's header actions. */
export function RefreshControls(props: LiveRefresh) {
  return refreshControlsView(props, useMessages(logs).refresh);
}

/** The controls for one language's words; apart from the hook so a test can read the handlers off the tree. */
export function refreshControlsView({ live, setLive, refreshing, refresh }: LiveRefresh, m: LogsCopy["refresh"]) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={refresh}
        aria-busy={refreshing}
      >
        <RefreshCw
          aria-hidden="true"
          className={cn(refreshing && "motion-safe:animate-spin motion-reduce:opacity-40")}
        />
        {m.refresh}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={live}
        onClick={() => setLive(!live)}
        title={live ? m.updating : m.update}
        // Stacked on `hover:` too, or the outline variant's hover would repaint
        // the on state as off under the pointer.
        className="aria-pressed:border-(--tag-live-edge) aria-pressed:bg-(--tag-live-bg) aria-pressed:text-(color:--tag-live-ink) aria-pressed:hover:border-(--tag-live-edge) aria-pressed:hover:bg-(--tag-live-bg) aria-pressed:hover:text-(color:--tag-live-ink)"
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 border border-current", live ? "bg-current" : "opacity-60")}
        />
        {live ? m.liveOn : m.liveOff}
      </Button>
    </>
  );
}
