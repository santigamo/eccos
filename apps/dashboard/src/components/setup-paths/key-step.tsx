import { type FormEvent, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { useMessages } from "../../i18n/context";
import { friendlyFailure } from "../../lib/failure";
import { errors } from "../../messages/errors";
import { setup } from "../../messages/setup";
import { issueApiKey } from "../../server/gateway";
import { Callout } from "../ui/callout";
import { BackAction, PrimaryAction, Rail, WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";

/** 2.C1: an API key, named, issued through the same server function /api-keys uses. */
export function KeyStep({ onIssued, onBack }: { onIssued: (apiKey: string) => void; onBack: () => void }) {
  const m = useMessages(setup).key;
  const e = useMessages(errors);
  const shown = useShownWorkspace();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();

  async function create(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await issueApiKey({ data: { label: label.trim() || undefined, ...shown } });
      if (res.ok) onIssued(res.data.apiKey);
      else setError(friendlyFailure(res, m.failed, e.failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <WizardCard>
      <WizardHeading title={m.title} />
      <Rail tone="neutral" className="gap-1">
        <p className="m-0 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">{m.whatIs}</p>
        <p className="m-0 text-sm text-muted-foreground">
          {m.whatIsBody}
        </p>
      </Rail>
      <form onSubmit={(e) => void create(e)} className="flex flex-col gap-2">
        <label htmlFor={field} className="text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
          {m.nameLabel}
        </label>
        <Input
          id={field}
          value={label}
          maxLength={100}
          placeholder={m.namePlaceholder}
          onChange={(e) => setLabel(e.target.value)}
          className="h-11 bg-(--ghost-fill) px-3.5 text-sm md:text-sm"
        />
        <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">{m.nameHint}</p>
        {error ? <Callout tone="error">{error}</Callout> : null}
      </form>
      <WizardFooter>
        <BackAction onClick={onBack} />
        <PrimaryAction onClick={() => void create()} disabled={busy}>
          {m.create}
        </PrimaryAction>
      </WizardFooter>
    </WizardCard>
  );
}
