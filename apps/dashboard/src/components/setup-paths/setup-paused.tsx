import { useMessages } from "../../i18n/context";
import { setup } from "../../messages/setup";
import { WizardCard, WizardHeading } from "../connect-wizard/wizard-frame";

/** /setup while sends are paused: a live test cannot pass, so none is offered. The pause banner above carries the CTA. */
export function SetupPaused() {
  const m = useMessages(setup).paused;
  return (
    <div className="flex w-full max-w-160 flex-col gap-4">
      <WizardCard>
        <WizardHeading title={m.title}>{m.body}</WizardHeading>
      </WizardCard>
    </div>
  );
}
