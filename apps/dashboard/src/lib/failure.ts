import { isNotFound, isRedirect } from "@tanstack/react-router";
import { STEP_UP_COPY } from "./step-up";
import { errorReading } from "./logs";
import type {
  CreateTemplateFailureCode,
  EditTemplateFailureCode,
  Failure,
  ManualConnectFailureCode,
  SendTestFailureCode,
  SendTextFailureCode,
} from "../server/gateway";

/**
 * What the console says about a `{ ok: false }` (eccos-k5a).
 *
 * One mapping, keyed on the failure's `kind` / `reason` — the codes the server
 * boundary set from the thrown error's TYPE. Nothing here reads
 * `failure.error`, so no screen can drift back into guessing a cause from a
 * message: an authorization refusal never claims the gateway is down, and the
 * gateway is only blamed when the transport actually failed.
 *
 * Type-only import, so this module stays free of `cloudflare:workers` and can
 * be exercised directly under plain `bun test`.
 */
export interface FailureCopy {
  /** What happened, in the console's own words. */
  title: string;
  /** One sentence: what it means, and what the operator can do next. */
  detail: string;
}

/**
 * For a log page's `loader(...).catch(loaderFailure)`. A loader that throws
 * hands the page to the error boundary, which drops Refresh with it and stops
 * Live on a transient blip. A throw that got past the server function's own
 * boundary is the network or the request, so it reads as unreachable;
 * redirects and not-founds belong to the router and pass through.
 */
export function loaderFailure(err: unknown): Failure {
  if (isRedirect(err) || isNotFound(err)) throw err;
  return { ok: false, kind: "unreachable", error: err instanceof Error ? err.message : String(err) };
}

export function failureCopy(failure: Failure): FailureCopy {
  if (failure.kind === "unauthenticated") {
    return {
      title: "Signed out",
      detail: "This session is no longer signed in. Sign in again to continue.",
    };
  }
  if (failure.kind === "forbidden") {
    return forbiddenCopy(failure);
  }
  // Transport or RPC failure: the one case where blaming the gateway is a
  // statement of fact, so the underlying message is the detail.
  return { title: "Gateway unreachable", detail: failure.error };
}

/**
 * For the customer-facing setup screens: the console's own sentence when it has
 * one, `fallback` when the only words are the server's (an unreachable gateway,
 * a refusal with no reason code). Raw provider text never reaches a customer.
 */
export function friendlyFailure(failure: Failure, fallback: string): string {
  const { detail } = failureCopy(failure);
  return detail === failure.error ? fallback : detail;
}

function forbiddenCopy(failure: Failure): FailureCopy {
  switch (failure.reason) {
    case "no-organization":
      return {
        title: "No workspace yet",
        detail:
          "This account does not belong to a workspace. Create one to connect a WhatsApp number, or ask an admin to invite you to theirs.",
      };
    case "select-organization":
      return {
        title: "Choose a workspace",
        detail:
          "You belong to more than one workspace and none is selected for this session. Pick the one you want to work in.",
      };
    case "not-a-member":
      return {
        title: "Not your workspace",
        detail:
          "This session is not a member of the workspace it asked for. Sign in with the account that belongs to it, or ask an admin for an invitation.",
      };
    case "missing-permission":
      // Worded to serve both a whole page and a single refused action, since
      // the same mapping backs the inline notices.
      return {
        title: "Not available to your role",
        detail:
          "Your role in this workspace does not allow this. Ask an owner or an admin to widen it.",
      };
    case "totp-required":
    case "reauth-required": {
      const { title, refused } = STEP_UP_COPY[failure.reason];
      return { title, detail: refused };
    }
    case "workspace-changed":
      return { title: "Workspace changed", detail: "You switched workspace in another tab. Reload this page." };
    default:
      // A refusal with no reason code of its own: report it as the refusal it
      // is, using the server's own words rather than inventing a cause.
      return { title: "Not allowed", detail: failure.error };
  }
}

/** A page, or part of one, that only an owner or admin may use. Billing is named only while it is on. */
export function adminOnlyCopy(page: "api-keys" | "settings", billing = false): FailureCopy {
  if (page === "api-keys") {
    return {
      title: "Owner or admin only",
      detail: "An owner or admin of this workspace creates and revokes its API keys. Ask one of them for a key.",
    };
  }
  return {
    title: "Managed by an owner or admin",
    detail: `An owner or admin of this workspace manages ${billing ? "billing and conversation history" : "conversation history"}.`,
  };
}

/**
 * What the console says about a refused template test send.
 *
 * Same discipline as {@link failureCopy}: keyed on the closed
 * `SendTestFailureCode` the gateway decided, never on Meta's message text. The
 * `detail` is Graph's own sentence and is only ever shown as a secondary line —
 * it explains, it never discriminates.
 */
export function sendTestFailureCopy(
  code: SendTestFailureCode,
  detail: string | null,
): FailureCopy {
  switch (code) {
    case "subscription_required":
      return {
        title: "Sending is paused",
        detail: "This workspace has no active subscription, so nothing was sent. Reactivate it in Settings, under Billing.",
      };
    case "rate_limited":
      return {
        title: "Send limit reached",
        detail:
          "This workspace has hit its send rate limit. The limit is shared with the API, so wait a moment and try again.",
      };
    case "no_phone":
      return {
        title: "Number no longer available",
        detail:
          "That number is not registered on this WhatsApp Business account any more. Reload the page and pick another.",
      };
    case "recipient_not_allowlisted":
      // The single most likely failure during App Review filming, and the one
      // Meta's own error text explains worst.
      return {
        title: "Recipient not allowed",
        detail:
          "This recipient is not on the test number's allowed list. Add it under WhatsApp > API Setup in the Meta App Dashboard and try again.",
      };
    case "template_not_found":
      return {
        title: "Template not available",
        detail:
          "Meta has no approved translation of this template for the language selected. Check its status in WhatsApp Manager.",
      };
    case "in_progress":
      return {
        title: "Send not confirmed",
        detail:
          "An earlier attempt of this send has not been confirmed and may already have been sent. Check the conversation before sending again.",
      };
    case "unknown":
      return {
        title: "Send not confirmed",
        detail:
          "Meta did not confirm this send, so it may already have been sent. Check the conversation before sending again.",
      };
    case "key_reused":
      return {
        title: "Send not repeated",
        detail: "This send was already used for a different message. Reload the page and try again.",
      };
    case "parameter_mismatch":
      return {
        title: "Parameters do not match",
        detail:
          "Meta expected different parameters for this template. Its approved content may have changed since this page loaded.",
      };
    default:
      return {
        title: "Meta refused the send",
        detail: detail ?? "Meta refused the message without saying why.",
      };
  }
}

/**
 * What the console says about a refused free-text send. The window refusal is
 * the only code of its own; every other one reads as the template send reads it.
 */
export function sendTextFailureCopy(code: SendTextFailureCode, detail: string | null): FailureCopy {
  if (code === "window_closed") {
    return {
      title: "Outside the 24-hour window",
      detail:
        "WhatsApp only allows free text within 24 hours of the customer's last message. Send an approved template instead.",
    };
  }
  return sendTestFailureCopy(code, detail);
}

/**
 * What the console says about a refused template creation.
 *
 * Same discipline as {@link sendTestFailureCopy}: keyed on the closed
 * `CreateTemplateFailureCode` the gateway decided, never on Meta's message
 * text, which only ever appears as a secondary line.
 */
export function createTemplateFailureCopy(
  code: CreateTemplateFailureCode,
  detail: string | null,
): FailureCopy {
  switch (code) {
    case "name_taken":
      // Deliberately not worded around the 30-day post-deletion name lock:
      // Meta answers with the same subcode for a template that simply exists,
      // and for one whose name is still locked. This sentence is true of both
      // without claiming which one happened.
      return {
        title: "Name already in use",
        detail:
          "A template with this name already exists in this language. Pick another name, or manage the existing one in WhatsApp Manager.",
      };
    case "invalid":
      return {
        title: "Meta refused the template",
        detail:
          "Something in the name, language, or body does not meet Meta's format rules.",
      };
    case "rate_limited":
      return {
        title: "Creation limit reached",
        detail:
          "Meta is rate-limiting template creation for this account. Wait a few minutes and try again.",
      };
    default:
      return {
        title: "Meta refused the template",
        detail: detail ?? "Meta refused the template without saying why.",
      };
  }
}

export function editTemplateFailureCopy(code: EditTemplateFailureCode, detail: string | null): FailureCopy {
  switch (code) {
    case "not_found":
      return {
        title: "Template not found",
        detail: "This translation is no longer on this WhatsApp Business Account. Reload the list and try again.",
      };
    case "invalid":
      return {
        title: "Meta refused the edit",
        detail:
          "Either the content does not meet Meta's format rules, or the template cannot be edited right now. Only approved, rejected or paused templates can be edited.",
      };
    case "rate_limited":
      return {
        title: "Too many requests",
        detail: "Meta is rate-limiting template changes for this account. Wait a few minutes and try again.",
      };
    default:
      return {
        title: "Meta refused the edit",
        detail: detail ?? "Meta refused the edit without saying why.",
      };
  }
}

/**
 * What the console says about a refused pasted-token connection (eccos-up9).
 *
 * Same discipline as {@link sendTestFailureCopy}: keyed on the closed
 * `ManualConnectFailureCode` the gateway decided, never on Meta's message text.
 *
 * The `foreign_app` sentence is the one that carries the whole design of this
 * surface. The form is honest rather than hidden — no deployment flag can tell
 * a workable token from an unworkable one, because workability is a property of
 * the TOKEN — so the operator who cannot use it learns that here, in the
 * console's own words, together with the flow that does work for them.
 *
 * `no_access` and `no_phone` only ever follow an id the operator supplied;
 * `no_waba` never does — the panel relies on that to know when to ask and when
 * not to ask again.
 */
export function tokenConnectFailureCopy(
  code: ManualConnectFailureCode,
  detail: string | null,
): FailureCopy {
  switch (code) {
    case "foreign_app":
      return {
        title: "Another app issued this token",
        detail:
          "Meta only lets an app inspect the tokens it issued itself, and this one came from a different app. To connect a number your business owns, use Connect with Meta on the Numbers page.",
      };
    case "invalid_token":
      return {
        // Not "invalid": the token was fine when it was copied, and saying
        // otherwise sends the operator looking for the wrong mistake.
        title: "Meta no longer accepts this token",
        detail:
          "It has expired or been revoked. The App Dashboard's test token lasts about a day — copy a fresh one and paste it here.",
      };
    case "no_waba":
      // The panel answers this one with a question (the WABA id field), so
      // this copy exists for the case where it somehow cannot.
      return {
        title: "No WhatsApp account named",
        detail:
          "Meta did not say which WhatsApp Business Account this token reaches. Nothing was attached. Enter the account's id and Meta will be asked whether this token can read it.",
      };
    case "no_access":
      // Graph answers a mistyped id and an unassigned asset with the same
      // refusal, so both remedies are named. Meta's sentence follows because
      // it is the one thing here the console did not write.
      return {
        title: "This token cannot read that account",
        // One template literal rather than a concatenation because biome's
        // `useTemplate` rule refuses the latter; the sentence is unchanged.
        detail: `Meta did not let this token read the WhatsApp Business Account you named. Check the id, and that the account is assigned to the token's system user with WhatsApp permissions.${detail ? ` Meta said: ${detail}` : ""}`,
      };
    case "no_phone":
      return {
        title: "No phone number on that account",
        detail:
          "Meta let this token read the WhatsApp Business Account you named, but there is no phone number on it. Add one in WhatsApp Manager, then attach again.",
      };
    case "multiple":
      // The panel renders the candidates itself, so this exists for the case
      // where it somehow has none to show.
      return {
        title: "More than one account",
        detail:
          "This token reaches several WhatsApp Business Accounts. Pick the one to connect — nothing was attached.",
      };
    case "owned":
      return {
        title: "Already connected elsewhere",
        detail:
          "This WhatsApp Business Account belongs to another Eccos workspace. It has to be disconnected there before it can be attached here.",
      };
    case "subscription_required":
      return {
        title: "No new numbers",
        detail: "This workspace cannot add new numbers, so nothing was attached.",
      };
    default:
      return {
        title: "Meta refused the connection",
        detail: detail ?? "Meta refused the connection without saying why.",
      };
  }
}

const CREDIT_LINE: FailureCopy = {
  title: "Meta refused this number's sends",
  detail: "Usually a previous provider's credit line is still attached in Meta. See How to fix on Numbers.",
};

/** Meta's error code for a free-text send outside the 24-hour window: the one failure a template resolves. */
export const WINDOW_CLOSED_CODE = "131047";

/**
 * What a Meta error code means, for a send Meta refused or a message it later
 * reported as `failed`. Checked against Meta's Cloud API error-code reference;
 * a code missing here reads as Meta's own sentence, or as the bare code.
 */
const META_ERROR_COPY: Record<string, FailureCopy> = {
  [WINDOW_CLOSED_CODE]: {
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
    detail: "The customer chose to stop receiving marketing messages from this business. Do not retry.",
  },
  "131051": {
    title: "Unsupported message type",
    detail: "WhatsApp does not support this kind of message. Send it as a supported type instead.",
  },
  "131053": {
    title: "Media upload failed",
    detail: "Meta could not upload the media in this message. Check that the file type and size are supported, then send again.",
  },
  "131056": {
    title: "Too many messages to this customer",
    detail:
      "This number sent too many messages to the same customer in a short time. Wait before sending to them again; other customers are not affected.",
  },
  "130429": {
    title: "Throughput limit reached",
    detail: "This number hit Meta's message throughput limit. Wait a moment and send again, or send more slowly.",
  },
  "10": CREDIT_LINE,
  "2593184": CREDIT_LINE,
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
    detail: "The send did not fill the template's variables as approved. Check the template and send every value it expects.",
  },
  "132001": {
    title: "Template not available",
    detail:
      "The template does not exist in this language or is not approved yet. Check its name, language and status in Templates.",
  },
  "132015": {
    title: "Template paused",
    detail: "Meta paused this template for low quality. Edit it, and send again once Meta approves it.",
  },
  "132016": {
    title: "Template disabled",
    detail: "Meta disabled this template for good after repeated low-quality pauses. Create a new template with different content.",
  },
};

/** The console's words for a Meta error code it knows; null for any other. */
export function knownMetaError(code: string | null): FailureCopy | null {
  return (code && META_ERROR_COPY[code]) || null;
}

/** The console's reading of a Meta error. `message` is Meta's own sentence, the fallback for a code it has no copy for. */
export function metaErrorCopy(code: string | null, message: string | null = null): FailureCopy {
  const known = code ? META_ERROR_COPY[code] : undefined;
  if (known) return known;
  return { title: "Meta error", detail: message ?? (code ? "The console has no description for this code yet." : "Meta did not say why.") };
}

/**
 * The Messages Error cell. A refused send stores Meta's envelope; one that failed
 * after Meta accepted it has only the trail's code. A stored error without a code
 * (Meta gave none, or the send never reached Meta) keeps its own words, unlabelled.
 */
export function outboundErrorReading(
  raw: string | null,
  failedCode: string | null | undefined,
): { code: string | null; title: string | null; detail: string } | null {
  if (!raw && failedCode === undefined) return null;
  const reading = raw ? errorReading(raw) : null;
  if (reading && !reading.code) return { code: null, title: null, detail: reading.text };
  const code = reading ? reading.code : (failedCode ?? null);
  const copy = metaErrorCopy(code, reading?.text ?? null);
  return { code, title: copy.title, detail: copy.detail };
}
