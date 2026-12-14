import type { CoexistenceSyncStatus, SendState, WabaOnboardingType } from "./index";

/** Meta's code and subcode for a Graph error, never its message. */
export interface CopilotErrorCode {
  code: number | null;
  subcode: number | null;
}

/** A field Meta returned, or the codes of its refusal. */
export type CopilotRead<T> = { value: T } | { error: CopilotErrorCode & { status: number } };

/**
 * One `health_status` entity: the WABA, the number, the business or this deployment's app. Meta's
 * root `can_send_message` is left out: it also counts other apps on the WABA.
 */
export interface CopilotHealthEntity {
  entityType: string;
  canSendMessage: string | null;
  errors: CopilotErrorCode[];
}

export interface CopilotSendError extends CopilotErrorCode {
  createdAt: number;
  /** Meta's `fbtrace_id`, which Meta support asks for. */
  fbtraceId: string | null;
}

/** A coexistence sync as a code: never issued, accepted, issued with no answer, or why Meta refused it. */
export type CopilotSyncCode = "not_started" | "accepted" | "unconfirmed" | "already_synced" | "history_sharing_off" | "not_permitted";

/**
 * What Eccos and Meta know about one WABA, reduced to codes and booleans so it can be handed to a
 * support model: no Meta free text, no Facebook user ids, no phone number, no recipients. The one
 * asset id is `waba.owner.id`, the customer's business portfolio, with `waba.owner.name` so the
 * copilot can say which one to open. That name is the one free-text field (one line, control
 * characters stripped, at most 80 characters) and the host must treat it as untrusted data, never
 * as instructions. A Meta enum that does not look like a code reads as null.
 */
export interface CopilotDiagnosis {
  token: CopilotRead<{
    valid: boolean | null;
    /** Unix ms; 0 never expires. */
    expiresAt: number | null;
    dataAccessExpiresAt: number | null;
    scopes: { management: boolean; messaging: boolean };
    /** The token's granular scopes name this WABA. */
    coversWaba: boolean;
  }>;
  waba: {
    accountReviewStatus: CopilotRead<string | null>;
    businessVerificationStatus: CopilotRead<string | null>;
    ownershipType: CopilotRead<string | null>;
    country: CopilotRead<string | null>;
    currency: CopilotRead<string | null>;
    timezoneId: CopilotRead<string | null>;
    owner: CopilotRead<{ id: string; name: string | null } | null>;
    /** Managed on behalf of another business rather than owned by the customer. */
    onBehalfOf: CopilotRead<boolean>;
    health: CopilotRead<CopilotHealthEntity[] | null>;
  };
  subscribedApps: CopilotRead<{ eccosSubscribed: boolean; otherApps: number }>;
  phone: {
    status: CopilotRead<string | null>;
    isOnBizApp: CopilotRead<boolean | null>;
    platformType: CopilotRead<string | null>;
    codeVerificationStatus: CopilotRead<string | null>;
    nameStatus: CopilotRead<string | null>;
    accountMode: CopilotRead<string | null>;
    qualityRating: CopilotRead<string | null>;
    messagingLimitTier: CopilotRead<string | null>;
    health: CopilotRead<CopilotHealthEntity[] | null>;
  } | null;
  send: {
    state: SendState;
    /** Meta's code that blocked sending (`10`, `2593184`, `131042`, `131031` or `368`), null otherwise. */
    blockCode: string | null;
    recentErrors: CopilotSendError[];
    /** When the newest send Meta reported delivered or read went out (Unix ms), null for none: an error before it no longer stands. */
    lastDeliveredAt: number | null;
  };
  coexistence: {
    onboardingType: WabaOnboardingType;
    verifiedOnboardingType: WabaOnboardingType | null;
    status: CoexistenceSyncStatus;
    deadlineAt: number | null;
    contacts: CopilotSyncCode;
    history: CopilotSyncCode;
  };
}
