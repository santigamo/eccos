import { type FormEvent, useId, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePoll } from "../../hooks/use-poll";
import { useMessages } from "../../i18n/context";
import { type AnalyticsEventMap, track } from "../../lib/analytics";
import { friendlyFailure, knownMetaError, sendTestFailureCopy } from "../../lib/failure";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { HELLO_WORLD, readOwnPhone, replyOutcome } from "../../lib/setup-test";
import { errors } from "../../messages/errors";
import { type Failure, getOutboundMessage, type SendTestFailureCode, sendTemplateTest } from "../../server/gateway";
import { FailureActionLink } from "../dashboard/failure-action";
import { Waiting } from "../setup-paths/waiting";
import { Callout } from "../ui/callout";
import { useConnectCopy } from "./copy";
import { PRIMARY_ACTION_CLASS } from "./wizard-frame";

type State =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "sent"; messageId: string }
  | { step: "delivered" }
  /** Meta took it and then reported it failed; `code` is Meta's. */
  | { step: "undelivered"; code: string | null }
  /** The gateway refused the send. */
  | { step: "refused"; code: SendTestFailureCode }
  /** The console could not ask: `failure` is the server boundary's, null for a throw. */
  | { step: "error"; failure: Failure | null };

const outcome = (result: AnalyticsEventMap["connect_test_outcome"]["result"]) => track("connect_test_outcome", { result });

/**
 * Right after connecting: Meta's sample template to the customer's own mobile.
 * Its delivered receipt is the account's first own send delivered, which
 * activates it (the funnel's rule, applied by the gateway).
 */
export function SelfTest({
  wabaId,
  phoneNumberId,
  business,
  onDelivered,
}: {
  wabaId: string;
  phoneNumberId: string;
  /** The number just connected, as Meta displays it. */
  business: string;
  onDelivered: () => void;
}) {
  const { connected } = useConnectCopy();
  const t = connected.selfTest;
  const e = useMessages(errors);
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<"invalid" | "business" | null>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const gate = useRef<SendGate>({ phase: "idle" });
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const locked = state.step === "sending" || state.step === "sent" || state.step === "delivered";

  usePoll(async () => {
    if (state.step !== "sent") return;
    const res = await getOutboundMessage({ data: { wabaId, messageId: state.messageId } });
    if (!res.ok) return;
    const read = replyOutcome(res.data, e.meta);
    if (read.state === "delivered") {
      setState({ step: "delivered" });
      outcome("delivered");
      onDelivered();
    } else if (read.state === "failed") {
      setState({ step: "undelivered", code: read.code });
      outcome("undelivered");
    }
  }, state.step === "sent");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || busy.current) return;
    const own = readOwnPhone(to, business);
    if (!own.ok) {
      setProblem(own.reason);
      input.current?.focus();
      return;
    }
    setProblem(null);
    setState({ step: "sending" });
    busy.current = true;
    try {
      const payload = { wabaId, phoneNumberId, to: own.digits, ...HELLO_WORLD };
      const res = await sendKeyed(gate.current, payload, (data) => sendTemplateTest({ data }));
      if (!res.ok) {
        setState({ step: "error", failure: res });
        outcome("error");
      } else if (!res.data.ok) {
        setState({ step: "refused", code: res.data.code });
        outcome(res.data.code);
      } else setState({ step: "sent", messageId: res.data.messageId });
    } catch {
      setState({ step: "error", failure: null });
      outcome("error");
    } finally {
      busy.current = false;
    }
  }

  let status = null;
  if (state.step === "sending") status = <Waiting>{t.sending.label}</Waiting>;
  else if (state.step === "sent") status = <Waiting>{t.sent.line}</Waiting>;
  else if (state.step === "delivered") {
    status = (
      <output className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <CheckIcon aria-hidden="true" strokeWidth={2.5} className="size-4 text-ink" />
        {t.delivered.line}
      </output>
    );
  }

  let trouble = null;
  if (state.step === "undelivered") {
    trouble = <Callout tone="error">{t.undelivered(knownMetaError(state.code, e.meta)?.title ?? null)}</Callout>;
  } else if (state.step === "refused" && state.code === "template_not_found") {
    trouble = <Callout tone="error">{t.noSample.line}</Callout>;
  } else if (state.step === "refused") {
    const copy = sendTestFailureCopy(state.code, null, e.send);
    trouble = (
      <Callout tone="error">
        {copy.detail}
        <FailureActionLink action={copy.action} wabaId={wabaId} phoneNumberId={phoneNumberId} />
      </Callout>
    );
  } else if (state.step === "error") {
    trouble = <Callout tone="error">{state.failure ? friendlyFailure(state.failure, t.failed.line, e.failure) : t.failed.line}</Callout>;
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-title`} className="m-0 text-[15px] leading-5 font-semibold text-foreground">
          {t.title}
        </h3>
        <p className="m-0 text-sm text-pretty text-muted-foreground">{t.line}</p>
      </div>
      <label htmlFor={`${id}-phone`} className="pt-1 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
        {t.phone.label}
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          ref={input}
          id={`${id}-phone`}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={t.phone.sample}
          value={to}
          disabled={locked}
          onChange={(event) => setTo(event.target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          className="h-12 flex-1 bg-(--ghost-fill) px-3.5 text-sm sm:h-11 md:text-sm"
        />
        {state.step === "delivered" ? null : (
          <Button type="submit" disabled={locked || !to.trim()} className={PRIMARY_ACTION_CLASS}>
            {t.send.action}
          </Button>
        )}
      </div>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="m-0 text-sm text-destructive-foreground">
          {problem === "business" ? t.business.line : t.invalid.line}
        </p>
      ) : null}
      {status}
      <div role="alert">{trouble}</div>
    </form>
  );
}
