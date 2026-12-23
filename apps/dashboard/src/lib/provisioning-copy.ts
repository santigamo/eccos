import type { AccountWabaResource, CoexistenceResource } from "@eccos/gateway-contract";
import { type NumbersCopy, type SyncRefusal, type UnconfirmedSyncs, en } from "../messages/numbers/en";

/**
 * What a customer reads about a number's provisioning, keyed on structured
 * state (status, coexistence status, the sync request ids), never on the
 * gateway's `provisioningError` / `coexistence.error`: those sentences are
 * written for operators and stay in the logs and docs/operations.md.
 *
 * Each says what happened, what the customer keeps, and the next step. Eccos
 * support is the step only where an operator has to act; `SupportText` links
 * the phrase "contact Eccos support" when the deployment sets `SUPPORT_EMAIL`.
 * The words live in messages/numbers; `m` is the active locale's.
 */

const UNAVAILABLE_REASON = /^unavailable:(already_synced|history_sharing_off|not_permitted)(?:\||$)/;

/** One sentence per sync Meta refused, on a number that is connected. */
export function syncUnavailableCopy(coexistence: CoexistenceResource, m: NumbersCopy = en): string[] {
  const lines = (["contacts", "history"] as const).flatMap((kind) => {
    const requestId = kind === "contacts" ? coexistence.contactsRequestId : coexistence.historyRequestId;
    const reason = requestId?.match(UNAVAILABLE_REASON)?.[1] as SyncRefusal | undefined;
    return reason ? [m.provisioning.refused[kind][reason]] : [];
  });
  return lines.length > 0 ? lines : [m.provisioning.someNotImported];
}

/** The notice after a Re-check that left the WABA not active. */
export function recheckNotice(status: string, m: NumbersCopy = en): string {
  if (status === "disconnected") return m.provisioning.recheckDisconnected;
  return status === "failed" ? m.provisioning.recheckFailed : m.provisioning.recheckPending;
}

/** The syncs Eccos requested and Meta never answered. */
function unconfirmedSyncs({ coexistence }: Pick<AccountWabaResource, "coexistence">): UnconfirmedSyncs {
  const contacts = coexistence.contactsStartedAt !== null && coexistence.contactsRequestId === null;
  const history = coexistence.historyStartedAt !== null && coexistence.historyRequestId === null;
  return contacts && !history ? "contacts" : history && !contacts ? "history" : "both";
}

/**
 * Why a failed WABA is not connected, and what to do. A `failed` WABA neither
 * sends nor forwards, so none of this says the number works.
 *
 * Once a once-only sync was requested, connecting again would re-issue it and
 * destroy the evidence, so those states point to support only, and say that
 * connecting again (here or in another workspace) does not help. That includes
 * a failed WABA whose coexistence status still reads `pending` or `unavailable`.
 */
export function failedWabaCopy(waba: Pick<AccountWabaResource, "coexistence" | "phones">, m: NumbersCopy = en): string {
  const hasNumber = waba.phones.length > 0;
  const { coexistence } = waba;
  if (coexistence.status === "expired") return m.provisioning.expired(hasNumber);
  if (coexistence.status === "unconfirmed") return m.provisioning.unconfirmed(hasNumber, unconfirmedSyncs(waba));
  if (coexistence.contactsStartedAt !== null || coexistence.historyStartedAt !== null) {
    return m.provisioning.importStarted(hasNumber);
  }
  return m.provisioning.setupUnfinished(hasNumber);
}

/** Why a `disconnected` WABA stopped, and the two ways out. */
export function disconnectedCopy(waba: Pick<AccountWabaResource, "disconnection">, m: NumbersCopy = en): string {
  const why = waba.disconnection ? m.provisioning.disconnectReasons[waba.disconnection.reason] : m.provisioning.disconnectUnknown;
  return `${why} ${m.provisioning.disconnectedWaysOut}`;
}

/** What removing a WABA from the workspace does, for its confirmation. */
export function removeNumberCopy(waba: Pick<AccountWabaResource, "phones">, m: NumbersCopy = en, relay = false): string[] {
  return [...(waba.phones.length > 1 ? [m.remove.wholeAccount(waba.phones.length)] : []), ...m.remove.consequences(relay)];
}
