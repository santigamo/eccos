import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMessages } from "../../i18n/context";
import { DELAYS, dayBounds, delayLabel, dstNote, longDay, type When, zoneName } from "../../lib/schedule-draft";
import { scheduled } from "../../messages/scheduled";
import { utcInstant } from "../../lib/send-at";
import { IDENTITY_TIER, MACHINE_CLASS } from "../dashboard/plain-table";
import { LABEL } from "../templates/send-test-sheet";

const CHANGE = "shrink-0 cursor-pointer text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground";

export interface WhenDraft {
  when: When;
  delayMs: number;
  key: string;
}

/**
 * The schedule sheet's "When" group: day and time in the viewer's zone, read back with the
 * zone named and the UTC instant, then the expiry and the key as one-line values.
 */
export function ScheduleWhen({
  draft,
  onChange,
  sendAt,
  problem,
  now,
  timeZone,
}: {
  draft: WhenDraft;
  onChange: (draft: WhenDraft) => void;
  sendAt: number | null;
  problem: string | null;
  now: Date;
  timeZone: string;
}) {
  const messages = useMessages(scheduled);
  const m = messages.when;
  const [editing, setEditing] = useState<{ delay: boolean; key: boolean }>({ delay: false, key: false });
  const bounds = dayBounds(now);
  const delayName = delayLabel(draft.delayMs, messages);
  const note = dstNote(draft.when, sendAt, timeZone, messages);
  const setWhen = (patch: Partial<When>) => onChange({ ...draft, when: { ...draft.when, ...patch } });

  return (
    <div className="flex flex-col gap-3.5">
      <h3 className="m-0 text-sm font-semibold text-foreground">{m.heading}</h3>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="schedule-day" className={LABEL}>
            {m.day}
          </label>
          <Input
            id="schedule-day"
            type="date"
            required
            min={bounds.min}
            max={bounds.max}
            className="font-mono"
            value={draft.when.day}
            onChange={(event) => setWhen({ day: event.target.value })}
          />
        </div>
        <div className="w-32 shrink-0">
          <label htmlFor="schedule-time" className={LABEL}>
            {m.time}
          </label>
          <Input
            id="schedule-time"
            type="time"
            required
            className="font-mono"
            value={draft.when.time}
            onChange={(event) => setWhen({ time: event.target.value })}
          />
        </div>
      </div>

      <div aria-live="polite" className="border border-(--line) bg-background px-3 py-2.5">
        {problem ? (
          <p className="m-0 text-sm text-destructive-foreground">{problem}</p>
        ) : sendAt !== null ? (
          <>
            <p className={`m-0 ${IDENTITY_TIER}`}>
              {longDay(sendAt, undefined, messages.locale)} <span className="font-normal text-muted-foreground">{zoneName(timeZone, messages)}</span>
            </p>
            <p className="m-0 font-mono text-xs text-muted-foreground">{utcInstant(sendAt)}</p>
            {note ? <p className="m-0 mt-1 text-xs text-warning-foreground">{note}</p> : null}
          </>
        ) : null}
      </div>

      <div className="flex flex-col border-y border-(--line)">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex min-w-0 flex-1 items-center">
            <span className={`w-23 shrink-0 ${MACHINE_CLASS}`}>{m.ifDelayed}</span>
            {editing.delay ? (
              <Select
                value={String(draft.delayMs)}
                onValueChange={(value) => onChange({ ...draft, delayMs: Number(value) })}
              >
                <SelectTrigger id="schedule-delay" size="sm" aria-label={m.ifDelayed} className="w-full rounded-none">
                  <SelectValue>{m.notSentAfter(delayName)}</SelectValue>
                </SelectTrigger>
                <SelectContent align="start">
                  {DELAYS.map((delay, index) => (
                    <SelectItem key={delay.ms} value={String(delay.ms)}>
                      {m.notSentAfter(m.delays[index] ?? delay.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="text-sm text-foreground">{m.notSentAfter(delayName)}</span>
            )}
          </div>
          {editing.delay ? null : (
            <button type="button" className={CHANGE} onClick={() => setEditing({ ...editing, delay: true })}>
              {m.change}
            </button>
          )}
        </div>
        {editing.delay ? (
          <p className="m-0 pb-2.5 text-xs text-muted-foreground">{m.delayNote}</p>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-(--line) py-2.5">
          <div className="flex min-w-0 flex-1 items-center">
            <label htmlFor="schedule-key" className={`w-23 shrink-0 ${MACHINE_CLASS}`}>
              {m.key}
            </label>
            {editing.key ? (
              <Input
                id="schedule-key"
                required
                autoComplete="off"
                maxLength={128}
                pattern="[A-Za-z0-9._:\-]{1,128}"
                title={m.keyTitle}
                className="font-mono"
                value={draft.key}
                onChange={(event) => onChange({ ...draft, key: event.target.value })}
              />
            ) : (
              <span className="font-mono text-xs break-all text-foreground">{draft.key}</span>
            )}
          </div>
          {editing.key ? null : (
            <button type="button" className={CHANGE} onClick={() => setEditing({ ...editing, key: true })}>
              {m.change}
            </button>
          )}
        </div>
        {editing.key ? (
          <p className="m-0 pb-2.5 text-xs text-pretty text-muted-foreground">{m.keyNote}</p>
        ) : null}
      </div>
    </div>
  );
}
