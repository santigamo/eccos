import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { useLocale, useMessages } from "../i18n/context";
import { copilotReady, onCopilotReady, openCopilot, startCopilot } from "../lib/copilot";
import { copilot } from "../messages/copilot";
import type { CopilotWidget as Widget } from "../server/copilot-widget";

/** Loads the Avisso widget for the signed-in user and keeps the copilot in the console's language. */
export function CopilotWidget({ widget }: { widget: Widget }) {
  const { locale } = useLocale();
  useEffect(() => startCopilot(widget, locale), [widget, locale]);
  return null;
}

/** Opens the copilot where a Meta blocker stops the user; nothing until the widget is ready. */
export function CopilotEntry({ className, before }: { className: string; before?: ReactNode }) {
  const ready = useSyncExternalStore(onCopilotReady, copilotReady, () => false);
  const m = useMessages(copilot);
  if (!ready) return null;
  return (
    <>
      {before}
      <button type="button" onClick={openCopilot} className={className}>
        {m.ask}
      </button>
    </>
  );
}
