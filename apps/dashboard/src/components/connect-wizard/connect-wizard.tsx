import { type ReactNode, useEffect, useRef, useState } from "react";
import { track } from "../../lib/analytics";
import { CONNECT_COPY, type ConnectLanguage } from "../../lib/connect-flow/language";
import type { ConnectPath } from "../../lib/embedded-signup";
import type { ConnectBlock } from "../../server/connect-block";
import { failureCopy } from "../../lib/failure";
import { type PickerOption, type Trouble, helpContext, troubleFor } from "../../lib/connect-trouble";
import { useEmbeddedSignup } from "../dashboard/use-embedded-signup";
import { Callout } from "../ui/callout";
import { BriefStep } from "./brief-step";
import { ConnectCopyProvider } from "./copy";
import { IconStep } from "./icon-step";
import { LanguageSwitch } from "./language-switch";
import { ConnectedStep, LiveStep } from "./live-step";
import { PathStep } from "./path-step";
import { ReadyStep } from "./ready-step";
import { TroubleStep } from "./trouble-step";
import { FounderNote, WIZARD_STEPS, WizardFramed, WizardProgress } from "./wizard-frame";
import { WriteStep } from "./write-step";

export const SETUP_PATH = "/setup";

/** The same words a refused connect start would get, shown before Meta can open. */
const MISSING_PERMISSION_COPY = failureCopy({ ok: false, kind: "forbidden", reason: "missing-permission", error: "" }).detail;

type Step = "ready" | "path" | "icon" | "brief";
const STEP_NUMBER: Record<Step, number> = { ready: 1, path: 2, icon: 2, brief: 3 };

/**
 * Connecting a number: get ready, choose the path (with the "which icon"
 * check), read what Meta will show, then connect with a live status that moves
 * only on what this page observes, and a guide for whatever stops it.
 *
 * On first run it ends at "connected": Continue loads /setup (eccos-dbb3.6), the
 * goal chooser and live tests. A full load, so the root reads the new number.
 * In the add-number dialog it starts at the path and a clean connect reloads
 * /numbers, as any other outcome does.
 */
export function ConnectWizard({
  blocked = null,
  closed = false,
  language: initialLanguage = "en",
  inDialog = false,
  navigate = (path) => window.location.assign(path),
  onContinue,
  onBusyChange,
  popupWatchdogMs,
  abandonDelayMs,
}: {
  blocked?: ConnectBlock | null;
  closed?: boolean;
  /** The language picked from the browser's; the customer can switch it. */
  language?: ConnectLanguage;
  /** Inside the add-number dialog: no frame, no progress, and it starts at the path. */
  inDialog?: boolean;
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
  const [language, setLanguage] = useState(initialLanguage);
  const copy = CONNECT_COPY[language];
  const [step, setStep] = useState<Step>(inDialog ? "path" : "ready");
  const [path, setPath] = useState<ConnectPath | null>(null);
  /** Meta was opened from this wizard, so its feedback opens a troubleshooting screen. */
  const [launched, setLaunched] = useState(false);
  const [writing, setWriting] = useState(false);
  /** For a window closed without a reason: the picker ("list") or what the customer said Meta showed. */
  const [choice, setChoice] = useState<PickerOption | "list" | null>(null);

  const chosenBlocker = feedback?.tone === "notice" && choice && choice !== "list" && choice !== "other" ? choice : null;
  const listing = feedback?.tone === "notice" && (choice === "list" || choice === "other");
  const trouble: Trouble | null = launched ? (chosenBlocker ?? (listing ? "closed" : troubleFor(feedback))) : null;
  const base = live.connected ? "connected" : trouble ? "trouble" : starting && live.launchedAt ? "live" : step;
  const view = writing ? "write" : base;
  const progress = base === step ? STEP_NUMBER[step] : 4;

  // Each new screen moves focus to its heading, so a reader hears where they are. Not on first paint.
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
  }, [view, trouble]);

  function go(next: Step) {
    setWriting(false);
    setStep(next);
  }
  function open(next: ConnectPath) {
    setPath(next);
    setChoice(null);
    // A role that may not connect is told so on the brief, never sent to Meta.
    if (signup.block) {
      signup.startAgain();
      setLaunched(false);
      go("brief");
      return;
    }
    setLaunched(true);
    if (awaiting === next) signup.begin(next);
    else signup.start(next);
  }
  function otherNumber() {
    signup.startAgain();
    setLaunched(false);
    setChoice(null);
    go("path");
  }
  function pick(option: PickerOption) {
    track("es_blocker_picked", { blocker: option });
    setChoice(option);
    if (option === "other") setWriting(true);
  }

  const preLaunchError = !launched && feedback?.tone === "error" ? feedback.text : null;
  const chosen = path ?? "business-app";

  let screen: ReactNode;
  switch (view) {
    case "write":
      screen = (
        <WriteStep
          context={helpContext({
            path,
            stage: WIZARD_STEPS[progress - 1] ?? "",
            feedback,
            picked: choice && choice !== "list" ? choice : undefined,
          })}
          onBack={() => setWriting(false)}
        />
      );
      break;
    case "connected":
      screen = <ConnectedStep live={live} path={chosen} onContinue={onContinue ?? (() => navigate(SETUP_PATH))} />;
      break;
    case "trouble":
      screen =
        feedback && trouble ? (
          <TroubleStep
            trouble={trouble}
            feedback={feedback}
            picked={chosenBlocker !== null}
            onRetry={() => open(chosen)}
            onBusinessApp={() => open("business-app")}
            onOtherNumber={otherNumber}
            onPick={pick}
            onPicker={() => setChoice("list")}
          />
        ) : null;
      break;
    case "live":
      screen = (
        <LiveStep
          live={live}
          path={chosen}
          slow={feedback?.tone === "slow"}
          onCancel={() => {
            signup.startAgain();
            setLaunched(false);
            go("brief");
          }}
          onReopen={() => signup.begin(chosen)}
        />
      );
      break;
    case "ready":
      screen = <ReadyStep onContinue={() => go("path")} />;
      break;
    case "path":
      screen = (
        <PathStep
          onPick={(next) => {
            setPath(next);
            go("brief");
          }}
          onBack={inDialog ? undefined : () => go("ready")}
          onCheck={() => go("icon")}
        />
      );
      break;
    case "icon":
      screen = (
        <IconStep
          onBusinessApp={() => {
            setPath("business-app");
            go("brief");
          }}
          onOtherNumber={() => go("path")}
          onBack={() => go("path")}
        />
      );
      break;
    case "brief":
      screen = (
        <BriefStep
          path={chosen}
          awaiting={awaiting === chosen}
          disabled={closed || signup.unavailable !== null || signup.block !== null || starting !== null}
          onOpen={() => open(chosen)}
          onBack={() => go("path")}
          notice={
            <>
              {signup.block === "missing-permission" ? (
                <p className="m-0 border-l-2 border-(--line-strong) px-3 py-2 text-sm text-muted-foreground">{MISSING_PERMISSION_COPY}</p>
              ) : null}
              {preLaunchError ? <Callout tone="error">{preLaunchError}</Callout> : null}
            </>
          }
        />
      );
      break;
  }

  return (
    <ConnectCopyProvider value={copy}>
      <WizardFramed.Provider value={!inDialog}>
        <div ref={root} lang={language} className="flex w-full max-w-160 flex-col gap-4">
          <LanguageSwitch language={language} label={copy.languageLabel} onChange={setLanguage} />
          {inDialog ? null : <WizardProgress step={progress} />}
          {screen}
          {view === "write" ? null : <FounderNote large={view === "trouble"} onWrite={() => setWriting(true)} />}
        </div>
      </WizardFramed.Provider>
    </ConnectCopyProvider>
  );
}
