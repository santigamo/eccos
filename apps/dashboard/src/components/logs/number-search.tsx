import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { Input } from "@/components/ui/input";
import { useMessages } from "../../i18n/context";
import { formatCustomerId, normalizeCustomerId } from "../../lib/customer-id";
import { logs } from "../../messages/logs";
import { COUNT_LINK, INLINE_LINK } from "../../ui";

/** The number box beside a log's filter: Enter narrows the log to one customer, an empty box widens it. */
export function NumberSearch({ to, onSearch }: { to?: string; onSearch: (to: string | undefined) => void }) {
  const m = useMessages(logs);
  const [value, setValue] = useState(to ? formatCustomerId(to) : "");
  const [invalid, setInvalid] = useState(false);
  const clearedHere = useRef(false);
  // A number clicked in a row, or the bar's clear, changes the filter under the box. A clear made
  // in the box leaves whatever was typed since.
  useEffect(() => {
    const fromHere = clearedHere.current;
    clearedHere.current = false;
    setInvalid(false);
    if (!to && fromHere) return;
    setValue(to ? formatCustomerId(to) : "");
  }, [to]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const typed = value.trim();
        const id = typed ? normalizeCustomerId(typed) : undefined;
        setInvalid(Boolean(typed) && !id);
        if (id ? id !== to : !typed && to !== undefined) onSearch(id);
      }}
    >
      <label className="sr-only" htmlFor="log-number-search">
        {m.search.label}
      </label>
      <Input
        id="log-number-search"
        type="search"
        inputMode="tel"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setInvalid(false);
          // The browser's own clear button empties the box without submitting it.
          if (!event.target.value && to) {
            clearedHere.current = true;
            onSearch(undefined);
          }
        }}
        placeholder={m.search.placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "log-number-search-hint" : undefined}
        title={invalid ? m.search.invalid : undefined}
        className="h-7 w-40"
      />
      {invalid ? (
        <span id="log-number-search-hint" role="alert" className="sr-only">
          {m.search.invalid}
        </span>
      ) : null}
    </form>
  );
}

/** What a narrowed log is showing, with the way to the customer's conversation and the way back out. */
export function NumberContext({ to, wabaId, onClear }: { to: string; wabaId?: string; onClear: () => void }) {
  const m = useMessages(logs);
  return (
    <p className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border border-border bg-card px-3 py-2 text-sm">
      <span className="text-muted-foreground">{m.search.showing}</span>
      <span className="font-mono text-xs">{formatCustomerId(to)}</span>
      <Link to="/conversations" search={{ waId: to, ...(wabaId ? { wabaId } : {}) }} className={INLINE_LINK}>
        {m.search.openConversation}
      </Link>
      <button type="button" onClick={onClear} className={`text-muted-foreground hover:text-foreground ${COUNT_LINK}`}>
        {m.search.clear}
      </button>
    </p>
  );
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
