import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMessages, useTimes } from "../../i18n/context";
import { friendlyFailure } from "../../lib/failure";
import { followSignIn } from "../../lib/follow-sign-in";
import { isHealthLimit } from "../../lib/health-data";
import { withStepUp } from "../../lib/step-up";
import { errors } from "../../messages/errors";
import { healthData } from "../../messages/health-data";
import { type Failure, type HealthDataView, type MembersWithoutTwoFactor, type Result, setHealthData } from "../../server/gateway";
import { HealthDataDialog } from "./health-data-dialog";
import { ERROR_CLASS, IDENTITY_TIER, MACHINE_CLASS, SECONDARY_TIER } from "./plain-table";
import { SectionFrame, SettingsSection } from "./settings-section";

/** A call that threw: nothing is known of what it did. */
const NO_ANSWER: Failure = { ok: false, kind: "unreachable", error: "" };

/**
 * Whether the workspace handles health data regularly. Everybody who sees Settings sees the answer;
 * only an owner gives or changes it. The root owns the value and re-reads it through `onChanged`.
 */
export function HealthDataPanel({
  view,
  organizationId,
  members,
  onChanged,
}: {
  view: HealthDataView;
  /** The workspace on screen: the server refuses the answer once the session has moved to another. */
  organizationId: string;
  /** Who has no two-factor yet; undefined for a role that may not see it. */
  members?: Result<MembersWithoutTwoFactor>;
  onChanged?: () => unknown;
}) {
  const all = useMessages(healthData);
  const m = all.panel;
  const e = useMessages(errors);
  const times = useTimes();
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Kept as what went wrong, worded at render so a language switch rewords it. */
  const [error, setError] = useState<Failure | null>(null);
  const handles = view.answer?.handles ?? null;

  // Already as asked: an answer whose reply was lost, or one another owner gave.
  useEffect(() => {
    if (handles) setAsking(false);
    setError(null);
  }, [handles]);

  // The session moved between the root's read and the page's: neither list nor answer stands until both are read again.
  const otherWorkspace = members?.ok === true && members.data.organizationId !== organizationId;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per mismatch, whatever callback this render got.
  useEffect(() => {
    if (otherWorkspace) void onChanged?.();
  }, [otherWorkspace]);

  async function save(answer: boolean, days: number | null) {
    setSaving(true);
    setError(null);
    try {
      const res = await withStepUp(() => setHealthData({ data: { handles: answer, days, organizationId } })).catch((err: unknown) =>
        followSignIn(err) ? null : NO_ANSWER,
      );
      if (!res) return;
      if (res.ok) setAsking(false);
      else setError(res);
      // A refusal for the window means it changed meanwhile, and a lost reply may have been a yes: the screen reads again.
      if (res.ok || isHealthLimit(res) || res.kind === "unreachable") await onChanged?.();
    } finally {
      setSaving(false);
    }
  }

  const problem = error ? (isHealthLimit(error) ? all.limit.answer : friendlyFailure(error, m.failed, e.failure)) : null;
  const ask = () => {
    setError(null);
    setAsking(true);
  };

  return (
    <SettingsSection id="health-data" title={all.title} description={m.description}>
      <SectionFrame>
        <div className="flex flex-col items-start gap-3">
          <div>
            <span className={`mb-1 block ${MACHINE_CLASS}`}>{all.question}</span>
            <p className="m-0 text-sm text-foreground">{handles === null ? m.unanswered : handles ? m.yes : m.no}</p>
            <p className="mt-1.5 mb-0 max-w-prose text-sm text-pretty text-muted-foreground">
              {view.answer ? m.answeredOn(times.date(view.answer.at)) : all.notRegular} {handles ? m.whileYes : null}
            </p>
          </div>
          {handles && members && !otherWorkspace ? <MemberList members={members} /> : null}
          {view.canAnswer ? (
            <div className="flex flex-wrap gap-2">
              {handles ? null : (
                <Button type="button" variant="outline" disabled={saving} onClick={ask}>
                  {handles === null ? m.answerYes : m.changeToYes}
                </Button>
              )}
              {handles === false ? null : (
                <Button type="button" variant="outline" disabled={saving} aria-busy={saving && !asking} onClick={() => void save(false, null)}>
                  {saving && !asking ? m.saving : handles ? m.changeToNo : m.answerNo}
                </Button>
              )}
            </div>
          ) : (
            <p className="m-0 text-xs text-muted-foreground">{m.ownerOnly}</p>
          )}
        </div>
        <output aria-live="polite" aria-atomic="true" className={problem && !asking ? ERROR_CLASS : undefined}>
          {asking ? null : problem}
        </output>
      </SectionFrame>
      {asking ? (
        <HealthDataDialog
          needsWindow={view.needsWindow}
          saving={saving}
          error={problem}
          onConfirm={(days) => void save(true, days)}
          onClose={() => {
            setAsking(false);
            setError(null);
          }}
        />
      ) : null}
    </SettingsSection>
  );
}

function MemberList({ members }: { members: Result<MembersWithoutTwoFactor> }) {
  const m = useMessages(healthData).members;
  if (!members.ok) return <p className="m-0 text-sm text-muted-foreground">{m.unreadable}</p>;
  if (members.data.members.length === 0) return <p className="m-0 text-sm text-muted-foreground">{m.none}</p>;
  return (
    <div>
      <span className={`mb-1 block ${MACHINE_CLASS}`}>{m.title}</span>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {members.data.members.map(({ id, name, email }) => (
          <li key={id} className="flex flex-wrap items-baseline gap-x-2">
            <span className={IDENTITY_TIER}>{name || email}</span>
            {name ? <span className={SECONDARY_TIER}>{email}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
