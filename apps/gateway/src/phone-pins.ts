import { openToken, phonePinAad, sealToken } from "./token-crypto";

// The two-step verification PIN Eccos sets when it registers a number with the Cloud API. Meta asks
// for the same one to register it again, so it is stored before the request and outlives the phone row.

export const PHONE_PINS_SCHEMA = `CREATE TABLE IF NOT EXISTS phone_pins (
  phone_number_id   TEXT PRIMARY KEY,
  sealed_pin        TEXT NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL DEFAULT 0
);`;

/** Meta blocks a number for 72 hours after 10 registrations in 72 hours. */
const WINDOW_MS = 72 * 3600_000;
export const MAX_REGISTRATIONS = 5;

/** Counts one registration of the number and returns its PIN; null once the window's are spent. */
export async function claimPin(sql: SqlStorage, secret: string, phoneNumberId: string, now: number): Promise<string | null> {
  const pin = String(new DataView(crypto.getRandomValues(new Uint8Array(4)).buffer).getUint32(0) % 1_000_000).padStart(6, "0");
  const sealed = await sealToken(secret, phonePinAad(phoneNumberId), pin);
  sql.exec("INSERT INTO phone_pins (phone_number_id, sealed_pin) VALUES (?, ?) ON CONFLICT DO NOTHING", phoneNumberId, sealed);
  sql.exec(
    "UPDATE phone_pins SET attempts = 0, window_started_at = ? WHERE phone_number_id = ? AND window_started_at <= ?",
    now,
    phoneNumberId,
    now - WINDOW_MS,
  );
  const claimed = sql
    .exec(
      "UPDATE phone_pins SET attempts = attempts + 1 WHERE phone_number_id = ? AND attempts < ? RETURNING sealed_pin",
      phoneNumberId,
      MAX_REGISTRATIONS,
    )
    .toArray()[0];
  return claimed ? openToken(secret, phonePinAad(phoneNumberId), claimed.sealed_pin as string) : null;
}
