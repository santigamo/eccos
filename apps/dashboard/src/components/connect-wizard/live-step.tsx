import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import type { OwnerBusiness } from "@eccos/gateway-contract";
import {
  ArrowRightIcon,
  BanIcon,
  BriefcaseIcon,
  CheckIcon,
  HashIcon,
  MessageCircleIcon,
  PhoneIcon,
  QrCodeIcon,
  UserRoundIcon,
} from "lucide-react";
import type { ConnectLive } from "../../lib/connect-live";
import type { ConnectPath } from "../../lib/embedded-signup";
import { getAccountResources } from "../../server/gateway";
import { Button } from "@/components/ui/button";
import { Chip } from "./chips";
import { useConnectCopy } from "./copy";
import { SelfTest } from "./self-test";
import { PrimaryAction, TextAction, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";

const KICKER = "m-0 flex items-center gap-2 text-[11px] leading-3.5 font-semibold tracking-wider text-foreground uppercase";

type Screen = "login" | "business" | "qr" | "chats" | "number" | "code";
const SCREENS: Record<ConnectPath, [Screen, LucideIcon][]> = {
  "business-app": [
    ["login", UserRoundIcon],
    ["business", BriefcaseIcon],
    ["qr", QrCodeIcon],
    ["chats", MessageCircleIcon],
  ],
  "new-number": [
    ["login", UserRoundIcon],
    ["business", BriefcaseIcon],
    ["number", PhoneIcon],
    ["code", HashIcon],
  ],
};

/** A way out Meta shows small, with the label to look for. */
function Tip({ icon, label, chip }: { icon: LucideIcon; label: string; chip: string }) {
  const Icon = icon;
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm text-foreground">
      <Icon aria-hidden="true" className="size-4 text-warning-foreground" />
      {label}
      <ArrowRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      <Chip strong>{chip}</Chip>
    </li>
  );
}

/**
 * 2: Meta's window is open. We cannot see which of its screens the customer is
 * on, so the strip is a map, not a progress bar.
 */
export function LiveStep({
  path,
  slow,
  answered,
  onCancel,
  onReopen,
}: {
  path: ConnectPath;
  /** Nothing took focus after the window should have opened. */
  slow: boolean;
  /** Meta answered: the exchange is in flight and may not be abandoned. */
  answered: boolean;
  onCancel: () => void;
  onReopen: () => void;
}) {
  const { live: t } = useConnectCopy();
  return (
    <WizardCard>
      <div className="flex flex-col gap-2">
        <p className={KICKER}>
          <span aria-hidden="true" className="size-1.5 bg-ink" />
          {t.kicker.label}
        </p>
        <WizardHeading title={t.title}>{t.line}</WizardHeading>
      </div>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4">
        {SCREENS[path].map(([screen, Icon]) => (
          <li key={screen} className="flex flex-col items-center gap-2 border border-border px-2 py-4 text-center">
            <Icon aria-hidden="true" className="size-5 text-foreground" />
            <span className="text-[13px] leading-4.5 text-muted-foreground">{t.screens[screen].label}</span>
          </li>
        ))}
      </ol>
      {slow && !answered ? <p className="m-0 text-sm text-warning-foreground">{t.slow.line}</p> : null}
      {answered ? null : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {path === "business-app" ? <Tip icon={QrCodeIcon} label={t.tips.qr.label} chip={t.tips.qr.path[0] ?? ""} /> : null}
          <Tip icon={BanIcon} label={t.tips.greyed.label} chip={t.tips.greyed.path[0] ?? ""} />
        </ul>
      )}
      {answered ? null : (
        <WizardFooter>
          <button type="button" onClick={onCancel} className="self-start text-sm font-medium text-muted-foreground hover:text-foreground">
            {t.cancel.action}
          </button>
          <Button
            type="button"
            variant="outline"
            onClick={onReopen}
            className="h-12 w-full px-5 text-[15px] leading-5 font-medium sm:h-11 sm:w-auto"
          >
            {t.reopen.action}
          </Button>
        </WizardFooter>
      )}
    </WizardCard>
  );
}

/**
 * `suspect`: Meta refused this number's history import with #10, so its sends may be refused too; null until read.
 * `owner`: the portfolio its billing is fixed in, once Meta has said.
 */
function useConnectedWaba(phoneNumberId: string | undefined): { suspect: boolean | null; owner: OwnerBusiness | null } {
  const [read, setRead] = useState<{ suspect: boolean | null; owner: OwnerBusiness | null }>({
    suspect: phoneNumberId ? null : false,
    owner: null,
  });
  useEffect(() => {
    if (!phoneNumberId) return;
    let current = true;
    void getAccountResources()
      .then((res) => {
        const waba = res.ok ? res.data.wabas.find((w) => w.phones.some((p) => p.phoneNumberId === phoneNumberId)) : undefined;
        if (current) setRead({ suspect: waba?.capabilities.send.suspect === true, owner: waba?.ownerBusiness ?? null });
      })
      .catch(() => current && setRead({ suspect: false, owner: null }));
    return () => {
      current = false;
    };
  }, [phoneNumberId]);
  return read;
}

/**
 * The number is registered. A test WhatsApp to the customer's own mobile can
 * activate it on the spot; `onContinue` goes on to setting it up (/setup).
 */
export function ConnectedStep({ live, onContinue }: { live: ConnectLive; onContinue: () => void }) {
  const { connected: t } = useConnectCopy();
  const connected = live.connected;
  const { suspect, owner } = useConnectedWaba(connected?.phoneNumberId);
  const [delivered, setDelivered] = useState(false);
  const canTest = Boolean(connected?.phoneNumberId && connected.wabaId);
  return (
    <WizardCard>
      <div className="flex flex-col gap-2">
        <p className={KICKER}>
          <CheckIcon aria-hidden="true" strokeWidth={2.5} className="size-3.5 text-ink" />
        </p>
        <WizardHeading title={t.title}>
          <span className="font-mono text-[13px] text-foreground">{connected?.phone || t.yourNumber.label}</span>
        </WizardHeading>
        {suspect ? <p className="m-0 text-sm text-warning-foreground">{t.suspect.line}</p> : null}
      </div>
      {canTest && connected ? (
        <SelfTest
          wabaId={connected.wabaId}
          phoneNumberId={connected.phoneNumberId}
          business={connected.phone}
          owner={owner}
          onDelivered={() => setDelivered(true)}
        />
      ) : null}
      <WizardFooter>
        {delivered || !canTest ? (
          <>
            <span />
            <PrimaryAction onClick={onContinue}>{t.continue.action}</PrimaryAction>
          </>
        ) : (
          <TextAction onClick={onContinue}>{t.continue.action}</TextAction>
        )}
      </WizardFooter>
    </WizardCard>
  );
}
