import { isSubscriberUrl } from "@eccos/core/subscriber-url";
import { type FormEvent, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { useMessages } from "../../i18n/context";
import { friendlyFailure } from "../../lib/failure";
import { rich } from "../../lib/rich-text";
import { errors } from "../../messages/errors";
import { setup } from "../../messages/setup";
import { setSubscriberConfig } from "../../server/gateway";
import { withStepUp } from "../../lib/step-up";
import { Callout } from "../ui/callout";
import { Stepper } from "../connect-wizard/stepper";
import { BackAction, PrimaryAction, Rail, WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";
import { PLACEHOLDERS, type Tool } from "./tool-guides";

/**
 * 2.B2: the tool's clicks, then its address saved as this WABA's forwarding
 * target, through the same server function /webhooks uses. The secret is left
 * as it is: an untouched secret means keep. Make, n8n and Zapier get messages
 * only, since their flows take every POST for a customer's message; the
 * customer's own system (`other`) gets everything.
 */
export function ToolAddressStep({
  tool,
  wabaId,
  initialUrl = "",
  onSaved,
  onBack,
}: {
  tool: Tool;
  wabaId: string;
  initialUrl?: string;
  /** `savedAt` is the gateway's clock after the write. */
  onSaved: (url: string, savedAt: number) => void;
  onBack: () => void;
}) {
  const m = useMessages(setup);
  const e = useMessages(errors);
  const guide = m.guides[tool];
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();
  const valid = isSubscriberUrl(url);

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const target = url.trim();
      const res = await withStepUp(() => setSubscriberConfig({ data: { url: target, wabaId, messagesOnly: tool !== "other" } }));
      if (res.ok) onSaved(target, res.data.savedAt);
      else setError(friendlyFailure(res, m.address.failed, e.failure));
    } finally {
      setBusy(false);
    }
  }

  const paste = (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-2">
      <Input
        id={field}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder={PLACEHOLDERS[tool]}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-invalid={url.trim() !== "" && !valid}
        aria-describedby={`${field}-hint`}
        className="h-11 bg-(--ghost-fill) px-3.5 font-mono text-[13px] md:text-[13px]"
      />
      <p id={`${field}-hint`} className="m-0 text-[13px] leading-4.5 text-muted-foreground">
        {m.address.hint}
      </p>
      {error ? <Callout tone="error">{error}</Callout> : null}
    </form>
  );

  return (
    <WizardCard>
      <WizardHeading title={m.address.title(tool === "other" ? null : guide.name)} />
      <Rail tone="neutral" className="gap-1">
        <p className="m-0 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
          {m.address.whatIs}
        </p>
        <p className="m-0 text-sm text-muted-foreground">{m.address.whatIsBody(guide.owner)}</p>
      </Rail>
      <Stepper
        steps={[
          ...guide.steps.map((step, i) => ({ key: String(i), text: rich(step.text), note: step.note ? rich(step.note) : undefined })),
          { key: "paste", text: <label htmlFor={field}>{m.address.paste}</label>, extra: paste },
        ]}
      />
      <WizardFooter>
        <BackAction onClick={onBack} />
        <PrimaryAction onClick={() => void save()} disabled={!valid || busy}>
          {m.address.save}
        </PrimaryAction>
      </WizardFooter>
    </WizardCard>
  );
}
