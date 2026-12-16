import { useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { usePoll } from "../../hooks/use-poll";
import { clock as formatClock } from "../../i18n/format";
import { useLocale, useMessages, useTimeZone } from "../../i18n/context";
import { rich } from "../../lib/rich-text";
import { forwardOutcome, type ForwardOutcome, plusNumber, shortTime } from "../../lib/setup-test";
import { setup } from "../../messages/setup";
import { listInbound } from "../../server/gateway";
import { Stepper } from "../connect-wizard/stepper";
import {
  BackAction,
  PrimaryAction,
  Rail,
  SectionLabel,
  TextAction,
  WizardCard,
  WizardFooter,
  WizardHeading,
} from "../connect-wizard/wizard-frame";
import type { Proof } from "./activation-paywall";
import { SelfTestQr } from "./self-test-qr";
import type { Tool } from "./tool-guides";
import { CLOCK } from "./use-latest-exchange";

/**
 * Path B's live test (2.B3), and its failure (2.B4). Success is the first
 * message received after the gateway saved the address (`savedAt`, its clock)
 * being forwarded with a 2xx:
 * `deliveries.status = delivered` on its batch. A refusal is that batch's
 * `last_error` ("subscriber returned 404").
 */
export function ToolTest({
  tool,
  wabaId,
  phone,
  savedAt,
  onChangeAddress,
  onBack,
  onSuccess,
}: {
  tool: Tool;
  wabaId: string;
  phone: string;
  savedAt: number;
  onChangeAddress: () => void;
  onBack: () => void;
  onSuccess: (proof: Proof) => void;
}) {
  const m = useMessages(setup);
  const { locale } = useLocale();
  const zone = useTimeZone();
  const guide = m.guides[tool];
  const named = tool === "other" ? null : guide.name;
  const [since, setSince] = useState(savedAt);
  const [outcome, setOutcome] = useState<ForwardOutcome>({ state: "waiting" });
  const clock = (at: number) => formatClock(locale, zone, at, true);

  usePoll(async () => {
    const res = await listInbound({ data: { wabaId, limit: 20 } });
    if (!res.ok) return;
    const next = forwardOutcome(res.data, since);
    setOutcome(next);
    if (next.state === "accepted") {
      onSuccess({
        title: next.message.from ? plusNumber(next.message.from) : m.test.fallbackChat,
        messages: [{ key: "in", direction: "in", text: next.message.text || m.test.fallbackText, at: next.message.at }],
        note: rich(m.proof.accepted(guide.nameCap, shortTime(next.at, locale, zone)), CLOCK),
      });
    }
  }, outcome.state === "waiting" || outcome.state === "arrived");

  if (outcome.state === "refused") {
    const unreachable = outcome.httpStatus === null;
    return (
      <WizardCard>
        <Rail tone="warning" className="gap-4">
          <div className="flex flex-col gap-2">
            <p className="m-0 flex items-center gap-2 text-[11px] leading-3.5 font-semibold tracking-wider text-warning-foreground uppercase">
              <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
              {m.test.notReceived}
            </p>
            {unreachable ? (
              <WizardHeading title={m.test.unreachableTitle}>{m.test.unreachableBody(guide.owner)}</WizardHeading>
            ) : (
              <WizardHeading title={m.test.refusedTitle(guide.name)}>
                {m.test.refusedBody(guide.nameCap, outcome.httpStatus, guide.owner)}
              </WizardHeading>
            )}
          </div>
          <p className="m-0 font-mono text-xs text-muted-foreground">
            {unreachable ? m.test.noAnswer : m.test.answered(guide.nameCap, outcome.httpStatus)} · {clock(outcome.at)}
          </p>
        </Rail>
        <div>
          <SectionLabel>{m.test.whatToDo}</SectionLabel>
          <Stepper
            steps={[
              { key: "fix", text: rich(guide.fix) },
              { key: "again", text: m.test.copyAgain(named), note: m.test.copyAgainNote },
            ]}
          />
        </div>
        <WizardFooter>
          <TextAction onClick={onChangeAddress}>{m.test.changeAddress}</TextAction>
          <PrimaryAction
            icon={null}
            onClick={() => {
              // The next message, on the gateway's clock like `savedAt`.
              setSince(outcome.message.at);
              setOutcome({ state: "waiting" });
            }}
          >
            {m.test.tryAgain}
          </PrimaryAction>
        </WizardFooter>
      </WizardCard>
    );
  }

  const arrived = outcome.state === "arrived" || outcome.state === "accepted";
  return (
    <WizardCard>
      <WizardHeading title={m.test.nowTitle}>{m.test.nowIntro(guide.name)}</WizardHeading>
      <div className="flex flex-col gap-7 sm:flex-row sm:items-start">
        <SelfTestQr phone={phone} footnote={m.selfTest.otherPhone} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <p className="m-0 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">{m.test.live}</p>
          <Stepper
            steps={[
              { key: "saved", text: m.test.saved, state: "done", aside: shortTime(savedAt, locale, zone) },
              arrived
                ? { key: "message", text: m.test.messageArrived, state: "done", aside: shortTime(outcome.message.at, locale, zone) }
                : {
                    key: "message",
                    text: m.test.waitingMessage,
                    note: rich(guide.listen, { strong: "font-medium text-foreground" }),
                    state: "now",
                  },
              {
                key: "confirmed",
                text: m.test.confirms(guide.nameCap),
                note: m.test.completes,
                state: arrived ? "now" : "next",
              },
            ]}
          />
          <output className="block border-t border-border pt-3 text-[13px] leading-4.5 text-muted-foreground">
            {arrived ? m.test.arrivedLine(guide.name) : m.test.updates}
          </output>
        </div>
      </div>
      <WizardFooter>
        <BackAction onClick={onBack} />
      </WizardFooter>
    </WizardCard>
  );
}
