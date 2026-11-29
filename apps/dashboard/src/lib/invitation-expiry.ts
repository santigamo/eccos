import { type MembersCopy, en } from "../messages/members/en";

/** How long an invitation works. Feeds Better Auth's `invitationExpiresIn` and the copy that quotes it. */
export const INVITATION_LIFETIME_DAYS = 7;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** When an invitation stops working, in words; the exact time goes on the line under it. */
export function expiresIn(at: number, now: number, m: MembersCopy["expiry"] = en.expiry): string {
  const left = at - now;
  if (left <= 0) return m.expired;
  if (left >= DAY) return m.inDays(Math.round(left / DAY));
  if (left >= HOUR) return m.inHours(Math.round(left / HOUR));
  return m.inMinutes(Math.max(1, Math.round(left / MINUTE)));
}
