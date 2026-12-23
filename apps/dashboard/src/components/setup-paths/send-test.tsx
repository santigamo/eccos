import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePoll } from "../../hooks/use-poll";
import { useLocale, useMessages, useTimeZone } from "../../i18n/context";
import { rich } from "../../lib/rich-text";
import { errors } from "../../messages/errors";
import { setup } from "../../messages/setup";
import { type FailureCopy, friendlyFailure, sendTestFailureCopy } from "../../lib/failure";
import { FailureActionLink } from "../dashboard/failure-action";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { useRelay } from "../../lib/storage-mode";
import { digitsOf, HELLO_WORLD, plusNumber, replyOutcome, type SendOutcome, sendToOutcome, shortTime } from "../../lib/setup-test";
import { getOutboundMessage, listOutbound, sendTemplateTest } from "../../server/gateway";
import { sendSnippet, SendSnippet } from "../dashboard/api-keys";
import { RelayNotice } from "../dashboard/relay-notice";
import { Callout } from "../ui/callout";
import { Stepper } from "../connect-wizard/stepper";
import { BackAction, WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";
import type { Proof } from "./activation-paywall";
import { CopyLink } from "./self-test-qr";
import { CLOCK } from "./use-latest-exchange";
import { Waiting } from "./waiting";

/**
 * 2.C2: the key once, the operator's own phone, and a copy-paste send. Success
 * is Meta's delivered receipt on any send to that phone since this screen
 * opened, from their terminal or from the button here. A relay-only workspace
 * stores no recipient, so there only the send from here is followed, by its id.
 */
export function SendTest({
  wabaId,
  phoneNumberId,
  apiKey,
  gatewayOrigin,
  onBack,
  onSuccess,
  now = Date.now,
}: {
  wabaId: string;
  phoneNumberId: string;
  apiKey: string;
  gatewayOrigin: string | null;
  onBack: () => void;
  onSuccess: (proof: Proof) => void;
  now?: () => number;
}) {
  const m = useMessages(setup);
  const e = useMessages(errors);
  const { locale } = useLocale();
  const zone = useTimeZone();
  const relay = useRelay();
  const [since] = useState(now);
  const [to, setTo] = useState("");
  const [outcome, setOutcome] = useState<SendOutcome>({ state: "waiting" });
  const [sent, setSent] = useState<{ messageId: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Pick<FailureCopy, "detail" | "action"> | null>(null);
  const gate = useRef<SendGate>({ phase: "idle" });
  const field = useId();
  const digits = digitsOf(to);
  const valid = digits.length >= 5 && digits.length <= 15;
  const snippet = { wabaId, gatewayOrigin, apiKey, to: valid ? digits : undefined };

  async function readOutcome(): Promise<{ to: string; next: SendOutcome } | null> {
    if (!relay) {
      const res = await listOutbound({ data: { wabaId } });
      return res.ok ? { to: digits, next: sendToOutcome(res.data, digits, since, e.meta) } : null;
    }
    if (!sent) return null;
    const res = await getOutboundMessage({ data: { wabaId, messageId: sent.messageId } });
    return res.ok ? { to: sent.to, next: replyOutcome(res.data, e.meta) } : null;
  }

  const following = relay ? sent !== null : valid;
  usePoll(async () => {
    const read = await readOutcome();
    if (!read) return;
    const { to, next } = read;
    setOutcome(next);
    if (next.state === "delivered") {
      onSuccess({
        title: plusNumber(to),
        messages: [{ key: "out", direction: "out", text: "Hello World", at: next.at, delivered: true }],
        note: rich(m.proof.delivered(plusNumber(to), shortTime(next.at, locale, zone)), CLOCK),
      });
    }
  }, following && outcome.state !== "delivered");

  async function sendHere() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const payload = { wabaId, phoneNumberId, to: digits, ...HELLO_WORLD };
      const res = await sendKeyed(gate.current, payload, (data) => sendTemplateTest({ data }));
      if (!res.ok) setError({ detail: friendlyFailure(res, m.send.failed, e.failure) });
      else if (!res.data.ok) setError(sendTestFailureCopy(res.data.code, null, e.send));
      else if (relay) {
        setSent({ messageId: res.data.messageId, to: digits });
        setOutcome({ state: "waiting" });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <WizardCard>
      <WizardHeading title={m.send.title}>{m.send.intro}</WizardHeading>
      <Stepper
        steps={[
          {
            key: "key",
            text: m.send.copyKey,
            note: m.send.onlyOnce,
            extra: (
              <div className="flex h-11 items-center justify-between gap-3 border border-(--line-strong) px-3.5">
                <span data-avisso-mask className="min-w-0 truncate font-mono text-[13px] text-foreground">{apiKey}</span>
                <CopyLink value={apiKey} />
              </div>
            ),
          },
          {
            key: "phone",
            text: <label htmlFor={field}>{m.send.phone}</label>,
            extra: (
              <Input
                id={field}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+34 600 111 222"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-11 bg-(--ghost-fill) px-3.5 text-sm md:text-sm"
              />
            ),
          },
          {
            key: "example",
            text: (
              <span className="flex w-full items-start justify-between gap-3">
                <span>{m.send.example}</span>
                <CopyLink value={sendSnippet(snippet)} label={m.send.copyExample} />
              </span>
            ),
            note: m.send.sampleNote,
            extra: <SendSnippet {...snippet} />,
          },
        ]}
      />
      {outcome.state === "failed" ? (
        <Callout tone="error">{m.send.notDelivered(outcome.reason)}</Callout>
      ) : following ? (
        <div className="border-t border-border pt-4">
          <Waiting>
            <span className="text-[15px] leading-5 font-semibold text-foreground">{m.send.waiting}</span>
          </Waiting>
        </div>
      ) : (
        <RelayNotice screen="send" />
      )}
      {error ? (
        <Callout tone="error">
          {error.detail}
          <FailureActionLink action={error.action} wabaId={wabaId} phoneNumberId={phoneNumberId} />
        </Callout>
      ) : null}
      <WizardFooter>
        <BackAction onClick={onBack} />
        <Button
          type="button"
          variant="outline"
          disabled={!valid || busy}
          onClick={() => void sendHere()}
          className="h-12 w-full px-4 text-sm font-medium sm:h-11 sm:w-auto"
        >
          {m.send.sendHere}
        </Button>
      </WizardFooter>
    </WizardCard>
  );
}
