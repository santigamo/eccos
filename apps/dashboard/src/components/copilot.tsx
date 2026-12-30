import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { useLocale, useMessages } from "../i18n/context";
import { copilotReady, onCopilotReady, openCopilot, startCopilot } from "../lib/copilot";
import { useShownWorkspace } from "../lib/shown-workspace";
import { copilot } from "../messages/copilot";
import type { CopilotWidget as Widget } from "../server/copilot-widget";

/** Loads the Avisso widget for the signed-in user and keeps the copilot in the console's language. */
export function CopilotWidget({ widget }: { widget: Widget }) {
  const { locale } = useLocale();
  const { organizationId } = useShownWorkspace();
  useEffect(() => startCopilot(widget, locale, organizationId), [widget, locale, organizationId]);
  return null;
}

/** Opens the copilot where a Meta blocker stops the user; nothing until the widget is ready. `before` is decorative. */
export function CopilotEntry({ className, before }: { className: string; before?: string }) {
  const ready = useSyncExternalStore(onCopilotReady, copilotReady, () => false);
  const m = useMessages(copilot);
  if (!ready) return null;
  return (
    <>
      {before ? <span aria-hidden="true">{before}</span> : null}
      <button type="button" onClick={openCopilot} className={cn("cursor-pointer", className)}>
        {m.ask}
      </button>
    </>
  );
}
