import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { clock, dateTime, longDate, weekdayDate, weekdayTime, zoneLabel } from "./format";
import { type Catalog, type Locale, localeCookie } from "./locales";
import { browserTimeZone, FALLBACK_TIME_ZONE, timeZoneCookie } from "./time-zones";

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

const TimeZoneContext = createContext<string>(FALLBACK_TIME_ZONE);

/**
 * Holds the viewer's time zone. The server renders in the cookie's zone (UTC on a first visit);
 * after hydration the browser's own zone wins and is written to the cookie for the next request.
 * `onDetect` hears the browser's zone on every load (the root stores it for a signed-in user whose
 * stored zone differs, for mail and agents).
 */
export function TimeZoneProvider({ initial, onDetect, children }: { initial: string | null; onDetect?: (zone: string) => void; children: ReactNode }) {
  const [zone, setZone] = useState(initial ?? FALLBACK_TIME_ZONE);
  useEffect(() => {
    const browser = browserTimeZone();
    if (!browser) return;
    if (browser !== initial) {
      setZone(browser);
      try {
        document.cookie = timeZoneCookie(browser, window.location.protocol === "https:");
      } catch {
        // Blocked cookies: this page still reads in the browser's zone.
      }
    }
    onDetect?.(browser);
  }, [initial, onDetect]);
  return <TimeZoneContext.Provider value={zone}>{children}</TimeZoneContext.Provider>;
}

export function useTimeZone(): string {
  return useContext(TimeZoneContext);
}

/** The date formatters bound to the active locale and the viewer's zone. */
export function useTimes() {
  const { locale } = useLocale();
  const zone = useTimeZone();
  return useMemo(
    () => ({
      locale,
      zone,
      dateTime: (at: number, seconds = false) => dateTime(locale, zone, at, seconds),
      date: (at: number) => longDate(locale, zone, at),
      weekdayDate: (at: number) => weekdayDate(locale, zone, at),
      weekdayTime: (at: number, join: (date: string, time: string) => string) => weekdayTime(locale, zone, at, join),
      clock: (at: number, seconds = false) => clock(locale, zone, at, seconds),
      zoneLabel: (at: number) => zoneLabel(locale, zone, at),
    }),
    [locale, zone],
  );
}
