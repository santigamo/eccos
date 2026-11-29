import { CopyIcon } from "lucide-react";
import { useMessages } from "../../i18n/context";
import { waLink } from "../../lib/setup-test";
import { setup } from "../../messages/setup";
import { CopyButton } from "../dashboard/copy-button";
import { QrCode } from "../dashboard/qr-code";

/** The small underlined Copy used across the setup paths. */
export const COPY_LINK = "h-auto gap-1.5 px-0 py-0 text-xs font-medium text-foreground underline decoration-1 underline-offset-3";

export function CopyLink({ value, label }: { value: string; label?: string }) {
  const { copyLabels } = useMessages(setup);
  return (
    <CopyButton
      value={value}
      label={label}
      labels={copyLabels}
      icon={<CopyIcon aria-hidden="true" className="size-3" />}
      variant="link"
      className={COPY_LINK}
    />
  );
}

/** The self-test's left column: a code that opens WhatsApp with the test message typed, and the number to type by hand. */
export function SelfTestQr({ phone, footnote }: { phone: string; footnote?: string }) {
  const m = useMessages(setup);
  return (
    <div className="flex w-full shrink-0 flex-col gap-3 sm:w-49">
      <QrCode value={waLink(phone, m.sample.message)} label={m.selfTest.qr(phone)} />
      <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">
        {m.selfTest.point}
      </p>
      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <p className="m-0 text-[11px] leading-3.5 font-medium tracking-wider text-muted-foreground uppercase">
          {m.selfTest.orType}
        </p>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs leading-5 text-foreground">{phone}</span>
          <CopyLink value={phone} />
        </div>
      </div>
      {footnote ? <p className="m-0 text-[13px] leading-4.5 text-muted-foreground">{footnote}</p> : null}
    </div>
  );
}

