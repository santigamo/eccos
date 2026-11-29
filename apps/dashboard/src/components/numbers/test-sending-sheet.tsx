import { useRef, useState } from "react";
import type { AccountPhoneResource, AccountWabaResource } from "@eccos/gateway-contract";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePoll } from "../../hooks/use-poll";
import { type CheckResult, BLOCK_CODES, checkResult, testMessage } from "../../lib/capabilities";
import { friendlyFailure, sendTextFailureCopy } from "../../lib/failure";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import {
  type Arrived,
  arrivedMessage,
  CLOCK_SLACK_MS,
  codedMessage,
  plusNumber,
  refusedSendCode,
  replyOutcome,
  TEST_REPLY,
} from "../../lib/setup-test";
import { getConversation, listConversations, listOutbound, sendText } from "../../server/gateway";
import { Stepper } from "../connect-wizard/stepper";
import { refusesClose } from "../logs/retry-failed-sheet";
import { SelfTestQr } from "../setup-paths/self-test-qr";
import { Waiting } from "../setup-paths/waiting";
import { Callout } from "../ui/callout";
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
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-2 px-6 pt-6">
          <p className="m-0 font-mono text-xs text-muted-foreground">{phone.displayPhoneNumber}</p>
          <SheetTitle className="text-lg font-semibold">Test sending</SheetTitle>
          <SheetDescription className="text-sm">One message from another phone, one reply from Eccos.</SheetDescription>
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
}: {
  waba: Waba;
  phone: Phone;
  onBusyChange?: (busy: boolean) => void;
  onDone: () => void;
  onSettled?: () => void;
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
  return <TestRun key={run} wabaId={waba.wabaId} phone={phone} onBusyChange={onBusyChange} onResult={settle} />;
}

function TestRun({
  wabaId,
  phone,
  onBusyChange,
  onResult,
  now = Date.now,
}: {
  wabaId: string;
  phone: Phone;
  onBusyChange?: (busy: boolean) => void;
  onResult: (result: CheckResult) => void;
  now?: () => number;
}) {
  const [since] = useState(now);
  const [message] = useState(() => testMessage());
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gate = useRef<SendGate>({ phase: "idle" });

  usePoll(async () => {
    const res = await listConversations({ data: { wabaId, limit: 10 } });
    if (!res.ok) return;
    const last = arrivedMessage(res.data.items, since, message);
    if (last) return setArrived(last);
    // An away message or a second text can follow the code: read the recent threads.
    for (const c of res.data.items.filter((c) => c.lastMessage.at >= since - CLOCK_SLACK_MS).slice(0, 3)) {
      const thread = await getConversation({ data: { wabaId, waId: c.waId, limit: 10 } });
      const hit = thread.ok ? codedMessage(thread.data.items, since, message) : null;
      if (hit) return setArrived(hit);
    }
  }, arrived === null);

  usePoll(async () => {
    if (!sent) return;
    const res = await listOutbound({ data: { wabaId } });
    if (!res.ok) return;
    const result = checkResult(replyOutcome(res.data, sent));
    if (result.state === "failed") setFailure(`Meta did not deliver the reply${result.reason ? `: ${result.reason}` : ""}.`);
    else if (result.state !== "waiting") onResult(result);
  }, sent !== null && failure === null);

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
        const rows = await listOutbound({ data: { wabaId } });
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
      <Stepper
        steps={[
          {
            key: "write",
            text: "Write to your number from another phone",
            note: "Use a personal phone, not the one with the Business app.",
            state: arrived ? "done" : "now",
            extra: arrived ? (
              <p className="m-0 flex flex-col gap-0.5 text-sm">
                <span className="text-ink">Received from {plusNumber(arrived.waId)}</span>
                <span className="font-mono text-xs text-muted-foreground">“{arrived.text}”</span>
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                <SelfTestQr phone={phone.displayPhoneNumber} text={message} />
                <Waiting>Waiting for your message.</Waiting>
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
            extra: sent && !failure ? <Waiting>Waiting for Meta's delivered receipt.</Waiting> : undefined,
          },
        ]}
      />
      {failure ? (
        <Callout tone="error">
          {failure}
          {sent ? (
            <button
              type="button"
              className="ml-2 text-foreground underline underline-offset-4"
              onClick={() => {
                gate.current = { phase: "idle" };
                setSent(null);
                setFailure(null);
              }}
            >
              Send it again
            </button>
          ) : null}
        </Callout>
      ) : null}
      <div className="flex flex-col gap-1 border-t border-(--line) pt-4">
        <p className="m-0 text-sm font-medium text-foreground">Only have one phone?</p>
        <p className="m-0 text-sm text-muted-foreground">Skip this. The first message Meta delivers verifies sending on its own.</p>
      </div>
    </div>
  );
}
