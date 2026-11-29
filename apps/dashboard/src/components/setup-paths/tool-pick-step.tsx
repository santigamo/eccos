import { useMessages } from "../../i18n/context";
import { setup } from "../../messages/setup";
import { BackAction, WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";
import { ChoiceList } from "./choice-list";
import { type Tool, toolChoices } from "./tool-guides";

/** 2.B1: which tool gets the messages, so the next screen shows its exact clicks. */
export function ToolPickStep({ onPick, onBack }: { onPick: (tool: Tool) => void; onBack: () => void }) {
  const m = useMessages(setup);
  return (
    <WizardCard>
      <WizardHeading title={m.pick.title}>{m.pick.intro}</WizardHeading>
      <ChoiceList choices={toolChoices(m)} onPick={onPick} />
      <WizardFooter>
        <BackAction onClick={onBack} />
        <p className="m-0 text-sm text-muted-foreground">{m.pick.later}</p>
      </WizardFooter>
    </WizardCard>
  );
}
