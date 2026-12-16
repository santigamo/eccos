import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import type { OwnerBusiness } from "@eccos/gateway-contract";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePoll } from "../../hooks/use-poll";
import { useMessages } from "../../i18n/context";
import { type AnalyticsEventMap, track } from "../../lib/analytics";
import { BLOCK_CODES, TEST_WAITS } from "../../lib/capabilities";
import { friendlyFailure, knownMetaError, sendTestFailureCopy } from "../../lib/failure";
import { sendKeyed, type SendGate } from "../../lib/send-gate";
import { HELLO_WORLD, readOwnPhone, refusedSendCode, replyOutcome } from "../../lib/setup-test";
import { errors } from "../../messages/errors";
import { type Failure, getOutboundMessage, listOutbound, type SendTestFailureCode, sendTemplateTest } from "../../server/gateway";
import { FailureActionLink } from "../dashboard/failure-action";
import { BlockedResult } from "../numbers/check-result";
import { Waiting } from "../setup-paths/waiting";
import { Callout } from "../ui/callout";
import { useConnectCopy } from "./copy";
import { PRIMARY_ACTION_CLASS } from "./wizard-frame";

type State =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "sent"; messageId: string }
  /** Meta's receipt did not come within the wait: the form opens again. */
  | { step: "stalled" }
  | { step: "delivered" }
  /** Meta took it and then reported it failed; `code` is Meta's. */
  | { step: "undelivered"; code: string | null }
  /** The gateway refused the send; `meta` is Meta's code for a `graph` refusal, when the outbound log has it. */
  | { step: "refused"; code: SendTestFailureCode; meta: string | null }
  /** Meta refused the number itself (a credit line, payment, a restriction). */
  | { step: "blocked"; code: string }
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
  owner,
  onDelivered,
  waitMs = TEST_WAITS.delivery,
}: {
  wabaId: string;
  phoneNumberId: string;
  /** The number just connected, as Meta displays it. */
  business: string;
  /** Where its billing is fixed, should Meta refuse it for billing. */
  owner?: OwnerBusiness | null;
  onDelivered: () => void;
  waitMs?: number;
}) {
  const { connected } = useConnectCopy();
  const t = connected.selfTest;
  const e = useMessages(errors);
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<"invalid" | "business" | null>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const gate = useRef<SendGate>({ phase: "idle" });
  const busy = useRef(false);
  const mounted = useRef(true);
  /** The send whose receipt is awaited: an answer about any other is dropped. */
  const awaited = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const blocked = useRef<HTMLDivElement>(null);
  const wasBlocked = useRef(false);
  const id = useId();
  const locked = state.step === "sending" || state.step === "sent" || state.step === "delivered";

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The blocked fix replaces the form: focus goes to it, and back to the field once it is dismissed.
  useEffect(() => {
    if (state.step === "blocked") blocked.current?.focus();
    else if (wasBlocked.current) input.current?.focus();
    wasBlocked.current = state.step === "blocked";
  }, [state.step]);

  const sentId = state.step === "sent" ? state.messageId : null;
  useEffect(() => {
    if (!sentId) return;
    const timer = setTimeout(() => {
      if (awaited.current === sentId) awaited.current = null;
      setState((now) => (now.step === "sent" && now.messageId === sentId ? { step: "stalled" } : now));
    }, waitMs);
    return () => clearTimeout(timer);
  }, [sentId, waitMs]);

  usePoll(async () => {
    if (!sentId) return;
    const res = await getOutboundMessage({ data: { wabaId, messageId: sentId } });
    if (!res.ok || !mounted.current || awaited.current !== sentId) return;
    const read = replyOutcome(res.data, e.meta);
    if (read.state !== "waiting") awaited.current = null;
    if (read.state === "delivered") {
      setState({ step: "delivered" });
      outcome("delivered");
      onDelivered();
    } else if (read.state === "failed") {
      setState(read.code && BLOCK_CODES.has(read.code) ? { step: "blocked", code: read.code } : { step: "undelivered", code: read.code });
      outcome("undelivered");
    }
  }, sentId !== null);

  /** Meta's code for a send it refused at once: such a send is only in the outbound log. */
  async function refusalCode(digits: string, since: number): Promise<string | null> {
    try {
      const rows = await listOutbound({ data: { wabaId, status: "failed" } });
      return rows.ok ? refusedSendCode(rows.data, digits, since) : null;
    } catch {
      return null;
    }
  }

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
    awaited.current = null;
    setState({ step: "sending" });
    busy.current = true;
    const since = Date.now();
    let next: State;
    try {
      const payload = { wabaId, phoneNumberId, to: own.digits, ...HELLO_WORLD };
      const res = await sendKeyed(gate.current, payload, (data) => sendTemplateTest({ data }));
      if (!res.ok) next = { step: "error", failure: res };
      else if (res.data.ok) next = { step: "sent", messageId: res.data.messageId };
      else {
        const meta = res.data.code === "graph" ? await refusalCode(own.digits, since) : null;
        next = meta && BLOCK_CODES.has(meta) ? { step: "blocked", code: meta } : { step: "refused", code: res.data.code, meta };
        outcome(res.data.code);
      }
    } catch {
      next = { step: "error", failure: null };
    } finally {
      busy.current = false;
    }
    if (next.step === "error") outcome("error");
    if (!mounted.current) return;
    if (next.step === "sent") awaited.current = next.messageId;
    setState(next);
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
  if (state.step === "stalled") trouble = <Callout tone="warning">{t.stalled.line}</Callout>;
  else if (state.step === "undelivered") {
    trouble = <Callout tone="error">{t.undelivered(knownMetaError(state.code, e.meta)?.title ?? null)}</Callout>;
  } else if (state.step === "refused" && state.code === "template_not_found") {
    trouble = <Callout tone="error">{t.noSample.line}</Callout>;
  } else if (state.step === "refused") {
    const copy = knownMetaError(state.meta, e.meta) ?? sendTestFailureCopy(state.code, null, e.send);
    trouble = (
      <Callout tone="error">
        {copy.detail}
        <FailureActionLink action={copy.action} code={state.meta} wabaId={wabaId} phoneNumberId={phoneNumberId} />
      </Callout>
    );
  } else if (state.step === "error") {
    trouble = <Callout tone="error">{state.failure ? friendlyFailure(state.failure, t.failed.line, e.failure) : t.failed.line}</Callout>;
  }

  // Meta refused the number itself: its fix replaces the form until the customer says it is fixed.
  if (state.step === "blocked") {
    return (
      <div ref={blocked} tabIndex={-1} className="outline-none">
        <BlockedResult code={state.code} owner={owner} onRetest={() => setState({ step: "idle" })} />
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-labelledby={`${id}-title`} className="flex flex-col">
      <div className="flex flex-col gap-3">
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
            onChange={(event) => {
              setTo(event.target.value);
              setProblem(null);
            }}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            className="h-12 bg-(--ghost-fill) px-3.5 text-sm sm:h-11 sm:flex-1 md:text-sm"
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
      </div>
      <div role="alert">{trouble ? <div className="pt-3">{trouble}</div> : null}</div>
    </form>
  );
}
