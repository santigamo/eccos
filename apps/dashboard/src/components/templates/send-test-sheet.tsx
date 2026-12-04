import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { sendTemplateTest } from "../../server/gateway";
import type { SendTemplateTestResult } from "../../server/gateway";
import { useMessages } from "../../i18n/context";
import { type FailureAction, failureCopy, sendTestFailureCopy } from "../../lib/failure";
import { FailureActionLink } from "../dashboard/failure-action";
import { type ErrorCopy, en as errorsEn } from "../../messages/errors/en";
import { errors } from "../../messages/errors";
import { templates } from "../../messages/templates";
import { unsupportedReason } from "../../lib/template-rule-copy";
import { previewBody, type TemplateSendability, type TemplateVariables } from "@eccos/core/template-rules";
import { statusTag, type TemplateView } from "../../lib/template-view";
import { WhatsAppPreview } from "./whatsapp-preview";
import type {
  ButtonUrlParam,
  TemplateHeaderMediaFormat,
} from "@eccos/gateway-contract";
import { formatCustomerId } from "../../lib/customer-id";
import { runSend, sendKeyed, type SendGate, type SendPhase } from "../../lib/send-gate";
import { StatusTag } from "../../ui";

export interface SendTestPhone {
  phoneNumberId: string;
  displayPhoneNumber: string;
}

interface SendTestFormProps {
  wabaId: string;
  templateName: string;
  languageCode: string;
  sendability: TemplateSendability;
  phones: SendTestPhone[];
  /** Preselects the sending number. Must be one of `phones`. */
  initialPhoneNumberId?: string;
  /** The customer this send is for. Fixed when given: shown instead of a field. */
  recipient?: string;
  /** Called once Meta has accepted the message, with the recipient it went to. */
  onSent?: (recipient: string) => void;
  /** The submit label. Real sends from a conversation say "Send"; the Templates page keeps "Send test message". */
  sendLabel?: string;
  /** The template's parts, for the WhatsApp preview. Without it the preview is plain text. */
  view?: TemplateView | null;
  /** Fill the variables with Meta's stored examples. Only for a test send to
   * yourself: to a real customer the examples would go out as if they were true. */
  prefillExamples?: boolean;
  /** Schedule the composed message instead of sending it now. */
  schedule?: ScheduleSlot;
  /** Values to start from, such as a broadcast's previewed row: body values by key, button fills in slot order, the header link. */
  initial?: { params?: Record<string, string>; buttons?: string[]; headerLink?: string };
}

export type SendTestPayload = ReturnType<typeof assembleSendTestPayload>;
export type FailureNotice = {
  title: string;
  detail: string;
  secondary?: string;
  /** The number that may not send in bulk yet: the notice opens its Test sending sheet. */
  testPhone?: string;
  code?: string;
  action?: FailureAction;
};

export interface ScheduleSlot {
  /** The "When" group, under the message and inside the form's disabled fieldset. */
  fields: ReactNode;
  label: string;
  /** Replaces the send. Resolves to the failure to show, or null once scheduled; never throws. */
  submit: (payload: SendTestPayload) => Promise<FailureNotice | null>;
}

type Notice = { ok: true; messageId: string } | ({ ok: false } & FailureNotice);

export const LABEL = "mb-1 block text-[11px] font-medium tracking-wider text-muted-foreground uppercase";

/**
 * "Send test" — one template message from the console, to prove a template
 * renders on a real handset (and, for Meta App Review, to have something to
 * film).
 *
 * The form is exported on its own because the sheet around it is a Base UI
 * dialog: closed, it renders nothing at all, so a static-markup test of
 * `SendTestSheet` would assert against an empty string. Tests render this.
 */
/**
 * The exact request the send sheet builds from its form state — exported pure so
 * the test suite can pin it (a static-markup test cannot submit a form, and
 * that gap is exactly how the collected-but-never-sent button-params regression
 * once hid). The button-params rule: they ride only when at least one is
 * filled, because the slots exist for every dynamic URL button even when the
 * operator leaves them empty in a template that also has body-only sends.
 */
export function assembleSendTestPayload(input: {
  wabaId: string;
  phoneNumberId: string;
  recipient: string;
  templateName: string;
  languageCode: string;
  /** The template's parameter format: NAMED values travel by name. */
  format: TemplateVariables["format"];
  /** Body values by key: `"1"`..`"n"`, or the parameter names. */
  params: Record<string, string>;
  buttonParams: ButtonUrlParam[];
  /** The template's media header format, or null when it has none. */
  headerMedia: TemplateHeaderMediaFormat | null;
  /** What the operator typed into the media link field. */
  headerLink: string;
}) {
  const headerLink = input.headerLink.trim();
  const count = Object.keys(input.params).length;
  const body =
    count === 0
      ? {}
      : input.format === "named"
        ? { bodyValues: input.params }
        : { bodyParams: Array.from({ length: count }, (_, i) => input.params[String(i + 1)] ?? "") };
  return {
    wabaId: input.wabaId,
    phoneNumberId: input.phoneNumberId,
    to: input.recipient,
    templateName: input.templateName,
    languageCode: input.languageCode,
    ...body,
    ...(input.buttonParams.some((p) => p.text.trim()) ? { buttonParams: input.buttonParams } : {}),
    // Rides only for a template that HAS a media header. Meta answers 132000
    // for a header parameter on a template with no header just as readily as
    // for a missing one, so the format is the gate, not the typed value.
    ...(input.headerMedia && headerLink
      ? { headerMedia: { format: input.headerMedia, link: headerLink } }
      : {}),
  };
}

/**
 * The button lines the send sheet's preview draws, one per dynamic URL slot.
 *
 * Pure and exported for the same reason `assembleSendTestPayload` is: a
 * static-markup test cannot type into the inputs, so the assembled-URL contract
 * is pinned here instead. A filled slot reads `Button 1 -> https://e.cc/t/T-4`
 * (prefix + the typed fill, exactly what the gateway sends); an empty one keeps
 * the `{{n}}` literal so the preview shows what is still missing.
 */
export function assemblePreviewButtonUrls(
  slots: { index: number; urlPrefix: string }[],
  fills: { index: number; text: string }[],
  label: (n: number) => string = (n) => `Button ${n}`,
): { label: string; url: string }[] {
  return slots.map((slot, position) => {
    const fill = fills[position]?.text.trim();
    return {
      label: label(position + 1),
      url: fill ? `${slot.urlPrefix}${fill}` : `${slot.urlPrefix}{{n}}`,
    };
  });
}

export function SendTestForm({
  wabaId,
  templateName,
  languageCode,
  sendability,
  phones,
  initialPhoneNumberId,
  recipient: fixedRecipient,
  onSent,
  sendLabel,
  view,
  prefillExamples = false,
  schedule,
  initial,
}: SendTestFormProps) {
  const copy = useMessages(templates);
  const m = copy.send;
  const e = useMessages(errors);
  const variables = sendability.kind === "ready" ? sendability.body : [];
  const examples = () =>
    Object.fromEntries(variables.map((variable) => [variable.key, prefillExamples ? (variable.example ?? "") : ""]));
  const [phoneNumberId, setPhoneNumberId] = useState(initialPhoneNumberId ?? phones[0]?.phoneNumberId ?? "");
  const [typedRecipient, setTypedRecipient] = useState("");
  const recipient = fixedRecipient ?? typedRecipient;
  const [params, setParams] = useState<Record<string, string>>(() => ({ ...examples(), ...initial?.params }));
  const buttonSlots = sendability.kind === "ready" ? sendability.buttons : [];
  const [buttonParams, setButtonParams] = useState<ButtonUrlParam[]>(() =>
    buttonSlots.map((slot, i) => ({
      index: slot.index,
      text: initial?.buttons?.[i] ?? "",
      ...(slot.parameterName ? { parameterName: slot.parameterName } : {}),
    })),
  );
  const headerMedia = sendability.kind === "ready" ? sendability.headerMedia : null;
  const [headerLink, setHeaderLink] = useState(initial?.headerLink ?? "");
  const gate = useRef<SendGate>({ phase: "idle" });
  const [phase, setPhase] = useState<SendPhase>("idle");
  const [notice, setNotice] = useState<Notice | null>(null);

  function setParam(key: string, value: string) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function setButtonParam(index: number, value: string) {
    setButtonParams((current) =>
      current.map((entry, i) => (i === index ? { ...entry, text: value } : entry)),
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await runSend(gate.current, async () => {
        setPhase("sending");
        setNotice(null);
        const payload = assembleSendTestPayload({
          wabaId,
          phoneNumberId,
          recipient,
          templateName,
          languageCode,
          format: sendability.kind === "ready" ? sendability.format : "positional",
          params,
          buttonParams,
          headerMedia,
          headerLink,
        });
        if (schedule) {
          const failure = await schedule.submit(payload);
          if (failure) setNotice({ ok: false, ...failure });
          return failure === null;
        }
        const result = await sendKeyed(gate.current, payload, (data) => sendTemplateTest({ data }));
        if (!result.ok) {
          // A boundary failure (unreachable / unauthenticated / forbidden) is a
          // different class from a refused send, and keeps its own mapping.
          const failure = failureCopy(result, e.failure);
          setNotice({ ok: false, title: failure.title, detail: failure.detail });
          return false;
        }
        setNotice(noticeFor(result.data, e));
        if (result.data.ok) onSent?.(recipient);
        return result.data.ok;
      });
    } catch {
      // A thrown send never reached Meta's answer: say so, and stay retryable.
      setNotice({ ok: false, title: m.threw.title, detail: m.threw.detail });
    } finally {
      setPhase(gate.current.phase);
    }
  }

  // Success is terminal for the composed payload: another send is an explicit act.
  function sendAnother() {
    gate.current.phase = "idle";
    setPhase("idle");
    setNotice(null);
    setTypedRecipient("");
    setParams(examples());
    setButtonParams((current) => current.map((entry) => ({ ...entry, text: "" })));
    setHeaderLink("");
  }

  if (sendability.kind === "unsupported") {
    // The row's button still opens the sheet, because "why can I not send this
    // one?" is the question an operator actually has. What it does not get is a
    // button that would fail at Meta (data rule 5: no dead buttons).
    return (
      <div className="flex flex-col gap-3 px-4 pb-4">
        <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
          {unsupportedReason(sendability, copy.rules)}
        </p>
      </div>
    );
  }

  const preview = sendability.bodyText ? previewBody(sendability.bodyText, params) : null;
  // The preview's button lines: what the operator typed, assembled into the
  // URLs Meta will receive, rendered under the body preview.
  const previewButtonLines =
    buttonSlots.length > 0 ? assemblePreviewButtonUrls(buttonSlots, buttonParams, m.button) : [];

  return (
    <form onSubmit={onSubmit} aria-busy={phase === "sending"} className="flex flex-col gap-4 px-4 pb-4">
      <fieldset disabled={phase !== "idle"} className="contents">
        {schedule ? <h3 className="m-0 text-sm font-semibold text-foreground">{m.message}</h3> : null}
        <div>
          <span className={LABEL}>{m.from}</span>
          {phones.length === 1 ? (
            <p className="m-0 font-mono text-xs text-foreground">
              {phones[0]?.displayPhoneNumber || "—"}
              <span className="text-muted-foreground"> {"·"} {phones[0]?.phoneNumberId}</span>
            </p>
          ) : (
            <Select value={phoneNumberId} onValueChange={(value) => setPhoneNumberId(value ?? "")}>
              <SelectTrigger id="send-test-from" size="sm" className="w-full rounded-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                {phones.map((phone) => (
                  <SelectItem key={phone.phoneNumberId} value={phone.phoneNumberId}>
                    {phone.displayPhoneNumber || phone.phoneNumberId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {fixedRecipient ? (
          <div>
            <span className={LABEL}>{m.to}</span>
            <p className="m-0 font-mono text-xs text-foreground">{formatCustomerId(fixedRecipient)}</p>
          </div>
        ) : (
          <div>
            <label htmlFor="send-test-recipient" className={LABEL}>
              {m.recipient}
            </label>
            <Input
              id="send-test-recipient"
              type="tel"
              required
              inputMode="tel"
              autoComplete="off"
              value={typedRecipient}
              onChange={(event) => setTypedRecipient(event.target.value)}
              placeholder={m.recipientPlaceholder}
            />
            <p className="mt-1 m-0 max-w-prose text-xs text-pretty text-muted-foreground">
              {schedule ? m.recipientScheduled : m.recipientTest}
            </p>
          </div>
        )}

        {variables.map(({ key, example }) => (
          <div key={key}>
            <label htmlFor={`send-test-param-${key}`} className={LABEL}>
              {`{{${key}}}`}
            </label>
            <Input
              id={`send-test-param-${key}`}
              required
              autoComplete="off"
              value={params[key] ?? ""}
              onChange={(event) => setParam(key, event.target.value)}
              placeholder={example ?? undefined}
            />
          </div>
        ))}

        {headerMedia ? (
          <div>
            <label htmlFor="send-test-header-media" className={LABEL}>
              {m.headerLabel(m.mediaKinds[headerMedia] ?? headerMedia)}
            </label>
            <Input
              id="send-test-header-media"
              required
              type="url"
              inputMode="url"
              autoComplete="off"
              value={headerLink}
              onChange={(event) => setHeaderLink(event.target.value)}
              placeholder="https://…"
            />
            {/* Says who fetches it, because that is the surprising part and the
                reason no upload is asked for. */}
            <p className="mt-1 mb-0 max-w-prose text-xs text-pretty text-muted-foreground">
              {m.headerHint(m.mediaKinds[headerMedia] ?? headerMedia)}
            </p>
          </div>
        ) : null}

        {buttonSlots.length > 0 ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 max-w-prose text-xs text-pretty text-muted-foreground">{m.buttonLinks}</p>
            {buttonSlots.map((slot, index) => (
              <div key={slot.index}>
                <label htmlFor={`send-test-button-${slot.index}`} className={LABEL}>
                  {m.button(slot.index + 1)}
                </label>
                <Input
                  id={`send-test-button-${slot.index}`}
                  required
                  autoComplete="off"
                  value={buttonParams[index]?.text ?? ""}
                  onChange={(event) => setButtonParam(index, event.target.value)}
                  placeholder={slot.urlPrefix}
                />
              </div>
            ))}
          </div>
        ) : null}

        {view ? (
          <div>
            <span className={LABEL}>{m.preview}</span>
            <WhatsAppPreview
              businessName={
                phones.find((phone) => phone.phoneNumberId === phoneNumberId)?.displayPhoneNumber ||
                m.yourBusiness
              }
              header={view.header}
              headerImageUrl={headerMedia === "image" && /^https:\/\/\S+$/.test(headerLink.trim()) ? headerLink.trim() : undefined}
              body={view.body}
              bodyValues={Object.fromEntries(
                Object.entries(params).flatMap(([key, value]) => (value.trim() ? [[key, value.trim()]] : [])),
              )}
              footer={view.footer}
              buttons={view.buttons}
              markValues
            />
            {previewButtonLines.length > 0 ? (
              <div className="mt-1 flex flex-col gap-1">
                {previewButtonLines.map((entry) => (
                  <p key={entry.label} className="m-0 font-mono text-xs break-all text-muted-foreground">
                    {entry.label} {"→"} {entry.url}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : preview ? (
          <div>
            <span className={LABEL}>{m.preview}</span>
            {/* Quiet and inert: `--ghost-fill` is the ghost CONTROL body, and a
                preview that wore it would read as something to click. */}
            <p className="m-0 border border-(--line) bg-muted p-3 text-sm whitespace-pre-wrap text-foreground">
              {preview}
            </p>
            {previewButtonLines.length > 0 ? (
              // The button URLs are the second thing the operator confirms before
              // sending: the typed fill shows next to the body the same way it will
              // be assembled for Meta. An empty slot keeps its `{{n}}` so the
              // preview shows what is still missing.
              <div className="mt-1 flex flex-col gap-1">
                {previewButtonLines.map((entry) => (
                  <p key={entry.label} className="m-0 font-mono text-xs break-all text-muted-foreground">
                    {entry.label} {"→"} {entry.url}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {schedule?.fields}
      </fieldset>

      {schedule ? null : <SendTestAction phase={phase} onSendAnother={sendAnother} label={sendLabel} />}

      {/* Mounted even when empty: a live region that appears with its message is
          not reliably announced, one that fills up is. */}
      <output
        aria-live="polite"
        aria-atomic="true"
        className={notice ? "block border-l-2 border-l-(--line-strong) px-3 py-2" : undefined}
      >
        {notice ? (
          <NoticeBody
            notice={notice}
            wabaId={wabaId}
            phoneNumberId={phoneNumberId}
            template={{ name: templateName, language: languageCode }}
          />
        ) : null}
      </output>

      {schedule ? <ScheduleAction label={schedule.label} busy={phase !== "idle"} /> : null}
    </form>
  );
}

/** The schedule's primary, pinned under the form: it names the time, so the click confirms it. */
function ScheduleAction({ label, busy }: { label: string; busy: boolean }) {
  const m = useMessages(templates).send;
  return (
    <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-(--line) bg-popover px-4 pt-4 pb-1">
      <Button type="submit" className="w-full" aria-busy={busy} disabled={busy}>
        {busy ? m.scheduling : label}
      </Button>
      <p className="m-0 text-center text-xs text-muted-foreground">{m.cancelable}</p>
    </div>
  );
}

/**
 * The form's one act. The submit button is always mounted and, once the
 * payload is sent, stays disabled as "Sent": swapping it for "Send another" in
 * place let React reuse the same DOM button, so the second click of a double
 * click landed on a re-enabled submit. "Send another" sits on its own row
 * below, and unmounts on click, so no click lands on the submit after it.
 */
export function SendTestAction({
  phase,
  onSendAnother,
  label,
}: {
  phase: SendPhase;
  onSendAnother: () => void;
  label?: string;
}) {
  const m = useMessages(templates).send;
  const sending = phase === "sending";
  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="submit" aria-busy={sending} disabled={phase !== "idle"}>
        {phase === "sent" ? m.sent : sending ? m.sending : (label ?? m.sendLabel)}
      </Button>
      {phase === "sent" ? (
        <Button type="button" variant="outline" onClick={onSendAnother}>
          {m.sendAnother}
        </Button>
      ) : null}
    </div>
  );
}

/** Per-code copy, never a raw Graph payload. */
function noticeFor(result: SendTemplateTestResult, e: ErrorCopy = errorsEn): Notice {
  if (result.ok) return { ok: true, messageId: result.messageId };
  const copy = sendTestFailureCopy(result.code, result.detail, e.send);
  return {
    ok: false,
    title: copy.title,
    detail: copy.detail,
    code: result.code,
    action: copy.action,
    // Meta's own sentence explains; it never discriminates, so it sits under
    // the console's words as a secondary line and only when it adds something.
    ...(result.code === "graph" && result.detail ? { secondary: result.detail } : {}),
  };
}

export function NoticeBody({
  notice,
  wabaId,
  phoneNumberId,
  template,
}: {
  notice: Notice;
  wabaId: string;
  phoneNumberId?: string;
  template?: { name: string; language: string };
}) {
  const m = useMessages(templates).send;
  if (notice.ok) {
    return (
      <span className="block text-sm text-foreground">
        <span className="font-mono text-xs">
          {m.sentLine(notice.messageId)}
        </span>{" "}
        {/* Data rule 2: the result links to the row that evidences it. */}
        <Link to="/messages" search={{ wabaId }} className="underline underline-offset-4">
          {m.viewInMessages}
        </Link>
      </span>
    );
  }
  return (
    <span className="block">
      <span className="block text-sm text-destructive-foreground">{notice.title}</span>
      <span className="block text-sm text-muted-foreground">{notice.detail}</span>
      {notice.secondary ? (
        <span className="mt-1 block font-mono text-xs break-words text-muted-foreground">
          {notice.secondary}
        </span>
      ) : null}
      {notice.testPhone ? (
        <Link to="/numbers" search={{ wabaId, test: notice.testPhone }} className="mt-1 block text-sm underline underline-offset-4">
          {m.openNumbers}
        </Link>
      ) : null}
      <FailureActionLink
        action={notice.action}
        code={notice.code ?? null}
        wabaId={wabaId}
        phoneNumberId={phoneNumberId}
        template={template}
      />
    </span>
  );
}

/**
 * The sheet around the form.
 *
 * The title lives here rather than in `SendTestForm` because Base UI's
 * `Dialog.Title` needs the dialog context — which is also why the form is what
 * the tests render.
 */
export function SendTestSheet({
  open,
  onOpenChange,
  status,
  ...form
}: SendTestFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: string | undefined;
}) {
  const m = useMessages(templates);
  const tag = status ? statusTag(status, m) : null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-2">
          <SheetTitle className="font-mono text-sm break-all">
            {form.templateName} {"·"} {form.languageCode}
          </SheetTitle>
          {tag ? (
            <span className="w-fit">
              <StatusTag status={tag.label} tone={tag.tone} />
            </span>
          ) : null}
        </SheetHeader>
        <SendTestForm prefillExamples {...form} />
      </SheetContent>
    </Sheet>
  );
}
