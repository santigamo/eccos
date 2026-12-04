import { useRouter } from "@tanstack/react-router";
import { useMessages } from "../../i18n/context";
import { invalidatePage } from "../../lib/invalidate";
import { conversations } from "../../messages/conversations";
import { type ErrorCopy, en as errorsEn } from "../../messages/errors/en";
import { errors } from "../../messages/errors";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { composerWindowOf, isSendKey, SERVICE_WINDOW_MS, type ReplyTarget } from "../../lib/conversations";
import { type FailureAction, failureCopy, sendTextFailureCopy } from "../../lib/failure";
import { FailureActionLink } from "../dashboard/failure-action";
import type { Result, SendTextResult } from "../../server/gateway";
import { sendText } from "../../server/gateway";
import { runSend, sendKeyed, type SendGate } from "../../lib/send-gate";
import type { SendTestPhone } from "../templates/send-test-sheet";
import { SendTemplateSheet } from "./send-template-sheet";

/** The server function the composer sends through, typed as the composer calls it. */
type SendText = (input: {
  data: {
    wabaId: string;
    phoneNumberId: string;
    to: string;
    text: string;
    idempotencyKey: string;
    replyToMessageId?: string;
  };
}) => Promise<Result<SendTextResult>>;

export type ReplyOutcome =
  | { sent: true }
  | { sent: false; title: string; detail: string; secondary: string | null; windowClosed: boolean; code?: string; action?: FailureAction };

/**
 * One reply, sent through `send`. A boundary failure keeps its own copy; a
 * refused send is named by its code. Meta's own sentence rides along only for
 * the two codes it explains better than the console does.
 */
export async function submitReply(
  send: SendText,
  target: { wabaId: string; phoneNumberId: string; waId: string; replyToMessageId?: string },
  text: string,
  gate: SendGate = { phase: "idle" },
  e: ErrorCopy = errorsEn,
): Promise<ReplyOutcome> {
  const { wabaId, phoneNumberId, waId, replyToMessageId } = target;
  const payload = { wabaId, phoneNumberId, to: waId, text, ...(replyToMessageId ? { replyToMessageId } : {}) };
  const result = await sendKeyed(gate, payload, (data) => send({ data }));
  if (!result.ok) {
    const copy = failureCopy(result, e.failure);
    return { sent: false, title: copy.title, detail: copy.detail, secondary: null, windowClosed: false };
  }
  if (result.data.ok) return { sent: true };
  const copy = sendTextFailureCopy(result.data.code, result.data.detail, e.send);
  const explained = result.data.code === "graph" || result.data.code === "window_closed";
  return {
    sent: false,
    title: copy.title,
    detail: copy.detail,
    secondary: explained ? result.data.detail : null,
    windowClosed: result.data.code === "window_closed",
    code: result.data.code,
    action: copy.action,
  };
}

const LABEL = "text-[11px] font-medium tracking-wider text-muted-foreground uppercase";

export interface ConversationComposerProps {
  wabaId: string;
  /** The customer's number, digits only. */
  waId: string;
  /** The number the thread is on: replies go out from it. */
  phoneNumberId: string;
  phones: SendTestPhone[];
  /** The customer's newest inbound message, or null when none was found. */
  lastInboundAt: number | null;
  now: number;
  /** The message the next free-text send replies to. */
  replyTo?: ReplyTarget | null;
  onClearReply?: () => void;
}

/**
 * The reply box at the foot of a thread. Only shown to a member who may send
 * (the page decides that). Inside the customer service window it is a text
 * box; outside it, free text is refused by WhatsApp, so the box gives way to
 * "Send a template".
 */
export function ConversationComposer({ lastInboundAt, now, replyTo, onClearReply, ...thread }: ConversationComposerProps) {
  const router = useRouter();
  const m = useMessages(conversations);
  const [refusedAt, setRefusedAt] = useState<number | null>(null);
  const clock = useWindowClock(lastInboundAt, now);
  const service = composerWindowOf(lastInboundAt, refusedAt, clock, m);
  const onSent = () => void invalidatePage(router);
  const onWindowClosed = () => {
    setRefusedAt(lastInboundAt);
    void invalidatePage(router);
  };
  if (!service.open) {
    return <TemplateOnlyReply label={service.label} onSent={onSent} {...thread} />;
  }
  return (
    <FreeTextReply
      label={service.label}
      onSent={onSent}
      onWindowClosed={onWindowClosed}
      replyTo={replyTo}
      onClearReply={onClearReply}
      {...thread}
    />
  );
}

/**
 * The time as the window clock reads it: `now` from the page, moved on by a
 * timer at the window's end, so an open window closes while the page is open.
 */
function useWindowClock(lastInboundAt: number | null, now: number): number {
  const [expired, setExpired] = useState(now);
  useEffect(() => {
    if (lastInboundAt === null) return;
    const left = lastInboundAt + SERVICE_WINDOW_MS - Date.now();
    if (left <= 0) return;
    // A little slack, so the timer never fires just short of the window's end.
    const timer = setTimeout(() => setExpired(Date.now()), left + 1000);
    return () => clearTimeout(timer);
  }, [lastInboundAt]);
  return Math.max(now, expired);
}

function FreeTextReply({
  label,
  wabaId,
  waId,
  phoneNumberId,
  onSent,
  onWindowClosed,
  replyTo,
  onClearReply,
}: Pick<ConversationComposerProps, "wabaId" | "waId" | "phoneNumberId" | "replyTo" | "onClearReply"> & {
  label: string;
  onSent: () => void;
  onWindowClosed: () => void;
}) {
  const m = useMessages(conversations).composer;
  const e = useMessages(errors);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<Extract<ReplyOutcome, { sent: false }> | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const gate = useRef<SendGate>({ phase: "idle" });

  // A new target is a new payload, so a send that succeeded for the last one no longer holds the gate.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of target matters, not its text
  useEffect(() => {
    if (gate.current.phase === "sent") gate.current.phase = "idle";
    if (replyTo) textarea.current?.focus();
  }, [replyTo?.id]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    await runSend(gate.current, async () => {
      setSending(true);
      setNotice(null);
      try {
        const target = { wabaId, phoneNumberId, waId, replyToMessageId: replyTo?.id };
        const outcome = await submitReply(sendText, target, body, gate.current, e);
        if (outcome.sent) {
          setText("");
          onClearReply?.();
          onSent();
        } else if (outcome.windowClosed) {
          onWindowClosed();
        } else {
          setNotice(outcome);
        }
        return outcome.sent;
      } finally {
        setSending(false);
        // The button this send was made from is disabled while it runs, which drops focus; the reply box takes it back.
        textarea.current?.focus();
      }
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  // Enter goes through the form's own submit, so both paths share one send.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!isSendKey({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing })) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-busy={sending}
      className="flex flex-col gap-2 border-t border-(--line) px-4 py-3"
    >
      <p className={`m-0 ${LABEL}`}>{label}</p>
      {replyTo ? (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 border-l-2 border-(--line-strong) pl-2 text-xs">
            <span className="block font-medium">{replyTo.sender}</span>
            <span className="block truncate text-muted-foreground">{replyTo.preview}</span>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={m.cancelReply} onClick={onClearReply}>
            <XIcon />
          </Button>
        </div>
      ) : null}
      <label htmlFor="conversation-reply" className="sr-only">
        {m.reply}
      </label>
      <Textarea
        id="conversation-reply"
        ref={textarea}
        value={text}
        readOnly={sending}
        placeholder={m.placeholder}
        onChange={(event) => {
          // New text is a new payload: only typing reopens the gate after a send.
          if (gate.current.phase === "sent") gate.current.phase = "idle";
          setText(event.target.value);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Mounted even when empty: a live region that fills up is announced, one that appears with its message is not reliably. */}
        <output aria-live="polite" aria-atomic="true" className="min-w-0 flex-1 text-sm">
          {notice ? (
            <span className="block border-l-2 border-destructive px-3 py-1">
              <span className="block text-destructive-foreground">{notice.title}</span>
              <span className="block text-muted-foreground">{notice.detail}</span>
              {notice.secondary ? (
                <span className="mt-1 block font-mono text-xs break-words text-muted-foreground">
                  {notice.secondary}
                </span>
              ) : null}
              <FailureActionLink action={notice.action} code={notice.code ?? null} wabaId={wabaId} phoneNumberId={phoneNumberId} />
            </span>
          ) : null}
        </output>
        <Button type="submit" disabled={sending || text.trim() === ""}>
          {sending ? m.sending : m.send}
        </Button>
      </div>
    </form>
  );
}

function TemplateOnlyReply({
  label,
  wabaId,
  waId,
  phoneNumberId,
  phones,
  onSent,
}: Pick<ConversationComposerProps, "wabaId" | "waId" | "phoneNumberId" | "phones"> & {
  label: string;
  onSent: () => void;
}) {
  const m = useMessages(conversations).composer;
  const [choosing, setChoosing] = useState(false);
  return (
    <div className="flex flex-col gap-3 border-t border-(--line) px-4 py-3">
      <p className={`m-0 ${LABEL}`}>{label}</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {m.templateOnly}
      </p>
      <Button type="button" className="w-fit self-start rounded-none" onClick={() => setChoosing(true)}>
        {m.sendTemplate}
      </Button>
      <SendTemplateSheet
        open={choosing}
        onOpenChange={setChoosing}
        wabaId={wabaId}
        waId={waId}
        phoneNumberId={phoneNumberId}
        phones={phones}
        onSent={onSent}
      />
    </div>
  );
}
