import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMessages } from "../../i18n/context";
import { healthData } from "../../messages/health-data";
import { settings } from "../../messages/settings";
import { labelOf, LIMITED_CHOICES, RetentionSelect } from "./conversation-retention";
import { StepUpSheet } from "./step-up-sheet";

const RECOMMENDED = "30";

/** What answering yes means, with the history window it needs when the current one is over the limit. */
export function HealthDataDialog({
  needsWindow,
  saving,
  error,
  onConfirm,
  onClose,
}: {
  needsWindow: boolean;
  saving: boolean;
  error: string | null;
  /** `days` is null when the window stays as it is. */
  onConfirm: (days: number | null) => void;
  onClose: () => void;
}) {
  const all = useMessages(healthData);
  const m = all.dialog;
  const { retention } = useMessages(settings);
  const [window, setWindow] = useState(RECOMMENDED);
  const wording = (value: string) => {
    const label = labelOf(value, retention);
    return value === RECOMMENDED ? m.recommended(label) : label;
  };

  return (
    <Dialog
      open
      disablePointerDismissal={saving}
      onOpenChange={(next, details) => {
        if (next) return;
        if (saving && details.reason !== "close-press") details.cancel();
        else onClose();
      }}
    >
      <DialogContent>
        <DialogHeader className="pr-8">
          <DialogTitle>{m.title}</DialogTitle>
          <DialogDescription className="flex flex-col gap-1.5">
            {[all.notRegular, m.limit, m.twoFactor, m.disclaimer].map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </DialogDescription>
        </DialogHeader>
        {needsWindow ? (
          <div className="flex flex-col gap-3">
            <div>
              <RetentionSelect
                id="health-data-window"
                label={retention.label}
                value={window}
                choices={LIMITED_CHOICES}
                wording={wording}
                disabled={saving}
                onChange={setWindow}
              />
            </div>
            <Callout tone="warning">
              {retention.olderDeleted} {m.forGood}
            </Callout>
          </div>
        ) : null}
        <output aria-live="polite" aria-atomic="true" className="block text-xs text-destructive-foreground empty:hidden">
          {error}
        </output>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            {m.cancel}
          </Button>
          <Button
            type="button"
            variant={needsWindow ? "destructive" : "default"}
            disabled={saving}
            aria-busy={saving}
            onClick={() => onConfirm(needsWindow ? Number(window) : null)}
          >
            {saving ? all.panel.saving : needsWindow ? m.confirmDelete : m.confirm}
          </Button>
        </DialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </DialogContent>
    </Dialog>
  );
}
