import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { isSubscriberUrl } from "@eccos/core/subscriber-url";
import { setAccountWebhook, setSubscriberConfig, type AccountWebhook, type Result } from "../../server/gateway";
import { useShownWorkspace } from "../../lib/shown-workspace";
import { failureCopy } from "../../lib/failure";
import { withStepUp } from "../../lib/step-up";
import { useRelay } from "../../lib/storage-mode";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { webhooks } from "../../messages/webhooks";
import {
  Frame,
  FramePanel,
  FrameHeader,
  FrameTitle,
  FrameDescription,
} from "@/components/reui/frame";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MACHINE_CLASS } from "./plain-table";

/**
 * The workspace's forwarding target: where the events of every number without
 * a target of its own go. Changing or removing it takes step-up
 * (`withStepUp`); the first one does not.
 *
 * ── WHY IT IS ROUTER-FREE ───────────────────────────────────────────────────
 * Re-reading the loader after a write is the ROUTE's job, because the route
 * owns the data — the same split `numbers.tsx` uses for its re-check action.
 * It also makes this panel renderable by `renderToStaticMarkup`, which is the
 * only kind of rendering this suite has (no DOM, by choice).
 *
 * ── WHAT THE SECRET CAN AND CANNOT DO ───────────────────────────────────────
 * The stored secret is never returned by any read (`SubscriberConfig` exposes
 * `hasSecret` and nothing else — a stated property in docs/threat-model.md), so
 * this box is write-only: `Generate` fills it in the browser, `Show` can reveal
 * what has not been saved yet, and both are gone the moment Save clears the
 * field. The console reveals only what it is still holding.
 *
 * An untouched box means KEEP, and now it can only mean that: the contract
 * refuses an empty-string secret outright, so "I did not touch it" and "I want
 * it gone" no longer share a spelling (`SetSubscriberConfigInput`).
 */
export type Notice = { ok: boolean; text: string };

export function NoticeBox({ notice }: { notice: Notice | null }) {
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

/** The machine voice: Inter, 11px, uppercase, wide tracking (the design
 * contract's functional register — panel titles, form labels, captions). */
const LABEL_CLASS = `mb-1 block ${MACHINE_CLASS}`;

/** 32 bytes as hex, minted in the browser. The server never proposes a secret:
 * a value that travelled to be shown would have to travel back to be saved. */
function generateSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function ForwardingTargetPanel({
  config,
  override,
  retentionDays,
  onSaved,
  children,
}: {
  config: AccountWebhook;
  /** The selected number's own target, which overrides the workspace's. */
  override?: { wabaId: string; url: string } | null;
  /** The gateway's content window, when the console has read it. */
  retentionDays?: number | null;
  /** Called after a write lands, so the route can re-read its loader. */
  onSaved?: () => void;
  /** What else the target gets, with controls that save on their own: under the form, never in it. */
  children?: ReactNode;
}) {
  const m = useMessages(webhooks);
  const e = useMessages(errors);
  const relay = useRelay();
  const [url, setUrl] = useState(config.url ?? "");
  const [secret, setSecret] = useState("");
  const [reveal, setReveal] = useState(false);
  const shown = useShownWorkspace();
  const [saving, setSaving] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setUrl(config.url ?? "");
  }, [config.url]);

  async function write(save: () => Promise<Result<unknown>>, done: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await save();
      if (res.ok) {
        // The field empties on success and stays empty: what is stored is not
        // readable, so keeping the typed value on screen would be the console
        // showing a secret it can no longer prove is the stored one.
        setSecret("");
        setReveal(false);
        setConfirmingRemove(false);
        setConfirmingClear(false);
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
    if (!isSubscriberUrl(url)) {
      setNotice({ ok: false, text: m.target.invalid });
      return;
    }
    const trimmed = secret.trim();
    // `secret` is OMITTED when untouched, never sent as "": the empty string is
    // refused by both this console's validator and the gateway, precisely so a
    // blank box cannot silently mean two things.
    const input = { url: url.trim(), ...(trimmed ? { secret: trimmed } : {}) };
    void write(() => withStepUp(() => setAccountWebhook({ data: { ...input, ...shown } })), m.target.saved);
  }

  const hasTarget = config.url !== null;
  const noTargetBody = relay ? m.target.noTargetBodyRelay : m.target.noTargetBody;

  return (
    <Frame variant="default" spacing="lg">
      <FramePanel fit>
        <FrameHeader className="gap-1.5 pt-0">
          <FrameTitle className={MACHINE_CLASS}>{m.target.title}</FrameTitle>
          {hasTarget ? null : (
            /* Data rule 6: structure, and no action of its own, because the
               form below IS the action. Both promises are the gateway's: saving
               a target sets the alarm that drains the backlog, and a held row
               past the content window is deleted (`pruneExpired` in
               apps/gateway/src/gateway.ts, docs/privacy.md). */
            <FrameDescription className="max-w-prose text-pretty">
              <span className={`block ${MACHINE_CLASS}`}>{m.target.noTarget}</span>
              <span className="mt-1.5 block">
                {noTargetBody(retentionDays ? m.notices.retentionDays(retentionDays) : m.notices.retentionEnds)}
              </span>
            </FrameDescription>
          )}
        </FrameHeader>

        <form noValidate onSubmit={onSubmit} aria-busy={saving} className="mt-5 flex flex-col gap-4">
          <div>
            <label htmlFor="subscriber-url" className={LABEL_CLASS}>
              {m.target.url}
            </label>
            {/* Mono: what an operator checks in a URL is character shape — a
                path typo, a stray port — not words. */}
            <Input
              id="subscriber-url"
              type="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              className="font-mono"
              placeholder="https://example.com/webhook"
            />
          </div>

          <SigningSecretField
            value={secret}
            revealed={reveal}
            hasStoredSecret={config.hasSecret}
            onChange={setSecret}
            onGenerate={() => {
              setSecret(generateSecret());
              setReveal(true);
            }}
            onToggleReveal={() => setReveal((shown) => !shown)}
          />

          {/* The page's ONE primary. Everything else on /webhooks is a ghost. */}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="w-fit" disabled={saving}>
              {saving ? m.target.saving : m.target.save}
            </Button>
            {hasTarget && !confirmingRemove ? (
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                disabled={saving}
                onClick={() => setConfirmingRemove(true)}
              >
                {m.target.remove}
              </Button>
            ) : null}
          </div>
        </form>

        {confirmingRemove ? (
          <RemoveTargetConfirm
            busy={saving}
            onCancel={() => setConfirmingRemove(false)}
            onConfirm={() => void write(() => withStepUp(() => setAccountWebhook({ data: { url: null, ...shown } })), m.target.removed)}
          />
        ) : null}

        {children}

        {override ? (
          <div className="mt-5 border-t border-(--line) pt-4">
            <p className={`m-0 ${MACHINE_CLASS}`}>{m.target.overrideTitle}</p>
            <p className="m-0 mt-1.5 font-mono text-xs break-all text-foreground">{override.url}</p>
            <p className="m-0 mt-1.5 max-w-prose text-sm text-pretty text-muted-foreground">{m.target.overrideBody}</p>
            {confirmingClear ? (
              <RemoveTargetConfirm
                busy={saving}
                message={m.target.confirmUseWorkspace}
                action={m.target.useWorkspace}
                onCancel={() => setConfirmingClear(false)}
                onConfirm={() =>
                  void write(
                    () => withStepUp(() => setSubscriberConfig({ data: { url: null, secret: null, wabaId: override.wabaId } })),
                    m.target.overrideRemoved,
                  )
                }
              />
            ) : (
              <Button type="button" variant="outline" className="mt-3 w-fit" disabled={saving} onClick={() => setConfirmingClear(true)}>
                {m.target.useWorkspace}
              </Button>
            )}
          </div>
        ) : null}

        <NoticeBox notice={notice} />
      </FramePanel>
    </Frame>
  );
}

/**
 * The signing secret box, with its two controls.
 *
 * Exported so both of its states can be asserted directly: `Show` exists ONLY
 * while an unsaved value is in the field, and that rule is invisible to a
 * static render of the panel, which always starts empty (the `TokenCandidateList`
 * precedent — this suite has no DOM and cannot type into an input).
 */
export function SigningSecretField({
  value,
  revealed,
  hasStoredSecret,
  onChange,
  onGenerate,
  onToggleReveal,
}: {
  value: string;
  revealed: boolean;
  hasStoredSecret: boolean;
  onChange: (value: string) => void;
  onGenerate: () => void;
  onToggleReveal: () => void;
}) {
  const m = useMessages(webhooks).target;
  const unsaved = value.length > 0;
  return (
    <div>
      <label htmlFor="subscriber-secret" className={LABEL_CLASS}>
        {m.secret}
      </label>
      <div className="flex items-start gap-2">
        <Input
          id="subscriber-secret"
          data-avisso-mask
          // `text` only while the value is still in this browser and unsaved.
          // Nothing that has been persisted can ever come back to be shown.
          type={revealed && unsaved ? "text" : "password"}
          value={value}
          autoComplete="new-password"
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          className="font-mono"
          placeholder={hasStoredSecret ? m.keepSecret : m.noSecretSet}
        />
        <Button type="button" variant="outline" onClick={onGenerate}>
          {m.generate}
        </Button>
        {unsaved ? (
          <Button type="button" variant="outline" onClick={onToggleReveal}>
            {revealed ? m.hide : m.show}
          </Button>
        ) : null}
      </div>
      {/* The functional register: what the field costs to use, and the way back
          when it is lost. Rotation is the recovery path precisely because the
          queue keeps retrying while the two sides disagree — nothing is dropped
          in the window where the server is still verifying the old key. */}
      <p className={`mt-2 ${MACHINE_CLASS}`}>
        {m.writeOnly}
      </p>
    </div>
  );
}

/**
 * The confirm step for removing a target.
 *
 * Two clicks, not a `window.confirm`: a native dialog is the one surface in
 * this console that cannot be styled, and this one has something specific to
 * say — removal is not destructive to the queue. Exported for the same reason
 * as `SigningSecretField`: it only exists after a click.
 */
export function RemoveTargetConfirm({
  busy,
  message,
  action,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  /** What confirming does; the workspace target's removal by default. */
  message?: string;
  action?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const m = useMessages(webhooks).target;
  return (
    <div className="mt-4 border-t border-(--line) pt-4">
      <p className="m-0 text-sm text-muted-foreground">{message ?? m.confirmRemove}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onConfirm}>
          {busy ? m.removing : (action ?? m.remove)}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {m.cancel}
        </Button>
      </div>
    </div>
  );
}
