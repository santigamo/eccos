import { plural } from "../../i18n/format";

/** /settings: the workspace, conversation history, two-factor authentication and the step-up sheet. */
export const en = {
  page: { title: "Settings", kicker: "Configuration" },

  adminOnly: {
    title: "Managed by an owner or admin",
    detail: (billing: boolean) =>
      `An owner or admin of this workspace manages ${billing ? "billing and conversation history" : "conversation history"}.`,
  },

  workspace: {
    title: "Workspace",
    description: "Your numbers, keys and logs belong to this workspace. Support asks for its account ID.",
    name: "Name",
    rename: "Rename",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    accountId: "Account ID",
    yourRole: "Your role",
    renameRetry: "Could not rename the workspace right now. Please try again.",
    copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
  },

  retention: {
    title: "Conversation history",
    description:
      "How long Eccos keeps conversations and contacts. The short buffer used for forwarding is separate and is not affected.",
    label: "Keep conversations",
    forever: "Keep forever",
    afterDays: (days: number) => `Delete after ${plural("en", days, { one: `${days} day`, other: `${days} days` })}`,
    olderDeleted: "Older conversations and contacts are deleted for every number in this workspace.",
    save: "Save",
    saving: "Saving…",
  },

  twoFactor: {
    title: "Two-factor authentication",
    description:
      "A code from an authenticator app at sign-in. Connecting numbers, API keys, members and webhook settings require it.",
    on: "On",
    onBody: "Sign-ins to this account ask for a code from your authenticator app.",
    emailCode: "Code from your email",
    emailHint: "We sent a code to your email address. It works once, for 10 minutes.",
    password: "Your password",
    continue: "Continue",
    starting: "Starting…",
    emailMe: "Email me a code",
    sending: "Sending…",
    sendNew: "Send a new code",
    invalidPassword: "That password is not right.",
    codeJustSent: "A code was sent less than a minute ago. Check your email, or wait and try again.",
    codeRequired: "That code is not right or has expired. Send a new one.",
    couldNotSend: "Could not send the code right now. Please try again.",
    couldNotStart: "Could not start the setup right now. Your code is still good: try again.",
    qr: "QR code for your authenticator app",
    scan: "Scan the code with an authenticator app, or enter this key by hand.",
    backupTitle: "Backup codes",
    backupWarning:
      "Two-factor authentication is on. Save these now: each code signs you in once if you lose your authenticator, and you won't see them again.",
    copy: "Copy",
    copied: "Copied",
    done: "Done",
    copyFailed: "The browser refused to copy. Select the codes above and copy them by hand.",
    saveCodes: "Save your backup codes",
    saveCodesBody: "Two-factor authentication is on. What you were doing continues once these are saved.",
  },

  stepUp: {
    "totp-required": {
      title: "Set up two-factor authentication",
      prompt:
        "The action you started needs it. Set it up here and the action continues; the page behind stays as you left it.",
    },
    "reauth-required": {
      title: "Confirm it's you",
      prompt:
        "The action you started needs your two-factor code again. It continues once you confirm; the page behind stays as you left it.",
    },
    unavailable: "Could not verify the code right now. Please try again.",
    locked: (minutes?: number) =>
      `Too many wrong codes. Wait ${minutes === undefined ? "a few minutes" : plural("en", minutes, { one: `${minutes} minute`, other: `${minutes} minutes` })}, then try again.`,
    signedOut: "This session is no longer signed in. Reload the page and sign in.",
    used: "That code was already used. Wait for your authenticator to show a new one.",
    notEnrolled: "Two-factor authentication is not set up on this account yet. Finish it under Settings.",
    invalidCode: "That code did not match. Check it and try again.",
  },
};

export type SettingsCopy = typeof en;
