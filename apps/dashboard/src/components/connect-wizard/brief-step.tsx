import { type ReactNode, useState } from "react";
import { ExternalLinkIcon } from "lucide-react";
import { track } from "../../lib/analytics";
import type { ConnectPath } from "../../lib/embedded-signup";
import { useConnectCopy } from "./copy";
import { MetaScreens } from "./meta-screens";
import { Preflight } from "./preflight";
import { BackAction, PrimaryAction, Rail, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

/** 1.3 and 1.3b: what Meta's window will ask, for the chosen path. "Open Meta" lives here. */
export function BriefStep({
  path,
  onOpen,
  onBack,
  disabled,
  awaiting,
  notice,
}: {
  path: ConnectPath;
  onOpen: () => void;
  onBack: () => void;
  /** Something stands before Meta may open: the role, a closed workspace. */
  disabled: boolean;
  /** Meta's script finished loading after the first click: the next click opens it. */
  awaiting: boolean;
  /** What stands before Meta, said above the action. */
  notice?: ReactNode;
}) {
  const { brief: t } = useConnectCopy();
  const [flagged, setFlagged] = useState(false);
  function open() {
    if (path === "business-app") track("preflight_blocker_flag", { flagged });
    onOpen();
  }
  return (
    <WizardCard>
      <WizardHeading title={t.title}>{t.lead}</WizardHeading>
      <MetaScreens path={path} />
      {path === "new-number" ? (
        <Rail tone="warning" className="gap-1">
          <p className="m-0 text-sm text-foreground">
            <strong className="font-semibold">{t.newNumberWarnLead}</strong> {t.newNumberWarn}
          </p>
        </Rail>
      ) : (
        <Preflight flagged={flagged} onChange={setFlagged} />
      )}
      {notice}
      <WizardFooter>
        <BackAction onClick={onBack} />
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-4">
          <p className="m-0 text-center text-[13px] leading-4.5 text-muted-foreground sm:text-left">
            {awaiting ? t.ready : t.keepOpen}
          </p>
          <PrimaryAction onClick={open} disabled={disabled} icon={<ExternalLinkIcon aria-hidden="true" className="size-4" />}>
            {t.open}
          </PrimaryAction>
        </div>
      </WizardFooter>
    </WizardCard>
  );
}
