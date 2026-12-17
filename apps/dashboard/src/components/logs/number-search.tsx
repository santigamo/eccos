import { type RefObject, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { Input } from "@/components/ui/input";
import { isBsuid } from "@eccos/core/bsuid";
import { useMessages } from "../../i18n/context";
import { formatCustomerId, normalizeCustomerId, normalizeNumberSearch } from "../../lib/customer-id";
import { logs, type LogsCopy } from "../../messages/logs";
import { COUNT_LINK, INLINE_LINK } from "../../ui";

const SEARCH_PAUSE_MS = 250;

function stopTimer(timer: RefObject<ReturnType<typeof setTimeout> | undefined>) {
  clearTimeout(timer.current);
  timer.current = undefined;
}
const INPUT_ID = "log-number-search";

/**
 * The number box above a log: narrows it as you type to numbers containing the digits, or to one
 * BSUID. Fewer than 3 digits shows the whole log; the box says why on Enter or when it loses focus.
 */
export function NumberSearch({ to, onSearch }: { to?: string; onSearch: (to: string | undefined) => void }) {
  const m = useMessages(logs);
  const [value, setValue] = useState(to ?? "");
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What the log is narrowed to, or about to be.
  const asked = useRef(to);
  const latestSearch = useRef(onSearch);
  latestSearch.current = onSearch;
  const latestTo = useRef(to);
  latestTo.current = to;

  // While the box has focus, what is typed wins: a `to` arriving then is one of its own searches
  // landing, as is the one it last sent arriving after it lost focus. Any other change (a number
  // clicked in a row, the clear) takes the focus elsewhere first, and replaces what is typed,
  // dropping the search about to be sent.
  useEffect(() => {
    if (document.activeElement?.id === INPUT_ID) return;
    if (to === asked.current && timer.current === undefined) return;
    stopTimer(timer);
    asked.current = to;
    setValue(to ?? "");
    setInvalid(false);
  }, [to]);
  // Back and Forward leave the focus where it was: they drop the pending search and the focus, and
  // the box shows the search on screen until the entry they reach lands (often the same one).
  useEffect(() => {
    const onHistory = () => {
      stopTimer(timer);
      if (document.activeElement?.id === INPUT_ID) (document.activeElement as HTMLElement).blur();
      asked.current = latestTo.current;
      setValue(latestTo.current ?? "");
      setInvalid(false);
    };
    window.addEventListener("popstate", onHistory);
    return () => {
      window.removeEventListener("popstate", onHistory);
      stopTimer(timer);
    };
  }, []);

  const send = (typed: string) => {
    stopTimer(timer);
    const needle = typed.trim() ? normalizeNumberSearch(typed) : undefined;
    if (needle === asked.current) return;
    asked.current = needle;
    latestSearch.current(needle);
  };
  const check = (typed: string) => setInvalid(Boolean(typed.trim()) && !normalizeNumberSearch(typed));

  return (
    <div className="relative flex items-center">
      <label className="sr-only" htmlFor={INPUT_ID}>
        {m.search.label}
      </label>
      <Input
        id={INPUT_ID}
        type="search"
        inputMode="tel"
        value={value}
        onChange={(event) => {
          const typed = event.target.value;
          setValue(typed);
          setInvalid(false);
          stopTimer(timer);
          // A pause that ends on another screen (the sidebar was clicked) sends nothing.
          const path = window.location.pathname;
          timer.current = setTimeout(() => {
            timer.current = undefined;
            if (window.location.pathname === path) send(typed);
          }, SEARCH_PAUSE_MS);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          send(value);
          check(value);
        }}
        onBlur={() => check(value)}
        placeholder={m.search.placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "log-number-search-hint" : undefined}
        className="h-7 w-44"
      />
      {invalid ? (
        // Under the box, out of the row's flow, so it never moves the control being clicked.
        <span
          id="log-number-search-hint"
          role="alert"
          className="absolute top-full left-0 z-10 mt-0.5 whitespace-nowrap bg-background px-1 text-destructive-foreground text-xs"
        >
          {m.search.invalid}
        </span>
      ) : null}
    </div>
  );
}

/** What a narrowed log is showing, with the way to the matching conversations and the way back out. */
export function NumberContext({ to, wabaId, onClear }: { to: string; wabaId?: string; onClear: () => void }) {
  const m = useMessages(logs);
  const scope = wabaId ? { wabaId } : {};
  const one = isBsuid(to);
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="text-muted-foreground">
        {one ? m.search.showingOne : m.search.showing} <span className="font-mono text-foreground text-xs">{to}</span>
      </span>
      <Link to="/conversations" search={one ? { waId: to, ...scope } : { q: to, ...scope }} className={INLINE_LINK}>
        {one ? m.search.openConversation : m.search.openConversations}
      </Link>
      <button type="button" onClick={onClear} className={`text-muted-foreground hover:text-foreground ${COUNT_LINK}`}>
        {m.search.clear}
      </button>
    </p>
  );
}

/** A log narrowed only by its number search and empty: what that search found nothing of. */
export function numberNoMatches(m: LogsCopy, to: string): string {
  return isBsuid(to) ? m.search.noMatchesOne : m.search.noMatches;
}

/** A customer's number in a log row, and the door to that log narrowed to them. One that is not a
 * number or a BSUID (a refused send's malformed recipient) shows as written, with no door. */
export function NumberLink({ value, log }: { value: string; log: "/events" | "/messages" }) {
  const m = useMessages(logs);
  const id = normalizeCustomerId(value);
  if (!id) return <span className="font-mono text-xs">{value}</span>;
  const number = formatCustomerId(id);
  return (
    <Link
      to={log}
      search={(prev: { wabaId?: string }) => ({ to: id, ...(prev.wabaId ? { wabaId: prev.wabaId } : {}) })}
      // Stops here: the row underneath opens its own sheet.
      onClick={(event) => event.stopPropagation()}
      aria-label={m.search.filterBy(number)}
      title={m.search.filterBy(number)}
      className={`font-mono text-xs text-foreground hover:text-ink ${COUNT_LINK}`}
    >
      {number}
    </Link>
  );
}
