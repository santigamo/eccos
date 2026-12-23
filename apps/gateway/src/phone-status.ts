import type { PhoneQualityRead } from "./phone-quality";

// Each registered number's Cloud API status, from the same Graph read as its quality
// (`phone-quality.ts`). Two dropped readings in a row confirm that the number fell off the Cloud
// API (a lapsed coexistence). The WABA is marked `coexistence_lapsed` only when every number did.

export const PHONE_DISCONNECT_STREAK = 2;
/** Readings further apart than this are not "in a row", and a drop waits this long at most while others drop too. */
export const DROP_WINDOW_MS = 6 * 3600_000;

export const PHONE_STATUS_COLUMNS = {
  phone_status: "TEXT",
  platform_type: "TEXT",
  is_on_biz_app: "INTEGER",
  phone_status_updated_at: "INTEGER",
  phone_disconnected_streak: "INTEGER NOT NULL DEFAULT 0",
  /** The first reading of the current drop. */
  phone_dropped_at: "INTEGER",
} as const;

export type PhoneStatusVerdict = "dropped" | "connected" | "other" | "unknown";

/** `held`: a number's drop would be confirmed now, but another WABA's began within the window. */
export type PhoneStatusWabaOutcome = { status: "all_dropped" | "has_connected" | null; held: boolean };

/**
 * - `dropped`: `DISCONNECTED` and `ON_PREMISE` on a number the WhatsApp Business app still holds, what
 *   Meta answers for a lapsed coexistence. It stops sends, so one signal alone is not enough.
 * - `connected`: `CONNECTED` and `CLOUD_API`, the only reading that brings a lapsed WABA back.
 * - `other`: any other whole reading. It ends a drop.
 * - `unknown`: Meta left out what decides it. It changes nothing.
 */
export function classifyPhoneStatus({ status, platformType, isOnBizApp }: Pick<PhoneQualityRead, "status" | "platformType" | "isOnBizApp">): PhoneStatusVerdict {
  if (!status || !platformType) return "unknown";
  if (status === "CONNECTED" && platformType === "CLOUD_API") return "connected";
  if (status !== "DISCONNECTED" || platformType !== "ON_PREMISE") return "other";
  return isOnBizApp === true ? "dropped" : isOnBizApp === false ? "other" : "unknown";
}

/** Stores one read of the WABA's registered numbers and says what it means for the WABA. */
export function storePhoneStatus(sql: SqlStorage, wabaId: string, read: PhoneQualityRead[], now: number): PhoneStatusWabaOutcome {
  const since = now - DROP_WINDOW_MS;
  // Several customers dropping within hours is more likely Meta than them: nobody is stopped until it
  // has lasted the whole window. The daily checks are spread out, so this looks at the clock, not at one run.
  const othersDropping =
    sql.exec("SELECT 1 FROM phones WHERE waba_id != ? AND phone_dropped_at > ? LIMIT 1", wabaId, since).toArray().length > 0;
  let connected = false;
  let held = false;
  for (const phone of read) {
    const verdict = classifyPhoneStatus(phone);
    if (verdict === "unknown") continue;
    const row = sql
      .exec(
        "SELECT phone_disconnected_streak AS streak, phone_status_updated_at AS at, phone_dropped_at AS dropped FROM phones WHERE waba_id = ? AND phone_number_id = ?",
        wabaId,
        phone.phoneNumberId,
      )
      .toArray()[0];
    if (!row) continue;
    let streak = 0;
    let droppedAt: number | null = null;
    if (verdict === "dropped") {
      const before = Number(row.streak);
      const inARow = before >= PHONE_DISCONNECT_STREAK || (before === 1 && Number(row.at) > since);
      droppedAt = inARow ? Number(row.dropped) : now;
      const wait = before === 1 && inARow && othersDropping && droppedAt > since;
      held ||= wait;
      streak = !inARow || wait ? 1 : PHONE_DISCONNECT_STREAK;
    }
    connected ||= verdict === "connected";
    sql.exec(
      `UPDATE phones SET phone_status = ?, platform_type = ?, is_on_biz_app = COALESCE(?, is_on_biz_app),
         phone_status_updated_at = ?, phone_disconnected_streak = ?, phone_dropped_at = ?
       WHERE waba_id = ? AND phone_number_id = ?`,
      phone.status ?? null,
      phone.platformType ?? null,
      typeof phone.isOnBizApp === "boolean" ? Number(phone.isOnBizApp) : null,
      now,
      streak,
      droppedAt,
      wabaId,
      phone.phoneNumberId,
    );
  }
  if (connected) return { status: "has_connected", held };
  const rows = sql.exec("SELECT phone_disconnected_streak AS streak FROM phones WHERE waba_id = ?", wabaId).toArray();
  const allDropped = rows.length > 0 && rows.every((row) => Number(row.streak) >= PHONE_DISCONNECT_STREAK);
  return { status: allDropped ? "all_dropped" : null, held };
}

/** True when at least one registered phone of the WABA is confirmed dropped off the Cloud API. */
export function hasDisconnectedPhone(sql: SqlStorage, wabaId: string): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM phones WHERE waba_id = ? AND phone_disconnected_streak >= ? LIMIT 1",
        wabaId,
        PHONE_DISCONNECT_STREAK,
      )
      .toArray().length > 0
  );
}

/** True while a drop waits for its second reading: read it again soon. */
export function hasPendingPhoneDisconnect(sql: SqlStorage, wabaId: string, now: number): boolean {
  return (
    sql
      .exec("SELECT 1 FROM phones WHERE waba_id = ? AND phone_disconnected_streak = 1 AND phone_status_updated_at > ? LIMIT 1", wabaId, now - DROP_WINDOW_MS)
      .toArray().length > 0
  );
}

/** First registered phone confirmed dropped, else null. Used to name the affected number in alerts. */
export function firstDisconnectedPhone(
  sql: SqlStorage,
  wabaId: string,
): { phone_number_id: string; display_phone_number: string } | undefined {
  return sql
    .exec(
      `SELECT phone_number_id, display_phone_number FROM phones
       WHERE waba_id = ? AND phone_disconnected_streak >= ? ORDER BY phone_number_id LIMIT 1`,
      wabaId,
      PHONE_DISCONNECT_STREAK,
    )
    .toArray()[0] as { phone_number_id: string; display_phone_number: string } | undefined;
}

/** Clears stored phone status and drop streak on re-registration or manual re-check. */
export function resetPhoneStatus(sql: SqlStorage, wabaId: string): void {
  sql.exec(
    `UPDATE phones
     SET phone_status = NULL,
         platform_type = NULL,
         is_on_biz_app = NULL,
         phone_status_updated_at = NULL,
         phone_disconnected_streak = 0,
         phone_dropped_at = NULL
     WHERE waba_id = ?`,
    wabaId,
  );
}
