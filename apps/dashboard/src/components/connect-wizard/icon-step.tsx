import { useState } from "react";
import { cn } from "@/lib/utils";
import { useConnectCopy } from "./copy";
import { Stepper } from "./stepper";
import { BackAction, PrimaryAction, Rail, TextAction, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

type App = "regular" | "business";

/** WhatsApp's bubble, holding a phone or a B: the two icons a customer can tell apart. */
function AppIcon({ app }: { app: App }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 fill-none stroke-current" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      {app === "regular" ? (
        <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-.8.8c-.9-.4-1.6-1.1-2-2l.8-.8-1-2Z" />
      ) : (
        <path d="M10 8h2.75a2 2 0 0 1 0 4H10Zm0 4h3.25a2 2 0 0 1 0 4H10Z" />
      )}
    </svg>
  );
}

/**
 * 1.2b: the clarifying question. Catches the regular WhatsApp case before
 * Meta's window opens, where it would only fail (3441069).
 */
export function IconStep({
  onBusinessApp,
  onOtherNumber,
  onBack,
}: {
  onBusinessApp: () => void;
  onOtherNumber: () => void;
  onBack: () => void;
}) {
  const copy = useConnectCopy();
  const t = copy.icon;
  const otherNumber = copy.trouble.otherNumber;
  const [app, setApp] = useState<App | null>(null);
  const apps: { app: App; title: string; name: string }[] = [
    { app: "regular", ...t.regular },
    { app: "business", ...t.business },
  ];
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.lead}</WizardHeading>
      <div role="radiogroup" aria-label={t.title} className="flex flex-col gap-2 sm:flex-row">
        {apps.map((option) => {
          const checked = app === option.app;
          return (
            <label
              key={option.app}
              className={cn(
                "flex flex-1 cursor-pointer flex-col gap-4 border bg-(--ghost-fill) p-5 transition-colors hover:bg-(--ghost-fill-hover) has-focus-visible:ring-1 has-focus-visible:ring-ring/50",
                checked ? "border-foreground" : "border-(--line-strong) hover:border-(--ghost-edge-hover)",
              )}
            >
              <input
                type="radio"
                name="whatsapp-icon"
                value={option.app}
                checked={checked}
                onChange={() => setApp(option.app)}
                className="sr-only"
              />
              <span className="flex items-center justify-between">
                <span aria-hidden="true" className="flex size-12 items-center justify-center border border-(--line-strong) text-ink">
                  <AppIcon app={option.app} />
                </span>
                <span aria-hidden="true" className={cn("flex size-4 items-center justify-center border", checked ? "border-foreground" : "border-(--line-strong)")}>
                  {checked ? <span className="size-2 bg-foreground" /> : null}
                </span>
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-[15px] leading-5 font-semibold text-foreground">{option.title}</span>
                <span className="text-sm text-muted-foreground">{option.name}</span>
              </span>
            </label>
          );
        })}
      </div>
      {app === "regular" ? (
        <Rail tone="warning" className="gap-3">
          <div className="flex flex-col gap-1.5">
            <p className="m-0 text-[15px] leading-5 font-semibold text-foreground">{t.moveTitle}</p>
            <p className="m-0 text-sm text-muted-foreground">{t.moveBody}</p>
          </div>
          <Stepper steps={t.moveSteps.map((step) => ({ key: step.text, ...step }))} className="pt-0.5" />
        </Rail>
      ) : null}
      <WizardFooter>
        <div className="flex flex-wrap items-center gap-5">
          <BackAction onClick={onBack} />
          {app === "regular" ? <TextAction onClick={onOtherNumber}>{otherNumber}</TextAction> : null}
        </div>
        {app ? (
          <PrimaryAction onClick={onBusinessApp} icon={app === "regular" ? null : undefined}>
            {app === "regular" ? t.movedContinue : t.continue}
          </PrimaryAction>
        ) : null}
      </WizardFooter>
    </WizardCard>
  );
}
