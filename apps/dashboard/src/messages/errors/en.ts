import type {
  ConnectFailureCode,
  SendTestFailureCode,
  SendTextFailureCode,
} from "@eccos/gateway-contract";
import type { ForbiddenReason } from "../../auth/tenant";
import { plural } from "../../i18n/format";
import type { ConnectReadinessCode } from "../../server/gateway";

const CREDIT_LINE = {
  title: "Meta refused this number's sends",
  detail:
    "Usually a previous provider's credit line is still attached in Meta. See How to fix on Numbers.",
};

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
      "totp-required": {
        title: "Set up two-factor authentication",
        detail:
          "This action is protected. Set up two-factor authentication under Settings, then try again.",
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
      title: "Sending is paused",
      detail:
        "This workspace has no active subscription, so nothing was sent. Reactivate it in Settings, under Billing.",
    },
    rate_limited: {
      title: "Send limit reached",
      detail:
        "This workspace has hit its send rate limit. The limit is shared with the API, so wait a moment and try again.",
    },
    no_phone: {
      title: "Number no longer available",
      detail:
        "That number is not registered on this WhatsApp Business account any more. Reload the page and pick another.",
    },
    recipient_not_allowlisted: {
      title: "Recipient not allowed",
      detail:
        "This recipient is not on the test number's allowed list. Add it under WhatsApp > API Setup in the Meta App Dashboard and try again.",
    },
    template_not_found: {
      title: "Template not available",
      detail:
        "Meta has no approved translation of this template for the language selected. Check its status in WhatsApp Manager.",
    },
    in_progress: {
      title: "Send not confirmed",
      detail:
        "An earlier attempt of this send has not been confirmed and may already have been sent. Check the conversation before sending again.",
    },
    unknown: {
      title: "Send not confirmed",
      detail:
        "Meta did not confirm this send, so it may already have been sent. Check the conversation before sending again.",
    },
    key_reused: {
      title: "Send not repeated",
      detail:
        "This send was already used for a different message. Reload the page and try again.",
    },
    parameter_mismatch: {
      title: "Parameters do not match",
      detail:
        "Meta expected different parameters for this template. Its approved content may have changed since this page loaded.",
    },
    window_closed: {
      title: "Outside the 24-hour window",
      detail:
        "WhatsApp only allows free text within 24 hours of the customer's last message. Send an approved template instead.",
    },
    graph: {
      title: "Meta refused the send",
      detail: "Meta refused the message without saying why.",
    },
  } satisfies Record<
    SendTestFailureCode | SendTextFailureCode,
    { title: string; detail: string }
  >,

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
      "131047": {
        title: "Outside the 24-hour window",
        detail:
          "The customer has not written in the last 24 hours, so WhatsApp only accepts an approved template. Send a template to restart the conversation.",
      },
      "131026": {
        title: "Recipient cannot receive messages",
        detail:
          "The number is not on WhatsApp, runs an outdated app, or has not accepted WhatsApp's latest terms. Ask the customer to update WhatsApp and message this number first.",
      },
      "131049": {
        title: "Held back by Meta",
        detail:
          "Meta did not deliver this message to keep the customer's engagement healthy, usually because they received many marketing messages. This is not an Eccos error; try again later rather than resending now.",
      },
      "131050": {
        title: "Customer stopped marketing messages",
        detail:
          "The customer chose to stop receiving marketing messages from this business. Do not retry.",
      },
      "131051": {
        title: "Unsupported message type",
        detail:
          "WhatsApp does not support this kind of message. Send it as a supported type instead.",
      },
      "131053": {
        title: "Media upload failed",
        detail:
          "Meta could not upload the media in this message. Check that the file type and size are supported, then send again.",
      },
      "131056": {
        title: "Too many messages to this customer",
        detail:
          "This number sent too many messages to the same customer in a short time. Wait before sending to them again; other customers are not affected.",
      },
      "130429": {
        title: "Throughput limit reached",
        detail:
          "This number hit Meta's message throughput limit. Wait a moment and send again, or send more slowly.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Meta denied access",
        detail:
          "Meta is not letting Eccos send from this number: a permissions problem on Meta's side, often with the new account model for numbers that also use the WhatsApp Business app. The app keeps working on your phone and incoming messages still arrive. Contact Eccos support, and do not connect the number again: it does not fix this.",
      },
      "131042": {
        title: "Payment issue",
        detail:
          "Meta found a problem with this WhatsApp Business account's payment method. Check billing in WhatsApp Manager.",
      },
      "131031": {
        title: "Account locked",
        detail:
          "Meta locked this WhatsApp Business account, usually for a policy violation. Check its status in WhatsApp Manager.",
      },
      "368": {
        title: "Blocked for a policy violation",
        detail:
          "Meta restricted this WhatsApp Business account for violating a platform policy. Review the violation in WhatsApp Manager.",
      },
      "132000": {
        title: "Parameters do not match",
        detail:
          "The send did not fill the template's variables as approved. Check the template and send every value it expects.",
      },
      "132001": {
        title: "Template not available",
        detail:
          "The template does not exist in this language or is not approved yet. Check its name, language and status in Templates.",
      },
      "132015": {
        title: "Template paused",
        detail:
          "Meta paused this template for low quality. Edit it, and send again once Meta approves it.",
      },
      "132016": {
        title: "Template disabled",
        detail:
          "Meta disabled this template for good after repeated low-quality pauses. Create a new template with different content.",
      },
    } satisfies Record<string, { title: string; detail: string }>,
    /** A code the console has no copy for: Meta's own sentence, or one of these. */
    unknown: {
      title: "Meta error",
      noDescription: "The console has no description for this code yet.",
      noReason: "Meta did not say why.",
    },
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
};

export type ErrorCopy = typeof en;
