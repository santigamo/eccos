import type { MembersFailure } from "../members";
import type { ErrorCopy } from "../messages/errors/en";
import type { MembersCopy } from "../messages/members/en";
import { failureCopy } from "./failure";

/** What a refused members write says, in the active language. */
export function membersError(result: MembersFailure, m: MembersCopy["errors"], failure: ErrorCopy["failure"]): string {
  return result.error === "failure" && result.failure ? failureCopy(result.failure, failure).detail : m[result.error === "failure" ? "retry" : result.error];
}
