import { Fragment, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { recheckNumber } from "../../server/gateway";
import type { AccountResources, Failure } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { disconnectedCopy, failedWabaCopy, recheckNotice, syncUnavailableCopy } from "../../lib/provisioning-copy";
import { wabaLabel } from "../../lib/wabas";
import { nextStep, readinessTag } from "../../lib/capabilities";
import { INLINE_LINK, StatusTag } from "../../ui";
import { exactUtc } from "../../i18n/format";
import { CapabilityLine } from "../numbers/capability-line";
import { RemoveNumberDialog } from "./remove-number-dialog";
import { SupportText } from "./support-text";
import { CELL, ROW, Th } from "./plain-table";
import { useMessages, useTimes } from "../../i18n/context";
import { useRelay } from "../../lib/storage-mode";
import { errors } from "../../messages/errors";
import { numbers } from "../../messages/numbers";
import { capabilities } from "../../messages/capabilities";

/** What a Re-check said, worded at render: a refusal, the plan's, the gateway's own sentence, or the status it left. */
type Notice = { failure: Failure } | { subscription: true } | { raw: string } | { status: string };

type Waba = AccountResources["wabas"][number];

/** Where Re-check can change something; on `disconnected` it is the way back from a false positive. */
const RECHECKABLE: ReadonlySet<string> = new Set(["pending", "failed", "disconnected"]);

type NumberRow = {
  key: string;
  displayPhoneNumber: string;
  phoneNumberId: string;
  wabaId: string;
  status: string;
  /** Coexistence sync state of the WABA this number belongs to (eccos-vss). */
  coexistence: string;
  waba: Waba;
};

/**
 * One row per phone number, the unit an operator actually thinks in; the WABA
 * it belongs to is the secondary column. Rail-separated rows on the shared
 * grid, per the console's data rules.
 *
 * A row is normally `active` by the time this page loads: the Embedded Signup
 * callback provisions before it hands the operator back (eccos-lpk). The
 * `pending` case is the tail of that, and it is handled here rather than left as
 * a bare tag: the table says what pending means and the row carries the one
 * action that can change it.
 */
export function NumbersTable({
  resources,
  nextWabaId,
  supportEmail,
  onRefresh,
  canRemove = false,
  onReconnect,
  onTest,
}: {
  resources: AccountResources;
  /** The selected WABA, when it is confirmed to have no forwarding target: raises the NEXT note for its live numbers. */
  nextWabaId?: string;
  supportEmail?: string | null;
  /** Re-read the loader once a re-check or a removal changed something. The route owns it. */
  onRefresh?: () => void | Promise<void>;
  /** The member's role may remove numbers (owner/admin, like connecting); the server refuses either way. */
  canRemove?: boolean;
  /** Opens the add-number fork, which also reconnects a WABA already here. */
  onReconnect?: () => void;
  /** Opens Test sending for one number; absent for a role that may not send. */
  onTest?: (phoneNumberId: string) => void;
}) {
  const [rechecking, setRechecking] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [removing, setRemoving] = useState<Waba | null>(null);
  const m = useMessages(numbers);
  const e = useMessages(errors);
  const cap = useMessages(capabilities);

  const rows: NumberRow[] = resources.wabas.flatMap((waba) =>
    waba.phones.map((phone) => ({
      key: `${waba.wabaId}:${phone.phoneNumberId}`,
      displayPhoneNumber: phone.displayPhoneNumber,
      phoneNumberId: phone.phoneNumberId,
      wabaId: waba.wabaId,
      status: waba.status,
      coexistence: waba.coexistence.status,
      waba,
    })),
  );
  const pendingRows = rows.filter((row) => row.status === "pending").length;
  const nextRows = rows.filter((row) => row.status === "active" && row.wabaId === nextWabaId).length;
  const notCoexistenceRows = rows.filter(
    (row) => row.status === "active" && row.coexistence === "not_coexistence",
  ).length;
  const unavailableLines = [
    ...new Set(
      resources.wabas
        .filter((waba) => waba.status === "active" && waba.coexistence.status === "unavailable")
        .flatMap((waba) =>
          syncUnavailableCopy(waba.coexistence, m).map((line) =>
            resources.wabas.length > 1 ? `${wabaLabel(waba)}: ${line}` : line,
          ),
        ),
    ),
  ];
  const failedWabas = resources.wabas.filter((waba) => waba.status === "failed");
  const disconnectedWabas = resources.wabas.filter((waba) => waba.status === "disconnected");
  // A WABA with no numbers produces no rows at all, so without these it would be
  // connected and completely invisible here (Embedded Signup v4). Split by
  // status, because the two say opposite things to an operator: one resolves
  // itself and one does not.
  const awaitingPhoneWabas = resources.wabas.filter(
    (waba) => waba.phones.length === 0 && (waba.status === "pending" || waba.status === "active"),
  );

  async function onRecheck(wabaId: string) {
    setRechecking(wabaId);
    setNotice(null);
    try {
      const result = await recheckNumber({ data: { wabaId } });
      if (!result.ok) {
        setNotice({ failure: result });
        return;
      }
      if (!result.data.ok) {
        setNotice(result.data.code === "subscription_required" ? { subscription: true } : { raw: result.data.error });
        return;
      }
      if (result.data.status === "active") {
        // The row turning green is the answer; a banner would only repeat it.
        await onRefresh?.();
        return;
      }
      setNotice({ status: result.data.status });
      await onRefresh?.();
    } finally {
      setRechecking(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-(--line)">
              <Th>{m.table.number}</Th>
              <Th>{m.table.reference}</Th>
              <Th>{m.table.status}</Th>
              <Th>{m.table.capabilities}</Th>
              <Th>{m.table.nextStep}</Th>
            </tr>
          </thead>
          {rows.map((row) => {
            const tag = readinessTag(row.waba, cap);
            const step = onTest ? nextStep(row.waba) : null;
            return (
              <tbody key={row.key} className={ROW}>
                <tr>
                  <td className={CELL}>
                    <span className="block text-sm font-medium text-foreground">{row.displayPhoneNumber || "—"}</span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      {row.phoneNumberId} · WABA {row.wabaId}
                    </span>
                  </td>
                  <td className={CELL}>
                    {row.waba.reference ? (
                      <span className="font-mono text-xs text-muted-foreground">{row.waba.reference}</span>
                    ) : null}
                  </td>
                  <td className={CELL}>
                    <StatusTag status={tag.label} tone={tag.tone} />
                  </td>
                  <td className={CELL}>
                    {row.status === "active" ? <CapabilityLine waba={row.waba} /> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className={CELL}>
                    <div className="flex items-center gap-2">
                      {step ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-none"
                          aria-label={`${step === "test" ? m.table.testSending : m.table.howToFix} ${row.displayPhoneNumber || row.phoneNumberId}`}
                          onClick={() => onTest?.(row.phoneNumberId)}
                        >
                          {step === "test" ? m.table.testSending : m.table.howToFix}
                        </Button>
                      ) : null}
                      {canRemove ? (
                        <RowMenu
                          row={row}
                          disabled={rechecking !== null}
                          onRecheck={onRecheck}
                          onRemove={() => setRemoving(row.waba)}
                        />
                      ) : step ? null : (
                        <RowAction
                          row={row}
                          running={rechecking === row.wabaId}
                          disabled={rechecking !== null}
                          onRecheck={onRecheck}
                        />
                      )}
                    </div>
                  </td>
                </tr>
                {tag.line ? (
                  <tr>
                    <td />
                    <td />
                    <td colSpan={3} className="px-3 pb-2.5 text-sm text-pretty text-muted-foreground">
                      {tag.line}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            );
          })}
        </table>
      </div>

      {nextWabaId && nextRows > 0 ? <NextNote count={nextRows} wabaId={nextWabaId} /> : null}
      {pendingRows > 0 ? <PendingNote count={pendingRows} /> : null}
      {awaitingPhoneWabas.length > 0 ? (
        <AwaitingPhoneNote
          wabas={awaitingPhoneWabas}
          rechecking={rechecking}
          disabled={rechecking !== null}
          onRecheck={onRecheck}
        />
      ) : null}
      {disconnectedWabas.length > 0 ? (
        <DisconnectedNote
          wabas={disconnectedWabas}
          onReconnect={onReconnect}
          onRemove={canRemove ? setRemoving : undefined}
        />
      ) : null}
      {failedWabas.length > 0 ? <FailedNote wabas={failedWabas} supportEmail={supportEmail} /> : null}
      {notCoexistenceRows > 0 ? <NotCoexistenceNote count={notCoexistenceRows} /> : null}
      {unavailableLines.length > 0 ? <UnavailableSyncNote lines={unavailableLines} supportEmail={supportEmail} /> : null}

      {/* Mounted even when empty: a live region that appears with its message is
          not reliably announced, one that fills up is. */}
      <output
        aria-live="polite"
        aria-atomic="true"
        className={
          notice
            ? "block border-l-2 border-l-destructive px-3 py-2 text-sm break-words whitespace-pre-wrap text-foreground"
            : undefined
        }
      >
        {notice === null
          ? null
          : "failure" in notice
            ? failureCopy(notice.failure, e.failure).detail
            : "subscription" in notice
              ? e.recheckSubscription
              : "raw" in notice
                ? e.recheck(notice.raw)
                : recheckNotice(notice.status, m)}
      </output>
      {removing ? (
        <RemoveNumberDialog
          waba={removing}
          onOpenChange={(open) => (open ? undefined : setRemoving(null))}
          onRemoved={async () => void (await onRefresh?.())}
        />
      ) : null}
    </div>
  );
}

/**
 * The row's writing acts in one kebab (data rule 5): Re-check where it can change
 * something, and Remove, which removes the row's whole WABA.
 */
function RowMenu({
  row,
  disabled,
  onRecheck,
  onRemove,
}: {
  row: NumberRow;
  disabled: boolean;
  onRecheck: (wabaId: string) => void;
  onRemove: () => void;
}) {
  const who = row.displayPhoneNumber || row.phoneNumberId;
  const m = useMessages(numbers).table;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-none"
            aria-label={m.actionsFor(who)}
            disabled={disabled}
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {RECHECKABLE.has(row.status) ? (
          <DropdownMenuItem onClick={() => onRecheck(row.wabaId)}>{m.recheck}</DropdownMenuItem>
        ) : null}
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          {m.removeNumber}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * WABAs Meta stopped letting Eccos use (`disconnected`): why, since when, and the
 * two ways out. Reconnecting is the add-number fork, which re-registers a WABA
 * already here; removing frees the workspace of it.
 */
function DisconnectedNote({
  wabas,
  onReconnect,
  onRemove,
}: {
  wabas: Waba[];
  onReconnect?: () => void;
  onRemove?: (waba: Waba) => void;
}) {
  const m = useMessages(numbers);
  const times = useTimes();
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{m.notes.disconnected}</p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {wabas.map((waba) => (
          <li key={waba.wabaId} className="flex flex-col gap-2">
            <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
              <span className="font-medium text-foreground">{wabaLabel(waba)}</span> — {disconnectedCopy(waba, m)}
              {waba.disconnection ? (
                <>
                  {" "}
                  <span className="font-mono text-xs" title={exactUtc(waba.disconnection.at)}>
                    {m.table.since(times.dateTime(waba.disconnection.at))}
                  </span>
                </>
              ) : null}
            </p>
            {onReconnect || onRemove ? (
              <div className="flex flex-wrap items-center gap-2">
                {onReconnect ? (
                  <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={onReconnect}>
                    {m.table.reconnect}
                  </Button>
                ) : null}
                {onRemove ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-none"
                    aria-label={m.table.removeWho(wabaLabel(waba))}
                    onClick={() => onRemove(waba)}
                  >
                    {m.table.remove}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Re-check only exists where it can change something: a number Meta has not
 * confirmed yet, one whose provisioning gave up, or one marked disconnected. An active row holds the
 * column's rhythm with a muted em-dash instead of a dead button.
 */
function RowAction({
  row,
  running,
  disabled,
  onRecheck,
}: {
  row: NumberRow;
  running: boolean;
  disabled: boolean;
  onRecheck: (wabaId: string) => void;
}) {
  const m = useMessages(numbers).table;
  if (!RECHECKABLE.has(row.status)) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="rounded-none"
      aria-label={m.recheckWho(row.displayPhoneNumber || row.phoneNumberId)}
      aria-busy={running}
      disabled={disabled}
      onClick={() => onRecheck(row.wabaId)}
    >
      {running ? "…" : m.recheck}
    </Button>
  );
}

/**
 * What to do with a live number, shown until its WABA has a forwarding target.
 * The count and the links are the selected WABA's, the one the target read
 * describes. A note, not a success banner: the green tag already says live.
 */
function NextNote({ count, wabaId }: { count: number; wabaId: string }) {
  const search = { wabaId };
  const { notes } = useMessages(numbers);
  const relay = useRelay();
  const parts = notes.nextBody(count, {
    conversations: relay ? null : (
      <Link to="/conversations" search={search} className={INLINE_LINK}>
        {notes.conversations}
      </Link>
    ),
    target: (
      <Link to="/webhooks" search={search} className={INLINE_LINK}>
        {notes.setTarget}
      </Link>
    ),
    key: (
      <Link to="/api-keys" search={search} className={INLINE_LINK}>
        {notes.createKey}
      </Link>
    ),
  });
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{notes.next}</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {parts.map((part, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence
          <Fragment key={index}>{part}</Fragment>
        ))}
      </p>
    </div>
  );
}

/**
 * What `pending` means, in the console's own words. Structure, not a coloured
 * banner: waiting is not a failure, and the amber tag already carries the state.
 */
function PendingNote({ count }: { count: number }) {
  const { notes } = useMessages(numbers);
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{notes.pending}</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{notes.pendingBody(count)}</p>
    </div>
  );
}

/**
 * A connected WhatsApp Business account with no number in it yet.
 *
 * Embedded Signup v4 lets a customer finish the flow having entered no phone
 * number, or one they never verified. The account is connected and its webhooks
 * are subscribed, but the table is built from phone numbers, so without this it
 * would show nothing at all and the operator would think the connection failed.
 * There is no action here for them: the number has to be added on the customer's
 * side, and Eccos picks it up by itself.
 */
function AwaitingPhoneNote({
  wabas,
  rechecking,
  disabled,
  onRecheck,
}: {
  wabas: AccountResources["wabas"];
  rechecking: string | null;
  disabled: boolean;
  onRecheck: (wabaId: string) => void;
}) {
  const count = wabas.length;
  const m = useMessages(numbers);
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{m.notes.awaitingPhone}</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{m.notes.awaitingPhoneBody(count)}</p>
      {/* "On its own" means the five-minute cron. An operator who has this
          second added the number in WhatsApp Manager should not have to sit
          through it: the same reconciler the row-level Re-check runs also
          adopts newly-appeared phones. Admin+, like every other reconcile. */}
      <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0 pt-1">
        {wabas.map((waba) => (
          <li key={waba.wabaId} className="flex items-center gap-2">
            {count > 1 ? (
              <span className="font-mono text-xs text-muted-foreground">{waba.wabaId}</span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-none"
              aria-label={m.table.checkWho(waba.wabaId)}
              aria-busy={rechecking === waba.wabaId}
              disabled={disabled}
              onClick={() => onRecheck(waba.wabaId)}
            >
              {rechecking === waba.wabaId ? "…" : m.table.checkNow}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * WABAs whose provisioning gave up. A failed WABA does not send or forward, so
 * this says what happened and what to do, in words built from the structured
 * state, never from the operator-facing `provisioningError`. A WABA with no
 * numbers produces no rows, so without this it would not show at all.
 */
function FailedNote({
  wabas,
  supportEmail,
}: {
  wabas: AccountResources["wabas"];
  supportEmail?: string | null;
}) {
  const m = useMessages(numbers);
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{m.notes.failed}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {wabas.map((waba) => (
          <li key={waba.wabaId} className="max-w-prose text-sm text-pretty text-muted-foreground">
            <span className="font-medium text-foreground">{wabaLabel(waba)}</span> —{" "}
            <SupportText email={supportEmail}>{failedWabaCopy(waba, m)}</SupportText>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The one coexistence state an operator has to be told about, because it
 * silently changes what the number is (eccos-vss).
 *
 * Eccos asked Meta for a WhatsApp Business app onboarding and Meta reports it
 * did not perform one, so the contacts and message-history syncs were never
 * requested — correctly, since each is allowed exactly once and a wrong one
 * costs the customer their onboarding. Nothing is broken and there is no action
 * to offer: the number works as an ordinary Cloud API number. What would be
 * wrong is leaving somebody waiting for chat history that is never coming.
 *
 * Same structure as the pending note, and for the same reason: this is
 * information, not an alarm.
 */
function NotCoexistenceNote({ count }: { count: number }) {
  const { notes } = useMessages(numbers);
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{notes.notCoexistence}</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">{notes.notCoexistenceBody(count)}</p>
    </div>
  );
}

/**
 * A coexistence sync Meta refused or an operator settled. The row stays `active`;
 * what would mislead is leaving somebody waiting for contacts or history that
 * will not come.
 */
function UnavailableSyncNote({ lines, supportEmail }: { lines: string[]; supportEmail?: string | null }) {
  const { notes } = useMessages(numbers);
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{notes.unavailable}</p>
      {lines.map((line) => (
        <p key={line} className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
          <SupportText email={supportEmail}>{line}</SupportText>
        </p>
      ))}
    </div>
  );
}


