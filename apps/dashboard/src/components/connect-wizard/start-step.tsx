import type { ReactNode } from "react";
import { CirclePlusIcon, ExternalLinkIcon, LaptopIcon, SmartphoneIcon, UserRoundIcon } from "lucide-react";
import type { ConnectPath } from "../../lib/embedded-signup";
import { CONNECT_RETURN_PATH } from "../../server/gateway";
import { CopyButton } from "../dashboard/copy-button";
import { Chip } from "./chips";
import { useConnectCopy } from "./copy";
import { PrimaryAction, TextAction, Tile, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

/** The WhatsApp Business mark, drawn square: the letter B in the brand ink. */
function BusinessMark() {
  return (
    <span className="flex size-7 items-center justify-center bg-ink text-sm font-bold text-primary-foreground">B</span>
  );
}

/** 1: what to have, where the number lives, what Meta will check, and "Open Meta". */
export function StartStep({
  path,
  onPath,
  onOpen,
  onRegular,
  disabled,
  awaiting,
  checklist,
  notice,
}: {
  path: ConnectPath;
  onPath: (path: ConnectPath) => void;
  onOpen: () => void;
  /** The number is on regular WhatsApp: its guide, before Meta opens. */
  onRegular: () => void;
  /** Something stands before Meta may open: the role, a closed workspace. */
  disabled: boolean;
  /** Meta's script finished loading after the first click: the next click opens it. */
  awaiting: boolean;
  /** What to check before Meta opens, on the Business app path. */
  checklist?: ReactNode;
  notice?: ReactNode;
}) {
  const { start: t } = useConnectCopy();
  const link = typeof window === "undefined" ? CONNECT_RETURN_PATH : `${window.location.origin}${CONNECT_RETURN_PATH}`;
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.line}</WizardHeading>
      <div className="flex flex-wrap gap-2">
        <Chip icon={<UserRoundIcon aria-hidden="true" className="size-3.5 text-ink" />}>{t.needs[0]?.label}</Chip>
        <Chip icon={<SmartphoneIcon aria-hidden="true" className="size-3.5 text-ink" />}>{t.needs[1]?.label}</Chip>
      </div>
      <div className="flex items-center gap-3 border border-(--line-strong) px-3 py-2.5 sm:hidden">
        <LaptopIcon aria-hidden="true" className="size-4 shrink-0 text-warning-foreground" />
        <span className="flex-1 text-sm text-foreground">{t.computer.label}</span>
        <CopyButton value={link} label={t.computer.action} variant="link" className="h-auto px-0 py-0 text-sm font-medium underline" />
      </div>
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="m-0 mb-3 p-0 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
          {t.where.label}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Tile
            icon={<BusinessMark />}
            label={t.businessApp.label}
            sub={t.businessApp.line}
            selected={path === "business-app"}
            onClick={() => onPath("business-app")}
          />
          <Tile
            icon={<CirclePlusIcon className="size-7" strokeWidth={1.5} />}
            label={t.newNumber.label}
            sub={t.newNumber.line}
            selected={path === "new-number"}
            onClick={() => onPath("new-number")}
          />
        </div>
        {path === "new-number" ? <p className="m-0 text-sm font-medium text-warning-foreground">{t.newNumber.warn}</p> : null}
      </fieldset>
      {path === "business-app" ? checklist : null}
      {notice}
      <WizardFooter>
        <TextAction onClick={onRegular}>{t.regular.action}</TextAction>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-4">
          {awaiting ? <p className="m-0 text-center text-[13px] text-muted-foreground">{t.ready.line}</p> : null}
          <PrimaryAction onClick={onOpen} disabled={disabled} icon={<ExternalLinkIcon aria-hidden="true" className="size-4" />}>
            {t.open.action}
          </PrimaryAction>
        </div>
      </WizardFooter>
    </WizardCard>
  );
}
