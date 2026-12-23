import type { PhoneQualityRead } from "./phone-quality";

// Tracks each registered phone's Cloud API status from the same Graph `phone_numbers` read as
// `phone-quality.ts` (no extra Graph call). Two consecutive dropped readings confirm that the
// number fell off the Cloud API (e.g. WhatsApp Business app coexistence lapsed); missing or null
// values are ignored. A WABA is marked `coexistence_lapsed` only when every registered phone is
// confirmed dropped, and reactivates once any phone returns to CONNECTED/CLOUD_API.

export const PHONE_DISCONNECT_STREAK = 2;

export const PHONE_STATUS_COLUMNS = {
  phone_status: "TEXT",
  platform_type: "TEXT",
  is_on_biz_app: "INTEGER",
  phone_status_updated_at: "INTEGER",
  phone_disconnected_streak: "INTEGER NOT NULL DEFAULT 0",
} as const;

export type PhoneStatusVerdict = "disconnected" | "connected" | "ignored";

export type PhoneStatusWabaOutcome = "all_disconnected" | "has_connected" | null;

/**
 * Classifies one phone's reading.
 * - Dropped: `DISCONNECTED` and `ON_PREMISE` on a number the WhatsApp Business app still holds, what
 *   Meta answers for a lapsed coexistence. It stops sends, so one signal alone is not enough.
 * - Connected (clears a drop streak): `CONNECTED` and `CLOUD_API` together.
 * - Anything else is ignored: it neither confirms a drop nor clears one.
 */
export function classifyPhoneStatus({ status, platformType, isOnBizApp }: Pick<PhoneQualityRead, "status" | "platformType" | "isOnBizApp">): PhoneStatusVerdict {
  if (status === "DISCONNECTED" && platformType === "ON_PREMISE" && isOnBizApp === true) return "disconnected";
  if (status === "CONNECTED" && platformType === "CLOUD_API") return "connected";
  return "ignored";
}

/**
 * Stores phone status observations for registered numbers of `wabaId` and summarizes the WABA:
 * - `"all_disconnected"` when the WABA has registered phones and every one reached the streak;
 * - `"has_connected"` when at least one registered phone was explicitly connected in this read
 *   and at least one registered phone is not confirmed disconnected;
 * - `null` otherwise (ignored reads, no phones, or only unconfirmed streak=1 drops).
 */
export function storePhoneStatus(sql: SqlStorage, wabaId: string, read: PhoneQualityRead[], now: number): PhoneStatusWabaOutcome {
  let sawConnected = false;
  for (const phone of read) {
    const verdict = classifyPhoneStatus(phone);
    if (verdict === "ignored") continue;
    const isOnBizApp = typeof phone.isOnBizApp === "boolean" ? (phone.isOnBizApp ? 1 : 0) : null;
    if (verdict === "disconnected") {
      sql.exec(
        `UPDATE phones
         SET phone_status = COALESCE(?, phone_status),
             platform_type = COALESCE(?, platform_type),
             is_on_biz_app = COALESCE(?, is_on_biz_app),
             phone_status_updated_at = ?,
             phone_disconnected_streak = phone_disconnected_streak + 1
         WHERE waba_id = ? AND phone_number_id = ?`,
        phone.status ?? null,
        phone.platformType ?? null,
        isOnBizApp,
        now,
        wabaId,
        phone.phoneNumberId,
      );
    } else {
      const updated = sql.exec(
        `UPDATE phones
         SET phone_status = 'CONNECTED',
             platform_type = 'CLOUD_API',
             is_on_biz_app = COALESCE(?, is_on_biz_app),
             phone_status_updated_at = ?,
             phone_disconnected_streak = 0
         WHERE waba_id = ? AND phone_number_id = ?`,
        isOnBizApp,
        now,
        wabaId,
        phone.phoneNumberId,
      ).rowsWritten;
      if (updated > 0) sawConnected = true;
    }
  }
  const rows = sql.exec("SELECT phone_disconnected_streak FROM phones WHERE waba_id = ?", wabaId).toArray();
  if (rows.length === 0) return null;
  if (rows.every((row) => Number(row.phone_disconnected_streak ?? 0) >= PHONE_DISCONNECT_STREAK)) {
    return "all_disconnected";
  }
  if (sawConnected) return "has_connected";
  return null;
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

/** True when at least one registered phone has a single unconfirmed dropped reading (re-check soon). */
export function hasPendingPhoneDisconnect(sql: SqlStorage, wabaId: string): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM phones WHERE waba_id = ? AND phone_disconnected_streak > 0 AND phone_disconnected_streak < ? LIMIT 1",
        wabaId,
        PHONE_DISCONNECT_STREAK,
      )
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
         phone_disconnected_streak = 0
     WHERE waba_id = ?`,
    wabaId,
  );
}
