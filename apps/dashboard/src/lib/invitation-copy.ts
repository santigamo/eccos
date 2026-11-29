import type { MembersCopy } from "../messages/members/en";

/**
 * What the invitation screen may say about a failure. Allowlisted by Better
 * Auth error code (`organizations.ts` maps a thrown error to one of these
 * keys); the provider's own text never reaches the page, and the screen words
 * the key in the active language (`messages/members`, `accept.errors`).
 */
export type InvitationErrorKey = keyof MembersCopy["accept"]["errors"];

// One key for "not found", "expired" and "sent to someone else": telling
// them apart would confirm an invitation id to an account it was not sent to.
// "No longer valid" is only reachable by the invited identity, so it says
// nothing to anyone else.
export const INVITATION_COPY: Record<string, InvitationErrorKey> = {
  INVITATION_NOT_FOUND: "unavailable",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "unavailable",
  ORGANIZATION_NOT_FOUND: "noLongerValid",
  INVITER_IS_NO_LONGER_A_MEMBER_OF_THE_ORGANIZATION: "noLongerValid",
  EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION: "unverified",
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION: "unverified",
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "membershipLimit",
};
