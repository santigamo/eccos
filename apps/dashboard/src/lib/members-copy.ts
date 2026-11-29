import type { MembersCopy } from "../messages/members/en";

/**
 * What the Members screen may say about a failure. Allowlisted by error code
 * (`members.ts` maps a thrown error to one of these keys); the provider's own
 * text never reaches the page, and neither does a sentence: the screen words
 * the key in the active language (`messages/members`).
 */
export type MembersErrorKey = keyof MembersCopy["errors"];

/** Codes the members module raises itself, before Better Auth is asked. */
export const OWNER_PROTECTED = "OWNER_PROTECTED";
export const LAST_OWNER = "LAST_OWNER";
export const INVITATION_RATE_LIMITED = "INVITATION_RATE_LIMITED";
export const ROLE_NOT_OFFERED = "ROLE_NOT_OFFERED";

// One key for "not found" and "in another workspace": telling them apart
// would confirm that an id exists somewhere else.
export const MEMBERS_COPY: Record<string, MembersErrorKey> = {
  UNAUTHORIZED: "signedOut",
  [OWNER_PROTECTED]: "ownerProtected",
  [LAST_OWNER]: "lastOwner",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: "lastOwner",
  [ROLE_NOT_OFFERED]: "roleNotOffered",
  [INVITATION_RATE_LIMITED]: "rateLimited",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "alreadyMember",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "alreadyInvited",
  INVITATION_LIMIT_REACHED: "invitationLimit",
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "membershipLimit",
  MEMBER_NOT_FOUND: "memberGone",
  INVITATION_NOT_FOUND: "invitationGone",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION: "askToManage",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE: "askToManage",
  YOU_ARE_NOT_ALLOWED_TO_CANCEL_THIS_INVITATION: "askToManage",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER: "askToManage",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER: "askToManage",
};
