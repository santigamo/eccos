import { useState } from "react";
import { ErrorReport } from "../ui/callout";
import type { Feedback } from "../dashboard/use-embedded-signup";
import type { Guide } from "../../lib/connect-flow/en";
import { isSignupErrorCode } from "../../lib/connect-result";
import type { PickerOption, Trouble } from "../../lib/connect-trouble";
import { OpenWorkspace } from "../dashboard/open-workspace";
import { BlockerPicker } from "./blocker-picker";
import { useConnectCopy } from "./copy";
import { PopupFix } from "./popup-fix";
import { BlockerChecklist } from "./preflight";
import { Cases, OneAtATime, Refs, ReleaseCopy, Status, Steps, type Tone } from "./trouble-parts";
import { BackAction, PRIMARY_ACTION_CLASS, PrimaryAction, TextAction, WizardCard, WizardFooter } from "./wizard-frame";

/** The troubles whose card is a guide: what happened, the exact path to fix it, and a retry. */
const GUIDED = ["provider", "meta-ai", "unverified", "page", "pairing", "retry"] as const;
type Guided = (typeof GUIDED)[number];
/** Not a blocker Meta reports: these cards need no "one at a time" line, and the retry is plain. */
const QUICK: Trouble[] = ["retry"];

/**
 * 1.5: why an attempt did not connect, in the customer's words, with the way
 * out. Picked from the attempt's own feedback (`troubleFor`), or from what the
 * customer said Meta showed (`picked`).
 */
export function TroubleStep({
  trouble,
  feedback,
  picked = false,
  onRetry,
  onBusinessApp,
  onOtherNumber,
  onPick,
  onPicker,
}: {
  trouble: Trouble;
  feedback: Feedback;
  /** The customer chose this screen in the picker: Back returns there. */
  picked?: boolean;
  /** Open Meta again on the same path, from this click. */
  onRetry: () => void;
  /** Open Meta again on the Business app path. */
  onBusinessApp: () => void;
  onOtherNumber: () => void;
  onPick: (option: PickerOption) => void;
  /** Show the picker of what Meta showed. */
  onPicker: () => void;
}) {
  const t = useConnectCopy();
  const tr = t.trouble;
  const [noIcon, setNoIcon] = useState(false);
  const aside = picked ? <BackAction onClick={onPicker} /> : <TextAction onClick={onOtherNumber}>{tr.otherNumber}</TextAction>;
  const retry = (label: string, onClick = onRetry) => (
    <PrimaryAction onClick={onClick} icon={null}>
      {label}
    </PrimaryAction>
  );
  const meta = feedback.tone === "meta" ? feedback : null;
  const refs = meta ? <Refs refs={meta.error.refs} /> : null;

  if ((GUIDED as readonly Trouble[]).includes(trouble)) {
    const key = trouble as Guided;
    const guide: Guide = tr[key];
    const [tone, label]: [Tone, string] = key === "provider" ? ["error", tr.notConnected] : ["warning", tr.notYet];
    const quick = QUICK.includes(key);
    return (
      <WizardCard>
        <Status tone={tone} label={label} title={guide.title}>
          {guide.body}
        </Status>
        <Steps steps={guide.steps} extra={key === "provider" ? { 0: <ReleaseCopy /> } : undefined} />
        {key === "page" ? <p className="m-0 text-sm text-muted-foreground">{tr.page.alternative}</p> : null}
        {quick ? null : <OneAtATime trouble={key} />}
        {refs}
        <WizardFooter>
          {aside}
          {retry(quick ? tr.openAgain : tr.fixedRetry)}
        </WizardFooter>
      </WizardCard>
    );
  }

  switch (trouble) {
    case "regular-app":
      return (
        <WizardCard>
          <Status tone="warning" label={tr.notYet} title={tr.regularApp.title}>
            {tr.regularApp.body}
          </Status>
          <Steps steps={tr.regularApp.steps} />
          <OneAtATime trouble={trouble} />
          {refs}
          <WizardFooter>
            {aside}
            {retry(tr.regularApp.retry, onBusinessApp)}
          </WizardFooter>
        </WizardCard>
      );
    case "pin":
      return (
        <WizardCard>
          <Status tone="warning" label={tr.notYet} title={tr.pin.title}>
            {tr.pin.body}
          </Status>
          <Cases label={tr.pin.casesLabel} cases={tr.pin.cases} />
          <OneAtATime trouble={trouble} />
          {refs}
          <WizardFooter>
            {aside}
            {retry(tr.fixedRetry)}
          </WizardFooter>
        </WizardCard>
      );
    case "popup":
      return (
        <WizardCard>
          <Status tone="warning" label={tr.notOpened} title={tr.popup.title}>
            {tr.popup.body}
          </Status>
          <PopupFix />
          {noIcon ? (
            <p className="m-0 border-l-2 border-l-(--line-strong) py-0.5 pl-5 text-sm text-muted-foreground">{t.popupFix.noIcon}</p>
          ) : null}
          <WizardFooter>
            {noIcon ? <span /> : <TextAction onClick={() => setNoIcon(true)}>{tr.noIconLink}</TextAction>}
            {retry(tr.openAgain)}
          </WizardFooter>
        </WizardCard>
      );
    case "closed":
      return (
        <WizardCard>
          <BlockerPicker onPick={onPick} />
          <WizardFooter>
            {aside}
            {retry(tr.startAgain)}
          </WizardFooter>
        </WizardCard>
      );
    case "refused":
      return (
        <WizardCard>
          <Status tone="warning" label={tr.notYet} title={tr.refused.title}>
            {tr.refused.body}
          </Status>
          <BlockerChecklist />
          <WizardFooter>
            {aside}
            {retry(tr.fixedRetry)}
          </WizardFooter>
        </WizardCard>
      );
    case "closed-qr":
      return (
        <WizardCard>
          <Status tone="neutral" label={tr.notFinished} title={tr.closedQr.title}>
            {tr.closedQr.body}
          </Status>
          <Steps steps={tr.closedQr.steps} />
          <p className="m-0 text-sm text-muted-foreground">{tr.closedQr.activity}</p>
          <TextAction onClick={onPicker}>{tr.somethingElse}</TextAction>
          <WizardFooter>
            {aside}
            {retry(tr.openAgain)}
          </WizardFooter>
        </WizardCard>
      );
    case "meta": {
      const copy = meta && isSignupErrorCode(meta.code) ? t.signupErrors[meta.code] : { title: t.unknownSignupError, body: t.unknownSignupBody };
      return (
        <WizardCard>
          {meta ? <ErrorReport status={tr.notConnected} labels={t.copyLabels} {...copy} refs={meta.error.refs} /> : null}
          <WizardFooter>
            {aside}
            {retry(tr.tryAgain)}
          </WizardFooter>
        </WizardCard>
      );
    }
    case "error": {
      const workspace = feedback.tone === "error" ? feedback.workspace : undefined;
      return (
        <WizardCard>
          <Status
            tone={workspace ? "neutral" : "error"}
            label={workspace ? tr.notHere : tr.notConnected}
            title={workspace ? tr.workspaceTitle : tr.failTitle}
          >
            {feedback.tone === "meta" ? "" : feedback.text}
          </Status>
          <WizardFooter>
            {aside}
            {workspace ? <OpenWorkspace workspace={workspace} className={PRIMARY_ACTION_CLASS} /> : retry(tr.tryAgain)}
          </WizardFooter>
        </WizardCard>
      );
    }
    default:
      return null;
  }
}
