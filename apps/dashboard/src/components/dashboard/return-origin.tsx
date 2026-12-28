import { useEffect, useState, type FormEvent } from "react";
import { parseReturnOrigin } from "@eccos/core/return-origin";
import { setPlatformReturnOrigin, type PlatformSettings, type Result } from "../../server/gateway";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { failureCopy } from "../../lib/failure";
import { withStepUp } from "../../lib/step-up";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { webhooks } from "../../messages/webhooks";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MACHINE_CLASS } from "./plain-table";
import { type Notice, NoticeBox, RemoveTargetConfirm } from "./forwarding-target";

/**
 * A platform's return origin: where its connect sessions send customers back. Nothing for an
 * account the operator has not enabled as a platform. Changing or removing it takes step-up; the
 * first one does not. Router-free, like `ForwardingTargetPanel`.
 */
export function ReturnOriginPanel({ platform, onSaved }: { platform: PlatformSettings | null; onSaved?: () => void }) {
  return platform ? <ReturnOriginForm origin={platform.returnOrigin} onSaved={onSaved} /> : null;
}

function ReturnOriginForm({ origin, onSaved }: { origin: string | null; onSaved?: () => void }) {
  const m = useMessages(webhooks).returnOrigin;
  const e = useMessages(errors);
  const [value, setValue] = useState(origin ?? "");
  const shown = useShownWorkspace();
  const [saving, setSaving] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setValue(origin ?? "");
  }, [origin]);

  async function write(save: () => Promise<Result<unknown>>, done: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await save();
      if (res.ok) {
        setConfirmingRemove(false);
        setNotice({ ok: true, text: done });
        onSaved?.();
      } else {
        setNotice({ ok: false, text: failureCopy(res, e.failure).detail });
      }
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseReturnOrigin(value);
    if (parsed === null) {
      setNotice({ ok: false, text: m.invalid });
      return;
    }
    void write(() => withStepUp(() => setPlatformReturnOrigin({ data: { origin: parsed, ...shown } })), m.saved);
  }

  return (
    <Frame variant="default" spacing="lg" className="mt-4">
      <FramePanel fit>
        <FrameHeader className="gap-1.5 pt-0">
          <FrameTitle className={MACHINE_CLASS}>{m.title}</FrameTitle>
          <FrameDescription className="max-w-prose text-pretty">
            {origin === null ? <span className={`block ${MACHINE_CLASS}`}>{m.notSet}</span> : null}
            <span className={origin === null ? "mt-1.5 block" : "block"}>{m.body}</span>
          </FrameDescription>
        </FrameHeader>

        <form onSubmit={onSubmit} aria-busy={saving} className="mt-5 flex flex-col gap-4">
          <div>
            <label htmlFor="return-origin" className={`mb-1 block ${MACHINE_CLASS}`}>
              {m.label}
            </label>
            <Input
              id="return-origin"
              type="url"
              required
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="font-mono"
              placeholder="https://app.example.com"
            />
          </div>
          {/* Outline, not primary: the forwarding target's Save is the page's one primary. */}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="outline" className="w-fit" disabled={saving}>
              {m.save}
            </Button>
            {origin !== null && !confirmingRemove ? (
              <Button type="button" variant="outline" className="w-fit" disabled={saving} onClick={() => setConfirmingRemove(true)}>
                {m.remove}
              </Button>
            ) : null}
          </div>
        </form>

        {confirmingRemove ? (
          <RemoveTargetConfirm
            busy={saving}
            message={m.confirmRemove}
            action={m.remove}
            onCancel={() => setConfirmingRemove(false)}
            onConfirm={() => void write(() => withStepUp(() => setPlatformReturnOrigin({ data: { origin: null, ...shown } })), m.removed)}
          />
        ) : null}

        <NoticeBox notice={notice} />
      </FramePanel>
    </Frame>
  );
}
