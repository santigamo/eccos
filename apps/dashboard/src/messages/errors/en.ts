import type { ConnectFailureCode, SendTestFailureCode, SendTextFailureCode } from "@eccos/gateway-contract";
import type { ForbiddenReason } from "../../auth/tenant";
import { plural } from "../../i18n/format";
import type { ConnectReadinessCode } from "../../server/gateway";

/**
 * What the console says about a code the gateway or a server function returned.
 * The server sends the code, never the sentence; each key here is one code.
 */
export const en = {
  failure: {
    unauthenticated: { title: "Signed out", detail: "This session is no longer signed in. Sign in again to continue." },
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
        detail: "You belong to more than one workspace and none is selected for this session. Pick the one you want to work in.",
      },
      "not-a-member": {
        title: "Not your workspace",
        detail:
          "This session is not a member of the workspace it asked for. Sign in with the account that belongs to it, or ask an admin for an invitation.",
      },
      // Worded to serve both a whole page and a single refused action.
      "missing-permission": {
        title: "Not available to your role",
        detail: "Your role in this workspace does not allow this. Ask an owner or an admin to widen it.",
      },
      "totp-required": {
        title: "Set up two-factor authentication",
        detail: "This action is protected. Set up two-factor authentication under Settings, then try again.",
      },
      "reauth-required": {
        title: "Confirm it's you",
        detail: "This action needs your two-factor code again. Try it once more and confirm when asked.",
      },
      "workspace-changed": { title: "Workspace changed", detail: "You switched workspace in another tab. Reload this page." },
      /** A refusal with no reason code: the server's own words follow. */
      other: { title: "Not allowed" },
    } satisfies Record<Exclude<ForbiddenReason, "other">, { title: string; detail: string }> & { other: { title: string } },
  },

  readiness: {
    "no-public-origin": "Connecting is not set up on this gateway yet: it has no public address. Ask whoever runs it.",
    "account-inactive": "This workspace's account is not active, so numbers cannot be connected.",
  } satisfies Record<ConnectReadinessCode, string>,

  connect: {
    failures: {
      state: "That connection attempt expired before Meta answered. Start it again.",
      denied: "Meta ended the connection before a number was attached. Nothing changed here.",
      owned:
        "That WhatsApp Business Account is already connected to another Eccos workspace. Nothing was added here. If it is your business, ask an admin of that workspace to invite you.",
      no_waba: "That Meta login has no WhatsApp Business Account yet. Create one, then connect again.",
      subscription_required: "This workspace cannot add new numbers, so the new ones were left out.",
      // Also covers our own storage errors, so it does not blame Meta.
      failed: "The connection could not be completed. Try again.",
    } satisfies Record<ConnectFailureCode, string>,
    /** `subscription_required` on a console with billing on, where there is something to do about it. */
    subscriptionRequired: "Adding a new number needs an active subscription, so the new ones were left out.",
    openBilling: "Open billing",
    /** Accounts another workspace holds, left out of an otherwise finished connect. */
    skipped: (count: number) =>
      plural("en", count, {
        one: "1 WhatsApp Business Account was skipped: it is already connected to another Eccos workspace.",
        other: `${count} WhatsApp Business Accounts were skipped: they are already connected to another Eccos workspace.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `That WhatsApp Business Account is already connected to your workspace "${name}". Nothing was added here. Open that workspace to use the number.`,
    cancelled: "The Meta window was closed before a number was connected. Nothing changed. Start again when you are ready.",
    cancelledAtQr:
      "Meta's window was closed at the QR code step. Nothing changed. If Meta said the number lacks activity, use it in the WhatsApp Business app for about a week, then try again.",
    popupBlocked: (host: string) =>
      `Your browser blocked Meta's window. Click the blocked pop-up icon at the right of the address bar (or open the lock icon, then Site settings), allow pop-ups for ${host}, then click again.`,
    popupHint: (host: string) =>
      `Don't see Meta's window? It may be behind this one. If nothing opened, allow pop-ups for ${host} and start again.`,
    notPrepared: "The connection could not be prepared. Close Meta's window and start again.",
    closeAndRetry: "Close Meta's window and try again.",
    sdkRequired:
      "Connecting a number that is already on the WhatsApp Business app needs Meta's script, which did not load. Check for a blocker or an extension and try again. Do not use the other option: it would take the number off the app.",
    unexpected: (detail: string) => `Something went wrong (${detail}). Try again.`,
  },

  /** A refused send (template test or free text), keyed on the gateway's code; Meta's own text only for `graph`. */
  send: {
    subscription_required: {
      title: "Sending is paused",
      detail: "This workspace has no active subscription, so nothing was sent. Reactivate it in Settings, under Billing.",
    },
    rate_limited: {
      title: "Send limit reached",
      detail: "This workspace has hit its send rate limit. The limit is shared with the API, so wait a moment and try again.",
    },
    no_phone: {
      title: "Number no longer available",
      detail: "That number is not registered on this WhatsApp Business account any more. Reload the page and pick another.",
    },
    recipient_not_allowlisted: {
      title: "Recipient not allowed",
      detail:
        "This recipient is not on the test number's allowed list. Add it under WhatsApp > API Setup in the Meta App Dashboard and try again.",
    },
    template_not_found: {
      title: "Template not available",
      detail: "Meta has no approved translation of this template for the language selected. Check its status in WhatsApp Manager.",
    },
    in_progress: {
      title: "Send not confirmed",
      detail:
        "An earlier attempt of this send has not been confirmed and may already have been sent. Check the conversation before sending again.",
    },
    unknown: {
      title: "Send not confirmed",
      detail: "Meta did not confirm this send, so it may already have been sent. Check the conversation before sending again.",
    },
    key_reused: {
      title: "Send not repeated",
      detail: "This send was already used for a different message. Reload the page and try again.",
    },
    parameter_mismatch: {
      title: "Parameters do not match",
      detail: "Meta expected different parameters for this template. Its approved content may have changed since this page loaded.",
    },
    window_closed: {
      title: "Outside the 24-hour window",
      detail: "WhatsApp only allows free text within 24 hours of the customer's last message. Send an approved template instead.",
    },
    graph: { title: "Meta refused the send", detail: "Meta refused the message without saying why." },
  } satisfies Record<SendTestFailureCode | SendTextFailureCode, { title: string; detail: string }>,
};

export type ErrorCopy = typeof en;
