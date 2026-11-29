import { Link2OffIcon, SmartphoneIcon, UserRoundIcon } from "lucide-react";
import { CopyButton } from "../dashboard/copy-button";
import { CONNECT_RETURN_PATH } from "../../server/gateway";
import { useConnectCopy } from "./copy";
import { PrimaryAction, Rail, SectionLabel, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

const ICONS = [UserRoundIcon, SmartphoneIcon, Link2OffIcon];

/** 1.1: what to have at hand, and on a phone, why a computer goes better. */
export function ReadyStep({ onContinue }: { onContinue: () => void }) {
  const { ready: t } = useConnectCopy();
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.lead}</WizardHeading>
      <Rail tone="warning" className="gap-2 pl-4 sm:hidden">
        <p className="m-0 text-[15px] leading-5 font-semibold text-foreground">{t.computerTitle}</p>
        <p className="m-0 text-sm text-muted-foreground">{t.computerBody}</p>
        <CopyButton
          value={typeof window === "undefined" ? CONNECT_RETURN_PATH : `${window.location.origin}${CONNECT_RETURN_PATH}`}
          label={t.copyLink}
          variant="link"
          className="h-auto self-start px-0 py-0 text-sm font-medium text-foreground underline decoration-1 underline-offset-3"
        />
      </Rail>
      <div>
        <SectionLabel>{t.needsLabel}</SectionLabel>
        <ul className="m-0 list-none p-0">
          {t.needs.map(({ title, body }, i) => {
            const Icon = ICONS[i] ?? Link2OffIcon;
            return (
              <li key={title} className={i === t.needs.length - 1 ? "flex items-start gap-4 border-t border-border pt-4" : "flex items-start gap-4 border-t border-border py-4"}>
                <span aria-hidden="true" className="flex h-5 w-6 shrink-0 items-center justify-center text-foreground">
                  <Icon className="size-4.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="m-0 text-[15px] leading-5 font-semibold text-foreground">{title}</p>
                  <p className="m-0 text-sm text-muted-foreground">{body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <WizardFooter>
        <p className="m-0 text-center text-[13px] leading-4.5 text-muted-foreground sm:text-left">{t.ownership}</p>
        <PrimaryAction onClick={onContinue}>
          {t.continue}
          <span className="sm:hidden">{t.continueHere}</span>
        </PrimaryAction>
      </WizardFooter>
    </WizardCard>
  );
}
