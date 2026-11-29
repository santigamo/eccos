import { useState } from "react";
import { resubscribe } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { webhooks } from "../../messages/webhooks";
import { withStepUp } from "../../lib/step-up";
import { Button } from "@/components/ui/button";

type Notice = { ok: boolean; text: string };

function NoticeBox({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <output
      aria-live="polite"
      aria-atomic="true"
      className={
        notice.ok
          ? "bg-success/10 text-success-foreground mt-3 block border border-success/20 p-3 text-xs whitespace-pre-wrap break-words"
          : "bg-destructive/10 text-destructive-foreground mt-3 block border border-destructive/20 p-3 text-xs whitespace-pre-wrap break-words"
      }
    >
      {notice.text}
    </output>
  );
}

/**
 * Re-run Meta's webhook subscription handshake for this WABA.
 *
 * It renders BARE — no frame of its own. It used to be a panel on /settings,
 * where it stood alone; it now sits inside the "From Meta" panel on /webhooks,
 * next to the callback URL it re-subscribes. That is where a developer looks
 * for it: the page shows both legs of the plumbing, Meta → Eccos here and
 * Eccos → your receiver above, and this action belongs to the first one.
 *
 * A ghost, like every other control on that page: the one primary belongs to
 * the forwarding target's Save.
 */
export function ResubscribeAction({ wabaId }: { wabaId?: string }) {
  const m = useMessages(webhooks).resubscribe;
  const e = useMessages(errors);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function onResubscribe() {
    setRunning(true);
    setNotice(null);
    try {
      const res = await withStepUp(() => resubscribe({ data: { wabaId } }));
      if (!res.ok) {
        setNotice({ ok: false, text: failureCopy(res, e.failure).detail });
      } else if (res.data.ok) {
        setNotice({ ok: true, text: m.done });
      } else {
        setNotice({ ok: false, text: res.data.error });
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{m.description}</p>
      <div className="mt-3">
        <Button
          variant="outline"
          onClick={onResubscribe}
          disabled={running}
          aria-busy={running}
        >
          {running ? m.running : m.action}
        </Button>
      </div>
      <NoticeBox notice={notice} />
    </div>
  );
}
