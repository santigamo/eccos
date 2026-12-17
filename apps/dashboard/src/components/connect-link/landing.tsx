import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftIcon, CopyIcon } from "lucide-react";
import { AuthCard } from "../auth/auth-page";
import { FrameDescription, FrameHeader, FrameTitle } from "../reui/frame";
import { Button } from "../ui/button";
import { Callout, ErrorReport } from "../ui/callout";
import { CopyButton } from "../dashboard/copy-button";
import { CONNECT_LINK_PATH, type LinkStart, type LinkView, type SessionOutcome, connectLinkApi } from "../../lib/connect-link/api";
import type { ConnectLinkCopy } from "../../messages/connect-link/en";
import { forgetLinkToken, takeLinkToken } from "../../lib/connect-link/token";
import { type ReportedSignupError, isSignupErrorCode } from "../../lib/connect-result";
import {
  type ConnectPath,
  type FocusTracker,
  type MessageCollector,
  type ObservedMessageSource,
  type SessionEvent,
  closeFacts,
  createMessageCollector,
  isFinishEvent,
  loginOptions,
  lostWindow,
  parseSessionEvent,
  trackAttemptFocus,
} from "../../lib/embedded-signup";
import { type FacebookSdk, captureWindowOpen, currentFacebookSdk, loadFacebookSdk, postingWindows } from "../../lib/facebook-sdk";
import { LanguageSwitch } from "../connect-wizard/language-switch";
import { TEXT_LINK } from "../connect-wizard/wizard-frame";
import { cn } from "@/lib/utils";

type Ready = Extract<LinkView, { status: "ready" }>;
/** A sentence read at render time, so a language switch rewrites what is already on screen. */
type Say = (copy: ConnectLinkCopy) => string;
type Note =
  | { text: Say; tone: "error" | "notice"; silentClose?: boolean }
  /** Meta reported an error before its window closed. */
  | { tone: "meta"; event: SessionEvent }
  /** Meta's window was lost to this page with no word from Meta (`lostWindow`): it may still be open. */
  | { tone: "lost" };
/** What Meta posted during one click. `finished`: a FINISH came, so the CANCEL Meta sends as its last screen closes is no cancel. */
type Posted = {
  attempt: number;
  count: number;
  step?: string;
  window?: Window;
  finished?: boolean;
  finishedRecorded?: boolean;
  collector?: MessageCollector;
  focus?: FocusTracker;
};
type Screen =
  | { at: "loading" }
  | { at: "message"; text: Say }
  | { at: "ready"; view: Ready }
  /** The reader said they finished in the lost window: the number is not connected, and the remedy is to repeat it. */
  | { at: "told"; view: Ready }
  | { at: "done"; title?: Say; text: Say };

/**
 * The connection link's landing page: Meta Embedded Signup for a number on the
 * WhatsApp Business app, started by whoever holds the link. A link only ever runs
 * the `business-app` path; the other one would take the number off the phone.
 *
 * A platform's connect session opens it too (`view.session`): its customer may
 * also connect a new number, and the browser goes back to the platform once the
 * session is spent.
 */
export function ConnectLinkLanding({
  copy,
  api = connectLinkApi,
  readToken = takeLinkToken,
  forgetToken = forgetLinkToken,
  loadSdk = loadFacebookSdk,
  busyRetryMs = 2_000,
  abandonDelayMs = 1_500,
  navigate = (url: string) => window.location.assign(url),
}: {
  copy: ConnectLinkCopy;
  /** Seams for tests. */
  api?: typeof connectLinkApi;
  readToken?: () => string | null;
  forgetToken?: () => void;
  loadSdk?: typeof loadFacebookSdk;
  busyRetryMs?: number;
  /** How long a closed window waits for a racing CANCEL message before the close is recorded. */
  abandonDelayMs?: number;
  navigate?: (url: string) => void;
}) {
  const [screen, setScreen] = useState<Screen>({ at: "loading" });
  const [sdk, setSdk] = useState<FacebookSdk | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const token = useRef<string | null>(null);
  /** Which click is current, so a closed window's late callback cannot touch a newer attempt. */
  const attempt = useRef(0);
  /** The error reported in Meta's window, while nothing but a CANCEL has followed it. */
  const reported = useRef<SessionEvent | null>(null);
  /** The path of the latest click: on "new-number", Meta's "on the app" errors point back to the Business app button. */
  const lastPath = useRef<ConnectPath | null>(null);
  /** The attempt whose window closed with no code and no error yet: Meta's error can land just after. */
  const cancelledAt = useRef(0);
  /** The attempt's `start` while it is in flight: an error Meta reports first waits for it. */
  const pendingStart = useRef<Promise<unknown> | null>(null);
  /** What Meta posted during the latest click, for the record of its window closing. */
  const posted = useRef<Posted>({ attempt: 0, count: 0 });
  /** Popups from earlier attempts, so their messages are not aggregated into a newer attempt. */
  const earlierWindows = useRef(new WeakSet<object>());
  const abandonDelayMsRef = useRef(abandonDelayMs);
  abandonDelayMsRef.current = abandonDelayMs;

  // The first request that carries the token, and the one that marks the link opened: a
  // link preview fetches the page but never runs this.
  useEffect(() => {
    let live = true;
    token.current = readToken();
    if (!token.current) {
      setScreen({ at: "message", text: (c) => c.gone(c.sender) });
      return;
    }
    void api.view(token.current).then((view) => {
      if (!live) return;
      if (view === "limited" || view === "unreachable") setScreen({ at: "message", text: (c) => c[view] });
      else if (view.status === "gone") {
        forgetToken();
        setScreen({ at: "message", text: (c) => c.gone(view.inviter ?? c.sender) });
      } else setScreen({ at: "ready", view });
    });
    return () => {
      live = false;
    };
  }, [api, readToken, forgetToken]);

  const signup = screen.at === "ready" && !screen.view.closed ? screen.view.signup : null;
  // Loaded before the click: the browser only lets Meta's window open while the click is live.
  useEffect(() => {
    if (!signup) return;
    let live = true;
    loadSdk(signup.appId, signup.graphVersion).then(
      (loaded) => live && setSdk(loaded),
      () => live && setSdk("failed"),
    );
    return () => {
      live = false;
    };
  }, [signup, loadSdk]);

  // Session logging, which Meta requires on this path. Recorded for as long as the page lives.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const parsed = parseSessionEvent(event.origin, event.data);
      const link = token.current;
      const meta = posted.current;
      const sources = postingWindows(event.source);
      const fromEarlier = sources.some((source) => earlierWindows.current.has(source));
      if (meta.collector && !fromEarlier) {
        const source: ObservedMessageSource =
          meta.window && sources.includes(meta.window) ? "popup" : event.source === null ? "none" : "other";
        const observed = meta.collector.record(event.origin, event.data, source, parsed !== null);
        if (observed && !parsed && link) {
          meta.collector.late(
            (summary) => api.event(link, { event: "META_MESSAGES", ...summary }),
            abandonDelayMsRef.current,
            () => meta.attempt === attempt.current,
          );
        }
      }
      if (!parsed) return;
      // Meta can report an error before `start` stored the attempt the gateway charges it to.
      if (link && parsed.errorCode && pendingStart.current) void pendingStart.current.catch(() => null).then(() => api.event(link, parsed));
      else if (link) api.event(link, parsed);
      // A window from an earlier attempt must not touch this one.
      if (meta.window && !sources.includes(meta.window)) return;
      meta.count += 1;
      if (parsed.currentStep) meta.step = parsed.currentStep;
      if (isFinishEvent(parsed.event)) meta.finished = true;
      if (parsed.errorCode) reported.current = parsed;
      else if (parsed.event !== "CANCEL") reported.current = null;
      // Meta's word after the close: a late FINISH proves the customer finished (skip "Did you finish?" straight
      // to `told`), an error replaces the notice/lost screen, and a CANCEL (without FINISH) turns lost back to cancel.
      if (cancelledAt.current === attempt.current) {
        if (isFinishEvent(parsed.event)) {
          if (!meta.finishedRecorded) {
            meta.finishedRecorded = true;
            if (link) api.event(link, { event: "LOST_WINDOW_FINISHED" });
          }
          setNote((now) => (now?.tone === "notice" ? { tone: "lost" } : now));
          setScreen((now) => (now.at === "ready" ? { at: "told", view: now.view } : now));
        } else {
          setNote((now) =>
            parsed.errorCode && (now?.tone === "notice" || now?.tone === "lost")
              ? { tone: "meta", event: parsed }
              : now?.tone === "lost" && parsed.event === "CANCEL" && !meta.finished
                ? { text: (c) => c.cancelled, tone: "notice" }
                : now?.tone === "notice" && now.silentClose && parsed.event === "CANCEL"
                  ? { text: (c) => c.cancelled, tone: "notice" }
                  : now,
          );
        }
      }
    }
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      posted.current.collector?.close();
      posted.current.focus?.stop();
    };
  }, [api]);

  // The lost screen replaces the page: focus its title, so a reader hears where they are.
  const lostTitle = useRef<HTMLHeadingElement>(null);
  const lostLine = useId();
  const lostShown = screen.at === "ready" && note?.tone === "lost";
  useEffect(() => {
    if (lostShown) lostTitle.current?.focus();
  }, [lostShown]);
  const toldTitle = useRef<HTMLHeadingElement>(null);
  const toldLine = useId();
  const toldNext = useId();
  const toldShown = screen.at === "told";
  useEffect(() => {
    if (toldShown) toldTitle.current?.focus();
  }, [toldShown]);

  if (screen.at === "loading" || screen.at === "message") {
    return (
      <Card copy={copy}>
        <p className="m-0 text-sm text-muted-foreground">{screen.at === "loading" ? copy.loading : screen.text(copy)}</p>
      </Card>
    );
  }
  if (screen.at === "done") {
    return (
      <Card copy={copy}>
        <FrameHeader className="gap-1.5 p-0">
          {screen.title ? <FrameTitle>{screen.title(copy)}</FrameTitle> : null}
          <FrameDescription>{screen.text(copy)}</FrameDescription>
        </FrameHeader>
      </Card>
    );
  }
  if (screen.at === "told") {
    const { view } = screen;
    const t = copy.lost.told;
    // The link as it was issued: the token left the address bar, and another browser has no stored copy.
    const link = token.current ? `${window.location.origin}${CONNECT_LINK_PATH}#${token.current}` : null;
    return (
      <Card copy={copy}>
        <div className="flex flex-col gap-2">
          <h2
            ref={toldTitle}
            tabIndex={-1}
            aria-describedby={`${toldLine} ${toldNext}`}
            className="m-0 text-lg leading-6 font-semibold tracking-[-0.01em] text-balance text-foreground outline-none"
          >
            {t.title}
          </h2>
          <p id={toldLine} className="m-0 text-sm text-pretty text-muted-foreground">
            {t.line}
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <p id={toldNext} className="m-0 text-sm text-pretty text-foreground">
            {t.detail}
          </p>
          {link ? (
            <CopyButton
              value={link}
              label={t.copy.action}
              labels={copy.copyLabels}
              icon={<CopyIcon aria-hidden="true" className="size-4" />}
              size="lg"
              className="h-12 gap-2 text-[15px] font-semibold"
            />
          ) : null}
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <button
            type="button"
            onClick={() => setScreen({ at: "ready", view })}
            className="flex shrink-0 items-center gap-1.5 self-start text-sm font-medium text-muted-foreground hover:text-foreground sm:self-auto"
          >
            <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
            {t.notFinished}
          </button>
          <p className="m-0 text-xs text-pretty text-muted-foreground sm:text-right">{t.again(view.inviter)}</p>
        </div>
        {view.back ? (
          <a href={view.back} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
            {copy.back}
          </a>
        ) : null}
      </Card>
    );
  }

  const { view } = screen;
  const gone = () => {
    forgetToken();
    setScreen({ at: "message", text: (c) => c.gone(view.inviter) });
  };

  function settle(result: SessionOutcome | "limited" | "unreachable") {
    setBusy(false);
    if (result === "limited") return setNote({ text: (c) => c.limited, tone: "error" });
    // No answer to an exchange is not a failure: it may have registered the number.
    if (result === "unreachable") return setScreen({ at: "done", text: (c) => c.unknown(view.inviter) });
    // A connect session is spent: the platform's page says what happened, from the outcome it is handed.
    if (result.back) {
      forgetToken();
      setScreen({ at: "done", text: (c) => c.returning });
      return navigate(result.back);
    }
    switch (result.outcome) {
      case "unknown":
        return setScreen({ at: "done", text: (c) => c.unknown(view.inviter) });
      case "busy":
        return setNote({ text: (c) => c.busy, tone: "error" });
      case "connected":
        return setScreen({
          at: "done",
          title: (c) => c.connectedTitle,
          text: (c) => `${c.connected(result.phone, view.workspace)}${result.leftOut ? ` ${c.leftOut(view.inviter)}` : ""}`,
        });
      case "pending":
        return setScreen({ at: "done", text: (c) => c.pending(view.inviter) });
      case "gone":
        return gone();
      case "denied":
        return setNote({ text: (c) => c.cancelled, tone: "notice" });
      case "state":
        return setNote({ text: (c) => c.attemptExpired, tone: "error" });
      case "owned":
        return setNote({ text: (c) => c.owned(view.inviter), tone: "error" });
      case "no_waba":
        return setNote({ text: (c) => c.noWaba, tone: "error" });
      case "subscription_required":
        return setNote({ text: (c) => c.closed(view.inviter), tone: "error" });
      case "failed":
        return setNote({ text: (c) => c.failed, tone: "error" });
    }
  }

  /** The handoff failed while Meta's window is open: end the attempt and say so now. */
  function startFailed(handoff: Exclude<LinkStart, { ok: true }> | "limited" | "unreachable") {
    attempt.current += 1;
    posted.current.collector?.close();
    posted.current.focus?.stop();
    setBusy(false);
    if (handoff !== "limited" && handoff !== "unreachable" && handoff.code === "gone") return gone();
    const text: Say = (c) =>
      handoff === "limited"
        ? c.limited
        : handoff !== "unreachable" && handoff.code === "subscription_required"
          ? c.closed(view.inviter)
          : c.failed;
    setNote({ text: (c) => `${text(c)} ${c.closeMeta}`, tone: "error" });
  }

  /**
   * SYNCHRONOUS up to `login`: an `await` before Meta's window opens can lose
   * the click. The state is asked for only once a window exists, so a page
   * view or a blocked pop-up never mints one.
   */
  function connect(path: ConnectPath) {
    const linkToken = token.current;
    if (!linkToken || !signup || !sdk || sdk === "failed") return;
    if (posted.current.window) earlierWindows.current.add(posted.current.window);
    posted.current.collector?.close();
    posted.current.focus?.stop();
    const mine = ++attempt.current;
    lastPath.current = path;
    setBusy(true);
    setNote(null);
    reported.current = null;
    cancelledAt.current = 0;
    const openedAt = Date.now();
    const meta: Posted = {
      attempt: mine,
      count: 0,
      collector: createMessageCollector(openedAt),
      focus: trackAttemptFocus(openedAt),
    };
    posted.current = meta;
    let observed = false;
    let refused = false;
    let settled = false;
    let started: Promise<LinkStart | "limited" | "unreachable"> | null = null;
    const onLogin = (response: { authResponse?: { code?: string } | null; status?: string }) => {
      if (refused || mine !== attempt.current) return;
      settled = true;
      const code = response.authResponse?.code;
      if (!code) {
        meta.focus?.stop();
        const closed = closeFacts(openedAt, response.status, observed, meta.focus?.read());
        // Meta's CANCEL can land just after this callback.
        setTimeout(() => {
          const summary = meta.collector?.take() ?? {};
          api.event(linkToken, {
            event: "POPUP_CLOSED",
            ...(meta.step ? { currentStep: meta.step } : {}),
            ...closed,
            metaEvents: meta.count,
            ...summary,
          });
        }, abandonDelayMs);
        setBusy(false);
        const event = reported.current?.errorCode ? reported.current : null;
        if (!event) cancelledAt.current = mine;
        setNote(
          event
            ? { tone: "meta", event }
            : lostWindow(closed, meta.count)
              ? { tone: "lost" }
              : { text: (c) => c.cancelled, tone: "notice", ...(meta.count === 0 ? { silentClose: true } : {}) },
        );
        return;
      }
      meta.focus?.stop();
      const facts = closeFacts(openedAt, response.status, observed, meta.focus?.read());
      meta.collector?.close((summary) =>
        api.event(linkToken, { event: "META_MESSAGES", ...facts, metaEvents: meta.count, ...summary }),
      );
      // Meta answered inside `login`, before a state was asked for: there is nothing to exchange with.
      if (!started) {
        setBusy(false);
        setNote({ text: (c) => c.notPrepared, tone: "error" });
        return;
      }
      void (async () => {
        const handoff = await started;
        if (mine !== attempt.current || handoff === "limited" || handoff === "unreachable" || !handoff.ok) return;
        // Another exchange holds the link: the same code is still good for a few seconds.
        let result = await api.exchange(linkToken, code, handoff.state);
        for (let tries = 0; tries < 3 && result !== "limited" && result !== "unreachable" && result.outcome === "busy"; tries++) {
          await new Promise((resolve) => setTimeout(resolve, busyRetryMs));
          result = await api.exchange(linkToken, code, handoff.state);
        }
        settle(result);
      })();
    };
    try {
      captureWindowOpen(
        () => (currentFacebookSdk() ?? sdk).login(onLogin, loginOptions(signup.configId, path)),
        (opened) => {
          refused = opened === null;
          observed = opened !== null;
          if (opened) meta.window = opened;
        },
      );
    } catch {
      meta.focus?.stop();
      meta.collector?.close();
      setBusy(false);
      setNote({ text: (c) => c.failed, tone: "error" });
      return;
    }
    if (refused) {
      meta.focus?.stop();
      meta.collector?.close();
      setBusy(false);
      setNote({ text: (c) => c.popupBlocked(window.location.host), tone: "error" });
      return;
    }
    if (settled) return;
    started = api.start(linkToken).then((handoff) => {
      if (mine === attempt.current && (handoff === "limited" || handoff === "unreachable" || !handoff.ok)) {
        startFailed(handoff);
      }
      return handoff;
    });
    pendingStart.current = started;
  }

  const blocked = view.closed
    ? copy.closed(view.inviter)
    : !view.signup
      ? copy.unavailable(view.inviter)
      : sdk === "failed"
        ? copy.scriptBlocked
        : null;
  const error = note?.tone === "meta" ? reportedError(copy, note.event, lastPath.current) : null;
  const backLink = view.back ? (
    <a href={view.back} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
      {copy.back}
    </a>
  ) : null;
  if (note?.tone === "lost" && !blocked) {
    // Recorded so whoever looks into the number sees the customer said they finished in Meta.
    const finished = () => {
      if (!posted.current.finishedRecorded) {
        posted.current.finishedRecorded = true;
        if (token.current) api.event(token.current, { event: "LOST_WINDOW_FINISHED" });
      }
      setScreen({ at: "told", view });
    };
    return (
      <Card copy={copy}>
        <FrameHeader className="gap-1.5 p-0">
          <h2
            ref={lostTitle}
            tabIndex={-1}
            aria-describedby={lostLine}
            data-slot="frame-panel-title"
            className="m-0 text-sm font-semibold outline-none"
          >
            {copy.lost.title}
          </h2>
          <FrameDescription id={lostLine}>{copy.lost.line}</FrameDescription>
        </FrameHeader>
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm font-medium text-foreground">{copy.lost.question}</p>
          <Button type="button" size="lg" className="h-12 text-[15px] font-semibold" onClick={finished}>
            {copy.lost.finished}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-12 text-[15px] font-medium"
            onClick={() => connect(lastPath.current ?? "business-app")}
            disabled={!sdk}
          >
            {copy.lost.reopen}
          </Button>
        </div>
        {backLink}
      </Card>
    );
  }
  return (
    <Card copy={copy}>
      {/* Meta's error takes the place of the intro, the list and the heads-up. */}
      {error ? null : (
        <>
          {view.session ? (
            <p className="m-0 text-sm text-muted-foreground">
              {copy.sessionIntro[0]}
              <strong className="font-semibold text-foreground">{view.workspace}</strong>
              {copy.sessionIntro[1]}
            </p>
          ) : (
            <p className="m-0 text-sm text-muted-foreground">
              <strong className="font-semibold text-foreground">{view.inviter}</strong>
              {copy.intro[0]}
              <strong className="font-semibold text-foreground">{view.workspace}</strong>
              {copy.intro[1]}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <p className="m-0 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{copy.beforeTitle}</p>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-foreground">
              {copy.before.map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span aria-hidden="true" className="w-1.5 shrink-0 text-muted-foreground">
                    ·
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <Callout tone="warning">
            <strong className="font-semibold">{copy.release.lead}</strong> {copy.release.rest}
          </Callout>
        </>
      )}
      {/* Mounted even while empty, so a filling region is announced; out of the flow while empty. */}
      <output
        className={cn(
          "block empty:sr-only",
          !blocked && note?.tone === "notice" && "border-l-2 border-(--line-strong) py-0.5 pl-4 text-sm text-muted-foreground",
        )}
      >
        {blocked ? (
          <Callout tone="error">{blocked}</Callout>
        ) : note?.tone === "error" ? (
          <Callout tone="error">{note.text(copy)}</Callout>
        ) : note?.tone === "notice" ? (
          <>
            <span>{note.text(copy)}</span>
            {note.silentClose ? (
              <span className="mt-1.5 block text-sm text-muted-foreground">
                {copy.lost.stillOpen.line}{" "}
                <button
                  type="button"
                  onClick={() => {
                    if (token.current) api.event(token.current, { event: "LOST_WINDOW_REPORTED" });
                    setNote({ tone: "lost" });
                  }}
                  className={TEXT_LINK}
                >
                  {copy.lost.stillOpen.action}
                </button>
              </span>
            ) : null}
          </>
        ) : error ? (
          <ErrorReport status={copy.notConnected} labels={copy.copyLabels} {...error} />
        ) : null}
      </output>
      {blocked ? null : (
        <div className="flex flex-col gap-3">
          <Button
            type="button"
            size="lg"
            className="h-12 text-[15px] font-semibold"
            onClick={() => connect("business-app")}
            disabled={busy || !sdk}
          >
            {busy ? copy.connecting : sdk ? copy.button : copy.preparing}
          </Button>
          {error ? null : <p className="m-0 text-xs text-muted-foreground">{copy.ownership}</p>}
          {view.session ? (
            <div className="flex flex-col gap-1.5 border-t border-(--line) pt-4">
              <Button type="button" variant="outline" onClick={() => connect("new-number")} disabled={busy || !sdk}>
                {copy.newNumber.action}
              </Button>
              <p className="m-0 text-xs text-muted-foreground">{copy.newNumber.line}</p>
            </div>
          ) : null}
        </div>
      )}
      {backLink}
    </Card>
  );
}

/** A known error explains itself; any reported code keeps Meta's references. */
function reportedError(copy: ConnectLinkCopy, error: SessionEvent | null, path: ConnectPath | null): ReportedSignupError | null {
  const code = error?.errorCode;
  if (!code) return null;
  const onApp = path === "new-number" && (code === "3441070" || code === "3441072");
  const known = onApp ? copy.newNumber.onApp : isSignupErrorCode(code) ? copy.signupErrors[code] : { title: copy.unknownError, body: copy.cancelled };
  return { ...known, refs: copy.reported(code, error.sessionId) };
}

function Card({ copy, children }: { copy: ConnectLinkCopy; children: React.ReactNode }) {
  return (
    <div lang={copy.lang}>
      <AuthCard title={copy.pageTitle}>
        <div className="flex flex-col gap-6">
          <LanguageSwitch label={copy.languageLabel} />
          {children}
        </div>
      </AuthCard>
    </div>
  );
}
