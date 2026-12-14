import { type ReactNode, useState } from "react";
import { AppWindowIcon, ArrowRightIcon, CopyIcon, ExternalLinkIcon, MonitorIcon, QrCodeIcon, SmartphoneIcon } from "lucide-react";
import type { FixCard as FixCopy, FixPlace } from "../../messages/connect-flow/en";
import { type ExclusiveBlocker, type Fix, otherBlockers } from "../../lib/connect-trouble";
import { CopyButton } from "../dashboard/copy-button";
import { cn } from "@/lib/utils";
import { META_BUSINESS_SETTINGS } from "../../lib/meta-links";
import { CopilotEntry } from "../copilot";
import { Chip, PathChips } from "./chips";
import { useConnectCopy } from "./copy";
import { BackAction, PrimaryAction, TEXT_LINK, TextAction, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

const PLACE_ICON: Record<FixPlace, typeof SmartphoneIcon> = { app: SmartphoneIcon, computer: MonitorIcon, meta: AppWindowIcon };
const OUTLINE_LINK = "inline-flex h-9 items-center gap-2 border border-(--line-strong) px-3.5 text-sm font-medium text-foreground hover:border-(--ghost-edge-hover)";
/** Cards whose way out is to try again, not to fix something first. */
const REOPEN: Fix[] = ["qr", "login", "popup"];

/** Meta's references, which its support asks for. */
export function Refs({ refs }: { refs: string }) {
  const { copyLabels } = useConnectCopy();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="font-mono text-xs text-muted-foreground">{refs}</span>
      <CopyButton
        value={refs}
        labels={copyLabels}
        icon={<CopyIcon aria-hidden="true" className="size-3" />}
        variant="link"
        className="h-auto gap-1.5 px-0 py-1 text-xs text-foreground underline underline-offset-3"
      />
    </div>
  );
}

/** The app's bottom bar with the Tools tab lit: where the AI agent lives. */
function PhoneMock() {
  return (
    <div aria-hidden="true" className="hidden h-24 w-16 shrink-0 flex-col justify-between border border-(--line-strong) p-1.5 sm:flex">
      <span className="flex flex-col gap-1">
        <span className="h-0.5 w-9 bg-(--line-strong)" />
        <span className="h-0.5 w-6 bg-(--line-strong)" />
      </span>
      <span className="flex justify-between">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("size-2", i === 2 ? "bg-ink" : "border border-(--line-strong)")} />
        ))}
      </span>
    </div>
  );
}

/** The QR crossed out, then a code: what the access code replaces. */
function AccessCodePictogram() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-4 border border-border py-5">
      <span className="relative flex size-12 items-center justify-center border border-(--line-strong) text-muted-foreground">
        <QrCodeIcon className="size-6" />
        <span className="absolute h-0.5 w-14 rotate-45 bg-destructive-foreground" />
      </span>
      <ArrowRightIcon className="size-4 text-muted-foreground" />
      <span className="border border-ink px-3 py-2 font-mono text-lg tracking-widest text-foreground">A7K2-9PQ4</span>
    </div>
  );
}

/** The address bar with the blocked pop-up icon at its right end. */
function PopupPictogram() {
  const host = typeof window === "undefined" ? "" : window.location.host;
  return (
    <div aria-hidden="true" className="flex h-11 items-center gap-2.5 border border-(--line-strong) bg-background px-3">
      <span className="size-2.5 shrink-0 border border-(--line-strong)" />
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{host}</span>
      <span className="flex size-6.5 shrink-0 items-center justify-center border border-warning">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5 fill-none stroke-foreground" strokeWidth={2} strokeLinecap="round">
          <rect x="3" y="5" width="14" height="12" />
          <path d="m15 15 6 6m0-6-6 6" />
        </svg>
      </span>
    </div>
  );
}

/**
 * 5: one template for every blocker. Where to go, the labels to tap as chips,
 * the detail behind one disclosure, and a retry that opens Meta from the click.
 */
export function FixCardView({
  fix,
  refs,
  onDone,
  onBack,
  onOtherNumber,
  onSeeAlso,
}: {
  fix: Fix;
  /** Meta's references, when Meta reported the code. */
  refs?: string;
  /** Open Meta again, from this click. Absent while the card only explains a check before Meta. */
  onDone?: () => void;
  /** Present when the card was reached from a list. */
  onBack?: () => void;
  onOtherNumber: () => void;
  onSeeAlso: (blocker: ExclusiveBlocker) => void;
}) {
  const t = useConnectCopy();
  const card: FixCopy = t.cards[fix];
  const [iphone, setIphone] = useState(false);
  const path = iphone && card.iphone ? card.iphone : card.path;
  const others = otherBlockers(fix);
  const Place = card.where ? PLACE_ICON[card.where] : null;

  let extra: ReactNode = null;
  if (fix === "qr") extra = <AccessCodePictogram />;
  if (fix === "popup") extra = <PopupPictogram />;
  if (fix === "provider") {
    extra = (
      <CopyButton
        value={t.fix.release}
        label={t.fix.copyRelease.action}
        variant="outline"
        icon={<CopyIcon aria-hidden="true" className="size-3.5" />}
        className="h-9 gap-2 self-start px-3.5 text-sm"
      />
    );
  }
  if (fix === "login") {
    extra = (
      <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" className={cn(OUTLINE_LINK, "self-start")}>
        {t.fix.openFacebook.action}
        <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
      </a>
    );
  }

  return (
    <WizardCard>
      <div className="flex items-start gap-6">
        <div className="flex-1">
          <WizardHeading title={card.title}>{card.line}</WizardHeading>
        </div>
        {fix === "meta-ai" ? <PhoneMock /> : null}
      </div>
      {extra}
      {Place && card.where ? (
        <div className="flex flex-col gap-2.5">
          <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <Place aria-hidden="true" className="size-3.5" />
            {t.fix.places[card.where].label}
            {card.where === "computer" ? (
              <a href={META_BUSINESS_SETTINGS} target="_blank" rel="noreferrer" className={cn(TEXT_LINK, "inline-flex items-center gap-1")}>
                {t.fix.openSettings.action}
                <ExternalLinkIcon aria-hidden="true" className="size-3" />
              </a>
            ) : null}
          </p>
          {path ? <PathChips path={path} /> : null}
        </div>
      ) : path ? (
        <PathChips path={path} />
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {card.iphone ? (
          <fieldset aria-label={`${t.fix.platforms.android} / ${t.fix.platforms.iphone}`} className="m-0 flex gap-3 border-0 p-0">
            {([false, true] as const).map((on) => (
              <button
                key={String(on)}
                type="button"
                aria-pressed={iphone === on}
                onClick={() => setIphone(on)}
                className={cn(iphone === on ? "font-semibold text-foreground underline underline-offset-3" : "text-muted-foreground hover:text-foreground")}
              >
                {on ? t.fix.platforms.iphone : t.fix.platforms.android}
              </button>
            ))}
          </fieldset>
        ) : null}
        {card.detail ? (
          <details className="w-full sm:w-auto">
            <summary className={cn(TEXT_LINK, "cursor-pointer list-none")}>{t.fix.stepByStep.label}</summary>
            <p className="m-0 mt-2 max-w-prose text-[13px] leading-5 text-muted-foreground">{card.detail}</p>
          </details>
        ) : null}
      </div>
      {others.length > 0 ? (
        <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {t.fix.seeAlso.label}
          {others.map((blocker) => (
            <button key={blocker} type="button" onClick={() => onSeeAlso(blocker)} className="focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none hover:[&>span]:border-(--ghost-edge-hover)">
              <Chip>{t.said.tiles[blocker].label}</Chip>
            </button>
          ))}
        </p>
      ) : null}
      {refs ? <Refs refs={refs} /> : null}
      <CopilotEntry className={cn(TEXT_LINK, "self-start")} />
      <WizardFooter>
        {onBack ? <BackAction onClick={onBack} /> : <TextAction onClick={onOtherNumber}>{t.fix.otherNumber.action}</TextAction>}
        {onDone ? (
          <PrimaryAction onClick={onDone} icon={null}>
            {REOPEN.includes(fix) ? t.fix.reopen.action : t.fix.done.action}
          </PrimaryAction>
        ) : null}
      </WizardFooter>
    </WizardCard>
  );
}
