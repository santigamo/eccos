import { type ReactNode, useEffect, useRef, useState } from "react";
import { track } from "../../lib/analytics";
import { useLocale, useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import type { ConnectPath } from "../../lib/embedded-signup";
import type { ConnectBlock } from "../../server/connect-block";
import { type Answers, checklistEvent } from "../../lib/connect-checklist";
import { type PickedBlocker, type Trouble, helpContext, troubleFor } from "../../lib/connect-trouble";
import { recordConnectSessionEvent } from "../../server/gateway";
import { useEmbeddedSignup } from "../dashboard/use-embedded-signup";
import { Callout } from "../ui/callout";
import { Checklist } from "./checklist";
import { useConnectCopy } from "./copy";
import { LanguageSwitch } from "./language-switch";
import { ConnectedStep, LiveStep } from "./live-step";
import { StartStep } from "./start-step";
import { TroubleStep } from "./trouble-step";
import { FounderNote, WIZARD_STEPS, WizardFramed, WizardProgress } from "./wizard-frame";
import { WriteStep } from "./write-step";

export const SETUP_PATH = "/setup";


/** Where a pick on the stuck, lost and said screens leads; `reopen` and `other` are handled where they are pressed. */
const PICKED_SCREEN: Partial<Record<PickedBlocker, Trouble>> = {
  login: "login",
  qr: "qr",
  refused: "said",
  "meta-ai": "meta-ai",
  page: "page",
  provider: "provider",
  unverified: "unverified",
  lost: "lost",
  finished: "lost-finished",
};

/**
 * Connecting a number: start (what to have, where the number is, Open Meta),
 * a live map while Meta's window is open, then a fix card for whatever stopped
 * it, reached from Meta's own code or from what the customer says happened.
 *
 * On first run it ends at "connected": Continue loads /setup, a full load so the
 * root reads the new number. In the add-number dialog a clean connect reloads
 * /numbers, as any other outcome does.
 */
export function ConnectWizard({
  blocked = null,
  closed = false,
  inDialog = false,
  canManageBilling = true,
  navigate = (path) => window.location.assign(path),
  onContinue,
  onBusyChange,
  popupWatchdogMs,
  abandonDelayMs,
}: {
  blocked?: ConnectBlock | null;
  closed?: boolean;
  /** Inside the add-number dialog: no frame and no progress. */
  inDialog?: boolean;
  /** The member may open the subscription page; the notice's billing CTA is hidden otherwise. */
  canManageBilling?: boolean;
  navigate?: (path: string) => void;
  onContinue?: () => void;
  /** Told whenever Meta's window opens or settles, so a dialog can refuse to be dismissed under it. */
  onBusyChange?: (busy: boolean) => void;
  popupWatchdogMs?: number;
  abandonDelayMs?: number;
}) {
  const signup = useEmbeddedSignup({
    blocked,
    closed,
    navigate,
    popupWatchdogMs,
    abandonDelayMs,
    onBusyChange,
    stayOnConnect: !inDialog,
  });
  const { feedback, live, starting, awaiting } = signup;
  const { locale } = useLocale();
  const copy = useConnectCopy();
  const e = useMessages(errors);
  const [path, setPath] = useState<ConnectPath>("business-app");
  /** Meta was opened from this wizard, so its feedback opens a troubleshooting screen. */
  const [launched, setLaunched] = useState(false);
  const [writing, setWriting] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  /** The cards on screen were opened from the checklist. */
  const [checking, setChecking] = useState(false);
  /** Screens the customer opened from another one, newest last: Back pops it. */
  const [opened, setOpened] = useState<Trouble[]>([]);

  const outcome = launched ? troubleFor(feedback) : null;
  // A new outcome from Meta replaces whatever the customer was browsing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resets when the outcome changes, not on every message.
  useEffect(() => setOpened([]), [outcome]);

  const trouble = opened.at(-1) ?? outcome;
  const view = writing ? "write" : live.connected ? "connected" : trouble ? "trouble" : starting && live.launchedAt ? "live" : "start";
  const progress = launched || view === "connected" ? 2 : 1;
  /** What lets Meta open, from any screen: not on the start screen's gates alone. */
  const canOpen = !closed && signup.unavailable === null && signup.block === null && starting === null;

  // An attempt counts its checklist once, when Meta's window opens, and only if the start screen showed it.
  const asked = useRef(false);
  useEffect(() => {
    if (view === "start") asked.current = path === "business-app";
  }, [view, path]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires when Meta's window opens, with the answers of that moment.
  useEffect(() => {
    if (live.openedAt === undefined || !asked.current || path !== "business-app") return;
    asked.current = false;
    track("es_checklist", checklistEvent(answers));
  }, [live.openedAt]);

  // Each new screen moves focus to its heading, so a reader hears where they are. Not on first paint.
  // A trouble that changes behind another view, as a late CANCEL does while writing, is not a new screen.
  const screenKey = view === "trouble" ? trouble : view;
  const root = useRef<HTMLDivElement>(null);
  const painted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new screen to move focus; reads only refs.
  useEffect(() => {
    if (!painted.current) {
      painted.current = true;
      return;
    }
    const target = root.current?.querySelector<HTMLElement>("h2") ?? root.current?.querySelector<HTMLElement>("section");
    target?.focus();
  }, [screenKey]);

  function open(next: ConnectPath) {
    if (!canOpen && !signup.block) return;
    setPath(next);
    setOpened([]);
    setWriting(false);
    // A role that may not connect is told so on the start screen, never sent to Meta.
    if (signup.block) {
      signup.startAgain();
      setLaunched(false);
      return;
    }
    setLaunched(true);
    if (awaiting === next) signup.begin(next);
    else signup.start(next);
  }
  function startOver() {
    signup.startAgain();
    setLaunched(false);
    setOpened([]);
    setWriting(false);
  }
  function show(screen: Trouble) {
    setOpened((now) => [...now, screen]);
  }
  function pick(picked: PickedBlocker) {
    track("es_blocker_picked", { blocker: picked });
    if (picked === "other") setWriting(true);
    // Recorded so whoever looks into the number sees a late-severed window or finished flow.
    if (picked === "lost") void recordConnectSessionEvent({ data: { event: "LOST_WINDOW_REPORTED" } }).catch(() => {});
    if (picked === "finished") void recordConnectSessionEvent({ data: { event: "LOST_WINDOW_FINISHED" } }).catch(() => {});
    const screen = PICKED_SCREEN[picked];
    if (screen) show(screen);
  }

  const preLaunchError = !launched && feedback?.tone === "error" ? feedback.text(e) : null;

  let screen: ReactNode;
  switch (view) {
    case "write":
      screen = (
        <WriteStep
          context={helpContext({ path, stage: WIZARD_STEPS[progress - 1] ?? "", feedback, picked: trouble ?? undefined })}
          onBack={() => setWriting(false)}
        />
      );
      break;
    case "connected":
      screen = <ConnectedStep live={live} onContinue={onContinue ?? (() => navigate(SETUP_PATH))} />;
      break;
    case "trouble":
      screen = trouble ? (
        <TroubleStep
          trouble={trouble}
          feedback={launched ? feedback : null}
          onRetry={(businessApp) => open(businessApp ? "business-app" : path)}
          onBack={opened.length > 0 ? () => setOpened((now) => now.slice(0, -1)) : undefined}
          onOtherNumber={startOver}
          onPick={pick}
          onShow={show}
          onWrite={() => setWriting(true)}
          checking={checking && !launched}
        />
      ) : null;
      break;
    case "live":
      screen = (
        <LiveStep
          path={path}
          slow={feedback?.tone === "slow"}
          answered={live.finishedAt !== undefined}
          onCancel={startOver}
          onReopen={() => signup.begin(path)}
        />
      );
      break;
    case "start":
      screen = (
        <StartStep
          path={path}
          onPath={setPath}
          onOpen={() => open(path)}
          onRegular={() => {
            setChecking(false);
            show("regular-app");
          }}
          awaiting={awaiting === path}
          disabled={!canOpen}
          checklist={
            <Checklist
              answers={answers}
              onAnswer={(check, answer) => setAnswers((now) => ({ ...now, [check]: answer }))}
              onShow={(blocker) => {
                setChecking(true);
                show(blocker);
              }}
            />
          }
          notice={
            <>
              {signup.block === "missing-permission" ? (
                <p className="m-0 border-l-2 border-(--line-strong) px-3 py-2 text-sm text-muted-foreground">{e.failure.forbidden["missing-permission"].detail}</p>
              ) : null}
              {signup.subscriptionRequired ? (
                <Callout tone="warning">
                  <p className="m-0 font-medium">{copy.subscription.title}</p>
                  <p className="m-0 text-muted-foreground">
                    {copy.subscription.line}
                    {canManageBilling ? (
                      <>
                        {" "}
                        <a href="/billing" className="underline underline-offset-2">
                          {e.connect.openBilling}
                        </a>
                      </>
                    ) : null}
                  </p>
                </Callout>
              ) : null}
              {preLaunchError ? <Callout tone="error">{preLaunchError}</Callout> : null}
            </>
          }
        />
      );
      break;
  }

  return (
    <WizardFramed.Provider value={!inDialog}>
      <div ref={root} lang={locale} className="flex w-full max-w-140 flex-col gap-4">
        <LanguageSwitch label={copy.languageLabel} />
        {inDialog ? null : <WizardProgress step={progress} />}
        {screen}
        {/* The lost-finished screen carries its own line to the founder. */}
        {view === "write" || (view === "trouble" && trouble === "lost-finished") ? null : <FounderNote onWrite={() => setWriting(true)} />}
      </div>
    </WizardFramed.Provider>
  );
}
