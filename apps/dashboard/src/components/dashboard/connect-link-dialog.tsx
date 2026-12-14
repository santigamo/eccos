import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AUTH_ERROR_BANNER_CLASS } from "../auth/auth-page";
import { linkIsLive, linkStatusLine } from "../../lib/connect-link/status";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { withStepUp } from "../../lib/step-up";
import { StepUpSheet } from "./step-up-sheet";
import { type ConnectLinkView, type Result, openConnectLink } from "../../server/gateway";
import { CopyButton } from "./copy-button";
import { MACHINE_CLASS } from "./plain-table";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { numbers } from "../../messages/numbers";

/** The workspace's connection link: copy it, replace it, and see how far its reader got. */
export function ConnectLinkButton() {
  const [open, setOpen] = useState(false);
  const m = useMessages(numbers).link;
  return (
    <>
      <Button type="button" variant="outline" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {m.open}
      </Button>
      {open ? <ConnectLinkDialog onOpenChange={setOpen} /> : null}
    </>
  );
}

function ConnectLinkDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const m = useMessages(numbers).link;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.title}</DialogTitle>
          <DialogDescription>{m.description}</DialogDescription>
        </DialogHeader>
        <ConnectLinkPanel />
        {/* Nested: step-up for making the link opens inside this dialog. */}
        <StepUpSheet />
      </DialogContent>
    </Dialog>
  );
}

/** The dialog's body, free of the dialog so it can be rendered on its own in tests. */
export function ConnectLinkPanel({ load = openConnectLink }: { load?: typeof openConnectLink }) {
  const m = useMessages(numbers).link;
  const e = useMessages(errors);
  const [view, setView] = useState<Result<ConnectLinkView> | null>(null);
  // Only the call that makes a link returns its address: Eccos keeps a hash.
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(true);

  // One request at a time: a second open or a double click must not make a second link.
  const inFlight = useRef(false);
  const request = useCallback(
    async (fresh: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setPending(true);
      try {
        const next = await withStepUp(() => load({ data: { fresh } }));
        setView(next);
        if (next.ok && next.data.url) setUrl(next.data.url);
      } catch (err) {
        if (!followSignIn(err)) setView({ ok: false, kind: "unreachable", error: String(err) });
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [load],
  );
  useEffect(() => void request(false), [request]);

  const link = view?.ok ? view.data.link : null;
  return (
    <>
      {view && !view.ok ? (
        <p className={AUTH_ERROR_BANNER_CLASS} role="alert">
          {failureCopy(view, e.failure).detail}
        </p>
      ) : null}
      {url ? (
        <code data-avisso-mask className="block border border-(--line-strong) bg-(--ghost-fill) p-3 font-mono text-xs break-all text-foreground">
          {url}
        </code>
      ) : link ? (
        <p className="m-0 text-sm text-muted-foreground">
          {linkIsLive(link) ? m.sentAlready : m.makeNew}
        </p>
      ) : null}
      <output className="block">
        {link ? (
          <>
            <span className={`block ${MACHINE_CLASS}`}>{m.status}</span>
            <span className="mt-1 block text-sm text-foreground">{linkStatusLine(link, m.states)}</span>
          </>
        ) : pending ? (
          <span className="text-sm text-muted-foreground">{m.loading}</span>
        ) : null}
      </output>
      <div className="flex items-center gap-2">
        {url ? (
          <CopyButton key={url} value={url} label={m.copy} />
        ) : null}
        {/* The one thing left to do when there is no address to copy. */}
        <Button
          type="button"
          variant={url ? "outline" : "default"}
          disabled={pending || !view}
          onClick={() => void request(true)}
        >
          {m.newLink}
        </Button>
      </div>
      {url ? (
        <p className="m-0 text-xs text-muted-foreground">{m.replaces}</p>
      ) : null}
    </>
  );
}
