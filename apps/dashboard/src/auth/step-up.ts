/**
 * Step-up policy for the sensitive rows of the capability matrix (contract
 * §4/§8): a user with TOTP enrolled proved it inside the window. Two-factor is
 * optional: a user without it is never refused.
 *
 * Freshness is `session.stepUpAt`, stamped only when a session is minted by a
 * second-factor verification (`step-up-guard.ts`). It is never the session's
 * age: Better Auth mints sessions on password-only endpoints too.
 */

import type { StepUpReason } from "@eccos/auth-baseline/step-up";
import type { Auth } from "./auth";
import type { GatewayAction } from "./permissions";
import { getSessionOnce } from "./request-memo";
import { UnauthorizedError } from "./session";
import { ForbiddenError } from "./tenant";

export const STEP_UP_WINDOW_SECONDS = 60 * 15;

/**
 * The step-up rows of the capability matrix, each with the role action it
 * also needs. A server function names its row; nothing else decides step-up.
 */
export const STEP_UP_ROWS = {
  "connect-link": "administer",
  "conversation-retention": "administer",
  /** Relay-only storage on or off: turning it on deletes every conversation, so only the owner may. */
  "storage-mode": "erase",
  /** Whether the workspace handles health data: a yes can delete history and a no lifts its limit, so only the owner may. */
  "health-data": "erase",
  resubscribe: "configure",
  "remove-number": "administer",
  /** Changing or removing the account's forwarding target; setting the first one is plain `configure`. */
  "forwarding-target": "configure",
  /** Changing or removing a platform's return origin; setting the first one is plain `configure`. */
  "return-origin": "configure",
} as const satisfies Record<string, GatewayAction>;

export type StepUpRow = keyof typeof STEP_UP_ROWS;

/** What a server function asks for: a plain role action, or a step-up row. */
export type Grant = GatewayAction | StepUpRow;

export function isStepUpRow(grant: Grant): grant is StepUpRow {
  return Object.hasOwn(STEP_UP_ROWS, grant);
}

interface StepUpSession {
  user?: Record<string, unknown>;
  session?: Record<string, unknown>;
}

const MESSAGES: Record<StepUpReason, string> = {
  "reauth-required": "this action needs your two-factor code from the last 15 minutes",
};

/** When this session's step-up runs out, as epoch ms; 0 for one that never proved a factor. */
export function stepUpDeadline(session: StepUpSession): number {
  const stamp = session.session?.stepUpAt;
  const verifiedAt =
    stamp instanceof Date || typeof stamp === "string" || typeof stamp === "number"
      ? new Date(stamp).getTime()
      : Number.NaN;
  return Number.isNaN(verifiedAt) ? 0 : verifiedAt + STEP_UP_WINDOW_SECONDS * 1000;
}

/** Why this session may not perform a sensitive action, or null when it may. */
export function stepUpRefusal(session: StepUpSession, now = Date.now()): StepUpReason | null {
  if (!session.user?.twoFactorEnabled) return null;
  return now < stepUpDeadline(session) ? null : "reauth-required";
}

export function stepUpMessage(reason: StepUpReason): string {
  return MESSAGES[reason];
}

export async function requireStepUp(auth: Auth, headers: Headers): Promise<void> {
  const session = await getSessionOnce(auth, headers);
  if (!session?.session || !session.user) throw new UnauthorizedError();
  const refusal = stepUpRefusal(session);
  if (refusal) throw new ForbiddenError(stepUpMessage(refusal), refusal);
}
