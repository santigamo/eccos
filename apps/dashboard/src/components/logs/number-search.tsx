import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { Input } from "@/components/ui/input";
import { isBsuid } from "@eccos/core/bsuid";
import { useMessages } from "../../i18n/context";
import { formatCustomerId, normalizeCustomerId, normalizeNumberSearch } from "../../lib/customer-id";
import { logs, type LogsCopy } from "../../messages/logs";
import { COUNT_LINK, INLINE_LINK } from "../../ui";

const SEARCH_PAUSE_MS = 250;

/**
 * The number box above a log: narrows it as you type to numbers containing the digits, or to one
 * BSUID. Fewer than 3 digits shows the whole log; the box says why on Enter or when it loses focus.
 */
export function NumberSearch({ to, onSearch }: { to?: string; onSearch: (to: string | undefined) => void }) {
  const m = useMessages(logs);
  const [value, setValue] = useState(to ?? "");
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What the log is narrowed to, or about to be; and the searches sent whose echo has not come back.
  const asked = useRef(to);
  const pending = useRef<(string | undefined)[]>([]);
  const latestSearch = useRef(onSearch);
  latestSearch.current = onSearch;
  const shownTo = useRef(to);
  shownTo.current = to;

  // A `to` this box did not send (a number clicked in a row, the clear, the back button) replaces
  // what is typed and drops the search it was about to send.
  useEffect(() => {
    const echo = pending.current.indexOf(to);
    if (echo >= 0) {
      pending.current = pending.current.slice(echo + 1);
      return;
    }
    clearTimeout(timer.current);
    pending.current = [];
    asked.current = to;
    setValue(to ?? "");
    setInvalid(false);
  }, [to]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = (typed: string) => {
    clearTimeout(timer.current);
    const needle = typed.trim() ? normalizeNumberSearch(typed) : undefined;
    if (needle === asked.current) return;
    asked.current = needle;
    // Back to the search already shown: the router drops what was in flight, and no echo comes.
    pending.current = needle === shownTo.current ? [] : [...pending.current, needle];
    latestSearch.current(needle);
  };
  const check = (typed: string) => setInvalid(Boolean(typed.trim()) && !normalizeNumberSearch(typed));

  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor="log-number-search">
        {m.search.label}
      </label>
      <Input
        id="log-number-search"
        type="search"
        inputMode="tel"
        value={value}
        onChange={(event) => {
          const typed = event.target.value;
          setValue(typed);
          setInvalid(false);
          clearTimeout(timer.current);
          // A pause that ends on another screen (the sidebar was clicked) sends nothing.
          const path = window.location.pathname;
          timer.current = setTimeout(() => {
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
        <span id="log-number-search-hint" role="alert" className="text-destructive-foreground text-xs">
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
