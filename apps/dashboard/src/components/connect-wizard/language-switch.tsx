import { useLocale } from "../../i18n/context";
import { LOCALE_NAMES, LOCALES } from "../../i18n/locales";
import { cn } from "@/lib/utils";

/** The console's language, as short codes; each named in itself for readers. The same setting as the user menu's. */
export function LanguageSwitch({ label }: { label: string }) {
  const { locale, setLocale } = useLocale();
  return (
    <fieldset aria-label={label} className="m-0 flex items-center gap-1 self-end border-0 p-0">
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === locale}
          onClick={() => setLocale(code)}
          className={cn(
            "h-7 border px-2 text-[11px] leading-3.5 font-medium tracking-wider uppercase transition-colors focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none",
            code === locale
              ? "border-foreground text-foreground"
              : "border-transparent text-muted-foreground hover:border-(--ghost-edge-hover) hover:text-foreground",
          )}
        >
          <abbr title={LOCALE_NAMES[code]} className="no-underline">
            {code}
          </abbr>
        </button>
      ))}
    </fieldset>
  );
}
