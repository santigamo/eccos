import { CONNECT_LANGUAGES, type ConnectLanguage, LANGUAGE_NAMES } from "../../lib/connect-flow/language";
import { cn } from "@/lib/utils";

/** The wizard's language, as short codes; each named in itself for readers. */
export function LanguageSwitch({
  language,
  label,
  onChange,
}: {
  language: ConnectLanguage;
  label: string;
  onChange: (language: ConnectLanguage) => void;
}) {
  return (
    <fieldset aria-label={label} className="m-0 flex items-center gap-1 self-end border-0 p-0">
      {CONNECT_LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === language}
          onClick={() => onChange(code)}
          className={cn(
            "h-7 border px-2 text-[11px] leading-3.5 font-medium tracking-wider uppercase transition-colors focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none",
            code === language
              ? "border-foreground text-foreground"
              : "border-transparent text-muted-foreground hover:border-(--ghost-edge-hover) hover:text-foreground",
          )}
        >
          <abbr title={LANGUAGE_NAMES[code]} className="no-underline">
            {code}
          </abbr>
        </button>
      ))}
    </fieldset>
  );
}
