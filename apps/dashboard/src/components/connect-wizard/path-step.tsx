import { ArrowRightIcon, CloudIcon, SmartphoneIcon } from "lucide-react";
import type { ConnectPath } from "../../lib/embedded-signup";
import { useConnectCopy } from "./copy";
import { BackAction, TEXT_LINK, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

/** Interactive anatomy: `--ghost-fill` under a `--line-strong` edge that turns on hover. */
export const CHOICE_CARD =
  "group flex w-full items-start gap-4 border border-(--line-strong) bg-(--ghost-fill) p-5 text-left transition-colors hover:border-(--ghost-edge-hover) hover:bg-(--ghost-fill-hover) focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * 1.2: where the number lives today. Fixed once Meta's window opens.
 *
 * The fork exists to prevent one mistake: the new-number path TAKES a number
 * that is live on the WhatsApp Business app OFF the app, and nothing Meta shows
 * says so. Hence the amber line on that card.
 */
export function PathStep({
  onPick,
  onBack,
  onCheck,
}: {
  onPick: (path: ConnectPath) => void;
  /** Absent where this is the first screen, as in the add-number dialog. */
  onBack?: () => void;
  onCheck: () => void;
}) {
  const { path: t } = useConnectCopy();
  const paths: { path: ConnectPath; icon: typeof CloudIcon; title: string; detail: string; warn?: string }[] = [
    { path: "business-app", icon: SmartphoneIcon, ...t.businessApp },
    { path: "new-number", icon: CloudIcon, ...t.newNumber },
  ];
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.lead}</WizardHeading>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {paths.map(({ path, icon: Icon, title, detail, warn }) => (
          <li key={path}>
            <button type="button" onClick={() => onPick(path)} className={CHOICE_CARD}>
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center border border-(--line-strong) text-ink transition-colors group-hover:border-(--ghost-edge-hover)"
              >
                <Icon className="size-4.5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[15px] leading-5 font-semibold text-foreground">{title}</span>
                <span className="text-sm text-pretty text-muted-foreground">{detail}</span>
                {warn ? <span className="text-sm font-medium text-pretty text-warning-foreground">{warn}</span> : null}
              </span>
              <span aria-hidden="true" className="flex h-10 w-5 shrink-0 items-center justify-center text-foreground">
                <ArrowRightIcon className="size-4.5" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <WizardFooter>
        {onBack ? <BackAction onClick={onBack} /> : <span />}
        <p className="m-0 text-sm text-muted-foreground">
          {t.notSure}{" "}
          <button type="button" onClick={onCheck} className={TEXT_LINK}>
            {t.check}
          </button>
        </p>
      </WizardFooter>
    </WizardCard>
  );
}
