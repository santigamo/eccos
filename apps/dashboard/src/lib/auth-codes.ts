/**
 * What the invitation and workspace-creation server functions answer with:
 * a code, never a sentence. The words live in `messages/auth`, in the active
 * language. Allowlisted by Better Auth error code (`organizations.ts` maps a
 * thrown error to one of these); the provider's own text never reaches the page.
 */

export type InvitationCode =
  | "retry"
  | "bad-link"
  | "unavailable"
  | "no-longer-valid"
  | "unverified"
  | "members-full"
  | "signed-out";

// One code for "not found", "expired" and "sent to someone else": telling
// them apart would confirm an invitation id to an account it was not sent to.
export const INVITATION_CODES: Record<string, InvitationCode> = {
  INVITATION_NOT_FOUND: "unavailable",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "unavailable",
  // Only reachable by the invited identity, so it says nothing to anyone else.
  ORGANIZATION_NOT_FOUND: "no-longer-valid",
  INVITER_IS_NO_LONGER_A_MEMBER_OF_THE_ORGANIZATION: "no-longer-valid",
  EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION: "unverified",
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION: "unverified",
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "members-full",
};

export type CreateWorkspaceCode = "retry" | "signed-out" | "not-allowed" | "limit";

/** The allowlisted Better Auth conditions and the code each one earns. */
export const CREATE_WORKSPACE_CODES: Record<string, CreateWorkspaceCode> = {
  UNAUTHORIZED: "signed-out",
  YOU_ARE_NOT_ALLOWED_TO_CREATE_A_NEW_ORGANIZATION: "not-allowed",
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS: "limit",
};
