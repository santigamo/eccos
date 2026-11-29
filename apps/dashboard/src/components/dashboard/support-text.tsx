import { useMessages } from "../../i18n/context";
import { numbers } from "../../messages/numbers";
import { INLINE_LINK } from "../../ui";

/**
 * Copy from `lib/provisioning-copy.ts`, with its support phrase (in the active
 * locale) linked to the deployment's `SUPPORT_EMAIL`. A self-host that sets none
 * gets the plain sentence.
 */
export function SupportText({ children, email }: { children: string; email?: string | null }) {
  const phrase = useMessages(numbers).provisioning.supportPhrase;
  if (!email) return children;
  return children.split(new RegExp(`(${phrase})`, "i")).map((part, index) =>
    index % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed sentence
      <a key={index} href={`mailto:${email}`} className={INLINE_LINK}>
        {part}
      </a>
    ) : (
      part
    ),
  );
}
