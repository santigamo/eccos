import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import { INVITATION_LIFETIME_DAYS } from "../../lib/invitation-expiry";

/**
 * One piece of an email, in order. `{{name}}` is a provider placeholder, `**x**` is bold and
 * `[label]({{url}})` an inline link. A paragraph's `text` is the plain-text part's own wording
 * when it differs from the HTML's.
 */
export type Block = { p: string; text?: string } | { list: string; items: string[] } | { button: string } | { code: string };

/** A template's words: the subject, the line mail apps show beside it, and the body. */
export interface TemplateCopy {
  subject: string;
  /** The line mail apps show beside the subject; a personal note has none. */
  preheader?: string;
  blocks: Block[];
}

export type MailTemplateKey =
  | "verify-email"
  | "reset-password"
  | "invite-member"
  | "two-factor-code"
  | "two-factor-changed"
  | "funnel-recovery"
  | "funnel-activated"
  | "funnel-window-ending"
  | "funnel-paused"
  | "funnel-never-activated";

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
  };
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
      },
    },
  },

  templates: {
    "verify-email": {
      subject: "Verify your email for Eccos",
      preheader: "Confirm your address to finish creating your account.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "Confirm your email address to finish creating your Eccos account." },
        { button: "Verify email" },
        { p: `The link is valid for ${AUTH_LINK_EXPIRY.en}. If you did not create an account, you can ignore this email.` },
      ],
    },
    "reset-password": {
      subject: "Reset your Eccos password",
      preheader: "Use this link to choose a new password.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "We received a request to reset the password of your Eccos account." },
        { button: "Reset password" },
        { p: `The link is valid for ${AUTH_LINK_EXPIRY.en}. If you did not ask for this, ignore this email: your password stays as it is.` },
      ],
    },
    "invite-member": {
      subject: "{{inviter_name}} invited you to {{workspace}} on Eccos",
      preheader: "Accept the invitation to join the workspace.",
      blocks: [
        { p: "Hi," },
        { p: "{{inviter_name}} ({{inviter_email}}) invited you to join **{{workspace}}** on Eccos." },
        { button: "Accept invitation" },
        {
          p: `Sign in, or create an account with this email address, to accept. The invitation works for ${INVITATION_LIFETIME_DAYS} days.`,
        },
      ],
    },
    "two-factor-code": {
      subject: "Your Eccos verification code",
      preheader: "Use this code to turn on two-factor authentication.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "Use this code to set up two-factor authentication on your Eccos account:" },
        { code: "{{code}}" },
        { p: "It works once and expires in 10 minutes. If you did not ask for it, ignore this email." },
      ],
    },
    "two-factor-changed": {
      subject: "Two-factor authentication changed on your Eccos account",
      preheader: "A change was made to your second factor.",
      blocks: [
        { p: "Hi {{name}}," },
        { p: "{{change}}" },
        { p: "If this was you, there is nothing else to do. If it was not, reset your password now and reply to this email." },
      ],
    },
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
