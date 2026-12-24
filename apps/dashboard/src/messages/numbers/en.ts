import type { StepUpReason } from "@eccos/auth-baseline/step-up";
import type { WabaDisconnectReason } from "@eccos/gateway-contract";
import type { ReactNode } from "react";
import { plural } from "../../i18n/format";

/** Which once-only imports Eccos asked Meta for and never heard back about. */
export type UnconfirmedSyncs = "contacts" | "history" | "both";
/** Why Meta refused an import, from the sync request id. */
export type SyncRefusal = "already_synced" | "history_sharing_off" | "not_permitted";

const subject = (hasNumber: boolean) => (hasNumber ? "This number is" : "This account is");
const SYNC_NAMES: Record<UnconfirmedSyncs, string> = {
  contacts: "contacts",
  history: "chat history",
  both: "contacts and chat history",
};
const CONTACTS_KEPT = " They are still in the app on your phone.";
const HISTORY_KEPT = " Your past chats stay in the app on your phone, and Conversations shows messages from now on.";
const REFUSED = "not imported: Meta refused the import for this number.";
const ONCE = "not imported: Meta allows that import once per number, and it was already used. To repeat the import, contact Eccos support.";
const SHARING_OFF = "not imported: history sharing was off in the app when the number was connected.";
const CONTACTS = "Your WhatsApp Business app contacts were";
const HISTORY = "Your WhatsApp Business app chat history was";

/** The /numbers page: the table, its notes, and the dialogs it opens. */
export const en = {
  page: {
    title: "Numbers",
    kicker: "Connection",
    firstRunTitle: "Connect WhatsApp",
    firstRunKicker: "First run",
    addNumber: "+ Add number",
    addTitle: "Add another number",
    addDescription: "The same steps as your first number. Meta opens in its own window.",
    askAnAdmin: "Ask an owner or admin of this workspace to connect a number.",
    notConnected: (id: string) => `Number ${id} is not connected here, so it cannot be tested.`,
  },

  table: {
    number: "Number",
    reference: "Reference",
    status: "Status",
    capabilities: "Receive · Send · History",
    nextStep: "Next step",
    testSending: "Test sending",
    howToFix: "How to fix",
    actionsFor: (who: string) => `Actions for ${who}`,
    recheck: "Re-check",
    recheckWho: (who: string) => `Re-check ${who}`,
    removeNumber: "Remove number",
    reconnect: "Reconnect",
    remove: "Remove",
    removeWho: (label: string) => `Remove ${label}`,
    since: (stamp: string) => `Since ${stamp}.`,
    checkNow: "Check now",
    checkWho: (wabaId: string) => `Check ${wabaId} for a phone number now`,
  },

  notes: {
    disconnected: "Disconnected from Meta",
    next: "Next",
    /** The links arrive rendered; the sentence places them. No `conversations` in a relay-only workspace. */
    nextBody: (count: number, links: { conversations: ReactNode | null; target: ReactNode; key: ReactNode }): ReactNode[] => [
      count === 1 ? "This number is live." : "These numbers are live.",
      ...(links.conversations ? [" Reply to customers from ", links.conversations, "."] : []),
      " To receive events in your own system, ",
      links.target,
      "; to send from your server, ",
      links.key,
      ".",
    ],
    conversations: "Conversations",
    setTarget: "set a forwarding target",
    createKey: "create an API key",
    pending: "Waiting on Meta",
    pendingBody: (count: number) =>
      plural("en", count, {
        one: "This number is registered, but Eccos has not finished subscribing it to its Meta webhooks. It keeps retrying on its own. Re-check runs that now.",
        other: `${count} numbers are registered, but Eccos has not finished subscribing them to their Meta webhooks. It keeps retrying on its own. Re-check runs that now.`,
      }),
    awaitingPhone: "Waiting on a phone number",
    awaitingPhoneBody: (count: number) =>
      `${plural("en", count, {
        one: "One WhatsApp Business account is connected but has no business phone number yet. Add one in WhatsApp Manager and it will appear here on its own — nothing needs reconnecting.",
        other: `${count} WhatsApp Business accounts are connected but have no business phone number yet. Add one to each in WhatsApp Manager and they will appear here on their own — nothing needs reconnecting.`,
      })} Check now if you have just added one.`,
    failed: "Connection failed",
    notCoexistence: "No WhatsApp Business app history",
    notCoexistenceBody: (count: number) =>
      plural("en", count, {
        one: "This number was connected as a WhatsApp Business app number, but Meta reports it is not one. It works normally for sending and receiving; its existing WhatsApp Business app chats and contacts were not synchronised and will not be.",
        other: `${count} numbers were connected as WhatsApp Business app numbers, but Meta reports they are not. They work normally for sending and receiving; their existing WhatsApp Business app chats and contacts were not synchronised and will not be.`,
      }),
    unavailable: "Some WhatsApp Business app data was not imported",
  },

  provisioning: {
    /** The words `SupportText` links to the deployment's support address. */
    supportPhrase: "contact Eccos support",
    refused: {
      contacts: {
        already_synced: `${CONTACTS} ${ONCE}${CONTACTS_KEPT}`,
        history_sharing_off: `${CONTACTS} ${SHARING_OFF}${CONTACTS_KEPT}`,
        not_permitted: `${CONTACTS} ${REFUSED}${CONTACTS_KEPT}`,
      },
      history: {
        already_synced: `${HISTORY} ${ONCE}${HISTORY_KEPT}`,
        history_sharing_off: `${HISTORY} ${SHARING_OFF}${HISTORY_KEPT}`,
        not_permitted: `${HISTORY} ${REFUSED}${HISTORY_KEPT}`,
      },
    } satisfies Record<"contacts" | "history", Record<SyncRefusal, string>>,
    someNotImported: "Some WhatsApp Business app data was not imported. Contact Eccos support.",
    recheckFailed: "This number could not be connected. See Connection failed above.",
    recheckDisconnected: "Meta still reports this number as disconnected. Open the WhatsApp Business app, or reconnect the number.",
    recheckPending: "Meta has not confirmed the subscription yet. Eccos will keep retrying.",
    expired: (hasNumber: boolean) =>
      `${subject(hasNumber)} not connected: the 24-hour window to import your WhatsApp Business app chat history ran out. Your app keeps working on your phone. Contact Eccos support.`,
    unconfirmed: (hasNumber: boolean, syncs: UnconfirmedSyncs) =>
      `${subject(hasNumber)} not connected yet: Eccos asked Meta to import your WhatsApp Business app ${SYNC_NAMES[syncs]} and could not confirm that Meta started it. Meta allows that import only once, so Eccos will not ask again by itself. Your app keeps working on your phone. Contact Eccos support to finish the connection, and do not connect the number again, here or in another workspace.`,
    importStarted: (hasNumber: boolean) =>
      `${subject(hasNumber)} not connected: Eccos started importing your WhatsApp Business app data and could not finish. Your app keeps working on your phone. Contact Eccos support.`,
    setupUnfinished: (hasNumber: boolean) =>
      `${subject(hasNumber)} not connected yet: Eccos could not finish the setup. Connect it again; if it still fails, contact Eccos support.`,
    disconnectReasons: {
      account_deleted: "Meta reports that this WhatsApp Business account was deleted.",
      partner_removed: "Eccos was removed as a partner of this WhatsApp Business account in Meta.",
      app_uninstalled: "The Eccos app's access to this WhatsApp Business account was removed in Meta.",
      account_disabled: "Meta disabled this WhatsApp Business account.",
      not_found: "Meta no longer finds this WhatsApp Business account, or no longer lets Eccos see it.",
      token_invalid: "Meta no longer accepts the access this account granted Eccos.",
      no_permission: "Eccos no longer has permission to use this WhatsApp Business account.",
      coexistence_lapsed: "This number dropped off the WhatsApp Cloud API, likely because the WhatsApp Business app went unopened. Open the WhatsApp Business app or reconnect it.",
    } satisfies Record<WabaDisconnectReason, string>,
    disconnectUnknown: "Meta stopped letting Eccos use this account.",
    disconnectedWaysOut:
      "Eccos can no longer send from it; messages Meta still delivers keep arriving. Re-check if you think this is wrong, reconnect it if the account still exists in Meta, or remove it from this workspace.",
  },

  remove: {
    title: (label: string) => `Remove ${label} from this workspace?`,
    wholeAccount: (count: number) => `This removes the whole WhatsApp Business account, with its ${count} numbers.`,
    consequences: (relay: boolean) => [
      "Eccos stops receiving and sending messages for it, including scheduled sends and broadcasts.",
      relay
        ? "What Eccos keeps for this account, events not yet forwarded included, is deleted right away instead of after 30 days. It does not come back if you connect the account again."
        : "Conversations and media are kept for 30 days, or less if your history window ends sooner, then deleted. They come back only if this workspace connects this same account again within those 30 days.",
      "The number is not deleted in Meta: it stays in your WhatsApp Business account.",
      "To use it with Eccos again, connect it with Add number.",
    ],
    provisioning: "Eccos is setting this number up right now. Try again in a minute.",
    retry: "The number could not be removed. Try again.",
    cancel: "Cancel",
    removing: "Removing…",
    confirm: "Remove number",
  },

  link: {
    open: "Link for someone else",
    title: "Connection link for someone else",
    description:
      "Send this link to whoever holds the phone. They connect the number from their own computer, without an Eccos account. Valid for 7 days, for one connection.",
    sentAlready: "This link was sent already. Make a new one to get its address again; the old one stops working.",
    makeNew: "Make a new link to connect another number.",
    status: "Status",
    loading: "Loading…",
    copy: "Copy link",
    copyLabels: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
    newLink: "New link",
    replaces: "A new link replaces this one, which stops working.",
    stepUp: {
      ownTitle: "Connecting your own number?",
      ownBody: {
        "reauth-required":
          "You do not need a two-factor code for that. Connect here, or copy this page's address to open it on another device.",
      } satisfies Record<StepUpReason, string>,
      connectHere: "Connect here",
      copyPage: "Copy page address",
      otherBody: {
        "reauth-required":
          "A connection link lets anyone who holds it add a number to this workspace without signing in, so creating one needs your two-factor code again.",
      } satisfies Record<StepUpReason, string>,
      proceed: {
        "reauth-required": "Confirm with code",
      } satisfies Record<StepUpReason, string>,
    },
    states: {
      pending: "Not opened yet",
      opened: "Opened, not finished",
      connected: (phone: string | null) => (phone ? `Connected ${phone}` : "Connected"),
      unconfirmed: "Used, but the result was not confirmed. Check Numbers.",
      expired: "Expired",
    },
  },

  held: {
    title: "While you were paused",
    stored: (count: number) =>
      plural("en", count, {
        one: `${count} event is stored and your tool has not seen them`,
        other: `${count} events are stored and your tool has not seen them`,
      }),
    lateReplies: "If your tool answers customers on its own, they may get late replies.",
    replay: (count: number) => plural("en", count, { one: `Replay ${count} stored event`, other: `Replay ${count} stored events` }),
    askAnAdmin: "Ask an owner or admin of this workspace to replay them.",
    stillPaused: "The workspace is still paused, so nothing was sent.",
    failed: "The replay did not go through. Try again.",
  },
};

export type NumbersCopy = typeof en;
