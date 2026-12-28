import { type ReactNode, useEffect, useId, useState } from "react";
import { type Result, setAccountHistory, setAccountNotices } from "../../server/gateway";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { failureCopy, loaderFailure } from "../../lib/failure";
import { withStepUp } from "../../lib/step-up";
import { useRelay } from "../../lib/storage-mode";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { webhooks } from "../../messages/webhooks";
import { INLINE_LINK } from "../../ui";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NoticeBox } from "./forwarding-target";
import { MACHINE_CLASS } from "./plain-table";

const NOTICES_GUIDE_URL = "https://docs.eccos.chat/webhooks#notices";
const HISTORY_GUIDE_URL = "https://docs.eccos.chat/webhooks#imported-chat-history";

/**
 * What the forwarding target gets besides messages, inside its panel: a switch each, which saves on its own.
 * Router-free, like `ForwardingTargetPanel`.
 *
 * A row is not shown while its setting is not known: both are absent on a gateway that predates them, and
 * `platform` is null when that read failed, since a platform gets the notices whatever `notices` says.
 */
export function BesidesMessages({
  notices,
  platform,
  history,
  undelivered,
  canChange,
  onSaved,
}: {
  notices: boolean | undefined;
  platform: boolean | null;
  history: boolean | undefined;
  /** Imported messages of the selected number that its server did not take. */
  undelivered: number;
  /** The role may change the webhook; the server refuses either way. */
  canChange: boolean;
  onSaved?: () => void;
}) {
  const m = useMessages(webhooks).besides;
  const relay = useRelay();
  const shown = useShownWorkspace();
  const showsNotices = notices !== undefined && platform !== null;
  // A relay-only workspace stores no history.
  const showsHistory = history !== undefined && !relay;
  if (!showsNotices && !showsHistory) return null;

  const readOnly = canChange ? null : m.readOnly;
  return (
    <div className="mt-5 border-t border-(--line) pt-4">
      <p className={`m-0 ${MACHINE_CLASS}`}>{m.heading}</p>
      {showsNotices ? (
        <SwitchRow
          title={m.notices.title}
          detail={m.notices.detail}
          guide={NOTICES_GUIDE_URL}
          stored={platform || notices}
          locked={platform ? m.notices.platform : readOnly}
          write={(enabled) => setAccountNotices({ data: { enabled, ...shown } })}
          onSaved={onSaved}
        />
      ) : null}
      {showsHistory ? (
        <SwitchRow
          title={m.history.title}
          detail={m.history.detail}
          guide={HISTORY_GUIDE_URL}
          stored={history}
          locked={readOnly}
          write={(enabled) => setAccountHistory({ data: { enabled, ...shown } })}
          onSaved={onSaved}
        >
          {(turnOn, saving) =>
            history && undelivered > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="m-0 text-sm text-warning-foreground">{m.history.undelivered(undelivered)}</p>
                {canChange ? (
                  <Button type="button" variant="outline" size="sm" disabled={saving} onClick={turnOn}>
                    {m.history.retry}
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        </SwitchRow>
      ) : null}
    </div>
  );
}

function SwitchRow({
  title,
  detail,
  guide,
  stored,
  locked,
  write,
  onSaved,
  children,
}: {
  title: string;
  detail: string;
  guide: string;
  stored: boolean;
  /** Why it cannot be moved, or null. */
  locked: string | null;
  write: (enabled: boolean) => Promise<Result<boolean>>;
  onSaved?: () => void;
  children?: (turnOn: () => void, saving: boolean) => ReactNode;
}) {
  const m = useMessages(webhooks).besides;
  const e = useMessages(errors);
  const id = useId();
  const [on, setOn] = useState(stored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOn(stored);
  }, [stored]);

  async function change(enabled: boolean) {
    if (saving) return;
    setSaving(true);
    setError(null);
    setOn(enabled);
    const res = await withStepUp(() => write(enabled)).catch(loaderFailure);
    if (res.ok) onSaved?.();
    else {
      setOn(on);
      setError(res.kind === "unreachable" ? m.failed : failureCopy(res, e.failure).detail);
    }
    setSaving(false);
  }

  return (
    <div className="mt-3 not-first-of-type:mt-5">
      <div className="flex items-start justify-between gap-4" aria-busy={saving}>
        <div className="min-w-0">
          <p id={`${id}-title`} className="m-0 text-sm font-medium text-foreground">
            {title}
          </p>
          <p id={`${id}-detail`} className="m-0 mt-0.5 text-sm text-pretty text-muted-foreground">
            {detail}
            {locked ? <span className="block">{locked}</span> : null}
          </p>
        </div>
        <Switch
          checked={on}
          readOnly={locked !== null}
          onCheckedChange={(enabled) => void change(enabled)}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-detail`}
        />
      </div>
      {children?.(() => void change(true), saving)}
      <a href={guide} target="_blank" rel="noreferrer" className={`mt-2 inline-block text-sm ${INLINE_LINK}`}>
        {m.guide}
      </a>
      <NoticeBox notice={error === null ? null : { ok: false, text: error }} />
    </div>
  );
}
