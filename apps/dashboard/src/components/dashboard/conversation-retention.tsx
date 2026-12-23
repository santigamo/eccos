import { isRedirect } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { setConversationRetention, type Result } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { useMessages } from "../../i18n/context";
import { errors, type ErrorCopy } from "../../messages/errors";
import { settings } from "../../messages/settings";
import type { SettingsCopy } from "../../messages/settings/en";
import { en as errorsEn } from "../../messages/errors/en";
import { withStepUp } from "../../lib/step-up";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MACHINE_CLASS, ERROR_CLASS } from "./plain-table";
import { SectionFrame, SettingsSection } from "./settings-section";

const KEEP_FOREVER = "forever";

/** The choices the control offers. `forever` is the default, and the stored
 * value when a workspace has never set one. */
export const RETENTION_CHOICES: ReadonlyArray<{ value: string; days: number | null }> = [
  { value: KEEP_FOREVER, days: null },
  { value: "30", days: 30 },
  { value: "90", days: 90 },
  { value: "365", days: 365 },
];

function choiceOf(days: number | null): string {
  return days === null ? KEEP_FOREVER : String(days);
}

function labelOf(value: string, m: SettingsCopy["retention"]): string {
  const days = RETENTION_CHOICES.find((item) => item.value === value)?.days;
  return days === undefined ? value : days === null ? m.forever : m.afterDays(days);
}

export type SaveOutcome = { ok: true } | { ok: false; error: string };

/**
 * Runs one save and reports how it ended. A call that never reaches the server
 * (a dropped connection) rejects rather than returning a Result, and is reported
 * here the same way, so the form always leaves its saving state with a message.
 * A sign-in redirect is rethrown for the root's net to follow.
 */
export async function saveRetentionChoice(
  choice: string,
  save: (days: number | null) => Promise<Result<number | null>>,
  failure: ErrorCopy["failure"] = errorsEn.failure,
): Promise<SaveOutcome> {
  try {
    const res = await save(choice === KEEP_FOREVER ? null : Number(choice));
    return res.ok ? { ok: true } : { ok: false, error: failureCopy(res, failure).detail };
  } catch (error) {
    if (isRedirect(error)) throw error;
    return {
      ok: false,
      error: failureCopy({ ok: false, kind: "unreachable", error: String(error) }, failure).detail,
    };
  }
}

/**
 * Conversation history retention for the workspace (eccos-yqbz.4).
 *
 * Router-free like the API keys panel: the route owns the value and re-reads
 * it through `onChanged`. The server requires `administer`, so a role without
 * it gets the refusal copy here instead of the control.
 */
export function ConversationRetentionPanel({
  retention,
  relay = false,
  onChanged,
}: {
  retention: Result<number | null>;
  /** The workspace is relay-only: the window has nothing to act on. */
  relay?: boolean;
  onChanged?: () => void;
}) {
  const m = useMessages(settings).retention;
  const e = useMessages(errors);
  const saved = retention.ok ? choiceOf(retention.data) : KEEP_FOREVER;
  const [choice, setChoice] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const outcome = await saveRetentionChoice(
        choice,
        (days) => withStepUp(() => setConversationRetention({ data: { days } })),
        e.failure,
      );
      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }
      onChanged?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection
      id="conversation-history"
      title={m.title}
      description={m.description}
    >
      <SectionFrame>
        {relay ? <p className="mt-0 mb-3 text-sm text-pretty text-muted-foreground">{m.inactive}</p> : null}
        {retention.ok ? (
          <form onSubmit={onSave} aria-busy={saving} className="flex flex-col gap-3">
            <div>
              <label htmlFor="conversation-retention" className={`mb-1 block ${MACHINE_CLASS}`}>
                {m.label}
              </label>
              <Select value={choice} onValueChange={(value) => setChoice(value ?? KEEP_FOREVER)}>
                <SelectTrigger id="conversation-retention" size="sm" className="w-full max-w-xs rounded-none">
                  <SelectValue>{labelOf(choice, m)}</SelectValue>
                </SelectTrigger>
                <SelectContent align="start">
                  {RETENTION_CHOICES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {labelOf(item.value, m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {choice !== KEEP_FOREVER ? (
                <p className="mt-1.5 mb-0 text-xs text-muted-foreground">
                  {m.olderDeleted}
                </p>
              ) : null}
            </div>
            <div>
              <Button
                type="submit"
                variant="outline"
                disabled={saving || choice === saved}
              >
                {saving ? m.saving : m.save}
              </Button>
            </div>
            {error ? (
              <output aria-live="polite" className={ERROR_CLASS}>
                {error}
              </output>
            ) : null}
          </form>
        ) : (
          <div>
            <span className={`block ${MACHINE_CLASS}`}>{failureCopy(retention, e.failure).title}</span>
            <p className="mt-1.5 mb-0 text-sm text-muted-foreground">
              {failureCopy(retention, e.failure).detail}
            </p>
          </div>
        )}
      </SectionFrame>
    </SettingsSection>
  );
}
