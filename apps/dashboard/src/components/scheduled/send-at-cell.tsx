import type { ScheduledSend } from "@eccos/gateway-contract";
import { useMessages, useTimes } from "../../i18n/context";
import { exactUtc } from "../../i18n/format";
import { expiresPhrase, localTime } from "../../lib/send-at";
import { scheduled } from "../../messages/scheduled";
import { Time } from "../../ui";
import { IDENTITY_TIER, SECONDARY_TIER } from "../dashboard/plain-table";

/** When a scheduled send goes out. A pending row is a plan a person checks: its day and time, the zone named. */
export function SendAtCell({ row }: { row: Pick<ScheduledSend, "status" | "sendAt" | "expiresAt"> }) {
  const m = useMessages(scheduled);
  const times = useTimes();
  if (row.status === "pending") {
    const at = localTime(row.sendAt, times.zone, "short", m.locale);
    return (
      <>
        <span className={`block ${IDENTITY_TIER}`} title={exactUtc(row.sendAt)}>
          {at.day}, {at.clock} <span className="font-normal text-muted-foreground">{at.zone}</span>
        </span>
        <span className={`block ${SECONDARY_TIER}`}>{expiresPhrase(row.sendAt, row.expiresAt, times.zone, m)}</span>
      </>
    );
  }
  return (
    <>
      <Time at={row.sendAt} seconds className="font-mono text-xs" />
      {row.status === "sending" ? <span className="block text-xs text-muted-foreground">{m.expires(times.dateTime(row.expiresAt))}</span> : null}
    </>
  );
}
