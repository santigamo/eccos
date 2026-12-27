import { isRedirect } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { HEALTH_DATA_MAX_DAYS } from "@eccos/gateway-contract/health-data";
import { setConversationRetention, type Result } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { isHealthLimit } from "../../lib/health-data";
import { useMessages } from "../../i18n/context";
import { errors, type ErrorCopy } from "../../messages/errors";
import { healthData } from "../../messages/health-data";
import { en as healthDataEn } from "../../messages/health-data/en";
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
export const RETENTION_CHOICES: ReadonlyArray<{ value: string; days: number | null; years?: number }> = [
  { value: KEEP_FOREVER, days: null },
  { value: "30", days: 30 },
  { value: "60", days: 60 },
  { value: "90", days: 90 },
  { value: "365", days: 365 },
  { value: "730", days: 730, years: 2 },
  { value: "1825", days: 1825, years: 5 },
  { value: "3650", days: 3650, years: 10 },
];

/** What a workspace that handles health data may choose. */
export const LIMITED_CHOICES = RETENTION_CHOICES.filter(({ days }) => days !== null && days <= HEALTH_DATA_MAX_DAYS);

function choiceOf(days: number | null): string {
  return days === null ? KEEP_FOREVER : String(days);
}

export function labelOf(value: string, m: SettingsCopy["retention"]): string {
  const choice = RETENTION_CHOICES.find((item) => item.value === value);
  if (!choice) return value;
  if (choice.days === null) return m.forever;
  return choice.years ? m.afterYears(choice.years) : m.afterDays(choice.days);
}

/** The window picker, shared with the health data dialog. */
export function RetentionSelect({
  id,
  label,
  value,
  choices,
  wording,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  choices: ReadonlyArray<{ value: string }>;
  wording: (value: string) => string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <label htmlFor={id} className={`mb-1 block ${MACHINE_CLASS}`}>
        {label}
      </label>
      <Select value={value} disabled={disabled} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} size="sm" className="w-full max-w-xs rounded-none">
          <SelectValue>{wording(value)}</SelectValue>
        </SelectTrigger>
        <SelectContent align="start">
          {choices.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {wording(item.value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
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
  limit: string = healthDataEn.limit.window,
): Promise<SaveOutcome> {
  try {
    const res = await save(choice === KEEP_FOREVER ? null : Number(choice));
    if (res.ok) return { ok: true };
    return { ok: false, error: isHealthLimit(res) ? limit : failureCopy(res, failure).detail };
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
  organizationId,
  relay = false,
  limited = false,
  onChanged,
}: {
  retention: Result<number | null>;
  /** The workspace on screen: the server refuses the window once the session has moved to another. */
  organizationId: string;
  /** The workspace is relay-only: the window has nothing to act on. */
  relay?: boolean;
  /** The workspace handles health data: only the windows its limit allows. */
  limited?: boolean;
  onChanged?: () => void;
}) {
  const m = useMessages(settings).retention;
  const limit = useMessages(healthData).limit.window;
  const e = useMessages(errors);
  const saved = retention.ok ? choiceOf(retention.data) : KEEP_FOREVER;
  const [choice, setChoice] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The health data answer changes the window too.
  useEffect(() => setChoice(saved), [saved]);

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const outcome = await saveRetentionChoice(
        choice,
        (days) => withStepUp(() => setConversationRetention({ data: { days, organizationId } })),
        e.failure,
        limit,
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
        {limited ? <p className="mt-0 mb-3 text-sm text-pretty text-muted-foreground">{limit}</p> : null}
        {retention.ok ? (
          <form onSubmit={onSave} aria-busy={saving} className="flex flex-col gap-3">
            <div>
              <RetentionSelect
                id="conversation-retention"
                label={m.label}
                value={choice}
                choices={limited ? LIMITED_CHOICES : RETENTION_CHOICES}
                wording={(value) => labelOf(value, m)}
                onChange={setChoice}
              />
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
