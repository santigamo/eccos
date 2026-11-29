import { plural } from "../../i18n/format";

/** Members and invitations: the /members page, its dialogs, and the invitation screen. */
export const en = {
  page: {
    title: "Members",
    kicker: "Workspace",
    invite: "Invite member",
    pending: "Pending invitations",
  },

  roles: { owner: "Owner", admin: "Admin", operator: "Operator", viewer: "Viewer" },
  roleLines: {
    admin: "Manages numbers, API keys, billing and members.",
    operator: "Reads and replies to conversations.",
    viewer: "Reads only.",
  },
  /** "Ana is an Admin." */
  roleSentence: (who: string, role: string) => `${who} is ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}.`,
  current: "Current",
  you: "You",
  noValue: "—",

  members: {
    member: "Member",
    role: "Role",
    joined: "Joined",
    actions: "Actions",
    actionsFor: (who: string) => `Actions for ${who}`,
    changeRole: "Change role",
    remove: "Remove",
  },

  invitations: {
    empty: "No pending invitations",
    emptyBody: (days: number) =>
      `An invitation emails a link to join this workspace with the role you choose. It works for ${plural("en", days, { one: `${days} day`, other: `${days} days` })}, for whoever signs in with that address.`,
    email: "Email",
    role: "Role",
    invitedBy: "Invited by",
    expires: "Expires",
    actions: "Actions",
    actionsFor: (email: string) => `Actions for the invitation to ${email}`,
    resend: "Resend",
    cancel: "Cancel invitation",
  },

  expiry: {
    expired: "Expired",
    inDays: (days: number) => `in ${plural("en", days, { one: `${days} day`, other: `${days} days` })}`,
    inHours: (hours: number) => `in ${hours} h`,
    inMinutes: (minutes: number) => `in ${minutes} min`,
  },

  invite: {
    title: "Invite member",
    description: (days: number) =>
      `They get an email with a link to join this workspace. It works for ${plural("en", days, { one: `${days} day`, other: `${days} days` })}.`,
    email: "Email",
    emailPlaceholder: "name@company.com",
    emailProblem: "Enter a full email address, like name@company.com.",
    role: "Role",
    send: "Send invitation",
    sending: "Sending…",
  },

  changeRole: {
    title: "Change role",
    newRole: "New role",
    save: "Change role",
    saving: "Saving…",
    cancel: "Cancel",
    /** What the move costs; null when it costs nothing worth saying. */
    fromAdmin: "They stop managing numbers, API keys, billing and members, and the connection link they made stops working.",
    toAdmin: "They will manage numbers, API keys, billing and members.",
  },

  remove: {
    title: (who: string) => `Remove ${who}?`,
    lines: {
      access: "Their access ends on their next request.",
      keys: "API keys they created keep working. Revoke them in API keys if they should stop.",
      invitations: "Invitations they sent that are still pending are cancelled.",
      link: "The connection link they made stops working.",
    },
    confirm: "Remove member",
    removing: "Removing…",
    cancel: "Cancel",
  },

  /** Words for the codes the members functions return, never the provider's own text. */
  errors: {
    retry: "Could not update the workspace members right now. Please try again.",
    signedOut: "Your session has expired. Sign in again to manage members.",
    askToManage: "Ask an owner or admin of this workspace to manage members.",
    memberGone: "This person is no longer a member of this workspace. Reload to see the current list.",
    invitationGone: "This invitation is no longer pending. Reload to see the current list.",
    ownerProtected: "Only an owner can change or remove another owner.",
    lastOwner: "A workspace keeps its owner, who cannot be removed or demoted. To transfer ownership, contact support.",
    roleNotOffered: "This invitation's role can no longer be given. Cancel it and invite again.",
    rateLimited: "You have sent a lot of invitations in the last hour. Try again later.",
    alreadyMember: "This person is already a member of this workspace.",
    alreadyInvited: "This address already has a pending invitation. Resend it from the list below.",
    invitationLimit: "This workspace has too many pending invitations. Cancel some first.",
    membershipLimit: "This workspace cannot take more members.",
  },

  /** The screen a person lands on from an invitation email. */
  accept: {
    documentTitle: "Accept invitation · Eccos",
    title: "Accept invitation",
    kicker: "Invitations",
    fallbackName: "the workspace",
    joinedTitle: (name: string) => `You already joined ${name}`,
    joinTitle: (name: string) => `Join ${name}`,
    joinedBody: "Your invitation was accepted. Open the workspace to continue.",
    joinBody: "Accepting adds you to this existing workspace and its resources. No new workspace is created.",
    retryTitle: "This invitation could not be loaded",
    retryBody: "The invitation was not checked. Try again in a moment.",
    unavailableTitle: "This invitation cannot be opened",
    missingTitle: "No invitation in this link",
    openLink: "Open the link from your invitation email, signed in with the address it was sent to.",
    open: "Open workspace",
    opening: "Opening…",
    accept: "Accept invitation",
    accepting: "Accepting…",
    tryAgain: "Try again",
    signedInAs: "Signed in as",
    signOut: "Sign out",
    signingOut: "Signing out…",
    createInstead: "Create a workspace instead",
    errors: {
      retry: "Something went wrong with this invitation. Please try again.",
      badLink: "This link is incomplete. Open it again from your invitation email.",
      unavailable:
        "This invitation is not available to the account you are signed in with. It may have expired or been sent to a different email address.",
      noLongerValid: "This invitation is no longer valid. Ask for a new one.",
      unverified: "Verify your email address, then open the invitation link again.",
      membershipLimit: "This workspace cannot take more members right now. Tell whoever invited you.",
      signedOut: "Your session has expired. Sign in again to accept the invitation.",
      signOutRetry: "Could not sign out right now. Please try again.",
    },
  },
};

export type MembersCopy = typeof en;
