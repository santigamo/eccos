import { ArrowRightIcon } from "lucide-react";
import { type PickerOption, pickerOrder } from "../../lib/connect-trouble";
import { cn } from "@/lib/utils";
import { useConnectCopy } from "./copy";
import { CHOICE_CARD } from "./path-step";
import { Status } from "./trouble-parts";
import { SectionLabel } from "./wizard-frame";

/**
 * Meta's window closed without saying why: the customer tells us in one click
 * which message they saw, and lands on its fix. A quick close puts the login and
 * a slip first.
 */
export function BlockerPicker({ openFor, onPick }: { openFor?: number; onPick: (option: PickerOption) => void }) {
  const { trouble: t } = useConnectCopy();
  return (
    <>
      <Status tone="neutral" label={t.notFinished} title={t.picker.title}>
        {t.picker.body}
      </Status>
      <div>
        <SectionLabel>{t.picker.label}</SectionLabel>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {pickerOrder(openFor).map((option) => (
            <li key={option}>
              <button type="button" onClick={() => onPick(option)} className={cn(CHOICE_CARD, "items-center gap-3 px-4 py-3")}>
                <span className="min-w-0 flex-1 text-sm font-medium text-pretty text-foreground">{t.picker.options[option]}</span>
                <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
