import type { CoexistenceSyncStatus, SendState, WabaOnboardingType } from "./index";

/** Meta's code and subcode for a Graph error, never its message. */
export interface CopilotErrorCode {
  code: number | null;
  subcode: number | null;
}

/** A field Meta returned, or the codes of its refusal. */
export type CopilotRead<T> = { value: T } | { error: CopilotErrorCode & { status: number } };

/** One `health_status` entity: the WABA, the number, the business or this deployment's app. */
export interface CopilotHealthEntity {
  entityType: string;
  canSendMessage: string | null;
  errors: CopilotErrorCode[];
}

export interface CopilotHealth {
  canSendMessage: string | null;
  entities: CopilotHealthEntity[];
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
 * support model: no Meta free text, no Facebook user or asset ids, no phone number, no recipients.
 * A Meta enum that does not look like a code reads as null.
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
    fundingPresent: CopilotRead<boolean>;
    /** No funding on the WABA and a `#10` refusal seen: Meta's credit line is the expected cause. */
    creditLineSuspect: boolean;
    owner: CopilotRead<{ id: string; name: string | null } | null>;
    /** Managed on behalf of another business rather than owned by the customer. */
    onBehalfOf: CopilotRead<boolean>;
    health: CopilotRead<CopilotHealth | null>;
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
    health: CopilotRead<CopilotHealth | null>;
  } | null;
  send: { state: SendState; recentErrors: CopilotSendError[] };
  coexistence: {
    onboardingType: WabaOnboardingType;
    verifiedOnboardingType: WabaOnboardingType | null;
    status: CoexistenceSyncStatus;
    deadlineAt: number | null;
    contacts: CopilotSyncCode;
    history: CopilotSyncCode;
  };
}
