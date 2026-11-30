import type { MemberRole } from "../../members";
import { useMessages } from "../../i18n/context";
import { ROLE_OPTIONS } from "../../lib/member-roles";
import { members } from "../../messages/members";
import { MACHINE_CLASS } from "./plain-table";

/** The three grantable roles as radio cards, each with the one line that says what it can do. */
export function RoleChoices({
  name,
  value,
  current,
  onChange,
}: {
  name: string;
  value: MemberRole | null;
  /** The member's role today, tagged "Current" among the options. */
  current?: string;
  onChange: (role: MemberRole) => void;
}) {
  const m = useMessages(members);
  return (
    <>
      {ROLE_OPTIONS.map((option) => (
        <label
          key={option}
          className="flex cursor-pointer flex-col gap-0.5 border border-(--line-strong) bg-(--ghost-fill) px-3 py-2.5 transition-colors hover:border-(--ghost-edge-hover) hover:bg-(--ghost-fill-hover) has-checked:border-(--ghost-edge-hover) has-checked:bg-(--tint-live) has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-medium text-foreground">{m.roles[option]}</span>
            {option === current ? <span className={MACHINE_CLASS}>{m.current}</span> : null}
          </span>
          <span className="text-xs text-muted-foreground">{m.roleLines[option]}</span>
        </label>
      ))}
    </>
  );
}
