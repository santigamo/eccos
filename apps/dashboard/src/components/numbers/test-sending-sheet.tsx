import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { AccountPhoneResource, AccountWabaResource } from "@eccos/gateway-contract";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePoll } from "../../hooks/use-poll";
import {
  type CheckResult,
  type TestWaits,
  BLOCK_CODES,
  checkResult,
  TEST_WAITS,
  testMessage,
} from "../../lib/capabilities";
import { type FailureCopy, friendlyFailure, knownMetaError, sendTextFailureCopy } from "../../lib/failure";
import { FailureActionLink } from "../dashboard/failure-action";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { useRelay } from "../../lib/storage-mode";
import { type Arrived, codedArrival, plusNumber, refusedSendCode, replyOutcome, TEST_REPLY, waLink } from "../../lib/setup-test";
import { getOutboundMessage, listInbound, listOutbound, sendText } from "../../server/gateway";
import { Stepper } from "../connect-wizard/stepper";
import { refusesClose } from "../logs/retry-failed-sheet";
import { QrCode } from "../dashboard/qr-code";
import { RelayNotice } from "../dashboard/relay-notice";
import { CopyLink } from "../setup-paths/self-test-qr";
import { Waiting } from "../setup-paths/waiting";
import { Callout } from "../ui/callout";
import { INLINE_LINK } from "../../ui";
import { BlockedResult, VerifiedResult } from "./check-result";
import { useMessages } from "../../i18n/context";
import { capabilities } from "../../messages/capabilities";
import { errors } from "../../messages/errors";
import { testSending } from "../../messages/test-sending";

type Waba = Pick<AccountWabaResource, "wabaId" | "status" | "readiness" | "capabilities" | "ownerBusiness">;
type Phone = Pick<AccountPhoneResource, "phoneNumberId" | "displayPhoneNumber">;

/**
 * Test sending, a task sheet on /numbers (`?test=<phoneNumberId>`): a message from another
 * phone, one reply the operator sends, and Meta's delivered receipt for it.
 */
export function TestSendingSheet({
  waba,
  phone,
  onOpenChange,
  onSettled,
}: {
  waba: Waba;
  phone: Phone;
  onOpenChange: (open: boolean) => void;
  /** The number's state changed: re-read it. */
  onSettled: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const description = useRef<HTMLParagraphElement>(null);
  const m = useMessages(testSending);
  return (
    <Sheet
      open
      disablePointerDismissal={busy}
      onOpenChange={(next, details) => {
        if (!next && refusesClose({ submitting: busy, reason: details.reason })) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <SheetContent side="right" initialFocus={description} className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-2 px-6 pt-6">
          <p className="m-0 font-mono text-xs text-muted-foreground">{phone.displayPhoneNumber}</p>
          <SheetTitle className="text-lg font-semibold">{m.title}</SheetTitle>
          <SheetDescription ref={description} tabIndex={-1} className="text-sm outline-none">{m.description}</SheetDescription>
        </SheetHeader>
        <div className="px-6 pb-6">
          <SendCheck
            waba={waba}
            phone={phone}
            onBusyChange={setBusy}
            onDone={() => onOpenChange(false)}
            onSettled={onSettled}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** The sheet's body: the fix when the number is blocked, otherwise a test run. */
export function SendCheck({
  waba,
  phone,
  onBusyChange,
  onDone,
  onSettled,
  waits = TEST_WAITS,
}: {
  waba: Waba;
  phone: Phone;
  onBusyChange?: (busy: boolean) => void;
  onDone: () => void;
  onSettled?: () => void;
  waits?: TestWaits;
}) {
  const { send } = waba.capabilities;
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<CheckResult>(
    send.status === "blocked" ? { state: "blocked", code: send.blockCode ?? "" } : { state: "waiting" },
  );

  function settle(next: CheckResult) {
    setResult(next);
    onSettled?.();
  }

  if (result.state === "verified") return <VerifiedResult waba={waba} onDone={onDone} />;
  if (result.state === "blocked") {
    return (
      <BlockedResult
        code={result.code || null}
        owner={waba.ownerBusiness}
        onRetest={() => {
          setRun((n) => n + 1);
          setResult({ state: "waiting" });
        }}
      />
    );
  }
  return (
    <TestRun
      key={run}
      wabaId={waba.wabaId}
      phone={phone}
      waits={waits}
      onBusyChange={onBusyChange}
      onResult={settle}
      onRestart={() => setRun((n) => n + 1)}
    />
  );
}

function TestRun({
  wabaId,
  phone,
  waits,
  onBusyChange,
  onResult,
  onRestart,
  now = Date.now,
}: {
  wabaId: string;
  phone: Phone;
  waits: TestWaits;
  onBusyChange?: (busy: boolean) => void;
  onResult: (result: CheckResult) => void;
  onRestart: () => void;
  now?: () => number;
}) {
  const m = useMessages(testSending);
  const { stalled: stalledLine } = useMessages(capabilities);
  const { send: sendCopy, meta: metaCopy } = useMessages(errors);
  const relay = useRelay();
  const [since] = useState(now);
  const [message] = useState(() => testMessage());
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [stalled, setStalled] = useState<keyof TestWaits | null>(null);
  const gate = useRef<SendGate>({ phase: "idle" });
  const waitingFor = !arrived ? "arrival" : sent && !failure ? "delivery" : null;
  // A timeout belongs to the wait it ran out on; a read that lands after it moves on.
  const timedOut = waitingFor !== null && stalled === waitingFor;

  useEffect(() => {
    if (!waitingFor) return;
    const timer = setTimeout(() => setStalled(waitingFor), waits[waitingFor]);
    return () => clearTimeout(timer);
  }, [waitingFor, waits]);

  usePoll(async () => {
    const res = await listInbound({ data: { wabaId, type: "reply", limit: 50 } });
    if (res.ok) setArrived(codedArrival(res.data, phone.phoneNumberId, since, message));
  }, waitingFor === "arrival" && !timedOut && !relay);

  usePoll(async () => {
    if (!sent) return;
    const res = await getOutboundMessage({ data: { wabaId, messageId: sent } });
    if (!res.ok) return;
    const result = checkResult(replyOutcome(res.data, metaCopy));
    if (result.state === "failed") setFailure({ detail: m.delivered.refused(result.reason) });
    else if (result.state !== "waiting") onResult(result);
  }, waitingFor === "delivery" && !timedOut);

  /** Back to Send reply, under a new key: the earlier send stays as it is. */
  function replyAgain() {
    gate.current = { phase: "idle" };
    setSent(null);
    setFailure(null);
    setStalled(null);
  }

  async function reply() {
    if (!arrived || busy) return;
    const clicked = now();
    setBusy(true);
    onBusyChange?.(true);
    setFailure(null);
    try {
      const payload = { wabaId, phoneNumberId: phone.phoneNumberId, to: arrived.waId, text: TEST_REPLY, source: "console_test" as const };
      const res = await sendKeyed(gate.current, payload, (data) => sendText({ data }));
      if (!res.ok) return setFailure({ detail: friendlyFailure(res, m.reply.failed) });
      if (res.data.ok) return setSent(res.data.messageId);
      let code: string | null = null;
      if (res.data.code === "graph") {
        const rows = await listOutbound({ data: { wabaId, status: "failed" } });
        code = rows.ok ? refusedSendCode(rows.data, arrived.waId, clicked) : null;
        if (code && BLOCK_CODES.has(code)) return onResult({ state: "blocked", code });
        const known = knownMetaError(code, metaCopy);
        if (known) return setFailure({ ...known, code });
      }
      setFailure({ ...sendTextFailureCopy(res.data.code, res.data.detail, sendCopy), code });
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  // The stored event has no text to find the code in.
  if (relay) return <RelayNotice screen="test" />;

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-sm text-pretty text-muted-foreground">
        {m.inConversations.before}{" "}
        <Link to="/conversations" search={{ wabaId }} className={INLINE_LINK}>
          {m.inConversations.link}
        </Link>{" "}
        {m.inConversations.after}
      </p>
      <Stepper
        steps={[
          {
            key: "write",
            text: (
              <>
                {m.write.send} <span className="font-mono whitespace-nowrap text-foreground">{message}</span> {m.write.to}{" "}
                <span className="font-mono whitespace-nowrap text-foreground">{phone.displayPhoneNumber}</span>
              </>
            ),
            note: m.write.note,
            state: arrived ? "done" : "now",
            extra: arrived ? (
              <p className="m-0 flex flex-col gap-0.5 text-sm">
                <span className="text-ink">{m.write.receivedFrom(plusNumber(arrived.waId))}</span>
                <span className="font-mono text-xs text-muted-foreground">“{arrived.text}”</span>
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <CopyLink value={message} label={m.write.copyMessage} />
                  <CopyLink value={phone.displayPhoneNumber} label={m.write.copyNumber} />
                </div>
                <div className="flex items-center gap-3">
                  <QrCode
                    value={waLink(phone.displayPhoneNumber, message)}
                    label={m.write.qrLabel(phone.displayPhoneNumber)}
                    className="size-32"
                  />
                  <span className="text-[13px] leading-4.5 text-muted-foreground">{m.write.scan}</span>
                </div>
                {timedOut ? (
                  <Stalled line={stalledLine.arrival} onTryAgain={onRestart} />
                ) : (
                  <Waiting>{m.write.waiting}</Waiting>
                )}
              </div>
            ),
          },
          {
            key: "reply",
            text: m.reply.text,
            note: m.reply.note,
            state: sent ? "done" : arrived ? "now" : "next",
            extra:
              arrived && !sent ? (
                <Button type="button" disabled={busy} aria-busy={busy} onClick={() => void reply()}>
                  {m.reply.action}
                </Button>
              ) : undefined,
          },
          {
            key: "delivered",
            text: m.delivered.text,
            note: m.delivered.note,
            state: sent ? "now" : "next",
            extra:
              timedOut && waitingFor === "delivery" ? (
                <Stalled line={stalledLine.delivery} onTryAgain={replyAgain} />
              ) : sent && !failure ? (
                <Waiting>{m.delivered.waiting}</Waiting>
              ) : undefined,
          },
        ]}
      />
      {failure ? (
        <Callout tone="error">
          {failure.detail}
          {sent ? <TryAgain onClick={replyAgain} /> : null}
          <FailureActionLink action={failure.action} code={failure.code ?? null} wabaId={wabaId} phoneNumberId={phone.phoneNumberId} />
        </Callout>
      ) : null}
      <p className="m-0 border-t border-(--line) pt-4 text-sm text-muted-foreground">
        {m.onePhone}
      </p>
    </div>
  );
}

/** What the reply step says when it did not go out, with the link that takes the next step. */
type Refusal = Pick<FailureCopy, "detail" | "action"> & { code?: string | null };

function TryAgain({ onClick }: { onClick: () => void }) {
  const m = useMessages(testSending);
  return (
    <button type="button" className="ml-2 text-foreground underline underline-offset-4" onClick={onClick}>
      {m.tryAgain}
    </button>
  );
}

/** A wait that ran out: nothing is verified or blocked, and the operator decides. */
function Stalled({ line, onTryAgain }: { line: string; onTryAgain: () => void }) {
  return (
    <Callout tone="warning">
      {line}
      <TryAgain onClick={onTryAgain} />
    </Callout>
  );
}
