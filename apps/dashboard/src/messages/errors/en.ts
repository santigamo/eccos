import type {
  ConnectFailureCode,
  SendTestFailureCode,
  SendTextFailureCode,
} from "@eccos/gateway-contract";
import type { ForbiddenReason } from "../../auth/tenant";
import { plural } from "../../i18n/format";
import type { ConnectReadinessCode } from "../../server/gateway";
import type { FailureAction } from "../../lib/failure";

type FailureEntry = { title: string; detail: string; action?: FailureAction };

const CREDIT_LINE = {
  title: "Sending unavailable for this number",
  detail:
    "Meta does not allow sending from this number, usually because a previous provider's payment method is still attached.",
  action: { label: "Numbers: How to fix", to: "numbers" },
} satisfies FailureEntry;

const WINDOW_CLOSED = {
  title: "Outside the 24-hour window",
  detail:
    "More than 24 hours have passed since the customer's last message, so only an approved template can be sent.",
} satisfies FailureEntry;

const TEMPLATE_NOT_FOUND = {
  title: "Template not available",
  detail:
    "The template has no approved version in this language.",
  action: { label: "Go to Templates", to: "templates" },
} satisfies FailureEntry;

/**
 * What the console says about a code the gateway or a server function returned.
 * The server sends the code, never the sentence; each key here is one code.
 */
export const en = {
  failure: {
    unauthenticated: {
      title: "Signed out",
      detail: "This session is no longer signed in. Sign in again to continue.",
    },
    /** The transport failed: the server's own message is the only detail there is. */
    unreachable: { title: "Gateway unreachable" },
    forbidden: {
      "no-organization": {
        title: "No workspace yet",
        detail:
          "This account does not belong to a workspace. Create one to connect a WhatsApp number, or ask an admin to invite you to theirs.",
      },
      "select-organization": {
        title: "Choose a workspace",
        detail:
          "You belong to more than one workspace and none is selected for this session. Pick the one you want to work in.",
      },
      "not-a-member": {
        title: "Not your workspace",
        detail:
          "This session is not a member of the workspace it asked for. Sign in with the account that belongs to it, or ask an admin for an invitation.",
      },
      // Worded to serve both a whole page and a single refused action.
      "missing-permission": {
        title: "Not available to your role",
        detail:
          "Your role in this workspace does not allow this. Ask an owner or an admin to widen it.",
      },
      "reauth-required": {
        title: "Confirm it's you",
        detail:
          "This action needs your two-factor code again. Try it once more and confirm when asked.",
      },
      "workspace-changed": {
        title: "Workspace changed",
        detail: "You switched workspace in another tab. Reload this page.",
      },
      /** A refusal with no reason code: the server's own words follow. */
      other: { title: "Not allowed" },
    } satisfies Record<
      Exclude<ForbiddenReason, "other">,
      { title: string; detail: string }
    > & { other: { title: string } },
  },

  readiness: {
    "no-public-origin":
      "Connecting is not set up on this gateway yet: it has no public address. Ask whoever runs it.",
    "account-inactive":
      "This workspace's account is not active, so numbers cannot be connected.",
  } satisfies Record<ConnectReadinessCode, string>,

  connect: {
    failures: {
      state:
        "That connection attempt expired before Meta answered. Start it again.",
      denied:
        "Meta ended the connection before a number was attached. Nothing changed here.",
      owned:
        "That WhatsApp Business Account is already connected to another Eccos workspace. Nothing was added here. If it is your business, ask an admin of that workspace to invite you.",
      no_waba:
        "That Meta login has no WhatsApp Business Account yet. Create one, then connect again.",
      subscription_required:
        "This workspace cannot add new numbers, so the new ones were left out.",
      // Also covers our own storage errors, so it does not blame Meta.
      failed: "The connection could not be completed. Try again.",
    } satisfies Record<ConnectFailureCode, string>,
    /** `subscription_required` on a console with billing on, where there is something to do about it. */
    subscriptionRequired:
      "Adding a new number needs an active subscription, so the new ones were left out.",
    openBilling: "Open billing",
    /** Accounts another workspace holds, left out of an otherwise finished connect. */
    skipped: (count: number) =>
      plural("en", count, {
        one: `${count} WhatsApp Business Account was skipped: it is already connected to another Eccos workspace.`,
        other: `${count} WhatsApp Business Accounts were skipped: they are already connected to another Eccos workspace.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `That WhatsApp Business Account is already connected to your workspace "${name}". Nothing was added here. Open that workspace to use the number.`,
    cancelled:
      "The Meta window was closed before a number was connected. Nothing changed. Start again when you are ready.",
    cancelledAtQr:
      "Meta's window was closed at the QR code step. Nothing changed. If Meta said the number lacks activity, use it in the WhatsApp Business app for about a week, then try again.",
    popupBlocked: (host: string) =>
      `Your browser blocked Meta's window. Click the blocked pop-up icon at the right of the address bar (or open the lock icon, then Site settings), allow pop-ups for ${host}, then click again.`,
    popupHint: (host: string) =>
      `Don't see Meta's window? It may be behind this one. If nothing opened, allow pop-ups for ${host} and start again.`,
    notPrepared:
      "The connection could not be prepared. Close Meta's window and start again.",
    closeAndRetry: "Close Meta's window and try again.",
    sdkRequired:
      "Connecting a number that is already on the WhatsApp Business app needs Meta's script, which did not load. Check for a blocker or an extension and try again. Do not use the other option: it would take the number off the app.",
    unexpected: (detail: string) =>
      `Something went wrong (${detail}). Try again.`,
  },

  /** A refused send (template test or free text), keyed on the gateway's code; Meta's own text only for `graph`. */
  send: {
    subscription_required: {
      title: "Sending paused",
      detail:
        "This workspace has no active subscription and the message was not sent.",
      action: { label: "Reactivate subscription", to: "billing" },
    },
    account_suspended: {
      title: "Workspace suspended",
      detail: "Eccos suspended this workspace, so the message was not sent.",
      action: { label: "Contact Eccos support", to: "support" },
    },
    waba_suspended: {
      title: "WhatsApp Business account suspended",
      detail:
        "Eccos suspended this WhatsApp Business account, so the message was not sent. The workspace's other accounts are not affected.",
      action: { label: "Contact Eccos support", to: "support" },
    },
    rate_limited: {
      title: "Send limit reached",
      detail:
        "The workspace has reached its send limit, shared with the API. The message was not sent; try again in a few minutes.",
    },
    no_phone: {
      title: "Number not available",
      detail:
        "This number is no longer registered on the WhatsApp Business account. Reload the page and select another number.",
      action: { label: "Go to Numbers", to: "numbers" },
    },
    recipient_not_allowlisted: {
      title: "Recipient not authorized",
      detail:
        "Meta's test numbers only send to authorized recipients. You can add this one under WhatsApp > API Setup.",
      action: { label: "Open the App Dashboard", to: "meta-apps" },
    },
    template_not_found: TEMPLATE_NOT_FOUND,
    in_progress: {
      title: "Send awaiting confirmation",
      detail:
        "An earlier attempt of this send was not confirmed and the message may already have been sent. Check the conversation before sending it again.",
    },
    unknown: {
      title: "Send awaiting confirmation",
      detail:
        "Meta did not confirm the send and the message may already have been sent. Check the conversation before sending it again.",
    },
    key_reused: {
      title: "Duplicate send",
      detail:
        "This send was already used for another message. Reload the page and send it again.",
    },
    parameter_mismatch: {
      title: "Incorrect template parameters",
      detail:
        "The values sent do not match the approved template, which may have changed. Reload the page and send it again.",
      action: { label: "Go to Templates", to: "templates" },
    },
    window_closed: WINDOW_CLOSED,
    graph: {
      title: "Message could not be sent",
      detail:
        "Meta did not give a reason. If the problem continues, contact Eccos support.",
      action: { label: "Contact Eccos support", to: "support" },
    },
  } satisfies Record<SendTestFailureCode | SendTextFailureCode, FailureEntry>,

  /** A refused template creation, keyed on the gateway's code; Meta's sentence only for `graph`. */
  createTemplate: {
    // Deliberately not worded around the 30-day post-deletion name lock: Meta answers with the same
    // subcode for a template that exists and for one whose name is still locked.
    name_taken: {
      title: "Name already in use",
      detail:
        "A template with this name already exists in this language. Pick another name, or manage the existing one in WhatsApp Manager.",
    },
    invalid: {
      title: "Meta refused the template",
      detail:
        "Something in the name, language, or body does not meet Meta's format rules.",
    },
    rate_limited: {
      title: "Creation limit reached",
      detail:
        "Meta is rate-limiting template creation for this account. Wait a few minutes and try again.",
    },
    sample_unavailable: {
      title: "Upload the header file again",
      detail: "Meta did not return the sample this template uses. Choose the file again in the header and submit it.",
    },
    graph: {
      title: "Meta refused the template",
      detail: "Meta refused the template without saying why.",
    },
  },

  editTemplate: {
    not_found: {
      title: "Template not found",
      detail:
        "This translation is no longer on this WhatsApp Business Account. Reload the list and try again.",
    },
    invalid: {
      title: "Meta refused the edit",
      detail:
        "Either the content does not meet Meta's format rules, or the template cannot be edited right now. Only approved, rejected or paused templates can be edited.",
    },
    rate_limited: {
      title: "Too many requests",
      detail:
        "Meta is rate-limiting template changes for this account. Wait a few minutes and try again.",
    },
    sample_unavailable: {
      title: "Upload the header file again",
      detail: "Meta did not return the sample this template uses. Choose the file again in the header and submit it.",
    },
    graph: {
      title: "Meta refused the edit",
      detail: "Meta refused the edit without saying why.",
    },
  },

  /** A refused pasted-token connection, keyed on the gateway's code. */
  tokenConnect: {
    foreign_app: {
      title: "Another app issued this token",
      detail:
        "Meta only lets an app inspect the tokens it issued itself, and this one came from a different app. To connect a number your business owns, use Connect with Meta on the Numbers page.",
    },
    invalid_token: {
      title: "Meta no longer accepts this token",
      detail:
        "It has expired or been revoked. The App Dashboard's test token lasts about a day — copy a fresh one and paste it here.",
    },
    no_waba: {
      title: "No WhatsApp account named",
      detail:
        "Meta did not say which WhatsApp Business Account this token reaches. Nothing was attached. Enter the account's id and Meta will be asked whether this token can read it.",
    },
    no_access: {
      title: "This token cannot read that account",
      detail: (metaSaid: string | null) =>
        `Meta did not let this token read the WhatsApp Business Account you named. Check the id, and that the account is assigned to the token's system user with WhatsApp permissions.${metaSaid ? ` Meta said: ${metaSaid}` : ""}`,
    },
    no_phone: {
      title: "No phone number on that account",
      detail:
        "Meta let this token read the WhatsApp Business Account you named, but there is no phone number on it. Add one in WhatsApp Manager, then attach again.",
    },
    multiple: {
      title: "More than one account",
      detail:
        "This token reaches several WhatsApp Business Accounts. Pick the one to connect — nothing was attached.",
    },
    owned: {
      title: "Already connected elsewhere",
      detail:
        "This WhatsApp Business Account belongs to another Eccos workspace. It has to be disconnected there before it can be attached here.",
    },
    subscription_required: {
      title: "No new numbers",
      detail: "This workspace cannot add new numbers, so nothing was attached.",
    },
    failed: {
      title: "Meta refused the connection",
      detail: "Meta refused the connection without saying why.",
    },
  },

  /** What a Meta error code means, for a send Meta refused or a message it later reported as `failed`. */
  meta: {
    codes: {
      "131047": WINDOW_CLOSED,
      "131026": {
        title: "Recipient cannot receive messages",
        detail:
          "The number does not have WhatsApp, runs an old version, or has not accepted the current terms. The customer can update the app and message this number first.",
      },
      "131049": {
        title: "Message not delivered by Meta",
        detail:
          "Meta limits the marketing messages each customer receives and did not deliver this one. We recommend not resending it right away and trying again later.",
      },
      "131050": {
        title: "Customer does not receive marketing messages",
        detail:
          "The customer has turned off marketing messages from your business, so this type of template cannot be sent to them.",
      },
      "131051": {
        title: "Message type not supported",
        detail:
          "WhatsApp does not support this type of message. Send it in a supported format.",
      },
      "131053": {
        title: "File could not be uploaded",
        detail:
          "Meta could not process the attachment. Check that its format and size are supported by WhatsApp and send it again.",
      },
      "131056": {
        title: "Too many messages to this customer",
        detail:
          "Too many messages were sent to this customer in a short time. Wait a few minutes before writing to them again; other customers are not affected.",
      },
      "130429": {
        title: "Rate limit reached",
        detail:
          "The number exceeded Meta's messages-per-second limit. Wait a few seconds and send the message again.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Sending unavailable for this number",
        detail:
          "Meta has denied send permission for this number. Receiving messages is not affected. To restore sending, contact Eccos support.",
        action: { label: "Contact Eccos support", to: "support" },
      },
      "131042": {
        title: "Payment method issue",
        detail:
          "Meta could not charge the payment method of this WhatsApp Business account.",
        action: { label: "Open Meta billing", to: "meta-billing" },
      },
      "131031": {
        title: "Account locked by Meta",
        detail:
          "Meta has locked this WhatsApp Business account over a possible policy violation. You can see the reason and request a review.",
        action: { label: "Open WhatsApp Manager", to: "meta-account" },
      },
      "368": {
        title: "Account restricted by Meta",
        detail:
          "Meta has restricted this account for a policy violation. You can see the reason and how long it lasts.",
        action: { label: "Open WhatsApp Manager", to: "meta-account" },
      },
      "132000": {
        title: "Incorrect template parameters",
        detail:
          "Values are missing or do not match the approved template's variables. Check the template and send every value it requires.",
        action: { label: "Go to Templates", to: "templates" },
      },
      "132001": TEMPLATE_NOT_FOUND,
      "132015": {
        title: "Template paused",
        detail:
          "Meta paused this template for low quality. You can edit it and send it again once Meta approves it.",
        action: { label: "Go to Templates", to: "templates" },
      },
      "132016": {
        title: "Template disabled",
        detail:
          "Meta permanently disabled this template after several pauses. A new template with different content is needed.",
        action: { label: "Go to Templates", to: "templates" },
      },
    } satisfies Record<string, FailureEntry>,
    /** A code the console has no copy for: Meta's own sentence, or one of these. */
    unknown: {
      title: "Message could not be sent",
      noDescription: "The console does not have a description for this code yet.",
      noReason: "Meta did not give a reason.",
      action: { label: "Contact Eccos support", to: "support" },
    } satisfies { title: string; noDescription: string; noReason: string; action: FailureAction },
    /** The subject of the support email a failure's action opens. */
    supportSubject: (code: string | null, phoneNumberId: string | null) =>
      `Send error${code ? ` ${code}` : ""}${phoneNumberId ? `, number ${phoneNumberId}` : ""}`,
  },

  /** What a failure screen offers to do next. */
  actions: {
    signIn: "Sign in",
    createWorkspace: "Create a workspace",
    yourWorkspaces: "Your workspaces",
    openWorkspace: (name: string) => `Open ${name}`,
  },

  /** The card a transport failure renders; `GATEWAY` sits between `before` and `after` as code. */
  gatewayCard: {
    title: "Gateway unreachable",
    before: "The dashboard could not reach the gateway over the",
    after: "service binding.",
    hint: "If this persists, check that the gateway Worker is deployed and the service binding points at it, then reload the page.",
  },

  /** A workspace switch the server refused or that never arrived; `detail` is the server's own words. */
  workspaceSwitch: (detail: string) =>
    `Could not switch workspace (${detail}). Try again.`,

  /** A Re-check the gateway answered with a sentence of its own. */
  recheck: (detail: string) =>
    `The re-check did not go through (${detail}). Try again in a moment.`,
  /** A disconnected number refused on the plan: another one already uses the free slot. */
  recheckSubscription:
    "Bringing this number back needs an active subscription, because another number already uses the free one.",
};

export type ErrorCopy = typeof en;
