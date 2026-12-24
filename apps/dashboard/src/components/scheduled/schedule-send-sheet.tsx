import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ScheduledSend, ScheduleSendInput } from "@eccos/gateway-contract";
import { HEADER_MEDIA_DAYS, analyzeTemplate } from "@eccos/core/template-rules";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMessages, useTimeZone } from "../../i18n/context";
import { failureCopy } from "../../lib/failure";
import { capabilities } from "../../messages/capabilities";
import { errors } from "../../messages/errors";
import { scheduled } from "../../messages/scheduled";
import {
  DEFAULT_DELAY_MS,
  type When,
  consoleKey,
  instantOf,
  isSameSend,
  randomSuffix,
  recipientProblem,
  resolvedWhen,
  scheduleFailureCopy,
  shortWhen,
  tomorrowAtNine,
  whenProblem,
} from "../../lib/schedule-draft";
import { templateView } from "../../lib/template-view";
import { scheduleSend } from "../../server/gateway";
import { TemplateChoice } from "../conversations/send-template-sheet";
import { type FailureNotice, SendTestForm, type SendTestPayload, type SendTestPhone } from "../templates/send-test-sheet";
import { ScheduleWhen, type WhenDraft } from "./schedule-when";

type Outcome = { scheduled: ScheduledSend } | { failure: FailureNotice };

/** Typed input or a request in flight refuses backdrop and Escape; the X (`close-press`) always closes. */
export function refusesClose(state: { guarded: boolean; reason: string }): boolean {
  return state.guarded && state.reason !== "close-press";
}

const keyFor = (when: When, suffix: string) => consoleKey(resolvedWhen(when, instantOf(when)), suffix);

/**
 * "Schedule a send", in the task register: one approved template to one person at one
 * time, beside the list it lands in. Meta's examples are placeholders only, because the
 * recipient is a real person.
 */
export function ScheduleSendSheet({
  wabaId,
  phones,
  onOpenChange,
  onScheduled,
  onStale,
}: {
  wabaId: string;
  phones: SendTestPhone[];
  onOpenChange: (open: boolean) => void;
  onScheduled: (scheduled: ScheduledSend) => void;
  /** The list behind the sheet no longer holds every send: re-read it. */
  onStale: () => void;
}) {
  const m = useMessages(scheduled);
  const e = useMessages(errors);
  const refusals = useMessages(capabilities).bulkRefusal;
  const [now] = useState(() => new Date());
  const timeZone = useTimeZone();
  const [suffix] = useState(randomSuffix);
  const [draft, setDraft] = useState<WhenDraft>(() => {
    const when = tomorrowAtNine(now);
    return { when, delayMs: DEFAULT_DELAY_MS, key: keyFor(when, suffix) };
  });
  const [keyTyped, setKeyTyped] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // An answer that lands after the X belongs to no sheet: it must not close a reopened one.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const guarded = dirty || busy;
  const sendAt = instantOf(draft.when);
  const problem = whenProblem(sendAt, Date.now(), m, timeZone);

  // The key follows the time the send will go out at, until it is typed over.
  function change(next: WhenDraft) {
    const typed = keyTyped || next.key !== draft.key;
    setKeyTyped(typed);
    setDirty(true);
    setDraft(typed ? next : { ...next, key: keyFor(next.when, suffix) });
  }

  async function request(data: ScheduleSendInput): Promise<Outcome> {
    const template = `${data.templateName} (${data.languageCode})`;
    try {
      const result = await scheduleSend({ data });
      if (!result.ok) return { failure: failureCopy(result, e.failure) };
      if (result.data.ok) return { scheduled: result.data.scheduled };
      const { existing } = result.data;
      if (result.data.code === "key_exists" && existing) {
        // A retry whose first answer was lost finds its own send: that is success.
        if (isSameSend(existing, data)) return { scheduled: existing };
        onStale();
      }
      return { failure: scheduleFailureCopy({ ...result.data, phoneNumberId: data.phoneNumberId }, template, timeZone, m, refusals) };
    } catch {
      return {
        failure: { title: m.sheet.notScheduled, detail: m.sheet.couldNotComplete },
      };
    }
  }

  async function submit(payload: SendTestPayload): Promise<FailureNotice | null> {
    const at = instantOf(draft.when);
    const refused = recipientProblem(payload.to, m) ?? whenProblem(at, Date.now(), m, timeZone);
    if (refused !== null || at === null) return { title: m.sheet.notScheduled, detail: refused ?? "" };
    const { headerMedia } = payload;
    if (headerMedia && "id" in headerMedia && at + draft.delayMs > Date.now() + HEADER_MEDIA_DAYS * 86_400_000) {
      return { title: m.sheet.notScheduled, detail: m.sheet.fileTooEarly(HEADER_MEDIA_DAYS) };
    }
    setBusy(true);
    const outcome = await request({ ...payload, key: draft.key, sendAt: at, expiresAt: at + draft.delayMs });
    if (!mounted.current) {
      if ("scheduled" in outcome) {
        toast(m.scheduledFor(shortWhen(outcome.scheduled.sendAt, timeZone, m.locale)));
        onStale();
      } else {
        toast.warning(outcome.failure.title, { description: outcome.failure.detail });
      }
      return null;
    }
    setBusy(false);
    if ("failure" in outcome) return outcome.failure;
    onScheduled(outcome.scheduled);
    return null;
  }

  return (
    <Sheet
      open
      disablePointerDismissal={guarded}
      onOpenChange={(next, details) => {
        if (!next && refusesClose({ guarded, reason: details.reason })) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-1.5">
          <SheetTitle className="text-lg font-semibold tracking-[-0.01em]">{m.sheet.title}</SheetTitle>
          <SheetDescription>{m.sheet.description}</SheetDescription>
        </SheetHeader>
        <TemplateChoice wabaId={wabaId} emptyDescription={m.sheet.emptyTemplates}>
          {(chosen, back) => (
            <div className="flex flex-col gap-4" onInput={() => setDirty(true)}>
              <p className="m-0 flex flex-wrap items-center gap-2.5 border-b border-(--line) px-4 pb-4">
                <span className="font-mono text-xs break-all text-foreground">
                  {chosen.name} {"·"} {chosen.language}
                </span>
                <button
                  type="button"
                  className="cursor-pointer text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  onClick={back}
                >
                  {m.sheet.changeTemplate}
                </button>
              </p>
              <SendTestForm
                key={`${chosen.name}:${chosen.language}`}
                wabaId={wabaId}
                templateName={chosen.name ?? ""}
                languageCode={chosen.language ?? ""}
                sendability={analyzeTemplate(chosen)}
                phones={phones}
                view={templateView(chosen)}
                schedule={{
                  label: sendAt !== null && problem === null ? m.sheet.submitFor(shortWhen(sendAt, timeZone, m.locale)) : m.sheet.submit,
                  submit,
                  fields: (
                    <ScheduleWhen
                      draft={draft}
                      onChange={change}
                      sendAt={sendAt}
                      problem={problem}
                      now={now}
                      timeZone={timeZone}
                    />
                  ),
                }}
              />
            </div>
          )}
        </TemplateChoice>
      </SheetContent>
    </Sheet>
  );
}
