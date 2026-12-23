import { isRedirect } from "@tanstack/react-router";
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
import { friendlyFailure } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { isHealthLimit } from "../../lib/health-data";
import { withStepUp } from "../../lib/step-up";
import { errors } from "../../messages/errors";
import { healthData } from "../../messages/health-data";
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

const PURGE_POLL_MS = 10_000;
/** One run of the gateway's five-minute cron, which goes on with whatever is left. */
export const PURGE_POLL_LIMIT_MS = 6 * 60_000;

/** The change being confirmed, fixed when the dialog opens: a reload under it alters neither. */
type Change = { mode: StorageModeView["mode"]; organizationId: string };

/**
 * Relay-only storage on or off. Everybody who sees Settings sees the mode; only
 * the owner gets the control. The root owns the value and re-reads it through `onChanged`.
 */
export function StorageModePanel({
  state,
  organizationId,
  onChanged,
}: {
  /** Null when the root could not read it. */
  state: StorageModeView | null;
  /** The workspace on screen: the server refuses the change once the session has moved to another. */
  organizationId: string;
  onChanged?: () => unknown;
}) {
  const m = useMessages(settings).storage;
  const [change, setChange] = useState<Change | null>(null);
  /** Why the deletion is no longer followed; null while it is. */
  const [stopped, setStopped] = useState<"limit" | "unread" | null>(null);
  const mode = state?.mode;
  const purging = state?.purge === "pending";
  const following = purging && stopped === null;

  // Already as asked: a change whose answer was lost, or one another owner made.
  useEffect(() => {
    if (mode && mode === change?.mode) setChange(null);
  }, [mode, change]);

  useEffect(() => {
    if (!purging) setStopped(null);
  }, [purging]);
  useEffect(() => {
    if (!following) return;
    const timer = setTimeout(() => setStopped("limit"), PURGE_POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [following]);
  usePoll(
    async () => {
      try {
        const res = await getStorageMode();
        if (!res.ok) setStopped("unread");
        else if (res.data.purge === "done") await onChanged?.();
      } catch (err) {
        if (isRedirect(err)) throw err;
        setStopped("unread");
      }
    },
    following,
    PURGE_POLL_MS,
  );
  const progress = !purging ? m.purged : stopped === null ? m.purging : stopped === "limit" ? m.purgeBackground : m.purgeUnread;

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
              {state.mode === "full" ? null : progress}
            </output>
            {purging && stopped ? (
              <Button type="button" variant="outline" onClick={() => setStopped(null)}>
                {m.checkAgain}
              </Button>
            ) : null}
            {state.canChange ? (
              <Button type="button" variant="outline" onClick={() => setChange({ mode: state.mode === "full" ? "relay" : "full", organizationId })}>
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
      {change ? <StorageModeDialog change={change} onClose={() => setChange(null)} onChanged={onChanged} /> : null}
    </SettingsSection>
  );
}

/** A call that threw: nothing is known of what it did. */
const NO_ANSWER: Failure = { ok: false, kind: "unreachable", error: "" };

function StorageModeDialog({
  change,
  onClose,
  onChanged,
}: {
  change: Change;
  onClose: () => void;
  onChanged?: () => unknown;
}) {
  const m = useMessages(settings).storage;
  const e = useMessages(errors);
  const { limit } = useMessages(healthData);
  const { mode, organizationId } = change;
  const turnOn = mode === "relay";
  /** What confirming does, read just before; null while it is being read. */
  const [preview, setPreview] = useState<StorageModeWarning | Failure | null>(null);
  const [saving, setSaving] = useState(false);
  /** Kept as what went wrong, worded at render so a language switch rewords it. */
  const [error, setError] = useState<Failure | null>(null);

  const check = useCallback(async () => {
    setPreview(null);
    try {
      const res = await previewStorageMode({ data: { organizationId } });
      setPreview(res.ok ? res.data : res);
    } catch (err) {
      if (!followSignIn(err)) setPreview(NO_ANSWER);
    }
  }, [organizationId]);
  useEffect(() => {
    if (turnOn) void check();
  }, [turnOn, check]);

  async function refused(failure: Failure) {
    setError(failure);
    // The mode may have changed before the answer was lost: the screen reads it again.
    if (failure.kind === "unreachable") await onChanged?.();
  }

  async function onConfirm() {
    setSaving(true);
    setError(null);
    try {
      const res = await withStepUp(() => setStorageMode({ data: change }));
      if (res.ok) {
        onClose();
        await onChanged?.();
      } else await refused(res);
    } catch (err) {
      if (!followSignIn(err)) await refused(NO_ANSWER);
    } finally {
      setSaving(false);
    }
  }

  const copy = turnOn ? m.on : m.off;
  const failed = preview && "ok" in preview ? preview : null;
  const known = preview && !("ok" in preview) ? preview : null;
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
      : [failed ? friendlyFailure(failed, m.on.checkFailed, e.failure) : m.on.checking];

  return (
    <AlertDialog open onOpenChange={(next) => (saving || next ? undefined : onClose())}>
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
          {error ? (isHealthLimit(error) ? limit.storage : friendlyFailure(error, m.failed, e.failure)) : null}
        </output>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>{m.cancel}</AlertDialogCancel>
          {failed?.kind === "unreachable" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void check()}>
              {m.retry}
            </Button>
          ) : failed ? null : (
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
