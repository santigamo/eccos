import { isBsuid } from "@eccos/core/bsuid";

/**
 * A customer's id is their phone number, or the business-scoped user id (BSUID,
 * `US.1349…`, `CC.ENT.…`) Meta sends alone for a username user whose number it
 * withholds. The gateway accepts either wherever it takes a customer.
 */

const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{3,31}$/;

/**
 * A customer id as the URL and the server both take it: a BSUID verbatim, a
 * number as digits only, so "+34 600 ...", "0034600..." and "34600..." read the
 * same, or undefined. A query string's bare digits arrive as a number.
 */
export function normalizeCustomerId(value: unknown): string | undefined {
  const text = typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value;
  if (typeof text !== "string") return undefined;
  const trimmed = text.trim();
  if (isBsuid(trimmed)) return trimmed;
  if (!PHONE_PATTERN.test(trimmed)) return undefined;
  const digits = trimmed.replace(/\D/g, "").replace(/^00/, "");
  return digits.length >= 5 ? digits : undefined;
}

/**
 * What a log's number search sends: a BSUID whole, or at least 3 digits of a number in any format
 * ("00" before a country code read as the international prefix). The gateway matches the digits anywhere in a number.
 */
export function normalizeNumberSearch(value: unknown): string | undefined {
  const text = typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value;
  if (typeof text !== "string") return undefined;
  const trimmed = text.trim();
  if (isBsuid(trimmed)) return trimmed;
  if (!/^[+\d\s().-]+$/.test(trimmed)) return undefined;
  const digits = trimmed.replace(/\D/g, "").replace(/^00(?=[1-9]\d{4})/, "");
  return digits.length >= 3 ? digits : undefined;
}

/** The full id as evidence shows it: a number the way a person dials it, a BSUID as Meta wrote it. */
export function formatCustomerId(id: string): string {
  return isBsuid(id) || id.startsWith("+") ? id : `+${id}`;
}

/** A BSUID shortened to its country and tail (`US.…741918`), for a title; a number in full. */
export function shortCustomerId(id: string): string {
  if (!isBsuid(id)) return formatCustomerId(id);
  const dot = id.lastIndexOf(".");
  const tail = id.slice(dot + 1);
  return tail.length <= 8 ? id : `${id.slice(0, dot + 1)}…${tail.slice(-6)}`;
}
