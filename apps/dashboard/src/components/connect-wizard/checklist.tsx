import { useId } from "react";
import { ExternalLinkIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANSWERS, type Answer, type Answers, CHECK_CARD, CHECKS, type Check } from "../../lib/connect-checklist";
import type { ExclusiveBlocker } from "../../lib/connect-trouble";
import { META_BUSINESS_SETTINGS } from "../../lib/meta-links";
import { useConnectCopy } from "./copy";
import { SectionLabel, TEXT_LINK } from "./wizard-frame";

const HOW = cn(TEXT_LINK, "text-[13px]");

/**
 * The yeses Meta wants before it connects a Business app number, asked at once
 * because Meta reports them one per try. Answering is optional: Open Meta stays on.
 */
export function Checklist({
  answers,
  onAnswer,
  onShow,
}: {
  answers: Answers;
  onAnswer: (check: Check, answer: Answer) => void;
  /** Open the fix card that explains a check. */
  onShow: (blocker: ExclusiveBlocker) => void;
}) {
  const { start, fix } = useConnectCopy();
  const t = start.check;
  const id = useId();
  return (
    <section aria-labelledby={`${id}-label`} className="flex flex-col">
      <SectionLabel id={`${id}-label`}>{t.label}</SectionLabel>
      <p className="m-0 text-[13px] text-muted-foreground">{t.line}</p>
      <ul className="m-0 mt-2 flex list-none flex-col divide-y divide-border border-t border-border p-0">
        {CHECKS.map((check) => {
          const item = t.items[check];
          const statement = `${id}-${check}`;
          const card = CHECK_CARD[check];
          return (
            <li key={check} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="flex flex-1 flex-col gap-1">
                <span id={statement} className="text-sm leading-5 text-foreground">
                  {item.line}
                </span>
                {card ? (
                  <button type="button" onClick={() => onShow(card)} aria-describedby={statement} className={cn(HOW, "cursor-pointer self-start")}>
                    {t.how.action}
                  </button>
                ) : (
                  <details>
                    <summary aria-describedby={statement} className={cn(HOW, "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
                      {t.how.action}
                    </summary>
                    <p className="m-0 mt-1.5 max-w-prose text-[13px] leading-5 text-muted-foreground">
                      {"detail" in item ? item.detail : null}{" "}
                      {check === "admin" ? (
                        <a href={META_BUSINESS_SETTINGS} target="_blank" rel="noreferrer" className={cn(HOW, "inline-flex items-center gap-1")}>
                          {fix.openSettings.action}
                          <ExternalLinkIcon aria-hidden="true" className="size-3" />
                        </a>
                      ) : null}
                      {check === "provider" ? (
                        <button type="button" onClick={() => onShow("provider")} className={cn(HOW, "cursor-pointer")}>
                          {t.release.action}
                        </button>
                      ) : null}
                    </p>
                  </details>
                )}
              </div>
              <div role="radiogroup" aria-labelledby={statement} className="flex shrink-0">
                {ANSWERS.map((answer) => (
                  <label
                    key={answer}
                    className={cn(
                      "-ml-px flex h-9 cursor-pointer items-center border px-3 text-[13px] font-medium first:ml-0 hover:z-[2] has-focus-visible:z-10 has-focus-visible:border-ring has-focus-visible:ring-1 has-focus-visible:ring-ring/50 sm:h-8",
                      answers[check] === answer
                        ? "z-[1] border-ink bg-(--ghost-fill-hover) text-foreground"
                        : "border-(--line-strong) bg-(--ghost-fill) text-muted-foreground hover:border-(--ghost-edge-hover) hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name={statement}
                      value={answer}
                      checked={answers[check] === answer}
                      onChange={() => onAnswer(check, answer)}
                      className="sr-only"
                    />
                    {t.answers[answer]}
                  </label>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
