import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { recheckNumber } from "../../server/gateway";
import type { AccountResources } from "../../server/gateway";
import { failureCopy } from "../../lib/failure";
import { disconnectedCopy, failedWabaCopy, recheckNotice, syncUnavailableCopy } from "../../lib/provisioning-copy";
import { wabaLabel } from "../../lib/wabas";
import { nextStep, readinessTag } from "../../lib/capabilities";
import { INLINE_LINK, StatusTag, fmtTs, fmtTsShort } from "../../ui";
import { CapabilityLine } from "../numbers/capability-line";
import { RemoveNumberDialog } from "./remove-number-dialog";
import { SupportText } from "./support-text";
import { CELL, ROW, Th } from "./plain-table";

type Notice = { ok: boolean; text: string };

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
          syncUnavailableCopy(waba.coexistence).map((line) =>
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
        setNotice({ ok: false, text: failureCopy(result).detail });
        return;
      }
      if (!result.data.ok) {
        setNotice({ ok: false, text: result.data.error });
        return;
      }
      if (result.data.status === "active") {
        // The row turning green is the answer; a banner would only repeat it.
        await onRefresh?.();
        return;
      }
      setNotice({ ok: false, text: recheckNotice(result.data.status) });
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
              <Th>Number</Th>
              <Th>Status</Th>
              <Th>Receive · Send · History</Th>
              <Th>Next step</Th>
            </tr>
          </thead>
          {rows.map((row) => {
            const tag = readinessTag(row.waba);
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
                          aria-label={`${step === "test" ? "Test sending" : "How to fix"} ${row.displayPhoneNumber || row.phoneNumberId}`}
                          onClick={() => onTest?.(row.phoneNumberId)}
                        >
                          {step === "test" ? "Test sending" : "How to fix"}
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
        {notice?.text}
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-none"
            aria-label={`Actions for ${who}`}
            disabled={disabled}
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {RECHECKABLE.has(row.status) ? (
          <DropdownMenuItem onClick={() => onRecheck(row.wabaId)}>Re-check</DropdownMenuItem>
        ) : null}
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          Remove number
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
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Disconnected from Meta</p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {wabas.map((waba) => (
          <li key={waba.wabaId} className="flex flex-col gap-2">
            <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
              <span className="font-medium text-foreground">{wabaLabel(waba)}</span> — {disconnectedCopy(waba)}
              {waba.disconnection ? (
                <>
                  {" "}
                  <span className="font-mono text-xs" title={fmtTs(waba.disconnection.at)}>
                    Since {fmtTsShort(waba.disconnection.at)}.
                  </span>
                </>
              ) : null}
            </p>
            {onReconnect || onRemove ? (
              <div className="flex flex-wrap items-center gap-2">
                {onReconnect ? (
                  <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={onReconnect}>
                    Reconnect
                  </Button>
                ) : null}
                {onRemove ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-none"
                    aria-label={`Remove ${wabaLabel(waba)}`}
                    onClick={() => onRemove(waba)}
                  >
                    Remove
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
  if (!RECHECKABLE.has(row.status)) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="rounded-none"
      aria-label={`Re-check ${row.displayPhoneNumber || row.phoneNumberId}`}
      aria-busy={running}
      disabled={disabled}
      onClick={() => onRecheck(row.wabaId)}
    >
      {running ? "…" : "Re-check"}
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
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Next</p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {count === 1 ? "This number is live." : "These numbers are live."} Reply to customers from{" "}
        <Link to="/conversations" search={search} className={INLINE_LINK}>
          Conversations
        </Link>
        . To receive events in your own system,{" "}
        <Link to="/webhooks" search={search} className={INLINE_LINK}>
          set a forwarding target
        </Link>
        ; to send from your server,{" "}
        <Link to="/api-keys" search={search} className={INLINE_LINK}>
          create an API key
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * What `pending` means, in the console's own words. Structure, not a coloured
 * banner: waiting is not a failure, and the amber tag already carries the state.
 */
function PendingNote({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Waiting on Meta
      </p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {count === 1
          ? "This number is registered, but Eccos has not finished subscribing it to its Meta webhooks. It keeps retrying on its own. Re-check runs that now."
          : `${count} numbers are registered, but Eccos has not finished subscribing them to their Meta webhooks. It keeps retrying on its own. Re-check runs that now.`}
      </p>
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
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Waiting on a phone number
      </p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {count === 1
          ? "One WhatsApp Business account is connected but has no business phone number yet. Add one in WhatsApp Manager and it will appear here on its own — nothing needs reconnecting."
          : `${count} WhatsApp Business accounts are connected but have no business phone number yet. Add one to each in WhatsApp Manager and they will appear here on their own — nothing needs reconnecting.`}{" "}
        Check now if you have just added one.
      </p>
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
              aria-label={`Check ${waba.wabaId} for a phone number now`}
              aria-busy={rechecking === waba.wabaId}
              disabled={disabled}
              onClick={() => onRecheck(waba.wabaId)}
            >
              {rechecking === waba.wabaId ? "…" : "Check now"}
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
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Connection failed
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {wabas.map((waba) => (
          <li key={waba.wabaId} className="max-w-prose text-sm text-pretty text-muted-foreground">
            <span className="font-medium text-foreground">{wabaLabel(waba)}</span> —{" "}
            <SupportText email={supportEmail}>{failedWabaCopy(waba)}</SupportText>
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
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        No WhatsApp Business app history
      </p>
      <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
        {count === 1
          ? "This number was connected as a WhatsApp Business app number, but Meta reports it is not one. It works normally for sending and receiving; its existing WhatsApp Business app chats and contacts were not synchronised and will not be."
          : `${count} numbers were connected as WhatsApp Business app numbers, but Meta reports they are not. They work normally for sending and receiving; their existing WhatsApp Business app chats and contacts were not synchronised and will not be.`}
      </p>
    </div>
  );
}

/**
 * A coexistence sync Meta refused or an operator settled. The row stays `active`;
 * what would mislead is leaving somebody waiting for contacts or history that
 * will not come.
 */
function UnavailableSyncNote({ lines, supportEmail }: { lines: string[]; supportEmail?: string | null }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-(--line) pt-3">
      <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Some WhatsApp Business app data was not imported
      </p>
      {lines.map((line) => (
        <p key={line} className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
          <SupportText email={supportEmail}>{line}</SupportText>
        </p>
      ))}
    </div>
  );
}


