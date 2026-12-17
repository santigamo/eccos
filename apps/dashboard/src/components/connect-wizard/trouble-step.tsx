import type { Feedback } from "../dashboard/use-embedded-signup";
import { isSignupErrorCode } from "../../lib/connect-result";
import type { ExclusiveBlocker, PickedBlocker, Trouble } from "../../lib/connect-trouble";
import { OpenWorkspace } from "../dashboard/open-workspace";
import { useMessages } from "../../i18n/context";
import { errors } from "../../messages/errors";
import { CopilotEntry } from "../copilot";
import { useConnectCopy } from "./copy";
import { FixCardView, Refs } from "./fix-card";
import { LostFinishedStep, LostStep, SaidStep, StuckStep } from "./stuck-step";
import { BackAction, PRIMARY_ACTION_CLASS, PrimaryAction, TEXT_LINK, TextAction, WizardCard, WizardFooter, WizardHeading } from "./wizard-frame";
import { cn } from "@/lib/utils";

/**
 * What the wizard shows once Meta's window is done without a number: a fix
 * card, the stuck, lost and said questions, Meta's report of an unknown code, or a
 * console failure.
 */
export function TroubleStep({
  trouble,
  feedback,
  onRetry,
  onBack,
  onOtherNumber,
  onPick,
  onShow,
  onWrite,
  checking = false,
}: {
  trouble: Trouble;
  feedback: Feedback | null;
  /** Open Meta again from this click; regular WhatsApp reopens on the Business app path. */
  onRetry: (businessApp?: boolean) => void;
  /** Present when the screen was reached from another one. */
  onBack?: () => void;
  onOtherNumber: () => void;
  onPick: (picked: PickedBlocker) => void;
  /** Show another blocker's card. */
  onShow: (blocker: ExclusiveBlocker) => void;
  /** Open the message to the founder. */
  onWrite: () => void;
  /** Reached from the start screen's checklist: the card explains, and Back returns to it. */
  checking?: boolean;
}) {
  const t = useConnectCopy();
  const e = useMessages(errors);
  const meta = feedback?.tone === "meta" ? feedback : null;
  const aside = onBack ? <BackAction onClick={onBack} /> : <TextAction onClick={onOtherNumber}>{t.fix.otherNumber.action}</TextAction>;

  switch (trouble) {
    case "stuck":
      return (
        <StuckStep
          silent={Boolean(feedback?.tone === "notice" && feedback.silentClose)}
          onPick={onPick}
          onReopen={() => onRetry()}
          onOtherNumber={onOtherNumber}
        />
      );
    case "lost":
      return <LostStep onPick={onPick} onReopen={() => onRetry()} onBack={onBack} onOtherNumber={onOtherNumber} />;
    case "lost-finished":
      return <LostFinishedStep onBack={onBack ?? onOtherNumber} onWrite={onWrite} />;
    case "said":
      return <SaidStep onPick={(blocker) => onPick(blocker)} onBack={onBack ?? onOtherNumber} />;
    case "meta": {
      const copy = meta && isSignupErrorCode(meta.code) ? { title: t.signupErrors[meta.code].title, line: t.signupErrors[meta.code].body } : t.unknownSignupError;
      return (
        <WizardCard>
          <WizardHeading title={copy.title}>{copy.line}</WizardHeading>
          {meta ? <Refs refs={meta.error.refs} /> : null}
          <CopilotEntry className={cn(TEXT_LINK, "self-start")} />
          <WizardFooter>
            {aside}
            <PrimaryAction onClick={() => onRetry()} icon={null}>
              {t.fix.reopen.action}
            </PrimaryAction>
          </WizardFooter>
        </WizardCard>
      );
    }
    case "error": {
      const workspace = feedback?.tone === "error" ? feedback.workspace : undefined;
      return (
        <WizardCard>
          <WizardHeading title={workspace ? t.fix.workspaceTitle : t.fix.failTitle}>
            {feedback && feedback.tone !== "meta" ? feedback.text(e) : null}
          </WizardHeading>
          <WizardFooter>
            {aside}
            {workspace ? (
              <OpenWorkspace workspace={workspace} className={PRIMARY_ACTION_CLASS} />
            ) : (
              <PrimaryAction onClick={() => onRetry()} icon={null}>
                {t.fix.reopen.action}
              </PrimaryAction>
            )}
          </WizardFooter>
        </WizardCard>
      );
    }
    default:
      return (
        <FixCardView
          key={trouble}
          fix={trouble}
          refs={onBack ? undefined : meta?.error.refs}
          onDone={checking ? undefined : () => onRetry(trouble === "regular-app")}
          onBack={onBack}
          onOtherNumber={onOtherNumber}
          onSeeAlso={onShow}
        />
      );
  }
}
