import type { ProactiveAlertCategory } from "@eccos/gateway-contract/proactive-alerts";
import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";

/**
 * One piece of an email, in order. `{{name}}` is a provider placeholder, `**x**` is bold and
 * `[label]({{url}})` an inline link. A paragraph's `text` is the plain-text part's own wording
 * when it differs from the HTML's.
 */
export type Block = { p: string; text?: string } | { list: string; items: string[] } | { button: string };

/** A template's words: the subject, the line mail apps show beside it, and the body. */
export interface TemplateCopy {
  subject: string;
  /** The line mail apps show beside the subject; a personal note has none. */
  preheader?: string;
  blocks: Block[];
}

export type MailTemplateKey =
  | "funnel-recovery"
  | "funnel-not-connected"
  | "funnel-activated"
  | "funnel-window-ending"
  | "funnel-paused"
  | "funnel-never-activated"
  | "funnel-activation-nudge"
  | "funnel-alert"
  | "funnel-cancelled";

/** What the five account emails share. `tagline` is HTML. */
export interface AccountCommon {
  greeting: string;
  pasteLink: string;
  invitedBy: string;
  tagline: string;
}

/**
 * One account email. `title`, `intro`, `extra` and `notice` are HTML (entities allowed); `text` is
 * the whole plain-text part. English is byte-for-byte what is live at the provider.
 */
export interface AccountTemplateCopy {
  subject: string;
  title: string;
  preheader: string;
  heading: string;
  intro: string;
  button?: string;
  /** The invitation's line before the pasted link. */
  extra?: string;
  notice: string;
  text: string;
}

export type AccountTemplateKey = "verify-email" | "reset-password" | "invite-member" | "two-factor-code" | "two-factor-changed";

export interface MailCopy {
  founder: string;
  fallbackName: string;
  moment: (day: string, time: string) => string;
  yourNumber: string;
  twoFactorChange: Record<"enabled" | "disabled" | "backup-codes", string>;
  funnel: {
    firstMessage: { webhook: (time: string) => string; outbound: (time: string) => string };
    pausedOpening: { windowEnded: (time: string, phone: string) => string; neverActivated: (phone: string) => string };
    recovery: { saw: string; causes: Record<string, string> };
    /** A proactive alert: what Eccos saw, then where the fix is. Codes only, never a message. */
    alert: {
      situation: Record<ProactiveAlertCategory, (phone: string, code: string | null) => string>;
      action: Record<ProactiveAlertCategory, string>;
      owner: (name: string | null, id: string) => string;
    };
  };
  account: AccountCommon;
  accountTemplates: Record<AccountTemplateKey, AccountTemplateCopy>;
  templates: Record<MailTemplateKey, TemplateCopy>;
}

/** The emails the console sends: its own to the people who use it, and Santi's funnel notes. */
export const en: MailCopy = {
  /** Under Santi's name on the funnel emails that carry a title. */
  founder: "Founder, Eccos",
  /** The greeting's name when an account has none. */
  fallbackName: "there",
  /** "Sat 28 Nov at 10:42" from its two parts. */
  moment: (day: string, time: string) => `${day} at ${time}`,
  /** What a number is called when the account has none yet. */
  yourNumber: "your number",

  /** One sentence on the notification mail, saying what changed on the second factor. */
  twoFactorChange: {
    enabled: "Two-factor authentication was turned on.",
    disabled: "Two-factor authentication was turned off.",
    "backup-codes": "New backup codes were generated, and the old ones no longer work.",
  },

  /** The sentences the console fills into funnel placeholders. */
  funnel: {
    firstMessage: {
      webhook: (time: string) => `Your first message reached your tool through Eccos today at ${time}.`,
      outbound: (time: string) => `Your first message went through Eccos today at ${time}.`,
    },
    pausedOpening: {
      windowEnded: (time: string, phone: string) => `Your setup window ended today at ${time}, so ${phone} is paused.`,
      neverActivated: (phone: string) => `No message has gone through ${phone} in the 14 days since you connected it, so it is paused.`,
    },
    /** Said with care: it is a guess from afar, for the Meta errors the wizard knows. */
    recovery: {
      saw: "I saw your number did not get connected.",
      causes: {
        "3441067": "It looks like another WhatsApp provider is still holding it. Normally, once they release the number, it connects on the next try.",
        "3441069": "It looks like the number is still in use in the regular WhatsApp app. Normally, once it is free there, it connects on the next try.",
        "3441075": "It looks like Meta asked for the 6-digit PIN that protects the number. Normally, with the PIN at hand, it connects on the next try.",
        "1690114": "It looks like Meta would not create another business portfolio for your Facebook account. Normally, choosing the one you already have connects on the next try.",
      },
    },
    alert: {
      situation: {
        send_blocked: (phone, code) => `Meta is refusing the messages ${phone} sends${code ? ` (error #${code})` : ""}, so nothing you send through Eccos goes out.`,
        access_denied: (phone) =>
          `Meta answers the messages ${phone} sends with "Access denied" (#131005), and it does not look like the WhatsApp Business app's 24-hour restriction.`,
        webhook_failing: (phone) => `Your tool's address keeps refusing the messages Eccos forwards from ${phone}. They are stored safely.`,
        waba_disconnected: (phone, code) =>
          code === "coexistence_lapsed"
            ? `${phone} dropped off the WhatsApp Cloud API, likely because the WhatsApp Business app went unopened. Open the WhatsApp Business app or reconnect the number in Eccos to resume.`
            : `${phone} is no longer connected to Eccos, so messages are not coming in or going out.`,
        connect_failed: (_phone, code) => `Meta stopped your last two attempts to connect a number${code ? ` (error #${code})` : ""}.`,
      },
      action: {
        send_blocked: "The steps to fix it in Meta are on your number in Eccos.",
        access_denied: "Often the account's payment method is still tied to a previous provider. The failed messages are in Eccos.",
        webhook_failing: "Once it answers again, you can forward them from Eccos.",
        waba_disconnected: "Reconnecting it takes a couple of minutes.",
        connect_failed: "Try again from Numbers in Eccos: if Meta shows the error again, Eccos shows you how to fix it.",
      },
      /** Said after a billing alert's action, once Meta has said which portfolio owns the account. */
      owner: (name, id) => `Fix the billing in the portfolio ${name ? `${name} (ID ${id})` : `with ID ${id}`}, the one that owns this WhatsApp account.`,
    },
  },

  account: {
    greeting: "Hello {{name}},",
    pasteLink: "If the button does not work, paste this into your browser:",
    invitedBy: "Invited by",
    tagline: "Eccos &middot; the official WhatsApp Cloud API, on infrastructure you own.",
  },

  /** The account emails. `intro` and `notice` are HTML; `text` is the whole plain-text part. */
  accountTemplates: {
    "verify-email": {
      subject: "Verify your Eccos email",
      title: "Verify your Eccos email",
      preheader: `Confirm this address to finish setting up your Eccos account. The link is valid for ${AUTH_LINK_EXPIRY.en}.`,
      heading: "Verify your email",
      intro: `Confirm this address to finish setting up your Eccos account. The link below is valid for ${AUTH_LINK_EXPIRY.en}.`,
      button: "Verify my email",
      notice: "If you did not sign up for Eccos, ignore this email. The account cannot be used without this confirmation.",
      text: `ECCOS

Hello {{name}},

Confirm this address to finish setting up your Eccos account.
The link below is valid for ${AUTH_LINK_EXPIRY.en}.

{{url}}

If you did not sign up for Eccos, ignore this email. The account
cannot be used without this confirmation.

Eccos - the official WhatsApp Cloud API, on infrastructure you own.
`,
    },
    "reset-password": {
      subject: "Reset your Eccos password",
      title: "Reset your Eccos password",
      preheader: `Set a new password for your Eccos account. The link is valid for ${AUTH_LINK_EXPIRY.en}.`,
      heading: "Reset your password",
      intro: `Someone asked to reset the password on your Eccos account. If it was you, set a new one with the link below &mdash; it is valid for ${AUTH_LINK_EXPIRY.en}.`,
      button: "Set a new password",
      notice: "If you did not ask for this, ignore this email. Your password stays as it is.",
      text: `ECCOS

Hello {{name}},

Someone asked to reset the password on your Eccos account. If it was
you, set a new one with the link below - it is valid for ${AUTH_LINK_EXPIRY.en}.

{{url}}

If you did not ask for this, ignore this email. Your password stays
as it is.

Eccos - the official WhatsApp Cloud API, on infrastructure you own.
`,
    },
    "invite-member": {
      subject: "{{inviter_name}} invited you to {{workspace}} on Eccos",
      title: "You have been invited to a workspace on Eccos",
      preheader: "{{inviter_name}} invited you to the {{workspace}} workspace on Eccos.",
      heading: "{{inviter_name}} invited you to {{workspace}}",
      intro: "Eccos is the operator console for the official WhatsApp Cloud API. Accepting the invitation gives you access to the {{workspace}} workspace.",
      button: "Accept the invitation",
      extra: "You will need an Eccos account on this email address to accept &mdash; you can create one from the same page.",
      notice: "If you do not know {{inviter_name}}, ignore this email &mdash; nothing happens until the invitation is accepted.",
      text: `ECCOS

{{inviter_name}} invited you to {{workspace}}

Eccos is the operator console for the official WhatsApp Cloud API.
Accepting the invitation gives you access to the {{workspace}} workspace.

INVITED BY
{{inviter_name}}
{{inviter_email}}

Accept the invitation:
{{accept_url}}

You will need an Eccos account on this email address to accept - you
can create one from the same page.

If you do not know {{inviter_name}}, ignore this email - nothing
happens until the invitation is accepted.

Eccos - the official WhatsApp Cloud API, on infrastructure you own.
`,
    },
    "two-factor-code": {
      subject: "Your Eccos two-factor setup code",
      title: "Your Eccos two-factor setup code",
      preheader: "Your code to set up two-factor authentication. Valid for 10 minutes.",
      heading: "Set up two-factor authentication",
      intro: "Use this code to set up two-factor authentication on your Eccos account. It is valid for 10 minutes and works once.",
      notice: "If you did not ask for this, someone may know your password. Change it and write to santi@eccos.chat.",
      text: `ECCOS

Hello {{name}},

Use this code to set up two-factor authentication on your Eccos account:

{{code}}

It is valid for 10 minutes and works once.

If you did not ask for this, someone may know your password. Change it
and write to santi@eccos.chat.

Eccos - the official WhatsApp Cloud API, on infrastructure you own.
`,
    },
    "two-factor-changed": {
      subject: "Two-factor authentication changed on your Eccos account",
      title: "Two-factor authentication changed on your Eccos account",
      preheader: "A change to two-factor authentication on your Eccos account.",
      heading: "Two-factor authentication changed",
      intro: "{{change}}",
      notice: "If this was you, there is nothing to do. If it was not, reset your password and write to santi@eccos.chat.",
      text: `ECCOS

Hello {{name}},

{{change}}

If this was you, there is nothing to do. If it was not, reset your
password and write to santi@eccos.chat.

Eccos - the official WhatsApp Cloud API, on infrastructure you own.
`,
    },
  },

  templates: {
    "funnel-recovery": {
      subject: "Hit a snag connecting your number?",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "I'm Santi, I built Eccos. Thanks for giving it a try 😄" },
        {
          p: "{{situation}} You can [pick up where you left off]({{url}}) whenever you want.",
          text: "{{situation}} You can pick up where you left off whenever you want: {{url}}",
        },
        {
          p: "Hit a snag? Reply to this email and I'll help you myself. And if Eccos was not what you were looking for, it helps me to know that too.",
        },
      ],
    },
    "funnel-not-connected": {
      subject: "Can I help you connect your number?",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "I'm Santi, I built Eccos. Thanks for giving it a chance 😄" },
        {
          p: "I saw you haven't connected your WhatsApp number yet. You do it in the browser, ideally on a computer: [open Numbers]({{url}}) and follow the steps. You connect your first number without a card, and you only pay once it works.",
          text: "I saw you haven't connected your WhatsApp number yet. You do it in the browser, ideally on a computer: open Numbers ({{url}}) and follow the steps. You connect your first number without a card, and you only pay once it works.",
        },
        { p: "If it wasn't what you were looking for, it helps me to know that too. What could I do to make it easier for you to use?" },
      ],
    },
    "funnel-activated": {
      subject: "Your WhatsApp number is working",
      preheader: "Your number is set up and working.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "{{first_message}} Your number **{{phone}}** is set up and working." },
        { p: "You have 72 hours to keep setting things up, until **{{window_ends}}**." },
        { p: "To keep it running after that, the subscription is 5 € per month for this number, plus VAT. Eccos never charges per message." },
        { button: "Start subscription" },
        { p: "If you do not subscribe, nothing is deleted. Sending stops, and new messages are not passed on to your tool until you do." },
        { p: "Any question, reply to this email." },
      ],
    },
    "funnel-window-ending": {
      subject: "24 hours left to keep your number running",
      preheader: "Your setup window ends tomorrow.",
      blocks: [
        { p: "Hi {{name}}," },
        {
          p: "Your setup window ends tomorrow, **{{window_ends}}**. From then, Eccos stops sending and stops passing new messages on to your tool.",
        },
        { p: "New messages are still saved, you can still read them in Eccos, and your number stays registered with Meta." },
        { p: "To keep everything running, the subscription is 5 € per month, plus VAT." },
        { button: "Start subscription" },
        { p: "If something is stopping you, reply and tell me." },
      ],
    },
    "funnel-paused": {
      subject: "Your number is paused. Nothing is lost.",
      preheader: "Messages are still saved. Subscribe to resume.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "{{opening}}" },
        { list: "What stopped", items: ["Sending messages through Eccos.", "Passing new messages on to your tool."] },
        {
          list: "What still works",
          items: ["Every new message is saved.", "You can read everything in Eccos.", "Your number stays registered with Meta."],
        },
        { p: "When you subscribe (5 € per month, plus VAT), everything goes live again." },
        { button: "Start subscription" },
        { p: "After that, you choose whether to send the saved messages to your tool. Eccos never sends them on its own." },
        { p: "Any question, reply to this email." },
      ],
    },
    "funnel-activation-nudge": {
      subject: "Your number is connected. Want to see it work?",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "Your number {{phone}} is connected to Eccos, but no message has gone through it yet." },
        {
          p: "The quickest check takes a minute: [send a WhatsApp to your number and answer it from Eccos]({{url}}). When your reply arrives, it's working.",
          text: "The quickest check takes a minute: send a WhatsApp to your number and answer it from Eccos. When your reply arrives, it's working: {{url}}",
        },
        { p: "Stuck somewhere? Reply to this email and I'll help you myself." },
      ],
    },
    "funnel-alert": {
      subject: "Your WhatsApp number needs a look",
      preheader: "A short note about your number.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "{{situation}}" },
        { p: "{{action}}" },
        { button: "Open Eccos" },
        { p: "Stuck? Reply to this email and I'll help you myself." },
      ],
    },
    "funnel-cancelled": {
      subject: "Was anything missing from Eccos?",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "I saw you cancelled your subscription. Everything keeps working until the end of the period you already paid for." },
        { p: "I'd like to understand why a little better, so I can improve Eccos. Was anything missing, or hard to use?" },
        { p: "Any detail helps, even just a line 😄" },
      ],
    },
    "funnel-never-activated": {
      subject: "Your number pauses in 2 days. Can I help?",
      preheader: "Usually one small step is missing.",
      blocks: [
        { p: "Hi {{name}}," },
        {
          p: "You connected **{{phone}}** on {{connected_on}}, but no message has gone through Eccos yet. Usually one small step is missing.",
        },
        { p: "On **{{pauses_on}}** the number will be paused. Until then you can finish the setup. It takes a few minutes." },
        { button: "Finish the setup" },
        { p: "Or reply and tell me what you wanted to do with it. I'll point you to the right step." },
      ],
    },
  },
};
