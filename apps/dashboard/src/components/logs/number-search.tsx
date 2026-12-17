import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { Input } from "@/components/ui/input";
import { isBsuid } from "@eccos/core/bsuid";
import { useMessages } from "../../i18n/context";
import { formatCustomerId, normalizeCustomerId, normalizeNumberSearch } from "../../lib/customer-id";
import { logs } from "../../messages/logs";
import { COUNT_LINK, INLINE_LINK } from "../../ui";

/** The number box above a log: narrows it as you type to numbers containing the digits, or to one BSUID. */
export function NumberSearch({ to, onSearch }: { to?: string; onSearch: (to: string | undefined) => void }) {
  const m = useMessages(logs);
  const [value, setValue] = useState(to ?? "");
  const [invalid, setInvalid] = useState(false);
  const sent = useRef(to);
  // A `to` this box did not send (a number clicked in a row, the clear, the back button) replaces what is typed.
  useEffect(() => {
    if (to === sent.current) return;
    sent.current = to;
    setValue(to ?? "");
    setInvalid(false);
  }, [to]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only typing debounces; `to` is read as it stands
  useEffect(() => {
    const typed = value.trim();
    const needle = typed ? normalizeNumberSearch(typed) : undefined;
    const timer = setTimeout(() => {
      setInvalid(Boolean(typed) && !needle);
      // Too few digits to narrow by shows the whole log, as an empty box does.
      if (needle !== to) {
        sent.current = needle;
        onSearch(needle);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [value]);
  return (
    <div>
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
        }}
        placeholder={m.search.placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "log-number-search-hint" : undefined}
        title={invalid ? m.search.invalid : undefined}
        className="h-7 w-44"
      />
      {invalid ? (
        <span id="log-number-search-hint" role="alert" className="sr-only">
          {m.search.invalid}
        </span>
      ) : null}
    </div>
  );
}

/** What a narrowed log is showing, with the way to those customers' conversations and the way back out. */
export function NumberContext({ to, wabaId, onClear }: { to: string; wabaId?: string; onClear: () => void }) {
  const m = useMessages(logs);
  const scope = wabaId ? { wabaId } : {};
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="text-muted-foreground">{m.search.showing(to)}</span>
      <Link
        to="/conversations"
        search={isBsuid(to) ? { waId: to, ...scope } : { q: to, ...scope }}
        className={INLINE_LINK}
      >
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
