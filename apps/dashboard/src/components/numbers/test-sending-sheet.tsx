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
  STALLED_LINE,
  TEST_WAITS,
  testMessage,
} from "../../lib/capabilities";
import { friendlyFailure, sendTextFailureCopy } from "../../lib/failure";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { type Arrived, codedArrival, plusNumber, refusedSendCode, replyOutcome, TEST_REPLY, waLink } from "../../lib/setup-test";
import { getOutboundMessage, listInbound, listOutbound, sendText } from "../../server/gateway";
import { Stepper } from "../connect-wizard/stepper";
import { refusesClose } from "../logs/retry-failed-sheet";
import { QrCode } from "../dashboard/qr-code";
import { CopyLink } from "../setup-paths/self-test-qr";
import { Waiting } from "../setup-paths/waiting";
import { Callout } from "../ui/callout";
import { INLINE_LINK } from "../../ui";
import { BlockedResult, VerifiedResult } from "./check-result";

type Waba = Pick<AccountWabaResource, "wabaId" | "status" | "readiness" | "capabilities">;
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
          <SheetTitle className="text-lg font-semibold">Test sending</SheetTitle>
          <SheetDescription ref={description} tabIndex={-1} className="text-sm outline-none">One message from another phone, one reply from Eccos.</SheetDescription>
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
  const [since] = useState(now);
  const [message] = useState(() => testMessage());
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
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
  }, waitingFor === "arrival" && !timedOut);

  usePoll(async () => {
    if (!sent) return;
    const res = await getOutboundMessage({ data: { wabaId, messageId: sent } });
    if (!res.ok) return;
    const result = checkResult(replyOutcome(res.data));
    if (result.state === "failed") setFailure(`Meta did not deliver the reply${result.reason ? `: ${result.reason}` : ""}.`);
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
      const payload = { wabaId, phoneNumberId: phone.phoneNumberId, to: arrived.waId, text: TEST_REPLY };
      const res = await sendKeyed(gate.current, payload, (data) => sendText({ data }));
      if (!res.ok) return setFailure(friendlyFailure(res, "We couldn't send the reply. Try again in a moment."));
      if (res.data.ok) return setSent(res.data.messageId);
      if (res.data.code === "graph") {
        const rows = await listOutbound({ data: { wabaId, status: "failed" } });
        const code = rows.ok ? refusedSendCode(rows.data, arrived.waId, clicked) : null;
        if (code && BLOCK_CODES.has(code)) return onResult({ state: "blocked", code });
      }
      setFailure(sendTextFailureCopy(res.data.code, res.data.detail).detail);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-sm text-pretty text-muted-foreground">
        Customers writing already? Reply to one in{" "}
        <Link to="/conversations" search={{ wabaId }} className={INLINE_LINK}>
          Conversations
        </Link>{" "}
        and you're done.
      </p>
      <Stepper
        steps={[
          {
            key: "write",
            text: (
              <>
                From another phone, send <span className="font-mono whitespace-nowrap text-foreground">{message}</span> to{" "}
                <span className="font-mono whitespace-nowrap text-foreground">{phone.displayPhoneNumber}</span>
              </>
            ),
            note: "Use a personal phone, not the one with the Business app.",
            state: arrived ? "done" : "now",
            extra: arrived ? (
              <p className="m-0 flex flex-col gap-0.5 text-sm">
                <span className="text-ink">Received from {plusNumber(arrived.waId)}</span>
                <span className="font-mono text-xs text-muted-foreground">“{arrived.text}”</span>
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <CopyLink value={message} label="Copy message" />
                  <CopyLink value={phone.displayPhoneNumber} label="Copy number" />
                </div>
                <div className="flex items-center gap-3">
                  <QrCode
                    value={waLink(phone.displayPhoneNumber, message)}
                    label={`QR code that opens WhatsApp with the message to ${phone.displayPhoneNumber}`}
                    className="size-32"
                  />
                  <span className="text-[13px] leading-4.5 text-muted-foreground">Or scan this QR: WhatsApp opens with it typed.</span>
                </div>
                {timedOut ? (
                  <Stalled line={STALLED_LINE.arrival} onTryAgain={onRestart} />
                ) : (
                  <Waiting>Waiting for your message.</Waiting>
                )}
              </div>
            ),
          },
          {
            key: "reply",
            text: "Send the reply from Eccos",
            note: "It also shows in the Business app. That is expected.",
            state: sent ? "done" : arrived ? "now" : "next",
            extra:
              arrived && !sent ? (
                <Button type="button" disabled={busy} aria-busy={busy} onClick={() => void reply()}>
                  Send reply
                </Button>
              ) : undefined,
          },
          {
            key: "delivered",
            text: "Meta delivers it",
            note: "We wait for delivered, not just sent.",
            state: sent ? "now" : "next",
            extra:
              timedOut && waitingFor === "delivery" ? (
                <Stalled line={STALLED_LINE.delivery} onTryAgain={replyAgain} />
              ) : sent && !failure ? (
                <Waiting>Waiting for Meta's delivered receipt.</Waiting>
              ) : undefined,
          },
        ]}
      />
      {failure ? (
        <Callout tone="error">
          {failure}
          {sent ? <TryAgain onClick={replyAgain} /> : null}
        </Callout>
      ) : null}
      <p className="m-0 border-t border-(--line) pt-4 text-sm text-muted-foreground">
        Only one phone? Skip this: your first delivered message verifies it.
      </p>
    </div>
  );
}

function TryAgain({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="ml-2 text-foreground underline underline-offset-4" onClick={onClick}>
      Try again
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
