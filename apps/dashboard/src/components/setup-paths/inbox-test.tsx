import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePoll } from "../../hooks/use-poll";
import { useLocale, useMessages, useTimeZone } from "../../i18n/context";
import { rich } from "../../lib/rich-text";
import { errors } from "../../messages/errors";
import { setup } from "../../messages/setup";
import { type FailureCopy, friendlyFailure, sendTextFailureCopy } from "../../lib/failure";
import { FailureActionLink } from "../dashboard/failure-action";
import { RelayNotice } from "../dashboard/relay-notice";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { useRelay } from "../../lib/storage-mode";
import {
  type Arrived,
  arrivedMessage,
  plusNumber,
  replyOutcome,
  type SendOutcome,
  shortTime,
} from "../../lib/setup-test";
import { getOutboundMessage, listConversations, sendText } from "../../server/gateway";
import { Callout } from "../ui/callout";
import { BackAction, TEXT_LINK, WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";
import { Stepper } from "../connect-wizard/stepper";
import type { Proof } from "./activation-paywall";
import { ChatPreview } from "./chat-preview";
import { SelfTestQr } from "./self-test-qr";
import { CLOCK } from "./use-latest-exchange";
import { Waiting } from "./waiting";

export type InboxTestProps = {
  wabaId: string;
  phoneNumberId: string;
  /** This number, as people read it. */
  phone: string;
  onBack: () => void;
  onSuccess: (proof: Proof) => void;
  now?: () => number;
};

/**
 * Path A (2.A1, 2.A1b): the operator texts their own number from another
 * phone, sees it arrive here, and answers it from here. Success is Meta's
 * delivered receipt for that reply.
 */
export function InboxTest({ wabaId, phoneNumberId, phone, onBack, onSuccess, now = Date.now }: InboxTestProps) {
  const m = useMessages(setup);
  const { locale } = useLocale();
  const zone = useTimeZone();
  const { meta } = useMessages(errors);
  const relay = useRelay();
  const [since] = useState(now);
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [sent, setSent] = useState<{ messageId: string; text: string; at: number } | null>(null);
  const [outcome, setOutcome] = useState<SendOutcome>({ state: "waiting" });

  usePoll(async () => {
    const res = await listConversations({ data: { wabaId, limit: 10 } });
    if (res.ok) setArrived(arrivedMessage(res.data.items, since));
  }, arrived === null && !relay);

  usePoll(async () => {
    if (!sent) return;
    const res = await getOutboundMessage({ data: { wabaId, messageId: sent.messageId } });
    if (!res.ok) return;
    const next = replyOutcome(res.data, meta);
    setOutcome(next);
    if (next.state === "delivered" && arrived) {
      onSuccess({
        title: plusNumber(arrived.waId),
        messages: [
          { key: "in", direction: "in", text: arrived.text, at: arrived.at },
          { key: "out", direction: "out", text: sent.text, at: next.at, delivered: true },
        ],
        note: rich(m.proof.delivered(plusNumber(arrived.waId), shortTime(next.at, locale, zone)), CLOCK),
      });
    }
  }, sent !== null && outcome.state === "waiting");

  // No conversation is stored to watch: the wait would never end.
  if (relay) {
    return (
      <WizardCard>
        <WizardHeading title={m.inbox.title} />
        <RelayNotice screen="test" />
        <WizardFooter>
          <BackAction onClick={onBack} />
        </WizardFooter>
      </WizardCard>
    );
  }

  if (!arrived) {
    return (
      <WizardCard>
        <WizardHeading title={m.inbox.title}>{m.inbox.intro}</WizardHeading>
        <div className="flex flex-col gap-7 sm:flex-row sm:items-start">
          <SelfTestQr phone={phone} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <ChatPreview title={m.inbox.chatTitle} to={phone} messages={[]} placeholder={m.inbox.chatPlaceholder} className="h-60" />
            <Waiting>
              <span className="font-semibold text-foreground">{m.inbox.waitingBold}</span> {m.inbox.waitingRest}
            </Waiting>
            <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">{m.selfTest.otherPhone}</p>
          </div>
        </div>
        <WizardFooter>
          <BackAction onClick={onBack} />
          <a href="/conversations" className={TEXT_LINK}>
            {m.inbox.skip}
          </a>
        </WizardFooter>
      </WizardCard>
    );
  }

  const from = plusNumber(arrived.waId);
  return (
    <WizardCard>
      <WizardHeading title={m.inbox.arrivedTitle}>{m.inbox.arrivedIntro}</WizardHeading>
      <div className="flex flex-col gap-7 sm:flex-row sm:items-start">
        <Stepper
          className="w-full shrink-0 sm:w-57"
          steps={[
            { key: "arrived", text: m.inbox.stepArrived, state: "done", aside: shortTime(arrived.at, locale, zone) },
            {
              key: "answer",
              text: m.inbox.stepAnswer,
              note: sent ? undefined : m.inbox.stepAnswerNote,
              state: sent ? "done" : "now",
              aside: sent ? shortTime(sent.at, locale, zone) : undefined,
            },
            { key: "reached", text: m.inbox.stepReached, state: sent ? "now" : "next" },
          ]}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <ChatPreview
            title={from}
            to={phone}
            messages={[
              { key: "in", direction: "in", text: arrived.text, at: arrived.at },
              ...(sent ? [{ key: "out", direction: "out" as const, text: sent.text, at: sent.at }] : []),
            ]}
            className="h-50"
          />
          {sent ? (
            outcome.state === "failed" ? (
              <Callout tone="error">{m.inbox.notDelivered(outcome.reason)}</Callout>
            ) : (
              <Waiting>{m.inbox.waitingConfirm}</Waiting>
            )
          ) : (
            <ReplyForm
              wabaId={wabaId}
              phoneNumberId={phoneNumberId}
              to={arrived.waId}
              onSent={(messageId, text) => setSent({ messageId, text, at: now() })}
            />
          )}
        </div>
      </div>
      <WizardFooter>
        <BackAction onClick={onBack} />
        <a href={`/conversations?waId=${encodeURIComponent(arrived.waId)}`} className={TEXT_LINK}>
          {m.inbox.fromInbox}
        </a>
      </WizardFooter>
    </WizardCard>
  );
}

/** The one reply, prefilled, sent through the composer's own server function and send gate. */
function ReplyForm({
  wabaId,
  phoneNumberId,
  to,
  onSent,
}: {
  wabaId: string;
  phoneNumberId: string;
  to: string;
  onSent: (messageId: string, text: string) => void;
}) {
  const m = useMessages(setup);
  const e = useMessages(errors);
  const [text, setText] = useState(m.sample.reply);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Pick<FailureCopy, "detail" | "action"> | null>(null);
  const gate = useRef<SendGate>({ phase: "idle" });

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await sendKeyed(gate.current, { wabaId, phoneNumberId, to, text: body, source: "console_test" as const }, (data) =>
        sendText({ data }),
      );
      if (!res.ok) setError({ detail: friendlyFailure(res, m.inbox.replyFailed, e.failure) });
      else if (!res.data.ok) setError(sendTextFailureCopy(res.data.code, null, e.send));
      else onSent(res.data.messageId, body);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void send(e)} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input
          aria-label={m.inbox.replyLabel}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-11 flex-1 bg-(--ghost-fill) px-3 text-sm md:text-sm"
        />
        <Button type="submit" disabled={busy || !text.trim()} className="h-11 px-4 text-[15px] leading-5 font-semibold">
          {m.inbox.sendReply}
        </Button>
      </div>
      {error ? (
        <Callout tone="error">
          {error.detail}
          <FailureActionLink action={error.action} wabaId={wabaId} phoneNumberId={phoneNumberId} />
        </Callout>
      ) : null}
      <p className="m-0 pt-1 text-[13px] leading-4.5 text-muted-foreground">{m.inbox.replyHint}</p>
    </form>
  );
}
