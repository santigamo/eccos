import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import type { CreateWorkspaceCode, InvitationCode } from "../../lib/auth-codes";

/** Sign-in, sign-up, password reset, first-run workspace and the invitation screen. */
export const en = {
  brand: {
    eyebrow: "The official WhatsApp Cloud API",
    headline: ["Your numbers. Your server.", "Your rules."],
    pitch: "Automate WhatsApp on Meta's official API, on infrastructure you own. No middleman, no per-message markup.",
  },
  fields: { email: "Email", password: "Password", name: "Name", showPassword: "Show password", hidePassword: "Hide password" },
  validation: {
    enterEmail: "Enter your email",
    validEmail: "Enter a valid email address",
    enterPassword: "Enter your password",
    passwordShort: (min: number) => `Password must be at least ${min} characters`,
    enterName: "Enter your name",
    enterWorkspaceName: "Enter a workspace name",
  },

  /** What the console says for a Better Auth error code; the provider's own text never shows. */
  errors: {
    codes: {
      EMAIL_NOT_VERIFIED: "Verify your email address first, then sign in again.",
      INVALID_EMAIL_OR_PASSWORD: "Invalid email or password",
      INVALID_EMAIL: "Enter a valid email address",
      PASSWORD_TOO_SHORT: "That password is too short. Use at least 10 characters.",
      PASSWORD_TOO_LONG: "That password is too long.",
      INVALID_TOKEN: "That link is invalid or has expired. Request a new one.",
      TOKEN_EXPIRED: "That link is invalid or has expired. Request a new one.",
      ACCOUNT_NOT_LINKED: "Google has not verified this address. Sign in with your password instead.",
    } as Record<string, string>,
    rateLimited: "Too many attempts. Wait a few minutes, then try again.",
    /** A `?error=` the page arrived with, in a code it does not know. */
    generic: "Something went wrong. Please try again.",
    suppressed: "Email to this address is currently blocked. Use a different address.",
    undeliverable: "That email address cannot receive mail. Check it for typos and try again.",
  },

  google: {
    or: "or",
    continue: "Continue with Google",
    pending: "Opening Google…",
    failed: "Could not reach Google. Please try again.",
  },

  signIn: {
    tab: "Sign in · Eccos",
    title: "Sign in",
    tagline: "The self-hosted gateway for the official WhatsApp Cloud API.",
    submit: "Sign in",
    pending: "Signing in…",
    forgot: "Forgot password?",
    newToEccos: "New to Eccos",
    createAccount: "Create your account",
    failed: "Could not sign in",
    retry: "Could not sign in right now. Please try again.",
  },

  signUp: {
    tab: "Create your account · Eccos",
    title: "Create your account",
    intro: "You will need to verify your email before using Eccos.",
    submit: "Create account",
    pending: "Creating account…",
    haveAccount: "Already have an account?",
    signIn: "Sign in",
    failed: "Could not sign up",
    retry: "Could not sign up right now. Please try again.",
    sentTitle: "Check your inbox",
    sentBody: `We sent you a verification link. Open it to verify your address, then sign in — the link is valid for ${AUTH_LINK_EXPIRY.en}.`,
    sentTo: "Sent to",
    resend: "Resend verification email",
    resending: "Sending…",
    backToSignIn: "Back to sign in",
  },

  resend: {
    unreachable: "Could not reach Eccos. Check your connection and try again.",
    limited: "You have asked for this a few times. Wait a few minutes, then try again — the earlier links still work.",
    sent: "Verification email sent again. It can take a minute to arrive. If it never does, check the address above for a typo.",
  },

  forgot: {
    tabAsk: "Forgot password · Eccos",
    tabSent: "Check your inbox · Eccos",
    title: "Reset your password",
    heading: "Forgot your password?",
    intro: "Enter your account email and we will send a reset link.",
    submit: "Send reset link",
    pending: "Sending…",
    failed: "Could not start the reset",
    sentTitle: "Check your inbox",
    sentBody: `If that address exists in our system, a reset link is on its way and is valid for ${AUTH_LINK_EXPIRY.en}.`,
    youEntered: "You entered",
    backToSignIn: "Back to sign in",
  },

  reset: {
    tabAsk: "Set a new password · Eccos",
    tabDone: "Password updated · Eccos",
    title: "Set a new password",
    intro: "Choose a strong password for your account.",
    newPassword: "New password",
    confirmPassword: "Confirm password",
    mismatch: "Passwords do not match",
    submit: "Update password",
    pending: "Updating…",
    failed: "Could not reset the password",
    doneTitle: "Password updated",
    doneBody: "Your password has been changed. Sign in with the new one.",
    goToSignIn: "Go to sign in",
    expiredTitle: "Reset link expired",
    expiredBody: `That reset link is invalid or has expired. Request a new one — a link is valid for ${AUTH_LINK_EXPIRY.en}.`,
    missingTitle: "Missing reset token",
    missingBody: "This page needs the link from your reset email. Request a new one from the forgot-password page.",
    requestNew: "Request a new link",
  },

  workspace: {
    tab: "Create your workspace · Eccos",
    title: "Create your workspace",
    intro: "Name your workspace to get your own Eccos account and start connecting WhatsApp numbers.",
    nameLabel: "Workspace name",
    namePlaceholder: "Dunder Mifflin",
    submit: "Create workspace",
    pending: "Creating workspace…",
    errors: {
      retry: "Could not create the workspace right now. Please try again.",
      "signed-out": "Your session has expired. Sign in again to create a workspace.",
      "not-allowed": "This account cannot create a workspace.",
      limit: "This account has reached its workspace limit.",
    } satisfies Record<CreateWorkspaceCode, string>,
    newTitle: "New workspace",
    newKicker: "Workspaces",
    anotherTitle: "Create another workspace",
    anotherBody:
      "A workspace is a separate Eccos account with its own numbers, keys, and logs — nothing is shared with the one you are in now. You will be switched into the new workspace once it is created.",
  },

  invitation: {
    tab: "Accept invitation · Eccos",
    title: "Accept invitation",
    kicker: "Invitations",
    fallbackName: "the workspace",
    joinedTitle: (name: string) => `You already joined ${name}`,
    joinTitle: (name: string) => `Join ${name}`,
    joinedBody: "Your invitation was accepted. Open the workspace to continue.",
    joinBody: "Accepting adds you to this existing workspace and its resources. No new workspace is created.",
    retryTitle: "This invitation could not be loaded",
    retryBody: "The invitation was not checked. Try again in a moment.",
    closedTitle: "This invitation cannot be opened",
    noneTitle: "No invitation in this link",
    closedBody: "Open the link from your invitation email, signed in with the address it was sent to.",
    open: "Open workspace",
    opening: "Opening…",
    accept: "Accept invitation",
    accepting: "Accepting…",
    tryAgain: "Try again",
    signedInAs: "Signed in as",
    signOut: "Sign out",
    signingOut: "Signing out…",
    createInstead: "Create a workspace instead",
    /** Allowlisted by Better Auth error code, never the provider's own text. */
    errors: {
      retry: "Something went wrong with this invitation. Please try again.",
      "bad-link": "This link is incomplete. Open it again from your invitation email.",
      // One sentence for "not found", "expired" and "sent to someone else": telling them apart would confirm an id.
      unavailable:
        "This invitation is not available to the account you are signed in with. It may have expired or been sent to a different email address.",
      "no-longer-valid": "This invitation is no longer valid. Ask for a new one.",
      unverified: "Verify your email address, then open the invitation link again.",
      "members-full": "This workspace cannot take more members right now. Tell whoever invited you.",
      "signed-out": "Your session has expired. Sign in again to accept the invitation.",
      "sign-out-failed": "Could not sign out right now. Please try again.",
    } satisfies Record<InvitationCode | "sign-out-failed", string>,
  },
};

export type AuthCopy = typeof en;
