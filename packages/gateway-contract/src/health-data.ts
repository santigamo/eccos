/** The longest conversation window a workspace that handles health data may keep, in days. */
export const HEALTH_DATA_MAX_DAYS = 90;

/** The windows the console offers it, the recommended one first. */
export const HEALTH_DATA_WINDOWS = [30, 60, 90] as const;

/** The whole message of the error the gateway throws when a change would keep history longer than that. */
export const HEALTH_DATA_LIMIT = "health_data_retention_limit";

export interface HealthDataState {
  /** Some number of an active WABA is in WhatsApp's health category, as Meta last said. */
  healthNumber: boolean;
  /** Whether the workspace handles health data regularly, by whom and when; null until an owner answers. */
  answer: { handles: boolean; userId: string; at: number } | null;
  /** Answering yes needs a shorter window now: history is kept, for longer than the limit. */
  needsWindow: boolean;
}

export interface HealthDataAnswer {
  handles: boolean;
  userId: string;
  /** The window a yes sets when the stored one is over the limit; otherwise the window stays as it is. */
  retentionDays: number | null;
}
