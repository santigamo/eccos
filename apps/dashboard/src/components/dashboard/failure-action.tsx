import { Link } from "@tanstack/react-router";
import { createContext, useContext } from "react";
import { useMessages } from "../../i18n/context";
import { META_BILLING } from "../../lib/capabilities";
import type { FailureAction, FailureActionTarget } from "../../lib/failure";
import { errors } from "../../messages/errors";
import { INLINE_LINK } from "../../ui";

/** Meta's stable entry points; no deep link guesses an id or a path. */
const META_URL: Record<Extract<FailureActionTarget, `meta-${string}`>, string> = {
  "meta-billing": META_BILLING,
  "meta-account": "https://business.facebook.com/wa/manage/",
  "meta-apps": "https://developers.facebook.com/apps/",
};

const LINK = `${INLINE_LINK} mt-1 block w-fit`;

/** The deployment's `SUPPORT_EMAIL`, provided by the root route; null renders no support link. */
export const SupportEmail = createContext<string | null>(null);

/**
 * The one link under a failure that takes its next step. `code` and
 * `phoneNumberId` go into a support email's subject; `template` opens that
 * template instead of the list.
 */
export function FailureActionLink({
  action,
  code,
  wabaId,
  phoneNumberId,
  template,
}: {
  action?: FailureAction;
  code?: string | null;
  wabaId?: string;
  phoneNumberId?: string | null;
  template?: { name: string; language?: string };
}) {
  if (!action) return null;
  const search = wabaId ? { wabaId } : {};
  switch (action.to) {
    case "billing":
      return (
        <Link to="/billing" search={search} className={LINK}>
          {action.label}
        </Link>
      );
    case "numbers":
      return (
        <Link to="/numbers" search={search} className={LINK}>
          {action.label}
        </Link>
      );
    case "templates":
      return template ? (
        <Link to="/templates/$name" params={{ name: template.name }} search={{ ...search, language: template.language }} className={LINK}>
          {action.label}
        </Link>
      ) : (
        <Link to="/templates" search={search} className={LINK}>
          {action.label}
        </Link>
      );
    case "support":
      return <SupportLink label={action.label} code={code ?? null} phoneNumberId={phoneNumberId ?? null} />;
    case "meta-billing":
    case "meta-account":
    case "meta-apps":
      return (
        <a href={META_URL[action.to]} target="_blank" rel="noopener noreferrer" className={LINK}>
          {action.label}
        </a>
      );
  }
}

/** Nothing on a deployment that sets no `SUPPORT_EMAIL`. Only Meta's numeric codes reach the subject. */
function SupportLink({ label, code, phoneNumberId }: { label: string; code: string | null; phoneNumberId: string | null }) {
  const { meta } = useMessages(errors);
  const email = useContext(SupportEmail);
  if (!email) return null;
  const subject = meta.supportSubject(code && /^\d+$/.test(code) ? code : null, phoneNumberId);
  return (
    <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}`} className={LINK}>
      {label}
    </a>
  );
}
