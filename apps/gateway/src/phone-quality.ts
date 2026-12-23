import type { PhoneQuality } from "@eccos/gateway-contract";

// Each number's quality rating and its portfolio's messaging limit, as the daily Meta check last
// read them from Graph (`meta-check.ts`). Null until the first read.

export const PHONE_QUALITY_COLUMNS = {
  quality_rating: "TEXT",
  messaging_limit: "TEXT",
  quality_updated_at: "INTEGER",
} as const;

/** One number as Graph's `phone_numbers` edge gives it. */
export interface PhoneQualityRead {
  phoneNumberId: string;
  rating: string | null;
  limit: string | null;
  status?: string | null;
  platformType?: string | null;
  isOnBizApp?: boolean | null;
}

/** Stores the read for the WABA's registered numbers; returns the ratings stored. */
export function storeQuality(sql: SqlStorage, wabaId: string, read: PhoneQualityRead[], now: number): (string | null)[] {
  const ratings: (string | null)[] = [];
  for (const phone of read) {
    const stored = sql.exec(
      `UPDATE phones SET quality_rating = ?, messaging_limit = ?, quality_updated_at = ? WHERE waba_id = ? AND phone_number_id = ?`,
      phone.rating,
      phone.limit,
      now,
      wabaId,
      phone.phoneNumberId,
    ).rowsWritten;
    if (stored > 0) ratings.push(phone.rating);
  }
  return ratings;
}

/** The numbers read so far, or null before the first read. */
export function qualityOf(sql: SqlStorage, wabaId: string): PhoneQuality[] | null {
  const phones = sql
    .exec(
      `SELECT phone_number_id, quality_rating, messaging_limit, quality_updated_at,
              phone_status, platform_type, is_on_biz_app
       FROM phones
       WHERE waba_id = ? AND quality_updated_at IS NOT NULL ORDER BY phone_number_id`,
      wabaId,
    )
    .toArray()
    .map((row) => ({
      phoneNumberId: row.phone_number_id as string,
      rating: (row.quality_rating as string | null) ?? null,
      limit: (row.messaging_limit as string | null) ?? null,
      updatedAt: Number(row.quality_updated_at),
      ...(row.phone_status != null ? { status: String(row.phone_status) } : {}),
      ...(row.platform_type != null ? { platformType: String(row.platform_type) } : {}),
      ...(row.is_on_biz_app != null ? { isOnBizApp: Number(row.is_on_biz_app) === 1 } : {}),
    }));
  return phones.length > 0 ? phones : null;
}
