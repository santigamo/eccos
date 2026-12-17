import type { LucideIcon } from "lucide-react";
import { BanIcon, BotIcon, Building2Icon, CopyIcon, FlagIcon, LogInIcon, QrCodeIcon } from "lucide-react";
import type { ExclusiveBlocker, PickedBlocker } from "../../lib/connect-trouble";
import { CopilotEntry } from "../copilot";
import { CopyButton } from "../dashboard/copy-button";
import { useConnectCopy } from "./copy";
import { Button } from "@/components/ui/button";
import { BackAction, PRIMARY_ACTION_CLASS, PrimaryAction, TEXT_LINK, TextAction, Tile, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

const STUCK: ["login" | "qr" | "refused", LucideIcon][] = [
  ["login", LogInIcon],
  ["qr", QrCodeIcon],
  ["refused", BanIcon],
];

/** 3: Meta's window closed with no word from Meta. One click names where; the green button is the answer to a slip. */
export function StuckStep({
  silent = false,
  onPick,
  onReopen,
  onOtherNumber,
}: {
  /** Meta posted nothing before the window closed: it may have been cut off after 10 s instead of cancelled. */
  silent?: boolean;
  onPick: (picked: PickedBlocker) => void;
  onReopen: () => void;
  onOtherNumber: () => void;
}) {
  const { stuck: t } = useConnectCopy();
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.line}</WizardHeading>
      <div className="grid gap-2 sm:grid-cols-3">
        {STUCK.map(([key, Icon]) => (
          <Tile
            key={key}
            className="items-center text-center"
            icon={<Icon className="size-6" strokeWidth={1.75} />}
            label={t.tiles[key].label}
            onClick={() => onPick(key)}
          />
        ))}
      </div>
      {silent ? (
        <p className="m-0 border-l-2 border-(--line-strong) py-0.5 pl-4 text-sm text-muted-foreground">
          {t.stillOpen.line}{" "}
          <button type="button" onClick={() => onPick("lost")} className={TEXT_LINK}>
            {t.stillOpen.action}
          </button>
        </p>
      ) : null}
      <WizardFooter>
        <p className="m-0 text-sm text-muted-foreground">
          <button type="button" onClick={onOtherNumber} className={TEXT_LINK}>
            {t.otherNumber.action}
          </button>
          {" · "}
          <button type="button" onClick={() => onPick("other")} className={TEXT_LINK}>
            {t.other.action}
          </button>
          <CopilotEntry className={TEXT_LINK} before=" · " />
        </p>
        <PrimaryAction
          onClick={() => {
            onPick("reopen");
            onReopen();
          }}
          icon={null}
        >
          {t.reopen.action}
        </PrimaryAction>
      </WizardFooter>
    </WizardCard>
  );
}

/** 3b: Meta's window was lost to this page, not closed by the customer, and may still be open: did they finish there? */
export function LostStep({
  onPick,
  onReopen,
  onBack,
  onOtherNumber,
}: {
  onPick: (picked: PickedBlocker) => void;
  onReopen: () => void;
  onBack?: () => void;
  onOtherNumber: () => void;
}) {
  const { lost: t, stuck } = useConnectCopy();
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.line}</WizardHeading>
      <p className="m-0 text-sm font-medium text-foreground">{t.label}</p>
      <WizardFooter>
        {onBack ? <BackAction onClick={onBack} /> : <TextAction onClick={onOtherNumber}>{stuck.otherNumber.action}</TextAction>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onPick("reopen");
              onReopen();
            }}
            className="h-12 w-full px-5 text-[15px] leading-5 font-medium sm:h-11 sm:w-auto"
          >
            {t.reopen.action}
          </Button>
          <PrimaryAction onClick={() => onPick("finished")} icon={null}>
            {t.finished.action}
          </PrimaryAction>
        </div>
      </WizardFooter>
    </WizardCard>
  );
}

/**
 * 3c: they finished in the lost window, yet nothing reached Eccos. Nobody can finish it from here
 * without Meta's code, so the step is to repeat the connection in another browser: the link is this page.
 */
export function LostFinishedStep({ onBack, onWrite }: { onBack: () => void; onWrite: () => void }) {
  const {
    lost: { told: t },
    copyLabels,
  } = useConnectCopy();
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.line}</WizardHeading>
      <p className="m-0 text-sm text-pretty text-foreground">{t.detail}</p>
      <WizardFooter>
        <div className="flex flex-col gap-3">
          <BackAction onClick={onBack}>{t.back.action}</BackAction>
          <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">
            {t.again}{" "}
            <button type="button" onClick={onWrite} className="font-medium text-foreground underline decoration-1 underline-offset-3">
              {t.write.action}
            </button>
          </p>
        </div>
        <CopyButton
          value={`${window.location.origin}${window.location.pathname}`}
          label={t.copy.action}
          labels={copyLabels}
          icon={<CopyIcon aria-hidden="true" className="size-4" />}
          className={PRIMARY_ACTION_CLASS}
        />
      </WizardFooter>
    </WizardCard>
  );
}

const SAID: [ExclusiveBlocker, LucideIcon, string][] = [
  ["meta-ai", BotIcon, "#3441060"],
  ["page", FlagIcon, "#2655123"],
  ["provider", Building2Icon, "#3441067"],
  ["unverified", BanIcon, "#2655122"],
];

/** 4: after "Meta refused my number", Meta's own words and code, each opening its fix. */
export function SaidStep({ onPick, onBack }: { onPick: (blocker: ExclusiveBlocker) => void; onBack: () => void }) {
  const { said: t } = useConnectCopy();
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.line}</WizardHeading>
      <div className="grid gap-2 sm:grid-cols-2">
        {SAID.map(([key, Icon, code]) => (
          <Tile
            key={key}
            className="flex-row items-center"
            icon={<Icon className="size-5" strokeWidth={1.75} />}
            label={t.tiles[key].label}
            sub={<span className="font-mono text-xs">{code}</span>}
            onClick={() => onPick(key)}
          />
        ))}
      </div>
      <WizardFooter>
        <BackAction onClick={onBack} />
        <span />
      </WizardFooter>
    </WizardCard>
  );
}
