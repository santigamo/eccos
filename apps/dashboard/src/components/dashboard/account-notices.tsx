import { useEffect, useId, useState } from "react";
import { setAccountNotices } from "../../server/gateway";
import { failureCopy, loaderFailure } from "../../lib/failure";
import { withStepUp } from "../../lib/step-up";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { webhooks } from "../../messages/webhooks";
import { INLINE_LINK } from "../../ui";
import { Switch } from "@/components/ui/switch";
import { NoticeBox } from "./forwarding-target";
import { MACHINE_CLASS } from "./plain-table";

const NOTICES_GUIDE_URL = "https://docs.eccos.chat/webhooks#notices";

/**
 * What the forwarding target gets besides messages, inside its panel: the switch for Eccos's
 * notices, which saves on its own. Router-free, like `ForwardingTargetPanel`.
 *
 * Nothing is shown while the setting is not known: `notices` is absent on a gateway that predates
 * it, and `platform` is null when that read failed, since a platform gets them whatever it says.
 */
export function AccountNotices({
  notices,
  platform,
  canChange,
  onSaved,
}: {
  notices: boolean | undefined;
  platform: boolean | null;
  /** The role may change the webhook; the server refuses either way. */
  canChange: boolean;
  onSaved?: () => void;
}) {
  const m = useMessages(webhooks).besides;
  const e = useMessages(errors);
  const id = useId();
  const [on, setOn] = useState(notices ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOn(notices ?? false);
  }, [notices]);

  if (notices === undefined || platform === null) return null;

  async function change(enabled: boolean) {
    if (saving) return;
    setSaving(true);
    setError(null);
    setOn(enabled);
    const res = await withStepUp(() => setAccountNotices({ data: { enabled } })).catch(loaderFailure);
    if (res.ok) onSaved?.();
    else {
      setOn(!enabled);
      setError(failureCopy(res, e.failure).detail);
    }
    setSaving(false);
  }

  const reason = platform ? m.notices.platform : canChange ? null : m.notices.readOnly;
  return (
    <div className="mt-5 border-t border-(--line) pt-4">
      <p className={`m-0 ${MACHINE_CLASS}`}>{m.heading}</p>
      <div className="mt-3 flex items-start justify-between gap-4" aria-busy={saving}>
        <div className="min-w-0">
          <p id={`${id}-title`} className="m-0 text-sm font-medium text-foreground">
            {m.notices.title}
          </p>
          <p id={`${id}-detail`} className="m-0 mt-0.5 text-sm text-pretty text-muted-foreground">
            {m.notices.detail}
            {reason ? <span className="block">{reason}</span> : null}
          </p>
        </div>
        <Switch
          checked={platform || on}
          readOnly={reason !== null}
          onCheckedChange={(enabled) => void change(enabled)}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-detail`}
        />
      </div>
      <a href={NOTICES_GUIDE_URL} target="_blank" rel="noreferrer" className={`mt-2 inline-block text-sm ${INLINE_LINK}`}>
        {m.notices.guide}
      </a>
      <NoticeBox notice={error === null ? null : { ok: false, text: error }} />
    </div>
  );
}
