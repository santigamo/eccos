import { useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { usePoll } from "../../hooks/use-poll";
import { useMessages } from "../../i18n/context";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { withStepUp } from "../../lib/step-up";
import { errors } from "../../messages/errors";
import { settings } from "../../messages/settings";
import {
  type Failure,
  getStorageMode,
  previewStorageMode,
  setStorageMode,
  type StorageModeView,
  type StorageModeWarning,
} from "../../server/gateway";
import { ERROR_CLASS, MACHINE_CLASS } from "./plain-table";
import { SectionFrame, SettingsSection } from "./settings-section";
import { StepUpSheet } from "./step-up-sheet";

const PURGE_POLL_MS = 5_000;

/**
 * Relay-only storage on or off. Everybody who sees Settings sees the mode; only
 * the owner gets the control. The root owns the value and re-reads it through `onChanged`.
 */
export function StorageModePanel({
  state,
  onChanged,
}: {
  /** Null when the root could not read it. */
  state: StorageModeView | null;
  onChanged?: () => unknown;
}) {
  const m = useMessages(settings).storage;
  const [confirming, setConfirming] = useState(false);
  const purging = state?.purge === "pending";

  usePoll(
    async () => {
      const res = await getStorageMode();
      if (res.ok && res.data.purge === "done") await onChanged?.();
    },
    purging,
    PURGE_POLL_MS,
  );

  return (
    <SettingsSection id="message-storage" title={m.title} description={m.description}>
      <SectionFrame>
        {state ? (
          <div className="flex flex-col items-start gap-3">
            <div>
              <span className={`mb-1 block ${MACHINE_CLASS}`}>{m.mode}</span>
              <p className="m-0 text-sm text-foreground">{m.modes[state.mode]}</p>
              <p className="mt-1.5 mb-0 max-w-prose text-sm text-pretty text-muted-foreground">{m.detail[state.mode]}</p>
            </div>
            <output aria-live="polite" className="block text-sm text-pretty text-muted-foreground">
              {state.mode === "full" ? null : purging ? m.purging : m.purged}
            </output>
            {state.canChange ? (
              <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
                {state.mode === "full" ? m.turnOn : m.turnOff}
              </Button>
            ) : (
              <p className="m-0 text-xs text-muted-foreground">{m.ownerOnly}</p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="m-0 text-sm text-muted-foreground">{m.unreadable}</p>
            <Button type="button" variant="outline" onClick={() => void onChanged?.()}>
              {m.retry}
            </Button>
          </div>
        )}
      </SectionFrame>
      {confirming && state ? (
        <StorageModeDialog turnOn={state.mode === "full"} onOpenChange={setConfirming} onChanged={onChanged} />
      ) : null}
    </SettingsSection>
  );
}

/** What confirming does, read just before: null while it is being read, a failure when it could not be. */
type Preview = StorageModeWarning | "failed" | null;

function StorageModeDialog({
  turnOn,
  onOpenChange,
  onChanged,
}: {
  turnOn: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => unknown;
}) {
  const m = useMessages(settings).storage;
  const e = useMessages(errors);
  const [preview, setPreview] = useState<Preview>(null);
  const [saving, setSaving] = useState(false);
  /** Kept as what went wrong, worded at render so a language switch rewords it. */
  const [error, setError] = useState<Failure | "retry" | null>(null);

  const check = useCallback(async () => {
    setPreview(null);
    try {
      const res = await previewStorageMode();
      setPreview(res.ok ? res.data : "failed");
    } catch (err) {
      if (!followSignIn(err)) setPreview("failed");
    }
  }, []);
  useEffect(() => {
    if (turnOn) void check();
  }, [turnOn, check]);

  async function onConfirm() {
    setSaving(true);
    setError(null);
    try {
      const res = await withStepUp(() => setStorageMode({ data: { mode: turnOn ? "relay" : "full" } }));
      if (!res.ok) setError(res.kind === "unreachable" ? "retry" : res);
      else {
        onOpenChange(false);
        await onChanged?.();
      }
    } catch (err) {
      if (!followSignIn(err)) setError("retry");
    } finally {
      setSaving(false);
    }
  }

  const copy = turnOn ? m.on : m.off;
  const known = preview !== null && preview !== "failed" ? preview : null;
  const lines = !turnOn
    ? [m.off.stores, m.off.gone]
    : known
      ? [
          m.on.deleted,
          m.on.stops(known.scheduledSends, known.runningBroadcasts),
          m.on.meanwhile,
          known.noWebhook ? m.on.stillSends : m.on.still,
          m.on.reconnect,
        ]
      : [preview === null ? m.on.checking : m.on.checkFailed];

  return (
    <AlertDialog open onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-1.5">
            {lines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {known?.noWebhook ? <Callout tone="warning">{m.on.noWebhook}</Callout> : null}
        <output aria-live="polite" aria-atomic="true" className={error ? ERROR_CLASS : undefined}>
          {error === null ? null : error === "retry" ? m.failed : failureCopy(error, e.failure).detail}
        </output>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>{m.cancel}</AlertDialogCancel>
          {turnOn && preview === "failed" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void check()}>
              {m.retry}
            </Button>
          ) : (
            <AlertDialogAction
              type="button"
              variant={turnOn ? "destructive" : "default"}
              onClick={onConfirm}
              aria-busy={saving}
              disabled={saving || (turnOn && !known)}
            >
              {saving ? copy.saving : copy.confirm}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
        {/* Nested: step-up for this write opens inside this surface. */}
        <StepUpSheet />
      </AlertDialogContent>
    </AlertDialog>
  );
}
