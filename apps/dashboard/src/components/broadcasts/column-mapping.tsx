import { useMemo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ListTable } from "../../lib/list-file";
import {
  type CountryCode,
  countryName,
  countryOptions,
} from "../../lib/phone-number";
import {
  dataRows,
  type ListCheck,
  type Mapping,
  type Slot,
  type Source,
} from "../../lib/recipient-list";
import { useMessages } from "../../i18n/context";
import { broadcasts, type BroadcastsCopy } from "../../messages/broadcasts";
import {
  IDENTITY_TIER,
  MACHINE_CLASS,
  SECONDARY_TIER,
} from "../dashboard/plain-table";

const FIXED = "fixed";
const UNSET = "unset";

const letter = (column: number) =>
  String.fromCharCode(65 + (column % 26)) +
  (column >= 26 ? String(Math.floor(column / 26)) : "");

/**
 * The list once it is read: where it came from, which column fills what the
 * template needs (with row 1 read back), and the two decisions only the
 * operator can make: the country code of numbers written without one, and what
 * an empty cell does. Neither is ever guessed silently.
 */
export function ColumnMapping({
  table,
  slots,
  mapping,
  check,
  onMapping,
  onReplace,
}: {
  table: ListTable;
  slots: Slot[];
  mapping: Mapping;
  check: ListCheck;
  onMapping: (mapping: Mapping) => void;
  onReplace: () => void;
}) {
  const m = useMessages(broadcasts).mapping;
  const messages = useMessages(broadcasts);
  const first = table.rows[0] ?? [];
  const firstData = dataRows(table, mapping.header)[0] ?? [];
  const columns = Array.from({ length: table.columns }, (_, i) => ({
    value: String(i),
    label: `${letter(i)} · ${(mapping.header ? first[i] : firstData[i]) || m.empty}`,
  }));
  const countries = useMemo(() => countryOptions(messages.locale), [messages.locale]);
  const total = check.rows.length;
  const row1 = check.rows[0];

  const setSource = (slot: Slot, source: Source) =>
    onMapping({
      ...mapping,
      sources: { ...mapping.sources, [slot.id]: source },
    });
  const fallbackSlots = slots.filter((slot) => {
    const source = mapping.sources[slot.id];
    return (check.empty[slot.id] ?? 0) > 0 && source && "column" in source;
  });

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-(--line) p-5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-mono text-sm break-all text-foreground">
            {table.name ?? m.pastedList}
          </span>
          <span className={SECONDARY_TIER}>
            {m.rowsColumns(total, table.columns)}
          </span>
          <span className="mt-1 flex items-center gap-2">
            <Checkbox
              id="list-header"
              checked={mapping.header}
              onCheckedChange={(header) =>
                onMapping({ ...mapping, header: header === true })
              }
            />
            <label
              htmlFor="list-header"
              className={`cursor-pointer ${SECONDARY_TIER}`}
            >
              {m.header}
            </label>
          </span>
        </div>
        <Button type="button" variant="outline" onClick={onReplace}>
          {m.replace}
        </Button>
      </div>

      <div className="overflow-x-auto p-5">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              {m.headings.map(
                (heading) => (
                  <th
                    key={heading}
                    className={`pb-2 pr-4 font-medium ${MACHINE_CLASS}`}
                  >
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            <MappingRow
              label={<span className={IDENTITY_TIER}>{m.phoneNumber}</span>}
              reads={row1?.to}
            >
              <ColumnSelect
                label={m.phoneNumber}
                m={messages}
                value={mapping.phone === null ? UNSET : String(mapping.phone)}
                options={columns}
                onChange={(value) =>
                  onMapping({
                    ...mapping,
                    phone: value === UNSET ? null : Number(value),
                  })
                }
              />
            </MappingRow>
            {slots.map((slot, i) => {
              const source = mapping.sources[slot.id] ?? null;
              const value = !source
                ? UNSET
                : "fixed" in source
                  ? FIXED
                  : String(source.column);
              return (
                <MappingRow
                  key={slot.id}
                  label={
                    <span className="flex flex-col">
                      <span className="font-mono text-sm text-foreground">
                        {slot.label}
                      </span>
                      {slot.example ? (
                        <span className={SECONDARY_TIER}>
                          {m.example(slot.example)}
                        </span>
                      ) : null}
                    </span>
                  }
                  reads={row1?.values[i]}
                >
                  <div className="flex flex-col gap-2">
                    <ColumnSelect
                      label={slot.label}
                      m={messages}
                      value={value}
                      options={[
                        ...columns,
                        { value: FIXED, label: m.sameText },
                      ]}
                      onChange={(next) =>
                        setSource(
                          slot,
                          next === UNSET
                            ? null
                            : next === FIXED
                              ? { fixed: "" }
                              : { column: Number(next) },
                        )
                      }
                    />
                    {source && "fixed" in source ? (
                      <Input
                        aria-label={m.textFor(slot.label)}
                        value={source.fixed}
                        placeholder={slot.example ?? undefined}
                        onChange={(event) =>
                          setSource(slot, { fixed: event.target.value })
                        }
                      />
                    ) : null}
                  </div>
                </MappingRow>
              );
            })}
          </tbody>
        </table>
      </div>

      {check.noCode > 0 ? (
        <Decision
          title={m.noCode(check.noCode)}
          note={
            mapping.country
              ? m.takes(check.national, countryName(mapping.country, messages.locale))
              : m.chooseCountry
          }
        >
          <span className={SECONDARY_TIER}>{m.add}</span>
          <Select
            value={mapping.country ?? ""}
            onValueChange={(code) =>
              code && onMapping({ ...mapping, country: code as CountryCode })
            }
          >
            <SelectTrigger
              aria-label={m.countryCode}
              className="w-48 rounded-none"
            >
              <SelectValue>
                {(code: string) =>
                  countries.find((option) => option.code === code)?.label ??
                  m.choose
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="end">
              {countries.map((option) => (
                <SelectItem key={option.code} value={option.code}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Decision>
      ) : null}

      {check.decimals > 0 ? (
        <p
          className={`m-0 border-t border-(--line) px-5 py-3 ${SECONDARY_TIER}`}
        >
          {m.decimals(check.decimals)}
        </p>
      ) : null}

      {fallbackSlots.map((slot) => {
        const fallback = mapping.fallback[slot.id];
        const setFallback = (text: string | undefined) => {
          const { [slot.id]: _gone, ...rest } = mapping.fallback;
          onMapping({
            ...mapping,
            fallback: text === undefined ? rest : { ...rest, [slot.id]: text },
          });
        };
        return (
          <Decision
            key={slot.id}
            title={
              <>
                {m.emptyRows(check.empty[slot.id] ?? 0)}{" "}
                <span className="font-mono">{slot.label}</span>
              </>
            }
            note={m.emptyNote}
          >
            {fallback !== undefined ? (
              <Input
                aria-label={m.textForEmpty(slot.label)}
                className="w-40"
                value={fallback}
                placeholder={slot.example ?? m.textPlaceholder}
                onChange={(event) => setFallback(event.target.value)}
              />
            ) : null}
            <Select
              value={fallback === undefined ? "skip" : "text"}
              onValueChange={(next) =>
                setFallback(next === "text" ? "" : undefined)
              }
            >
              <SelectTrigger
                aria-label={m.whenEmpty(slot.label)}
                className="w-40 rounded-none"
              >
                <SelectValue>
                  {(next: string) =>
                    next === "text" ? m.useText : m.skipRow
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="skip">{m.skipRow}</SelectItem>
                <SelectItem value="text">{m.useText}</SelectItem>
              </SelectContent>
            </Select>
          </Decision>
        );
      })}
    </div>
  );
}

function MappingRow({
  label,
  reads,
  children,
}: { label: ReactNode; reads: string | undefined; children: ReactNode }) {
  return (
    <tr className="align-top">
      <td className="py-2 pr-4">{label}</td>
      <td className="w-64 py-2 pr-4">{children}</td>
      <td className="py-2 font-mono text-sm break-all text-foreground">
        {reads || <span className="text-muted-foreground">—</span>}
      </td>
    </tr>
  );
}

function ColumnSelect({
  label,
  m,
  value,
  options,
  onChange,
}: {
  label: string;
  m: BroadcastsCopy;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger
        aria-label={m.mapping.columnFor(label)}
        className="w-full rounded-none"
      >
        <SelectValue>
          {(current: string) =>
            options.find((option) => option.value === current)?.label ??
            m.mapping.chooseColumn
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A choice only the operator can make, on the amber rail: something here can go wrong for a real person. */
function Decision({
  title,
  note,
  children,
}: { title: ReactNode; note: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-l-2 border-t-(--line) border-l-warning px-5 py-3">
      <div className="flex min-w-0 flex-col">
        <span className={IDENTITY_TIER}>{title}</span>
        <span className={SECONDARY_TIER}>{note}</span>
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
