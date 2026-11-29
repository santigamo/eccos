import type { AccountWabaResource, CoexistenceResource, WabaDisconnectReason } from "@eccos/gateway-contract";

/**
 * What a customer reads about a number's provisioning, keyed on structured
 * state (status, coexistence status, the sync request ids), never on the
 * gateway's `provisioningError` / `coexistence.error`: those sentences are
 * written for operators and stay in the logs and docs/operations.md.
 *
 * Each says what happened, what the customer keeps, and the next step. Eccos
 * support is the step only where an operator has to act; `SupportText` links
 * the phrase "contact Eccos support" when the deployment sets `SUPPORT_EMAIL`.
 */

const UNAVAILABLE_REASON = /^unavailable:(already_synced|history_sharing_off|not_permitted)(?:\||$)/;

const SYNC_NOUN = {
  contacts: "Your WhatsApp Business app contacts were",
  history: "Your WhatsApp Business app chat history was",
} as const;

/** Meta said no: the import is not coming, and asking again would not change that. */
const REFUSED = "not imported: Meta refused the import for this number.";

const REASON_COPY = {
  already_synced:
    "not imported: Meta allows that import once per number, and it was already used. To repeat the import, contact Eccos support.",
  history_sharing_off: "not imported: history sharing was off in the app when the number was connected.",
  not_permitted: REFUSED,
} as const;

/** What the customer keeps after an import that did not happen. */
const KEPT = {
  contacts: " They are still in the app on your phone.",
  history: " Your past chats stay in the app on your phone, and Conversations shows messages from now on.",
} as const;

/** One sentence per sync Meta refused, on a number that is connected. */
export function syncUnavailableCopy(coexistence: CoexistenceResource): string[] {
  const lines = (["contacts", "history"] as const).flatMap((kind) => {
    const requestId = kind === "contacts" ? coexistence.contactsRequestId : coexistence.historyRequestId;
    const reason = requestId?.match(UNAVAILABLE_REASON)?.[1] as keyof typeof REASON_COPY | undefined;
    return reason ? [`${SYNC_NOUN[kind]} ${REASON_COPY[reason]}${KEPT[kind]}`] : [];
  });
  return lines.length > 0 ? lines : ["Some WhatsApp Business app data was not imported. Contact Eccos support."];
}

/** The notice after a Re-check that left the WABA not active. */
export function recheckNotice(status: string): string {
  return status === "failed"
    ? "This number could not be connected. See Connection failed above."
    : "Meta has not confirmed the subscription yet. Eccos will keep retrying.";
}

const SYNC_NAME = { contacts: "contacts", history: "chat history" } as const;

/** The syncs Eccos requested and Meta never answered. */
function unconfirmedSyncs({ coexistence }: Pick<AccountWabaResource, "coexistence">): string {
  const names = [
    coexistence.contactsStartedAt !== null && coexistence.contactsRequestId === null ? SYNC_NAME.contacts : null,
    coexistence.historyStartedAt !== null && coexistence.historyRequestId === null ? SYNC_NAME.history : null,
  ].filter((name) => name !== null);
  return names.length > 0 ? names.join(" and ") : "contacts and chat history";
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
export function failedWabaCopy(waba: Pick<AccountWabaResource, "coexistence" | "phones">): string {
  const subject = waba.phones.length > 0 ? "This number is" : "This account is";
  const { coexistence } = waba;
  if (coexistence.status === "expired") {
    return `${subject} not connected: the 24-hour window to import your WhatsApp Business app chat history ran out. Your app keeps working on your phone. Contact Eccos support.`;
  }
  if (coexistence.status === "unconfirmed") {
    return `${subject} not connected yet: Eccos asked Meta to import your WhatsApp Business app ${unconfirmedSyncs(waba)} and could not confirm that Meta started it. Meta allows that import only once, so Eccos will not ask again by itself. Your app keeps working on your phone. Contact Eccos support to finish the connection, and do not connect the number again, here or in another workspace.`;
  }
  if (coexistence.contactsStartedAt !== null || coexistence.historyStartedAt !== null) {
    return `${subject} not connected: Eccos started importing your WhatsApp Business app data and could not finish. Your app keeps working on your phone. Contact Eccos support.`;
  }
  return `${subject} not connected yet: Eccos could not finish the setup. Connect it again; if it still fails, contact Eccos support.`;
}

const DISCONNECT_COPY: Record<WabaDisconnectReason, string> = {
  account_deleted: "Meta reports that this WhatsApp Business account was deleted.",
  partner_removed: "Eccos was removed as a partner of this WhatsApp Business account in Meta.",
  app_uninstalled: "The Eccos app's access to this WhatsApp Business account was removed in Meta.",
  account_disabled: "Meta disabled this WhatsApp Business account.",
  not_found: "Meta no longer finds this WhatsApp Business account, or no longer lets Eccos see it.",
  token_invalid: "Meta no longer accepts the access this account granted Eccos.",
  no_permission: "Eccos no longer has permission to use this WhatsApp Business account.",
};

/** Why a `disconnected` WABA stopped, and the two ways out. */
export function disconnectedCopy(waba: Pick<AccountWabaResource, "disconnection">): string {
  const why = waba.disconnection ? DISCONNECT_COPY[waba.disconnection.reason] : "Meta stopped letting Eccos use this account.";
  return `${why} Eccos can no longer send from it; messages Meta still delivers keep arriving. Re-check if you think this is wrong, reconnect it if the account still exists in Meta, or remove it from this workspace.`;
}

/** What removing a WABA from the workspace does, for its confirmation. */
export function removeNumberCopy(waba: Pick<AccountWabaResource, "phones">): string[] {
  return [
    ...(waba.phones.length > 1
      ? [`This removes the whole WhatsApp Business account, with its ${waba.phones.length} numbers.`]
      : []),
    "Eccos stops receiving and sending messages for it, including scheduled sends and broadcasts.",
    "Conversations and media are kept for 30 days, then deleted. They come back only if this workspace connects this same account again within those 30 days.",
    "The number is not deleted in Meta: it stays in your WhatsApp Business account.",
    "To use it with Eccos again, connect it with Add number.",
  ];
}
