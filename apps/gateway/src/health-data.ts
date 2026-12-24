import { HEALTH_DATA_LIMIT, HEALTH_DATA_MAX_DAYS, type HealthDataAnswer, type HealthDataState } from "@eccos/gateway-contract/health-data";
import { PHONE_DISCONNECT_STREAK } from "./phone-status";
import { storageOf } from "./relay-storage";

// Whether an account handles health data regularly: what Meta's business category suggests, what its
// owner answered, and the limit a yes puts on the conversation window.

/** Whether the number's category is health, as the daily Meta check last read it (`meta-check.ts`). Null until Meta says. */
export const HEALTH_CATEGORY_COLUMNS = { health_category: "INTEGER" } as const;

export const HEALTH_DATA_COLUMNS = {
  health_data: "INTEGER",
  health_data_by: "TEXT",
  health_data_at: "INTEGER",
} as const;

export interface HealthCategoryRead {
  phoneNumberId: string;
  health: boolean;
}

export function storeHealthCategories(sql: SqlStorage, wabaId: string, read: HealthCategoryRead[]): void {
  for (const { phoneNumberId, health } of read) {
    sql.exec("UPDATE phones SET health_category = ? WHERE waba_id = ? AND phone_number_id = ?", health ? 1 : 0, wabaId, phoneNumberId);
  }
}

const overLimit = (days: number | null) => days === null || days > HEALTH_DATA_MAX_DAYS;

function accountRow(sql: SqlStorage, accountId: string) {
  const row = sql
    .exec("SELECT conversation_retention_days, health_data, health_data_by, health_data_at FROM accounts WHERE account_id = ?", accountId)
    .one();
  return { row, days: row.conversation_retention_days as number | null };
}

export function healthDataOf(sql: SqlStorage, accountId: string): HealthDataState {
  const { row, days } = accountRow(sql, accountId);
  const healthNumber =
    sql
      .exec(
        `SELECT 1 FROM phones p JOIN wabas w ON w.waba_id = p.waba_id
         WHERE w.account_id = ? AND w.status = 'active' AND p.health_category = 1 AND p.phone_disconnected_streak < ? LIMIT 1`,
        accountId,
        PHONE_DISCONNECT_STREAK,
      )
      .toArray().length > 0;
  return {
    healthNumber,
    answer:
      row.health_data === null
        ? null
        : { handles: row.health_data === 1, userId: String(row.health_data_by), at: Number(row.health_data_at) },
    needsWindow: overLimit(days) && storageOf(sql, accountId).mode === "full",
  };
}

/** Throws when the account handles health data and would keep its history for `days`, by default the stored window. */
export function requireHealthWindow(sql: SqlStorage, accountId: string, days?: number | null): void {
  const { row, days: stored } = accountRow(sql, accountId);
  if (row.health_data === 1 && overLimit(days === undefined ? stored : days)) throw new Error(HEALTH_DATA_LIMIT);
}

/** Runs inside the caller's transaction, with a window the caller has validated. Returns the stored window. */
export function storeHealthData(
  sql: SqlStorage,
  accountId: string,
  { handles, userId, retentionDays }: HealthDataAnswer,
  now = Date.now(),
): number | null {
  if (typeof handles !== "boolean") throw new Error("handles must be true or false");
  if (typeof userId !== "string" || !userId.trim()) throw new Error("userId is required");
  const { days } = accountRow(sql, accountId);
  // Shorter only, even than one another change left within the limit: the owner confirmed deleting down to it.
  const shortens = retentionDays !== null && (days === null || retentionDays < days);
  const window = handles && shortens ? retentionDays : days;
  if (handles && overLimit(window) && (retentionDays !== null || storageOf(sql, accountId).mode === "full")) {
    throw new Error(HEALTH_DATA_LIMIT);
  }
  sql.exec(
    "UPDATE accounts SET conversation_retention_days = ?, health_data = ?, health_data_by = ?, health_data_at = ? WHERE account_id = ?",
    window,
    handles ? 1 : 0,
    userId,
    now,
    accountId,
  );
  return window;
}
