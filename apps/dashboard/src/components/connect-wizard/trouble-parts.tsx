import type { ReactNode } from "react";
import { CopyIcon, ExternalLinkIcon, OctagonXIcon, TriangleAlertIcon } from "lucide-react";
import { CopyButton } from "../dashboard/copy-button";
import type { GuideStep } from "../../lib/connect-flow/en";
import { type Trouble, otherBlockers } from "../../lib/connect-trouble";
import { cn } from "@/lib/utils";
import { useConnectCopy } from "./copy";
import { Stepper } from "./stepper";
import { SectionLabel, TEXT_LINK } from "./wizard-frame";

export type Tone = "error" | "warning" | "neutral";

const RAIL: Record<Tone, string> = {
  error: "border-l-destructive",
  warning: "border-l-warning",
  neutral: "border-l-(--line-strong)",
};
const LABEL: Record<Tone, string> = {
  error: "text-destructive-foreground",
  warning: "text-warning-foreground",
  neutral: "text-muted-foreground",
};
const ICON: Record<Tone, ReactNode> = {
  error: <OctagonXIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  warning: <TriangleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  neutral: null,
};

/** What happened, on its rail: the state word, the headline, the plain explanation. */
export function Status({ tone, label, title, children }: { tone: Tone; label: string; title: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-2 border-l-2 py-0.5 pl-5", RAIL[tone])}>
      <p className={cn("m-0 flex items-center gap-2 text-[11px] leading-3.5 font-semibold tracking-wider uppercase", LABEL[tone])}>
        {ICON[tone]}
        {label}
      </p>
      <h2 tabIndex={-1} className="m-0 text-lg leading-6 font-semibold tracking-[-0.01em] text-balance text-foreground outline-none">
        {title}
      </h2>
      <p className="m-0 text-sm text-pretty text-muted-foreground">{children}</p>
    </div>
  );
}

/** A guide's numbered steps, each with its note and, where Meta has a page for it, a link. */
export function Steps({ steps, extra }: { steps: GuideStep[]; extra?: Record<number, ReactNode> }) {
  const t = useConnectCopy();
  if (steps.length === 0) return null;
  return (
    <div className="flex flex-col">
      <SectionLabel>{t.trouble.whatToDo}</SectionLabel>
      <Stepper
        steps={steps.map((step, i) => ({
          key: step.text,
          text: step.text,
          note: step.note,
          extra:
            extra?.[i] ??
            (step.link ? (
              <a href={step.link.href} target="_blank" rel="noreferrer" className={cn(TEXT_LINK, "inline-flex items-center gap-1.5")}>
                {step.link.label}
                <ExternalLinkIcon aria-hidden="true" className="size-3" />
              </a>
            ) : undefined),
        }))}
      />
    </div>
  );
}

/** Self-diagnosis: each row a case the customer recognises, and its way out. */
export function Cases({ label, cases }: { label: string; cases: { title: string; body: string }[] }) {
  return (
    <div>
      <SectionLabel>{label}</SectionLabel>
      <ul className="m-0 list-none p-0">
        {cases.map((c, i) => (
          <li key={c.title} className={cn("flex flex-col gap-1 border-t border-border", i === cases.length - 1 ? "pt-3.5" : "py-3.5")}>
            <p className="m-0 text-[15px] leading-5 font-semibold text-foreground">{c.title}</p>
            <p className="m-0 text-sm text-muted-foreground">{c.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Meta's references, which its support asks for. */
export function Refs({ refs }: { refs: string }) {
  const { copyLabels } = useConnectCopy();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="font-mono text-xs text-muted-foreground">{refs}</span>
      <CopyButton
        value={refs}
        labels={copyLabels}
        icon={<CopyIcon aria-hidden="true" className="size-3" />}
        variant="link"
        className="h-auto gap-1.5 px-0 py-1 text-foreground underline decoration-1 underline-offset-3"
      />
    </div>
  );
}

/** Meta reports one blocker per attempt: the others are named, so the next retry meets none of them. */
export function OneAtATime({ trouble }: { trouble: Trouble }) {
  const t = useConnectCopy();
  const names = otherBlockers(trouble).map((blocker) => t.trouble.blockerNames[blocker]);
  const list = new Intl.ListFormat(t.lang, { type: "conjunction" }).format(names);
  return <p className="m-0 border-l-2 border-l-(--line-strong) py-0.5 pl-5 text-sm text-muted-foreground">{t.trouble.oneAtATime(list)}</p>;
}

/** The message a customer sends the provider that still holds their number. */
export function ReleaseCopy() {
  const { trouble: t } = useConnectCopy();
  return (
    <CopyButton
      value={t.provider.release}
      label={t.provider.copyRelease}
      variant="outline"
      icon={<CopyIcon aria-hidden="true" className="size-3.5" />}
      className="h-9 gap-2 px-3.5 text-sm"
    />
  );
}
