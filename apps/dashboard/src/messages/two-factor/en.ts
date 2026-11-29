import type { StepUpReason } from "@eccos/auth-baseline/step-up";

/** Two-factor authentication: the code form, its errors, Settings enrollment, backup codes and the step-up sheet. */
export const en = {
  code: {
    appHint: "Enter the 6-digit code from your authenticator app.",
    backupHint: "Enter one of the backup codes you saved when you set up two-factor authentication. Each works once.",
    codeLabel: "Code",
    backupLabel: "Backup code",
    verify: "Verify",
    verifying: "Verifying…",
    turnOn: "Turn on",
    useApp: "Use the authenticator app",
    useBackup: "Use a backup code",
  },

  /** What the console says for a refusal; the provider's own text never shows. */
  errors: {
    unavailable: "Could not verify the code right now. Please try again.",
    /** `minutes` is the server's own wait, when it said. */
    locked: (minutes?: number) =>
      `Too many wrong codes. Wait ${minutes === undefined ? "a few minutes" : minutes === 1 ? "1 minute" : `${minutes} minutes`}, then try again.`,
    wrongPassword: "That password is not right.",
    expired: "This sign-in expired. Start again with your password.",
    wrongCode: "That code did not match. Check it and try again.",
    signedOut: "This session is no longer signed in. Reload the page and sign in.",
    used: "That code was already used. Wait for your authenticator to show a new one.",
    notEnrolled: "Two-factor authentication is not set up on this account yet. Finish it under Settings.",
    emailCodeJustSent: "A code was sent less than a minute ago. Check your email, or wait and try again.",
    emailCodeWrong: "That code is not right or has expired. Send a new one.",
    sendFailed: "Could not send the code right now. Please try again.",
    startFailed: "Could not start the setup right now. Your code is still good: try again.",
  },

  signIn: { title: "Two-factor code", startAgain: "Start again" },

  panel: {
    title: "Two-factor authentication",
    description: "A code from an authenticator app at sign-in. Connecting numbers, API keys, members and webhook settings require it.",
    on: "On",
    onNote: "Sign-ins to this account ask for a code from your authenticator app.",
  },

  setup: {
    password: "Your password",
    emailCode: "Code from your email",
    emailHint: "We sent a code to your email address. It works once, for 10 minutes.",
    emailMe: "Email me a code",
    sending: "Sending…",
    continue: "Continue",
    starting: "Starting…",
    sendNew: "Send a new code",
    qr: "QR code for your authenticator app",
    scan: "Scan the code with an authenticator app, or enter this key by hand.",
  },

  backup: {
    title: "Backup codes",
    sheetTitle: "Save your backup codes",
    sheetDescription: "Two-factor authentication is on. What you were doing continues once these are saved.",
    note: "Two-factor authentication is on. Save these now: each code signs you in once if you lose your authenticator, and you won't see them again.",
    copy: "Copy",
    copied: "Copied",
    done: "Done",
    copyFailed: "The browser refused to copy. Select the codes above and copy them by hand.",
  },

  /** A sensitive action refused for step-up: the sheet's title (also the button that opens it) and what it asks. */
  stepUp: {
    "totp-required": {
      title: "Set up two-factor authentication",
      prompt: "The action you started needs it. Set it up here and the action continues; the page behind stays as you left it.",
    },
    "reauth-required": {
      title: "Confirm it's you",
      prompt:
        "The action you started needs your two-factor code again. It continues once you confirm; the page behind stays as you left it.",
    },
  } satisfies Record<StepUpReason, { title: string; prompt: string }>,
};

export type TwoFactorCopy = typeof en;
