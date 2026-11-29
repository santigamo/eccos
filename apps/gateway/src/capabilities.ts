import { metaErrorCodes } from "@eccos/core/send";
import type {
  BulkSendRefusal,
  ProvisioningStatus,
  SendState,
  WabaCapabilities,
  WabaReadiness,
} from "@eccos/gateway-contract";
import { syncUnavailableReason, type CoexistenceState } from "./coexistence";

/** `at` orders send evidence: Meta's time on a status, the send's own on a refusal. */
export interface SendEvidence {
  state: "verified" | "blocked";
  at: number;
  blockCode: string | null;
}

/** What the data plane saw since it last reported to the control plane. */
export interface CapabilityEvidence {
  receivedAt: number | null;
  send: SendEvidence | null;
}

/** The control plane's answer to a report: what it now holds. */
export interface KnownCapabilities {
  receive: boolean;
  send: SendState;
  blockCode: string | null;
}

/** A bulk send the control plane refuses on capability grounds. */
export interface BulkHold {
  refused: BulkSendRefusal;
  blockCode: string | null;
}

/**
 * Meta's account and billing refusals: the number itself may not send. Recipient, window,
 * template and rate errors (`131047`, `131026`, `131049`, `132000`, `130429`) are not here.
 */
export const SEND_BLOCK_CODE_LIST = ["10", "2593184", "131042", "131031", "368"] as const;
const SEND_BLOCK_CODES = new Set<string>(SEND_BLOCK_CODE_LIST);

/** The blocking code among a failed send's codes, or null. */
export function sendBlockCode(...codes: (number | string | null | undefined)[]): string | null {
  for (const code of codes) {
    if (code != null && SEND_BLOCK_CODES.has(String(code))) return String(code);
  }
  return null;
}

/** The blocking code of a stored Graph error envelope (`outbound_messages.error`), or null. */
export function storedErrorBlockCode(errorJson: string | null): string | null {
  if (!errorJson) return null;
  try {
    const { errorCode, errorSubcode } = metaErrorCodes(JSON.parse(errorJson));
    return sendBlockCode(errorCode, errorSubcode);
  } catch {
    return null;
  }
}

export function isSendState(value: unknown): value is SendState {
  return value === "unverified" || value === "verified" || value === "blocked";
}

export function bulkRefusal(state: SendState): BulkSendRefusal | null {
  if (state === "verified") return null;
  return state === "blocked" ? "send_blocked" : "send_not_verified";
}

export function readinessOf(status: ProvisioningStatus, send: SendState): WabaReadiness {
  if (status !== "active") return status;
  if (send === "blocked") return "send_blocked";
  return send === "verified" ? "ready" : "send_unverified";
}

/** True when a coexistence sync was refused with a permission error (`unavailable:not_permitted`). */
export function coexistenceSuspect(coexistence: Pick<CoexistenceState, "contactsRequestId" | "historyRequestId">): boolean {
  return [coexistence.contactsRequestId, coexistence.historyRequestId].some(
    (id) => syncUnavailableReason(id) === "not_permitted",
  );
}

function importOf(coexistence: CoexistenceState): WabaCapabilities["import"] {
  if (coexistence.status === "not_applicable" || coexistence.status === "not_coexistence") return "not_applicable";
  if (coexistence.status === "pending") return "pending";
  const accepted = [coexistence.contactsRequestId, coexistence.historyRequestId].filter(
    (id) => id !== null && syncUnavailableReason(id) === null,
  ).length;
  if (accepted === 2) return "imported";
  return accepted === 1 ? "partial" : "not_imported";
}

/** The capabilities of a `wabas` row read with `CAPABILITY_COLUMNS`. */
export function capabilitiesOf(row: Record<string, unknown>, coexistence: CoexistenceState): WabaCapabilities {
  const receivedAt = typeof row.receive_verified_at === "number" ? row.receive_verified_at : null;
  return {
    receive: { status: receivedAt === null ? "unverified" : "verified", verifiedAt: receivedAt },
    send: {
      status: isSendState(row.send_state) ? row.send_state : "unverified",
      changedAt: typeof row.send_changed_at === "number" ? row.send_changed_at : null,
      blockCode: (row.send_block_code as string | null) ?? null,
      suspect: row.send_suspect === 1,
    },
    import: importOf(coexistence),
  };
}
