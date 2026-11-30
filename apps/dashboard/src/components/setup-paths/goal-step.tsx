import { CheckIcon, CodeXmlIcon, InboxIcon, PlugIcon } from "lucide-react";
import { useMessages } from "../../i18n/context";
import { setup } from "../../messages/setup";
import { WizardCard, WizardFooter, WizardHeading } from "../connect-wizard/wizard-frame";
import { type Choice, ChoiceList } from "./choice-list";

export type Goal = "inbox" | "tool" | "software";

const ICONS = { inbox: InboxIcon, tool: PlugIcon, software: CodeXmlIcon };

/** 2.1: the number is connected; pick the first thing to do with it. */
export function GoalStep({ phone, onPick }: { phone: string; onPick: (goal: Goal) => void }) {
  const m = useMessages(setup).goal;
  const goals: Choice<Goal>[] = (["inbox", "tool", "software"] as const).map((id) => ({ id, icon: ICONS[id], ...m.choices[id] }));
  return (
    <WizardCard>
      <div className="flex flex-col gap-2">
        <p className="m-0 flex items-center gap-2 pb-1 text-[11px] leading-3.5 font-semibold tracking-wider text-foreground uppercase">
          <CheckIcon aria-hidden="true" strokeWidth={2.5} className="size-3.5" />
          {m.connected}
          <span className="font-mono text-xs font-normal tracking-normal text-muted-foreground normal-case">{phone}</span>
        </p>
        <WizardHeading title={m.title}>{m.intro}</WizardHeading>
      </div>
      <ChoiceList choices={goals} onPick={onPick} />
      <WizardFooter>
        <p className="m-0 text-sm text-muted-foreground">{m.notSure}</p>
      </WizardFooter>
    </WizardCard>
  );
}
