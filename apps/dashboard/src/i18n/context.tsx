import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { type Catalog, type Locale, localeCookie } from "./locales";

type LocaleState = { locale: Locale; setLocale: (locale: Locale) => void };

const LocaleContext = createContext<LocaleState>({ locale: "en", setLocale: () => {} });

/** Holds the console's language. A switch re-renders in place and remembers the choice in a cookie, and tells `onChange` (the root stores it for the signed-in user). */
export function LocaleProvider({ initial, onChange, children }: { initial: Locale; onChange?: (locale: Locale) => void; children: ReactNode }) {
  const [locale, setState] = useState(initial);
  const value = useMemo<LocaleState>(
    () => ({
      locale,
      setLocale: (next) => {
        setState(next);
        try {
          document.cookie = localeCookie(next, window.location.protocol === "https:");
        } catch {
          // Blocked cookies: the switch still holds for this page.
        }
        onChange?.(next);
      },
    }),
    [locale, onChange],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleState {
  return useContext(LocaleContext);
}

/** An area's messages in the active locale. */
export function useMessages<T>(catalog: Catalog<T>): T {
  return catalog[useContext(LocaleContext).locale];
}
