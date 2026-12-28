import type { StepUpReason } from "@eccos/auth-baseline/step-up";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AUTH_ERROR_BANNER_CLASS } from "../auth/auth-page";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { linkIsLive, linkStatusLine } from "../../lib/connect-link/status";
import { failureCopy } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { promptStepUp, stepUpReason } from "../../lib/step-up";
import { StepUpSheet } from "./step-up-sheet";
import { CONNECT_RETURN_PATH, type ConnectLinkView, type Result, openConnectLink } from "../../server/gateway";
import { CopyButton } from "./copy-button";
import { MACHINE_CLASS } from "./plain-table";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { numbers } from "../../messages/numbers";

/** The workspace's connection link for someone else: copy it, replace it, and see how far its reader got. */
export function ConnectLinkButton({ onConnectSelf }: { onConnectSelf?: () => void }) {
  const [open, setOpen] = useState(false);
  const m = useMessages(numbers).link;
  return (
    <>
      <Button type="button" variant="outline" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {m.open}
      </Button>
      {open ? (
        <ConnectLinkDialog
          onOpenChange={setOpen}
          onConnectSelf={() => {
            setOpen(false);
            onConnectSelf?.();
          }}
        />
      ) : null}
    </>
  );
}

function ConnectLinkDialog({
  onOpenChange,
  onConnectSelf,
}: {
  onOpenChange: (open: boolean) => void;
  onConnectSelf: () => void;
}) {
  const m = useMessages(numbers).link;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.title}</DialogTitle>
          <DialogDescription>{m.description}</DialogDescription>
        </DialogHeader>
        <ConnectLinkPanel onConnectSelf={onConnectSelf} />
        {/* Nested: step-up for making the link opens inside this dialog. */}
        <StepUpSheet />
      </DialogContent>
    </Dialog>
  );
}

/** The dialog's body, free of the dialog so it can be rendered on its own in tests. */
export function ConnectLinkPanel({
  load = openConnectLink,
  onConnectSelf,
}: {
  load?: typeof openConnectLink;
  /** Return to connecting your own number with Open Meta (no two-factor needed). */
  onConnectSelf?: () => void;
}) {
  const m = useMessages(numbers).link;
  const e = useMessages(errors);
  const { organizationId } = useShownWorkspace();
  const [view, setView] = useState<Result<ConnectLinkView> | null>(null);
  // Only the call that makes a link returns its address: Eccos keeps a hash.
  const [url, setUrl] = useState<string | null>(null);
  // Step-up is explained here before opening the sheet, so a customer connecting
  // their own number is never stopped by a code prompt.
  const [stepUp, setStepUp] = useState<{ reason: StepUpReason; fresh: boolean } | null>(null);
  const [pending, setPending] = useState(true);

  const apply = useCallback((next: Result<ConnectLinkView>, fresh: boolean) => {
    const reason = stepUpReason(next);
    if (reason) {
      setStepUp({ reason, fresh });
      return;
    }
    setStepUp(null);
    setView(next);
    if (next.ok && next.data.url) setUrl(next.data.url);
  }, []);

  // One request at a time: a second open or a double click must not make a second link.
  const inFlight = useRef(false);
  const request = useCallback(
    async (fresh: boolean, confirm?: StepUpReason) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setPending(true);
      try {
        if (confirm && !(await promptStepUp(confirm))) return;
        let next = await load({ data: { fresh, organizationId } });
        const reason = stepUpReason(next);
        // Replacing a link is a deliberate act: ask for the code at once and keep the current link on screen.
        if (reason && fresh && !confirm) {
          if (!(await promptStepUp(reason))) return;
          next = await load({ data: { fresh, organizationId } });
        }
        apply(next, fresh);
      } catch (err) {
        if (!followSignIn(err)) {
          setStepUp(null);
          setView({ ok: false, kind: "unreachable", error: String(err) });
        }
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [apply, load, organizationId],
  );
  useEffect(() => void request(false), [request]);

  if (stepUp) {
    const consoleUrl = typeof window === "undefined" ? CONNECT_RETURN_PATH : `${window.location.origin}${CONNECT_RETURN_PATH}`;
    return (
      <div className="flex flex-col gap-4">
        <div className="border border-(--line-strong) bg-(--ghost-fill) p-3.5">
          <p className="m-0 text-sm font-medium text-foreground">{m.stepUp.ownTitle}</p>
          <p className="mt-1 mb-0 text-sm text-muted-foreground">{m.stepUp.ownBody[stepUp.reason]}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {onConnectSelf ? (
              <Button type="button" onClick={onConnectSelf}>
                {m.stepUp.connectHere}
              </Button>
            ) : null}
            <CopyButton
              value={consoleUrl}
              label={m.stepUp.copyPage}
              labels={m.copyLabels}
              variant={onConnectSelf ? "outline" : "default"}
            />
          </div>
        </div>
        <div className="flex flex-col items-start gap-3 border-t border-border pt-4">
          <p className="m-0 text-sm text-muted-foreground">{m.stepUp.otherBody[stepUp.reason]}</p>
          <Button type="button" variant="outline" disabled={pending} onClick={() => stepUp && void request(stepUp.fresh, stepUp.reason)}>
            {m.stepUp.proceed[stepUp.reason]}
          </Button>
        </div>
      </div>
    );
  }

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
          <CopyButton key={url} value={url} label={m.copy} labels={m.copyLabels} />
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
