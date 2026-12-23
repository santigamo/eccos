import { createContext, useContext } from "react";
import { useLocale, useMessages } from "../../i18n/context";
import { type ContractTerms, contractUrl } from "../../lib/contract";
import { contract } from "../../messages/contract";
import { INLINE_LINK } from "../../ui";

/** The contract a new workspace accepts, provided by the root route; null while it is off. */
export const ContractContext = createContext<ContractTerms | null>(null);

/** The line beside the button that creates a workspace: pressing the button is the acceptance. */
export function ContractNotice({ id }: { id: string }) {
  const terms = useContext(ContractContext);
  const { locale } = useLocale();
  const m = useMessages(contract).notice;
  if (!terms) return null;
  return (
    <p id={id} className="m-0 text-xs/relaxed text-pretty text-muted-foreground">
      {m.before}{" "}
      <a href={contractUrl(terms, locale)} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
        {m.link}
      </a>{" "}
      {m.after}
    </p>
  );
}
