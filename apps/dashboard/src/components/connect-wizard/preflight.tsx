import { useId } from "react";
import { cn } from "@/lib/utils";
import { useConnectCopy } from "./copy";
import { Rail } from "./wizard-frame";

/** Every tie Meta refuses, each with the words Meta shows for it and how to clear it. */
export function BlockerChecklist() {
  const { preflight: t } = useConnectCopy();
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {t.items.map((item) => (
        <li key={item.title} className="flex gap-3">
          <span aria-hidden="true" className="mt-1 size-3 shrink-0 border border-(--line-strong)" />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-foreground">{item.title}</span>
            <span className="text-[13px] leading-4.5 text-foreground/80 italic">{item.shows}</span>
            <span className="text-[13px] leading-4.5 text-muted-foreground">{item.how}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The one optional question before Meta opens on the Business app path. "No"
 * is the default, so it costs nothing; "yes" lists every tie Meta would refuse,
 * so they are cleared in one go instead of one retry each.
 */
export function Preflight({ flagged, onChange }: { flagged: boolean; onChange: (flagged: boolean) => void }) {
  const { preflight: t } = useConnectCopy();
  const name = useId();
  const options = [
    { value: false, label: t.no },
    { value: true, label: t.yes },
  ];
  return (
    <div className="flex flex-col gap-4 border-t border-border pt-5">
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <legend className="float-left m-0 p-0 text-sm font-medium text-pretty text-foreground sm:max-w-sm">{t.question}</legend>
        <div className="flex shrink-0 gap-2">
          {options.map((option) => {
            const checked = flagged === option.value;
            return (
              <label
                key={option.label}
                className={cn(
                  "flex h-9 cursor-pointer items-center border bg-(--ghost-fill) px-3.5 text-sm text-foreground transition-colors hover:bg-(--ghost-fill-hover) has-focus-visible:ring-1 has-focus-visible:ring-ring/50",
                  checked ? "border-foreground font-medium" : "border-(--line-strong) hover:border-(--ghost-edge-hover)",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  checked={checked}
                  onChange={() => onChange(option.value)}
                  className="sr-only"
                />
                {option.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {flagged ? (
        <Rail tone="warning" className="gap-3">
          <p className="m-0 text-sm text-foreground">{t.lead}</p>
          <BlockerChecklist />
        </Rail>
      ) : null}
    </div>
  );
}
